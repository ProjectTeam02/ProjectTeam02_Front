import type { reserveOverview, ReviewAttempt } from '../../services/reviewApi.ts';

type Progress = ReturnType<typeof reserveOverview>;
export type ReviewTotals = Pick<ReviewAttempt, 'submitted' | 'correct'>;
export type Continuation = { attempt: ReviewAttempt; previous: ReviewTotals };

/** 서버의 완료 수에는 지난번에 푼 문항도 포함된다. 이번 풀이 점수에는 연속으로 제출한 응시만 더한다. */
export function reviewTotals(attempt: ReviewAttempt, previous?: ReviewTotals): ReviewTotals {
  const carried = attempt.reviewType === 'RESERVE' ? previous : undefined;
  return {
    submitted: (carried?.submitted ?? 0) + attempt.submitted,
    correct: (carried?.correct ?? 0) + attempt.correct,
  };
}

/** 아직 채점 전이라면 서버의 완료 수에 지금 보고 있는 한 문항을 더해 순번을 표시한다. */
export function reservePosition(attempt: ReviewAttempt, progress: Progress | null) {
  if (!progress?.prepared || attempt.reviewType !== 'RESERVE') return null;
  const active = attempt.status === 'IN_PROGRESS' || progress.attemptId === attempt.attemptId;
  return { order: Math.min(progress.prepared, progress.completed + Number(active)), count: progress.prepared };
}

export function hasNextReserve(attempt: ReviewAttempt, progress: Progress | null) {
  if (attempt.reviewType !== 'RESERVE' || attempt.status !== 'COMPLETED' || progress?.state !== 'AVAILABLE') return false;
  if (!progress.nextQuestion && !progress.attemptId) return false;
  return progress.attemptId !== attempt.attemptId &&
    !attempt.answers.some(answer => answer.questionId === progress.nextQuestion?.questionId);
}

/** 중복 응답이나 이전 문항을 받으면 누적하지 않고 현재 해설을 유지한다. */
export function continueReserve(attempt: ReviewAttempt, next: ReviewAttempt, previous?: ReviewTotals): Continuation | null {
  if (attempt.reviewType !== 'RESERVE' || attempt.status !== 'COMPLETED' || next.reviewType !== 'RESERVE' ||
      next.status !== 'IN_PROGRESS' || next.attemptId === attempt.attemptId) return null;
  const answer = next.answers.find(a => a.choiceId === null);
  if (!answer || attempt.answers.some(a => a.questionId === answer.questionId)) return null;
  return { attempt: next, previous: reviewTotals(attempt, previous) };
}
