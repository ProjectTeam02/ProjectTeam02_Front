/** 합성 응답으로 대화 재조회 시 노출 범위와 재시도·페이지 경계 처리를 확인합니다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { answerDecoder } from '../src/services/backend.ts';
import { createTutorDrafts, createTutorRequests, isTutorSubmitKey, PAGE_SIZE, receivedTutorPage, visibleTutorPage } from '../src/screens/tutor/tutorMessages.ts';

test('새 질문·수업·대화별 초안은 따로 복원되고 새 로그인 세션에는 남지 않는다', () => {
  const session = createTutorDrafts();
  const one = { conversationId: 'first' };
  const two = { conversationId: 'second' };
  session.save('home', null, '자유 질문');
  session.save('lesson', null, '수업 질문');
  session.save('home', one, '첫 대화 초안');
  session.save('home', two, '두 번째 대화 초안');
  assert.equal(session.resume('home'), two);
  assert.equal(session.resume('lesson'), null);
  assert.equal(session.read('lesson', null), '수업 질문');
  assert.equal(session.read('home', null), '자유 질문');
  assert.equal(session.read('home', one), '첫 대화 초안');
  session.select('home', one);
  assert.equal(session.resume('home'), one);
  assert.equal(session.read('home', two), '두 번째 대화 초안');
  session.save('home', one, '');
  assert.equal(session.resume('home'), null);
  assert.equal(session.read('home', one), undefined);
  const nextSession = createTutorDrafts();
  assert.equal(nextSession.read('home', null), undefined);
  assert.equal(nextSession.read('home', two), undefined);
  assert.equal(nextSession.resume('home'), null);
});

test('첫 전송 실패 후 같은 대화와 요청 ID로 돌아오고 성공한 질문만 비운다', () => {
  const drafts = createTutorDrafts();
  const room = { conversationId: 'first' };
  const input = '  기회비용은?\n';
  const question = input.trim();
  drafts.save('home', null, input);
  drafts.bind('home', room, input);
  const id = drafts.requests.begin('first', question);
  assert.equal(drafts.read('home', null), undefined);
  assert.equal(drafts.read('home', drafts.resume('home')), input);
  assert.equal(drafts.requests.begin('first', question), id);
  drafts.sent('home', room, question);
  assert.equal(drafts.resume('home'), null);
  assert.equal(drafts.read('home', room), undefined);
  assert.equal(drafts.requests.question('first'), '');
  drafts.save('home', room, '새 질문');
  drafts.sent('home', room, question);
  assert.equal(drafts.read('home', room), '새 질문');
});

test('웹은 일반 Enter만 전송하며 줄바꿈·한글 확정·자동 반복은 전송하지 않는다', () => {
  assert.equal(isTutorSubmitKey({ key: 'Enter' }), true);
  assert.equal(isTutorSubmitKey({ key: 'Enter', shiftKey: true }), false);
  assert.equal(isTutorSubmitKey({ key: 'Enter', isComposing: true }), false);
  assert.equal(isTutorSubmitKey({ key: 'Enter', keyCode: 229 }), false);
  assert.equal(isTutorSubmitKey({ key: 'Enter', repeat: true }), false);
  assert.equal(isTutorSubmitKey({ key: 'a' }), false);
});

test('실패한 대화를 다시 선택하면 질문과 전송 ID가 유지되고 다른 방에는 공유하지 않는다', () => {
  const requests = createTutorRequests();
  const first = requests.begin('first', '기회비용은?');
  assert.equal(requests.question('second'), '');
  const other = requests.begin('second', '기회비용은?');
  assert.notEqual(first, other);
  assert.equal(requests.question('first'), '기회비용은?');
  assert.equal(requests.begin('first', '기회비용은?'), first);
  requests.finish('first');
  assert.equal(requests.question('first'), '');
  assert.notEqual(requests.begin('first', '기회비용은?'), first);
  assert.equal(requests.begin('second', '기회비용은?'), other);
});

test('내용을 바꾸거나 새 세션으로 바뀌면 이전 재시도 ID를 사용하지 않는다', () => {
  const requests = createTutorRequests();
  const id = requests.begin('first', '이전 질문');
  assert.notEqual(requests.begin('first', '수정 질문'), id);
  const fresh = createTutorRequests();
  assert.equal(fresh.question('first'), '');
  assert.notEqual(fresh.begin('first', '이전 질문'), id);
});

function turn(id) {
  return answerDecoder({
    userMessage: { messageId: 'q' + id, role: 'USER', content: '질문', status: 'COMPLETED' },
    assistantMessage: { messageId: 'a' + id, role: 'ASSISTANT', content: '답변', status: 'COMPLETED' },
  });
}

test('이전 응답은 같은 대화·같은 페이지의 재조회 및 일시적인 장애에서만 보인다', () => {
  const previous = receivedTutorPage('first', 1, null, turn(1));
  const loading = { status: 'loading', data: null };
  assert.equal(visibleTutorPage(loading, previous, 'first', 1), previous.data);
  assert.equal(visibleTutorPage(loading, previous, 'second', 1), null);
  assert.equal(visibleTutorPage(loading, previous, 'first', 2), null);
  assert.equal(visibleTutorPage({ status: 'idle', data: null }, previous, 'first', 1), null);
  for (const httpStatus of [0, 401, 403, 404, 503]) {
    const error = { status: 'error', data: null, httpStatus };
    assert.equal(visibleTutorPage(error, previous, 'first', 1), [0, 503].includes(httpStatus) ? previous.data : null);
  }
  const fresh = { total: 0, items: [] };
  assert.equal(visibleTutorPage({ status: 'success', data: fresh }, previous, 'first', 1), fresh);
});

test('같은 질문을 다시 보내도 메시지 ID가 다르면 기존 대화와 새 답변을 함께 표시한다', () => {
  const previous = receivedTutorPage('first', 1, null, turn(1));
  const next = receivedTutorPage('first', 1, previous.data, turn(2));
  assert.deepEqual(next.data.items.map(item => item.messageId), ['q1', 'a1', 'q2', 'a2']);
  assert.equal(next.data.total, 4);
  assert.equal(previous.data.items.length, 2);
});

test('응답 유실 후 중복 처리된 요청은 기존 대기 말풍선을 교체하고 한 번만 센다', () => {
  const result = turn(1);
  const previous = { total: 2, items: [result.userMessage, { ...result.assistantMessage, content: '', status: 'PENDING' }] };
  const next = receivedTutorPage('first', 1, previous, { ...result, duplicate: true });
  assert.equal(next.data.total, 2);
  assert.deepEqual(next.data.items, [result.userMessage, result.assistantMessage]);
});

test('다음 페이지로 넘어갈 때 이전 페이지의 말풍선을 섞지 않는다', () => {
  const previous = { total: PAGE_SIZE, items: Array.from({ length: PAGE_SIZE / 2 }, (_, i) => {
    const pair = turn(i);
    return [pair.userMessage, pair.assistantMessage];
  }).flat() };
  const next = receivedTutorPage('first', 1, previous, turn(20));
  assert.equal(next.page, 2);
  assert.equal(next.data.total, PAGE_SIZE + 2);
  assert.deepEqual(next.data.items.map(item => item.messageId), ['q20', 'a20']);
});
