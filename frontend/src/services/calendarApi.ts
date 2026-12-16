/** 학습 달력의 응답을 해석하고, 일정 생성 재시도를 로그인별로 구분합니다. */
import { BackendError, PATHS, backendRequest, object, str, num, list, recordDecoder, planDecoder, type HistoryRecord, type Plan } from './backend.ts';
export interface CalendarRecord extends HistoryRecord { completedAt: string | null; startedAt: string | null; endedAt: string | null; elapsedSeconds: number | null }
export interface CalendarPlan extends Plan { stage: { stageId: string; title: string } | null; concept: { conceptId: string; title: string } | null }
const optionalString = (v: unknown) => v == null ? null : str(v);
export function calendarRecordDecoder(v: unknown): CalendarRecord {
  const d = object(v);
  return { ...recordDecoder(v), completedAt: optionalString(d.completedAt), startedAt: optionalString(d.startedAt), endedAt: optionalString(d.endedAt), elapsedSeconds: d.elapsedSeconds == null ? null : num(d.elapsedSeconds) };
}
export function calendarPlanDecoder(v: unknown): CalendarPlan {
  const d = object(v), stage = d.stage == null ? null : object(d.stage), concept = d.concept == null ? null : object(d.concept);
  return { ...planDecoder(v), stage: stage ? { stageId: str(stage.stageId), title: str(stage.title) } : null, concept: concept ? { conceptId: str(concept.conceptId), title: str(concept.title) } : null };
}
export function calendarDayDecoder(v: unknown) {
  const d = object(v);
  return { date: str(d.date), learningRecords: list(d.learningRecords, calendarRecordDecoder), schedules: list(d.schedules, calendarPlanDecoder) };
}
export type CalendarDay = ReturnType<typeof calendarDayDecoder>;

type PlanInput = Pick<Plan, 'scheduledDate' | 'goal' | 'planType' | 'stageId' | 'conceptId'> & { topicId: string };
export type PlanConfirmation = 'existing' | 'unconfirmed' | 'conflict';
type CreateResult = { confirm: PlanConfirmation } | { plan: Plan; recovered: boolean };
type PendingPlan = { idempotencyKey: string; previousIds: Set<string>; conflict?: boolean };
// 화면을 나갔다 돌아와도 같은 로그인에서만 미확인 요청을 이어간다. 토큰과 일정은 기기에 저장하지 않는다.
const pendingBySession = new WeakMap<object, Map<string, PendingPlan>>();

/** 실제 생성이 필요할 때만 새 키를 발급한다. 같은 요청의 응답이 끊기면 최초 키와 기존 일정 목록을 함께 보존한다. */
export async function createCalendarPlan(
  session: { accessToken: string }, input: PlanInput, signal: AbortSignal, newKey: () => string, confirm?: PlanConfirmation,
): Promise<CreateResult> {
  const { scheduledDate, planType, topicId, stageId, conceptId } = input;
  const goal = input.goal.trim();
  const key = JSON.stringify([scheduledDate, goal, planType, topicId, stageId, conceptId]);
  // 작성 중 날짜가 바뀔 수 있고, 저장 직후 조회에는 반영이 늦을 수 있어 매번 해당 날짜를 확인한다.
  const day = await backendRequest(session.accessToken, `${PATHS.calendar}/days/${scheduledDate}`, calendarDayDecoder, { signal });
  if (signal.aborted || day.date !== scheduledDate || day.schedules.some(p => p.scheduledDate !== scheduledDate || !p.planId)) {
    throw new BackendError('선택한 날짜의 일정을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
  const matches = day.schedules.filter(p => p.goal.trim() === goal && p.planType === planType &&
    p.topic?.topicId === topicId && p.stageId === stageId && p.conceptId === conceptId);
  const pending = pendingBySession.get(session) ?? new Map<string, PendingPlan>();
  const before = pending.get(key);
  if (before?.conflict) {
    // 이전 일정 삭제·요청 충돌이 확인되면 사용자 동의 없이 새 키로 다시 생성하지 않는다.
    if (confirm !== 'conflict') return { confirm: 'conflict' };
  } else if (before) {
    // 처음부터 있던 동일 일정은 이번 요청의 성공 근거가 아니다. 별도 확인을 눌러도 늦게 도착한 행이 우선한다.
    const found = matches.find(p => !before.previousIds.has(p.planId));
    if (found) {
      pending.delete(key);
      return { plan: found, recovered: true };
    }
    if (confirm !== 'unconfirmed') return { confirm: 'unconfirmed' };
  } else if (matches.length && confirm !== 'existing') {
    return { confirm: 'existing' };
  }
  const retrying = before && !before.conflict;
  const request: PendingPlan = retrying ? before : {
    idempotencyKey: newKey(), previousIds: new Set(day.schedules.map(p => p.planId)),
  };
  pending.set(key, request);
  pendingBySession.set(session, pending);
  try {
    const plan = await backendRequest(session.accessToken, PATHS.plans, planDecoder, {
      method: 'POST', body: { ...input, goal }, signal, idempotencyKey: request.idempotencyKey,
    });
    if (pending.get(key) === request) pending.delete(key);
    return { plan, recovered: false };
  } catch (error) {
    if (error instanceof BackendError && error.status === 409 && error.code === 'CONFLICT') {
      request.conflict = true;
      return { confirm: 'conflict' };
    }
    // 입력 거절 등 확정된 실패와 달리, 전송 중단·서버 장애·잘못된 성공 응답은 실제 저장됐을 수 있다.
    if (error instanceof BackendError && error.status >= 400 && error.status < 500 && error.status !== 408) {
      if (!retrying && pending.get(key) === request) pending.delete(key);
      throw error;
    }
    throw new BackendError('저장 응답을 받지 못했어요. 일정 저장을 다시 누르면 먼저 저장 여부를 확인해요.');
  }
}
