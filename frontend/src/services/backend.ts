/** 실제 백엔드 계약과 인증 요청을 모읍니다. 실패·깨진 응답을 빈 데이터로 바꾸지 않습니다. */
import { getAuthenticatedApiBaseUrl } from './apiConfig.ts';
import { currentAccessToken, renewAccessToken } from './authSession.ts';
import { changesMapData, invalidateMapData } from './mapCache.ts';
import { gradedSources, readSources } from './learningSourceDecoder.ts';
import { assertAiRequestAllowed, TUTOR_MESSAGES_PATH } from './aiRequestPolicy.ts';

export class BackendError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(message: string, status = 0, code = '') { super(message); this.name = 'BackendError'; this.status = status; this.code = code; }
}
type Obj = Record<string, unknown>;
export type Decoder<T> = (data: unknown) => T;
const bad = (): never => { throw new BackendError('서버 응답 형식이 예상과 다릅니다. 빈 데이터로 처리하지 않았습니다.', 0, 'INVALID_RESPONSE'); };
export const object = (v: unknown): Obj => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Obj : bad();
export const str = (v: unknown): string => typeof v === 'string' ? v : bad();
export const num = (v: unknown): number => typeof v === 'number' && Number.isFinite(v) ? v : bad();
export const bool = (v: unknown): boolean => typeof v === 'boolean' ? v : bad();
const nullableNum = (v: unknown): number | null => v === null ? null : num(v);
export const nullableStr = (v: unknown): string | null => v === null ? null : str(v);
export const list = <T>(v: unknown, decode: Decoder<T>): T[] => Array.isArray(v) ? v.map(decode) : bad();
const titleRef = (v: unknown): (Obj & { title: string }) | null => v === null ? null : { ...object(v), title: str(object(v).title) };

type RequestOptions = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; signal?: AbortSignal; idempotencyKey?: string };

/** 인증 만료만 복구합니다. 저장은 인증 미들웨어가 처리 전에 거부한 요청만 같은 키와 본문으로 한 번 재시도합니다. */
export async function backendRequest<T>(key: string, path: string, decode: Decoder<T>, options: RequestOptions = {}): Promise<T> {
  const token = currentAccessToken(key);
  if (!token) throw new BackendError('로그인이 필요합니다.', 401);
  try {
    return await sendRequest(token, path, decode, options);
  } catch (error) {
    if (!(error instanceof BackendError) || error.status !== 401 || options.signal?.aborted) throw error;
    if ((options.method ?? 'GET') !== 'GET' && error.code !== 'UNAUTHORIZED') throw error;
    const renewed = await renewAccessToken(key, token).catch(() => {
      // 갱신 서버 장애와 네트워크 오류는 재로그인 안내가 아닌 현재 화면의 재시도로 복구합니다.
      throw new BackendError('로그인 상태를 확인하지 못했어요. 다시 시도해 주세요.', 0, 'REFRESH_UNAVAILABLE');
    });
    if (!renewed || options.signal?.aborted || currentAccessToken(key) !== renewed) throw error;
    return sendRequest(renewed, path, decode, options);
  }
}

/** 타임아웃·화면 이탈을 취소하며, 인증 요청을 다른 주소로 자동 재전송하지 않습니다. */
async function sendRequest<T>(token: string, path: string, decode: Decoder<T>, options: RequestOptions): Promise<T> {
  // 생성 도구의 설정은 요청을 전송하기 전에 검사합니다.
  assertAiRequestAllowed(path, options.method ?? 'GET');
  const origin = getAuthenticatedApiBaseUrl();
  if (!path.startsWith('/api/v1/') || path.includes('://')) throw new BackendError('허용되지 않은 API 경로입니다.');
  // 퀴즈 제출·일정 등록 등의 동일 요청 재시도에 쓰는 키이며 인증 토큰과 분리합니다.
  if (options.idempotencyKey !== undefined && (!options.idempotencyKey || options.idempotencyKey.length > 200 || /[\r\n]/.test(options.idempotencyKey))) throw new BackendError('요청 중복 방지 키가 올바르지 않습니다.');
  const controller = new AbortController();
  const cancel = () => controller.abort();
  options.signal?.addEventListener('abort', cancel, { once: true });
  if (options.signal?.aborted) controller.abort();
  let timedOut = false;
  // 튜터 백엔드는 모델 응답을 기본 50초까지 기다리므로 채팅 요청에는 전송 여유를 더합니다.
  const timeoutMs = path === TUTOR_MESSAGES_PATH && options.method === 'POST' ? 60_000 : 15_000;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  const changesProgress = changesMapData(path, options.method);
  if (changesProgress) invalidateMapData();
  try {
    const response = await fetch(`${origin}${path}`, { method: options.method ?? 'GET', redirect: 'error', signal: controller.signal,
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {}) },
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}) });
    if (!response.headers.get('content-type')?.includes('application/json')) throw new BackendError(`JSON 응답이 아닙니다. 서버 주소를 확인해 주세요. (HTTP ${response.status})`, response.status);
    let payload: Obj;
    try { payload = object(await response.json()); } catch { throw new BackendError('서버 응답을 읽을 수 없습니다.', response.status); }
    if (response.ok && path === '/api/v1/health/dependencies') return decode(payload);
    if (!response.ok || payload.success !== true) {
      const code = typeof payload.code === 'string' ? payload.code : '';
      // 이 서비스가 정의한 정확한 404만 데이터 없음으로 판별합니다. 다른 404는 요청 실패입니다.
      if (response.status === 404 && code === 'NOT_FOUND' && payload.message === '승인된 문제가 없습니다.') throw new BackendError('승인된 문제가 없습니다.', 404, 'NO_APPROVED_QUESTION');
      // 데이터 자체가 없는 404와 배포 서버에 API 경로가 없는 응답을 구분합니다.
      if ((response.status === 404 && code === 'NOT_FOUND' && payload.message === '요청한 API를 찾을 수 없습니다.') || response.status === 501) {
        throw new BackendError(`배포된 서버에 이 API가 아직 연결되지 않았습니다. (HTTP ${response.status})`, response.status, 'API_NOT_CONNECTED');
      }
      const detail = response.status === 401 ? '로그인이 만료되었거나 유효하지 않습니다. 다시 로그인해 주세요.'
        : response.status === 403 ? '이 데이터에 접근할 권한이 없습니다.'
        : response.status === 429 ? '요청 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.'
        : response.status === 422 ? '입력값 또는 학습 대상이 서버의 조건과 맞지 않습니다.'
        : response.status === 409 ? '이미 처리 중이거나 변경 내용이 충돌합니다. 목록을 다시 확인해 주세요.'
        : response.status >= 500 ? '백엔드 또는 연결된 DB·AI 서비스를 사용할 수 없습니다.'
        : '요청한 데이터를 가져오지 못했습니다.';
      const learningPath = /^\/api\/v1\/(topics|stages|concepts|quizzes)(\/|$)/.test(path);
      const serverMessage = learningPath && [403, 404, 409, 422, 503].includes(response.status) && typeof payload.message === 'string' && payload.message.length <= 300 ? ` 서버 안내: ${payload.message}` : '';
      throw new BackendError(`${detail}${serverMessage} (HTTP ${response.status})`, response.status, code);
    }
    return decode(payload.data);
  } catch (error) {
    if (options.signal?.aborted) throw error;
    if (timedOut) throw new BackendError('서버 응답 시간이 초과되었습니다. 저장 요청이었다면 목록을 확인한 뒤 다시 시도해 주세요.', 0, 'TIMEOUT');
    if (error instanceof BackendError) throw error;
    throw new BackendError('연결이 원활하지 않아요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.', 0, 'NETWORK_ERROR');
  } finally {
    if (changesProgress) invalidateMapData();
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', cancel);
  }
}

export interface Member { userId: string; nickname: string; email: string | null; level: number | null; totalExp: number | null; economyLevel: number | null; economyExp: number | null; coinBalance: number | null; completedStageCount: number; characterClass: { name: string; classCode: string } | null; equippedCostumes: { itemId: string; name: string | null; costumeCode?: string }[] }
export const memberDecoder: Decoder<Member> = data => {
  const d = object(data);
  return { userId: str(d.userId), nickname: str(d.nickname), email: d.email == null ? null : str(d.email), level: nullableNum(d.level), totalExp: nullableNum(d.totalExp), economyLevel: nullableNum(d.economyLevel), economyExp: nullableNum(d.economyExp), coinBalance: nullableNum(d.coinBalance), completedStageCount: num(d.completedStageCount),
    characterClass: d.characterClass === null ? null : { name: str(object(d.characterClass).name), classCode: str(object(d.characterClass).classCode) },
    // 표시명이 바뀌더라도 서버가 의상 코드를 제공하면 같은 이미지를 선택할 수 있습니다.
    equippedCostumes: list(d.equippedCostumes, value => {
      const item = object(value);
      return { itemId: str(item.itemId), name: nullableStr(item.name),
        ...(typeof item.costumeCode === 'string' ? { costumeCode: item.costumeCode } : {}) };
    }) };
};
export interface HistoryRecord {
  recordType: string; recordId: string; status: string; learningDate: string | null;
  stage: { title: string; stageId: string; stageType?: string } | null;
  topic: { title: string; topicId: string } | null;
  submittedCount: number; correctCount: number; accuracyPercentage: number | null;
}
// 재도전 중에도 단계 자체는 완료로 남으므로 최근 응시의 종류와 상태를 별도로 보존합니다.
export const recordDecoder: Decoder<HistoryRecord> = v => {
  const d = object(v);
  const stage = titleRef(d.stage);
  const topic = titleRef(d.topic);
  return {
    recordType: str(d.recordType), recordId: str(d.recordId), status: str(d.status), learningDate: nullableStr(d.learningDate),
    stage: stage ? { title: stage.title, stageId: str(stage.stageId),
      ...(typeof stage.stageType === 'string' && { stageType: stage.stageType }) } : null,
    topic: topic ? { title: topic.title, topicId: str(topic.topicId) } : null,
    submittedCount: num(d.submittedCount), correctCount: num(d.correctCount), accuracyPercentage: nullableNum(d.accuracyPercentage),
  };
};
export const historyDecoder = (v: unknown) => { const d = object(v); return { items: list(d.items, recordDecoder), page: num(d.page), total: num(d.total), totalPages: num(d.totalPages) }; };
export const detailDecoder = (v: unknown) => {
  const d = object(v);
  return { ...recordDecoder(v), submissions: list(d.submissions, value => {
    const s = object(value);
    return { submissionId: str(s.submissionId), questionText: s.question === null ? null : nullableStr(object(s.question).questionText),
      selectedAnswer: nullableStr(object(s.selectedAnswer).choiceText), isCorrect: bool(s.isCorrect),
      explanation: nullableStr(s.explanation), ...gradedSources(s) };
  }) };
};
export interface Plan { planId: string; scheduledDate: string; goal: string; planType: string; topic: { topicId: string; title: string } | null; stageId: string | null; conceptId: string | null }
export const planDecoder: Decoder<Plan> = v => { const d = object(v); const topic = titleRef(d.topic); return { planId: str(d.planId), scheduledDate: str(d.scheduledDate), goal: str(d.goal), planType: str(d.planType), topic: topic ? { topicId: str(topic.topicId), title: topic.title } : null, stageId: nullableStr(d.stageId), conceptId: nullableStr(d.conceptId) }; };
export const dayDecoder = (v: unknown) => { const d = object(v); return { date: str(d.date), learningRecords: list(d.learningRecords, recordDecoder), schedules: list(d.schedules, planDecoder) }; };
export const monthDecoder = (v: unknown) => { const d = object(v); return { completedDayCount: num(d.completedDayCount), streakDays: num(d.streakDays), days: list(d.days, value => { const x = object(value); return { date: str(x.date), completedCount: num(x.completedCount), scheduledCount: num(x.scheduledCount), hasCompletedLearning: bool(x.hasCompletedLearning), hasScheduledLearning: bool(x.hasScheduledLearning) }; }) }; };
export const deletedDecoder = (v: unknown) => { const d = object(v); if (d.deleted !== true) return bad(); return { planId: str(d.planId), deleted: true }; };
export const notificationDecoder = (v: unknown) => { const d = object(v); return { learningOn: bool(d.learningOn) }; };
// 과거에 개념 없이 만든 대화방도 계속 열 수 있도록 선택 필드는 null을 허용합니다.
export const conversationDecoder = (v: unknown) => {
  const d = object(v);
  return {
    conversationId: str(d.conversationId),
    title: nullableStr(d.title ?? null),
    entryPoint: nullableStr(d.entryPoint ?? null),
    contextConceptId: nullableStr(d.contextConceptId ?? null),
    contextStageId: nullableStr(d.contextStageId ?? null),
  };
};
export type TutorConversation = ReturnType<typeof conversationDecoder>;
export const conversationsDecoder = (v: unknown) => {
  const d = object(v);
  return { total: num(d.total), items: list(d.items, value => ({ ...conversationDecoder(value), createdAt: str(object(value).createdAt) })) };
};
export const messageDecoder = (v: unknown) => {
  const d = object(v);
  const content = str(d.content);
  // 근거 부족 응답에 검색 후보가 남아 있어도 실제 답변 근거로 제시하지 않는다.
  return { messageId: str(d.messageId), role: str(d.role), content, status: str(d.status),
    // 같은 문구를 여러 번 질문할 수 있어, 전송 결과를 재조회할 때는 방과 요청 번호로 대조합니다.
    ...(typeof d.clientMessageId === 'string' && d.clientMessageId && { clientMessageId: d.clientMessageId }),
    ...(typeof d.conversationId === 'string' && { conversationId: d.conversationId }),
    ...(typeof d.sequenceNo === 'number' && { sequenceNo: d.sequenceNo }),
    groundingStatus: typeof d.groundingStatus === 'string' ? d.groundingStatus : null,
    sources: readSources(d, content) };
};
export const messagesDecoder = (v: unknown) => { const d = object(v); return { total: num(d.total), items: list(d.items, messageDecoder) }; };
export const answerDecoder = (v: unknown) => { const d = object(v); return { userMessage: messageDecoder(d.userMessage), assistantMessage: messageDecoder(d.assistantMessage), duplicate: d.duplicate === true }; };
export const usageDecoder = (v: unknown) => { const d = object(v); return { dailyLimit: num(d.dailyLimit), used: num(d.used), remaining: num(d.remaining) }; };
export const dependenciesDecoder = (v: unknown) => { const d = object(v); return { database: str(d.database), fastapi: str(d.fastapi), status: str(d.status) }; };
export const quizDecoder = (v: unknown) => { const d = object(v); return { id: str(d.id), title: str(d.title), choices: list(d.choices, value => { const c = object(value); return { id: str(c.id), content: str(c.content) }; }) }; };
export const PATHS = { me: '/api/v1/users/me', history: '/api/v1/learning/history', calendar: '/api/v1/calendar', plans: '/api/v1/calendar/plans', conversations: '/api/v1/tutor/conversations', usage: '/api/v1/tutor/usage', quiz: '/api/v1/quizzes/generate' } as const;
