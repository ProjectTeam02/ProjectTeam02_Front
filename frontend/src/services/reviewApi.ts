/** 복습 노트/임무 API: 서버 응답만으로 정답·오답을 판정합니다. */
import { backendRequest, BackendError, object, str, num, bool, nullableStr, list } from './backend.ts';
import { isLearningId } from './learningApi.ts';
import { gradedSources } from './learningSourceDecoder.ts';

function id(v: unknown): string {
  if (!isLearningId(v)) throw new BackendError('복습 식별자를 확인할 수 없습니다.');
  return v;
}
const optionalId = (v: unknown): string | null => v == null ? null : id(v);

export type ReviewFilter = 'ALL' | 'WRONG' | 'BOOKMARK';
export const REVIEW = {
  items: (source: ReviewFilter, page = 1, size = 10) =>
    `/api/v1/reviews/items?page=${page}&size=${size}${source === 'ALL' ? '' : '&source=' + source}`,
  due: '/api/v1/reviews/due',
  /** 임무가 지정되면 해당 임무를, 아니면 노트의 추천 문제를 시작하거나 이어 풉니다. */
  start: (missionId?: string) => missionId === undefined
    ? '/api/v1/reviews/attempts'
    : `/api/v1/reviews/missions/${id(missionId)}/attempts`,
  originalStart: (originalId: string) => `/api/v1/reviews/items/${id(originalId)}/attempts`,
  reserve: (originalId: string) => `/api/v1/reviews/items/${id(originalId)}/reserve`,
  reserveStart: (originalId: string) => `/api/v1/reviews/items/${id(originalId)}/reserve/attempts`,
  reserveGeneration: (originalId: string) => `/api/v1/reviews/items/${id(originalId)}/reserve/generation`,
  attempt: (attemptId: string) => `/api/v1/review-attempts/${id(attemptId)}`,
  answers: (attemptId: string) => `/api/v1/review-attempts/${id(attemptId)}/answers`,
  bookmark: (questionId: string) => `/api/v1/questions/${id(questionId)}/bookmark`,
};

function reviewQuestion(value: unknown) {
  const q = object(value);
  return {
    questionId: id(q.questionId),
    title: str(q.question),
    conceptId: optionalId(q.conceptId),
    choices: list(q.choices, v => {
      const c = object(v);
      return { id: id(c.choiceId), content: str(c.content) };
    }),
  };
}

function reviewItem(value: unknown) {
  const d = object(value);
  return {
    ...reviewQuestion(d.question),
    reviewItemId: optionalId(d.reviewItemId),
    originalQuestionId: optionalId(d.originalQuestionId),
    conceptCode: str(d.conceptCode),
    sourceStageId: optionalId(d.sourceStageId),
    firstReason: str(d.firstReason),
    bookmarked: bool(d.isBookmarked),
    wrongCount: num(d.wrongCount),
  };
}
export type ReviewItem = ReturnType<typeof reviewItem>;

/** 북마크로 최신 문항 버전이 바뀌어도 같은 복습 행으로 돌아갑니다. 구형 응답에서는 오답 원문을 우선합니다. */
export function reviewItemKey(item: ReviewItem): string {
  return item.reviewItemId ?? item.originalQuestionId ?? item.questionId;
}

export function reviewPage(value: unknown) {
  const d = object(value);
  return { items: list(d.items, reviewItem), total: num(d.total), size: num(d.size), page: num(d.page) };
}

export function dueMissions(value: unknown) {
  return list(object(value).items, v => {
    const m = object(v);
    return {
      missionId: id(m.missionId),
      concept: nullableStr(m.conceptCode),
      dueDate: str(m.dueDate),
      status: str(m.status),
      count: num(m.targetQuestionCount),
    };
  });
}

export function reviewAttempt(value: unknown) {
  const d = object(value);
  return {
    attemptId: id(d.reviewAttemptId),
    status: str(d.status),
    reviewType: nullableStr(d.reviewType ?? null),
    count: num(d.questionCount),
    submitted: num(d.submittedCount),
    correct: num(d.correctCount),
    answers: list(d.answers, v => {
      const a = object(v);
      return {
        submissionId: id(a.submissionId),
        questionId: id(a.questionId),
        question: a.question == null ? null : reviewQuestion(a.question),
        order: num(a.sequenceNo),
        choiceId: optionalId(a.choiceId),
        isCorrect: a.isCorrect === null ? null : bool(a.isCorrect),
        explanation: nullableStr(a.explanation),
        ...(a.isSubmitted !== false && a.choiceId && a.isCorrect != null ? gradedSources(a) : {}),
      };
    }).sort((a, b) => a.order - b.order),
  };
}
export type ReviewAttempt = ReturnType<typeof reviewAttempt>;

export type PendingReviewAnswer = { attemptId: string; submissionId: string; questionId: string; choiceId: string };

/** 응답이 끊긴 직후 재조회한 답안만 복구한다. 같은 문항을 다른 응시에서 풀었던 기록은 사용하지 않는다. */
export function recoverReviewAnswer(attempt: ReviewAttempt, pending: PendingReviewAnswer | null) {
  if (!pending || pending.attemptId !== attempt.attemptId) return null;
  const answer = attempt.answers.find(a => a.submissionId === pending.submissionId && a.questionId === pending.questionId);
  if (!answer) return null;
  if (answer.choiceId !== null && answer.isCorrect !== null) {
    return { feedbackId: answer.submissionId, retryChoice: null };
  }
  // 서버 반영이 늦으면 같은 문항의 원래 선택만 재전송할 수 있게 유지한다.
  if (attempt.status === 'IN_PROGRESS' && answer === attempt.answers.find(a => a.choiceId === null)) {
    return { feedbackId: null, retryChoice: pending.choiceId };
  }
  return null;
}

// 서버가 보내는 진행률과 생성 문항 수는 음수가 아닌 정수입니다.
function reviewCount(value: unknown): number {
  const result = num(value);
  if (!Number.isSafeInteger(result) || result < 0) {
    throw new BackendError('복습 문항 수를 확인할 수 없습니다.', 0, 'INVALID_RESPONSE');
  }
  return result;
}

/** 예비 문항이 처음부터 없는 경우와 모두 푼 경우를 구별하고 서버의 진행률을 검증합니다. */
export function reserveOverview(value: unknown) {
  const d = object(value);
  const state = str(d.state);
  if (state !== 'AVAILABLE' && state !== 'EMPTY' && state !== 'EXHAUSTED' && state !== 'UNAVAILABLE') {
    throw new BackendError('예비 문항 상태를 확인할 수 없습니다.', 0, 'INVALID_RESPONSE');
  }
  const prepared = reviewCount(d.preparedCount);
  const completed = reviewCount(d.completedCount);
  const progress = reviewCount(d.progressPercent);
  if (completed > prepared || progress > 100) {
    throw new BackendError('예비 문항의 진행률을 확인할 수 없습니다.', 0, 'INVALID_RESPONSE');
  }
  return {
    state,
    prepared, completed, progress,
    conceptId: id(d.conceptId),
    isComplete: bool(d.isComplete),
    attemptId: optionalId(d.reviewAttemptId),
    nextQuestion: d.nextQuestion == null ? null : reviewQuestion(d.nextQuestion),
  };
}

/** 요청형 문항은 백엔드가 승인 상태를 반환한 다음 기존 예비 풀이 흐름에 들어갑니다. */
export function reserveGeneration(value: unknown) {
  const payload = object(value);
  // 기존 APK는 job이 비어 있을 때 요청 버튼을 표시한다. 새 앱은 별도로 전달된 실패 이력도 읽는다.
  if (payload.job === null && payload.retryableJob == null) return null;
  const job = object(payload.job === null ? payload.retryableJob : payload.job);
  const status = str(job.status);
  if (status !== 'ACCEPTED' && status !== 'GENERATING' && status !== 'PENDING_REVIEW'
    && status !== 'READY' && status !== 'FAILED') throw new BackendError('추가 문항 요청 상태를 확인할 수 없습니다.', 0, 'INVALID_RESPONSE');
  const count = reviewCount(job.questionCount);
  const canRetry = job.canRetry === undefined ? false : bool(job.canRetry);
  // 재요청 허용 여부는 서버가 확정한다. 진행 중이거나 이미 저장한 문항이 있으면 재시도하지 않는다.
  if ((payload.job === null && !canRetry) || (canRetry && (status !== 'FAILED' || count !== 0))) {
    throw new BackendError('추가 문항 재요청 여부를 확인할 수 없습니다.', 0, 'INVALID_RESPONSE');
  }
  return { requestId: id(job.requestId), conceptId: id(job.conceptId), status, count, canRetry,
    failureCode: nullableStr(job.failureCode) } as const;
}

export const bookmarkResult = (v: unknown) => ({ bookmarked: bool(object(v).bookmarked) });

/** 서버 전체 복습 아이템을 읽어서 오답/헷갈림 합집합과 중복 개수를 정확히 계산합니다.
 * API는 최대 size=100이며, 다음 페이지가 있으면 이어서 조회합니다.
 * 오답도 아니고 북마크도 아닌 이력은 복습 노트에서 제외합니다.
 */
export async function loadNotebookItems(token: string, signal: AbortSignal): Promise<ReviewItem[]> {
  const collected: ReviewItem[] = [];
  let page = 1;
  while (true) {
    const batch = await backendRequest(token, REVIEW.items('ALL', page, 100), reviewPage, { signal });
    collected.push(...batch.items);
    if (batch.items.length === 0 || page * batch.size >= batch.total) break;
    page += 1;
  }
  return collected.filter(item => item.wrongCount > 0 || item.bookmarked);
}

/** 북마크는 같은 복습 행의 원문과 최신 버전이 공유합니다.
 * 구형 응시에 본문이 없을 때 쓰는 보조 문항은 보기와 채점 대상이 바뀌지 않도록 정확히 일치하는 버전만 담습니다.
 */
export async function loadAttemptItems(token: string, questionIds: string[], signal: AbortSignal) {
  const missing = new Set(questionIds);
  const items: Record<string, ReviewItem> = {};
  const bookmarks: Record<string, boolean> = {};
  for (let page = 1; missing.size; page++) {
    const batch = await backendRequest(token, REVIEW.items('ALL', page, 100), reviewPage, { signal });
    for (const item of batch.items) {
      if (missing.delete(item.questionId)) {
        items[item.questionId] = item;
        bookmarks[item.questionId] = item.bookmarked;
      }
      if (item.originalQuestionId && missing.delete(item.originalQuestionId)) {
        bookmarks[item.originalQuestionId] = item.bookmarked;
      }
    }
    if (!batch.items.length || page * batch.size >= batch.total) break;
  }
  return { items, bookmarks };
}
