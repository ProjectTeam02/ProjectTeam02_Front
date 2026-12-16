/** 튜터 전송 응답 유실·순서 역전과 탭 복귀를 합성 데이터로 검증합니다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { messagesDecoder } from '../src/services/backend.ts';
import { createTutorDrafts, tutorReplyStatus } from '../src/screens/tutor/tutorMessages.ts';

const room = { conversationId: 'room-a' };
const question = '기회비용은 무엇인가요?';

function turn(id, status = 'COMPLETED') {
  return [
    { ...room, messageId: 'q-' + id, clientMessageId: id, sequenceNo: 1, role: 'USER', content: question, status },
    { ...room, messageId: 'a-' + id, clientMessageId: null, sequenceNo: 2, role: 'ASSISTANT', content: status === 'COMPLETED' ? '선택의 대가' : '', status },
  ];
}

function check(items, id = 'current') {
  const page = messagesDecoder({ items, total: items.length });
  return tutorReplyStatus(page, { conversation: room.conversationId, id, question });
}

test('GET의 요청 ID와 대화가 일치하면 POST가 늦어도 실제 답변 상태를 식별한다', () => {
  for (const state of ['PENDING', 'COMPLETED', 'FAILED']) {
    assert.equal(check(turn('current', state)), state);
  }
  assert.equal(check(turn('earlier')), null);
  assert.equal(check(turn('current').map(m => ({ ...m, conversationId: 'room-b' }))), null);
  assert.equal(check(turn(null)), null);
});

test('같은 문구를 여러 번 전송해도 해당 질문 바로 뒤의 답변만 사용한다', () => {
  const [user, answer] = turn('current');
  assert.equal(check([...turn('old'), ...turn('current', 'PENDING')]), 'PENDING');
  assert.equal(check([...turn('current', 'FAILED'), ...turn('other')]), 'FAILED');
  assert.equal(check([user]), null);
  assert.equal(check([user, ...turn('other')]), null);
  assert.equal(check([user, { ...answer, sequenceNo: 4 }]), null);
  assert.equal(check([{ ...user, content: '다른 문구' }, answer]), null);
  assert.equal(check([{ ...user, sequenceNo: undefined }, { ...answer, sequenceNo: undefined }]), 'COMPLETED');
});

test('전송이 확인된 질문만 초안에서 지우며 다른 대화와 수정한 초안은 보존한다', () => {
  const drafts = createTutorDrafts();
  const roomB = { conversationId: 'room-b' };
  drafts.save('lecture', roomB, '다른 대화의 질문');
  drafts.save('free', room, question);
  const id = drafts.requests.begin('room-a', question);
  const request = drafts.requests.get('room-a');
  assert.equal(drafts.resume('free'), room);
  assert.equal(tutorReplyStatus(null, request), null);
  assert.equal(check(turn(id), request.id), 'COMPLETED');
  drafts.save('free', room, '새 초안');
  drafts.sent('free', room, question, id);
  assert.equal(drafts.requests.get('room-a'), undefined);
  assert.equal(drafts.read('free', room), '새 초안');
  assert.equal(drafts.read('lecture', roomB), '다른 대화의 질문');
});

test('응답 미확인 시 같은 키로 재시도하고 서버가 실패를 확정하면 새 키를 만든다', () => {
  const drafts = createTutorDrafts();
  drafts.save('free', room, question);
  const original = drafts.requests.begin('room-a', question);
  assert.equal(drafts.requests.begin('room-a', question), original);
  assert.equal(check(turn(original, 'FAILED'), original), 'FAILED');
  drafts.requests.finish('room-a', original);
  const retry = drafts.requests.begin('room-a', question);
  assert.notEqual(retry, original);
  drafts.sent('free', room, question, original);
  assert.equal(drafts.requests.get('room-a').id, retry);
  assert.equal(drafts.read('free', room), question);
  drafts.sent('free', room, question, retry);
  assert.equal(drafts.resume('free'), null);
  assert.equal(drafts.read('free', room), undefined);
});
