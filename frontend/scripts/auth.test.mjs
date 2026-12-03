/** 실제 loopback 리다이렉트로 인증 본문·토큰이 다음 주소에 재전송되지 않는지 검사합니다. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { endSessionWithRefresh, login, logout } from '../src/services/auth.ts';

// 실계정·외부 네트워크 없이 307·308이 유도하는 두 번째 요청을 관찰합니다.
async function redirectServer(t, status) {
  const requests = [];
  const server = createServer((request, response) => {
    requests.push(request.url);
    request.resume();
    if (request.url === '/redirect-target') {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ success: true }));
    } else {
      response.writeHead(status, { Location: '/redirect-target' });
      response.end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const previousOrigin = process.env.EXPO_PUBLIC_API_URL;
  process.env.EXPO_PUBLIC_API_URL = `http://127.0.0.1:${server.address().port}`;
  t.after(() => {
    if (previousOrigin === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = previousOrigin;
  });
  return requests;
}

for (const status of [307, 308]) {
  test(`로그인 ${status} 응답은 비밀번호를 다음 주소로 재전송하지 않는다`, async t => {
    const requests = await redirectServer(t, status);
    await assert.rejects(login('contract@example.test', 'contract-only-password'), /서버 연결/);
    assert.deepEqual(requests, ['/api/v1/auth/login']);
  });

  test(`로그아웃 ${status} 응답은 인증 요청을 다음 주소로 재전송하지 않는다`, async t => {
    const requests = await redirectServer(t, status);
    await assert.rejects(logout('contract-only-token'), /서버 연결/);
    assert.deepEqual(requests, ['/api/v1/auth/logout']);
  });
}

// 실제 계정의 토큰을 사용하지 않고 만료, 회전, 실패 뒤 재시도의 요청 순서를 검증합니다.
test('로그아웃은 유효한 토큰을 한 번 사용하고, 만료된 접근 토큰만 회전시킨다', async t => {
  const oldOrigin = process.env.EXPO_PUBLIC_API_URL;
  process.env.EXPO_PUBLIC_API_URL = 'https://example.test';
  t.after(() => { if (oldOrigin === undefined) delete process.env.EXPO_PUBLIC_API_URL; else process.env.EXPO_PUBLIC_API_URL = oldOrigin; });
  const user = { userId: 'test-user', nickname: '테스트', email: null };
  const session = { user, accessToken: 'first-access', refreshToken: 'first-refresh' };
  const rotated = { user, accessToken: 'second-access', refreshToken: 'second-refresh' };
  let replies = [];
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ path: new URL(url).pathname, options });
    const [status, data] = replies.shift();
    return Response.json({ success: status === 200, data }, { status });
  });
  const rotations = [];
  const execute = () => endSessionWithRefresh(session, logout, value => rotations.push(value));
  replies = [[200, { loggedOut: true }]];
  assert.equal(await execute(), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.credentials, 'omit');

  calls.length = 0;
  replies = [[401], [200, rotated], [200, { loggedOut: true }]];
  assert.equal(await execute(), true);
  assert.deepEqual(rotations, [rotated]);
  assert.deepEqual(calls.map(call => call.path), ['/api/v1/auth/logout', '/api/v1/auth/refresh', '/api/v1/auth/logout']);
  assert.deepEqual(JSON.parse(calls[1].options.body), { refreshToken: session.refreshToken });
  assert.equal(calls[2].options.headers.Authorization, 'Bearer second-access');

  replies = [[401], [401]];
  assert.equal(await execute(), false);
  replies = [[401], [200, rotated], [503]];
  await assert.rejects(execute(), /로그아웃/);
  assert.equal(rotations.length, 2);
  replies = [[200, { loggedOut: true }]];
  assert.equal(await endSessionWithRefresh(rotations[1], logout, () => assert.fail('불필요한 회전')), true);
  // 계정 전환에서는 다른 기기를 로그아웃시키지 않고 회전된 토큰으로 기존 설치만 해제합니다.
  const detached = [];
  replies = [[200, rotated]];
  const detach = async token => { detached.push(token); return token === rotated.accessToken; };
  const beforeSwitch = calls.length;
  assert.equal(await endSessionWithRefresh(session, detach, value => rotations.push(value)), true);
  assert.deepEqual(detached, [session.accessToken, rotated.accessToken]);
  assert.deepEqual(calls.slice(beforeSwitch).map(call => call.path), ['/api/v1/auth/refresh']);
});
