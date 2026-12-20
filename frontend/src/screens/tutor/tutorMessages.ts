/** 로그인 중인 사용자의 대화별 초안·재시도 키와 현재 채팅 화면의 조회 기록을 구분해 관리합니다. */
import type { ApiResource } from '../../hooks/useBackend';
import type { answerDecoder, messagesDecoder, TutorConversation } from '../../services/backend';

export const PAGE_SIZE = 20;
type MessagePage = ReturnType<typeof messagesDecoder>;
export type TutorSnapshot = { conversation: string; page: number; data: MessagePage };
type TutorRequest = { conversation: string; question: string; id: string };

/** 서버는 질문과 답변을 같은 트랜잭션에서 연속 순번으로 저장합니다. 다른 요청의 완료로 초안을 지우지 않습니다. */
export function tutorReplyStatus(page: MessagePage | null, request: TutorRequest | undefined) {
  if (!page || !request) return null;
  const index = page.items.findIndex(item => item.role === 'USER' && item.clientMessageId === request.id);
  if (index < 0) return null;
  const question = page.items[index];
  const reply = page.items[index + 1];
  if (!reply || reply.role !== 'ASSISTANT' || question.content.trim() !== request.question) return null;
  if ([question, reply].some(item => item.conversationId && item.conversationId !== request.conversation)) return null;
  if (question.sequenceNo !== undefined && reply.sequenceNo !== undefined && reply.sequenceNo !== question.sequenceNo + 1) return null;
  return reply.status === 'COMPLETED' || reply.status === 'FAILED' || reply.status === 'PENDING' ? reply.status : null;
}

/** 웹 키보드에서 조합 중인 한글 확정과 줄바꿈은 브라우저가 처리합니다. */
export function isTutorSubmitKey(event: {
  key: string; shiftKey?: boolean; isComposing?: boolean; keyCode?: number; repeat?: boolean;
}) {
  return event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229 && !event.repeat;
}

/** 응답을 확인하지 못한 요청만 대화별로 기억합니다. 같은 세션에서 탭을 옮겨도 재전송 ID를 유지합니다. */
export function createTutorRequests() {
  const pending = new Map<string, TutorRequest>();
  return {
    begin(conversation: string, question: string) {
      const previous = pending.get(conversation);
      if (previous?.question === question) return previous.id;
      const id = `app-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      pending.set(conversation, { conversation, question, id });
      return id;
    },
    get(conversation: string) { return pending.get(conversation); },
    question(conversation: string) { return pending.get(conversation)?.question ?? ''; },
    finish(conversation: string, id?: string) {
      if (id !== undefined && pending.get(conversation)?.id !== id) return false;
      pending.delete(conversation);
      return true;
    },
  };
}

/** 대화 생성 전에는 진입한 수업별로, 생성된 뒤에는 실제 대화 번호별로 초안을 구분합니다. */
export function createTutorDrafts() {
  const requests = createTutorRequests();
  const drafts = new Map<string, string>();
  const active = new Map<string, TutorConversation>();
  const key = (entry: string, room: TutorConversation | null) => room ? 'room:' + room.conversationId : 'entry:' + entry;
  function select(entry: string, room: TutorConversation | null) {
    if (room) active.set(entry, room);
    else active.delete(entry);
  }
  function save(entry: string, room: TutorConversation | null, value: string) {
    select(entry, room);
    if (value) drafts.set(key(entry, room), value);
    else drafts.delete(key(entry, room));
  }
  return {
    requests, select, save,
    // 다른 탭에서 돌아올 때에도 목록의 현재 페이지 밖에 있는 초안에 새 제목을 표시합니다.
    rename(room: TutorConversation) {
      for (const [entry, previous] of active) {
        if (previous.conversationId === room.conversationId) active.set(entry, room);
      }
    },
    read(entry: string, room: TutorConversation | null) { return drafts.get(key(entry, room)); },
    resume(entry: string) {
      const room = active.get(entry);
      return room && (drafts.has(key(entry, room)) || requests.question(room.conversationId)) ? room : null;
    },
    // 첫 전송에서 대화가 생성된 직후 초안을 옮깁니다. 실패해도 처음부터 새 대화를 만들지 않습니다.
    bind(entry: string, room: TutorConversation, value: string) {
      drafts.delete(key(entry, null));
      save(entry, room, value);
    },
    sent(entry: string, room: TutorConversation, question: string, clientMessageId?: string) {
      // 늦어진 이전 응답이 같은 대화의 새 질문이나 별도 초안을 덮어쓰지 않게 합니다.
      if (!requests.finish(room.conversationId, clientMessageId)) return;
      const id = key(entry, room);
      if (drafts.get(id)?.trim() === question) drafts.delete(id);
      if (!drafts.has(id) && active.get(entry)?.conversationId === room.conversationId) active.delete(entry);
    },
  };
}

/** 다른 대화·페이지나 접근 권한이 사라진 조회에는 이전 응답을 재사용하지 않습니다. */
export function visibleTutorPage(
  resource: Pick<ApiResource<MessagePage>, 'status' | 'data' | 'httpStatus'>,
  previous: TutorSnapshot | null, conversation: string | undefined, page: number,
) {
  if (resource.data) return resource.data;
  if (!previous || previous.conversation !== conversation || previous.page !== page) return null;
  const transientError = resource.status === 'error' && (!resource.httpStatus || resource.httpStatus >= 500);
  return resource.status === 'loading' || transientError ? previous.data : null;
}

/** POST의 질문·답변을 먼저 표시합니다. 같은 요청의 응답은 메시지 ID로 기존 행을 대체합니다. */
export function receivedTutorPage(
  conversation: string, page: number, previous: MessagePage | null, result: ReturnType<typeof answerDecoder>,
): TutorSnapshot {
  const turn = [result.userMessage, result.assistantMessage];
  const total = (previous?.total ?? 0) + (result.duplicate && previous ? 0 : turn.length);
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const items = page === lastPage ? [...(previous?.items ?? [])] : [];
  for (const message of turn) {
    const index = items.findIndex(item => item.messageId === message.messageId);
    if (index >= 0) items[index] = message;
    else items.push(message);
  }
  return { conversation, page: lastPage, data: { total, items: items.slice(-PAGE_SIZE) } };
}
