/** 대화에 저장한 이름이 우선입니다. 목록 조회 전에는 첫 질문으로 같은 기본 제목을 만듭니다. */
import { BackendError, conversationDecoder, PATHS, type TutorConversation } from '../../services/backend.ts';

export const TITLE_LIMIT = 100;

/** 수정한 방과 제목이 모두 일치할 때만 편집 창을 닫고 화면의 이름을 갱신합니다. */
export function titleUpdate(conversationId: string, title: string) {
  const decode = (data: unknown) => {
    const room = conversationDecoder(data);
    if (room.conversationId !== conversationId || room.title !== title) {
      throw new BackendError('변경된 제목을 확인하지 못했어요. 대화 목록을 다시 확인해 주세요.');
    }
    return room;
  };
  return { path: `${PATHS.conversations}/${encodeURIComponent(conversationId)}`, decode, method: 'PATCH' as const, body: { title } };
}

export function conversationTitle(room: TutorConversation, firstQuestion?: string) {
  if (room.title?.trim()) return room.title.trim();
  const text = firstQuestion?.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  if (!text) return '새 대화';
  const chars = Array.from(text);
  return chars.length > TITLE_LIMIT ? chars.slice(0, TITLE_LIMIT - 1).join('') + '…' : text;
}

/** DB의 varchar 길이와 맞게 이모지도 유니코드 문자 하나씩 세고, 줄바꿈은 그대로 저장하지 않습니다. */
export function validateTitle(input: string) {
  const title = input.trim();
  const length = Array.from(title).length;
  let error = '';
  if (!length) error = '대화 제목을 입력해 주세요.';
  else if (/[\p{Cc}\p{Zl}\p{Zp}\p{Cs}]/u.test(input)) error = '제목은 한 줄로 입력해 주세요.';
  else if (length > TITLE_LIMIT) error = '제목은 100자까지 입력할 수 있어요.';
  return { title, length, error };
}
