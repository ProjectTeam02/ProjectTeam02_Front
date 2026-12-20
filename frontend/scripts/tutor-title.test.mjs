/** 기존 대화, 긴 한글·이모지, 제목 변경 요청과 저장 실패를 실제 계정 없이 확인합니다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { backendRequest, conversationDecoder } from '../src/services/backend.ts';
import { conversationTitle, titleUpdate, validateTitle } from '../src/screens/tutor/conversationTitle.ts';
import { createTutorDrafts } from '../src/screens/tutor/tutorMessages.ts';

const id = 'a0659438-7873-48f3-9c90-1177d8b545fd';
const room = conversationDecoder({ conversationId: id });

test('목록에서 제목을 바꿔도 대화별 초안과 재시도 키는 유지된다', () => {
  const drafts = createTutorDrafts();
  const other = { ...room, conversationId: 'other', title: '다른 방' };
  drafts.save('free', room, '작성 중');
  drafts.save('lesson', other, '수업 질문');
  const key = drafts.requests.begin(id, '작성 중');
  drafts.rename({ ...room, title: '복습' });
  assert.equal(drafts.resume('free').title, '복습');
  assert.equal(drafts.read('free', room), '작성 중');
  assert.equal(drafts.requests.get(id).id, key);
  assert.equal(drafts.resume('lesson'), other);
});

test('첫 질문이 한 줄 기본 제목이 되고 직접 정한 제목이 있으면 그 이름을 유지한다', () => {
  assert.equal(conversationTitle(room), '새 대화');
  assert.equal(conversationTitle(room, '  화폐의\n세  기능 '), '화폐의 세 기능');
  assert.equal(conversationTitle({ ...room, title: '직접 쓴 제목' }, '다른 질문'), '직접 쓴 제목');
  assert.equal(conversationTitle(room, '📚'.repeat(101)), '📚'.repeat(99) + '…');
});

test('대화 제목은 앞뒤 공백을 제외하고 한 줄 1~100자로 제한한다', () => {
  assert.deepEqual(validateTitle('  내 복습  '), { title: '내 복습', length: 4, error: '' });
  assert.equal(validateTitle('📚'.repeat(100)).error, '');
  for (const input of [' ', '첫 줄\n둘째 줄', '탭\t문자', '가'.repeat(101), '\uD800']) {
    assert.ok(validateTitle(input).error);
  }
});

test('선택한 대화에만 제목을 PATCH하고 저장에 실패하면 성공으로 처리하지 않는다', async t => {
  const prev = process.env.EXPO_PUBLIC_API_URL;
  t.after(() => {
    if (prev === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = prev;
  });
  process.env.EXPO_PUBLIC_API_URL = 'http://localhost:3000';
  const title = '화폐의 기능';
  const mock = t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(url, 'http://localhost:3000/api/v1/tutor/conversations/' + id);
    assert.equal(opts.method, 'PATCH');
    assert.deepEqual(JSON.parse(opts.body), { title });
    return Response.json({ success: true, data: { conversationId: id, title } });
  });
  const { path, decode, method, body } = titleUpdate(id, title);
  const save = () => backendRequest('test', path, decode, { method, body });
  assert.deepEqual(await save(), { ...room, title });
  assert.throws(() => decode({ conversationId: 'other', title }), /변경된 제목/);
  assert.throws(() => decode({ conversationId: id, title: null }), /변경된 제목/);
  mock.mock.mockImplementation(async () => Response.json({ success: false, code: 'NOT_FOUND' }, { status: 404 }));
  await assert.rejects(save(), err => err.status === 404);
});
