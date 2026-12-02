/** 앱의 공통 전송 함수에서 튜터와 문제 생성 도구에 서로 맞는 설정을 적용하는지 확인합니다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { backendRequest, conversationsDecoder, answerDecoder } from '../src/services/backend.ts';

test.beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = 'https://lerenapp.com';
  process.env.EXPO_PUBLIC_AI_REQUESTS_ENABLED = 'false';
});

test('생성 도구를 끈 환경에서도 사용자가 전송한 튜터 질문은 한 번 전송된다', async t => {
  const message = { messageId: 'message', role: 'USER', status: 'COMPLETED', content: '기회비용이란?', sources: [] };
  const sent = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://lerenapp.com/api/v1/tutor/messages');
    assert.equal(options.method, 'POST');
    assert.equal(JSON.parse(options.body).question, message.content);
    return Response.json({ success: true, data: { userMessage: message,
      assistantMessage: { ...message, messageId: 'reply', role: 'ASSISTANT', content: '포기한 대안 중 가장 큰 가치예요.' } } });
  });
  const result = await backendRequest('synthetic-token', '/api/v1/tutor/messages', answerDecoder, {
    method: 'POST', body: { question: message.content },
  });
  assert.equal(sent.mock.callCount(), 1);
  assert.equal(result.assistantMessage.role, 'ASSISTANT');
});

test('문제 생성 요청은 기존 차단 설정을 지킨다', async t => {
  const sent = t.mock.method(globalThis, 'fetch', () => { throw new Error('호출되면 안 됩니다.'); });
  await assert.rejects(backendRequest('synthetic-token', '/api/v1/questions/generate', answerDecoder, {
    method: 'POST', body: { question: '전송하지 않는 질문' },
  }));
  assert.equal(sent.mock.callCount(), 0);
});

test('일반 대화 목록은 실제 설정한 EC2 주소로 요청한다', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://lerenapp.com/api/v1/tutor/conversations');
    assert.equal(options.method, 'GET');
    return Response.json({ success: true, data: { total: 0, items: [] } });
  });
  const response = await backendRequest('synthetic-token', '/api/v1/tutor/conversations', conversationsDecoder);
  assert.equal(response.total, 0);
});
