/** 서버·실계정 없이 기기 로그인과 검수 상태 조회의 인증 갱신 경계를 확인합니다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { backendRequest } from '../src/services/backend.ts';
import { closeSession, currentAccessToken, openSession, restoreSession } from '../src/services/authSession.ts';

const origin = 'https://session.example.test';
const path = '/api/v1/reviews/items/test/reserve/generation';
const login = (n = 1, userId = 'A') => ({ user: { userId, nickname: '회원', email: null }, accessToken: 'a' + n, refreshToken: 'r' + n });
const ok = data => Response.json({ success: true, data });
const fail = (status, code = 'UNAUTHORIZED') => Response.json({ success: false, code }, { status });
const noop = async () => {};
const close = view => closeSession(view, async () => true, noop);
const check = (view, options) => backendRequest(view.accessToken, path, value => value, options);

function fixture(t, respond, saved) {
  const previous = process.env.EXPO_PUBLIC_API_URL;
  process.env.EXPO_PUBLIC_API_URL = origin;
  t.after(() => {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = previous;
  });
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(new URL(url).origin, origin);
    const req = { path: new URL(url).pathname, ...init };
    requests.push(req);
    return respond(req, requests.length);
  });
  const store = {
    value: saved ? JSON.stringify(saved) : null,
    read: async () => store.value,
    write: async value => { store.value = value; },
    remove: async () => { store.value = null; },
    onWriteError: () => assert.fail('저장 실패'),
  };
  return { requests, store };
}

test('모바일은 서버·회원 번호·갱신 토큰만 저장하고, 종료한 화면의 요청 키는 다시 사용하지 않는다', async t => {
  const { store, requests } = fixture(t, () => assert.fail('네트워크 요청'));
  const first = await openSession(login(), store);
  assert.deepEqual(JSON.parse(store.value), { origin, userId: 'A', refreshToken: 'r1' });
  assert.notEqual(first.accessToken, login().accessToken);
  assert.equal(first.refreshToken, undefined);
  await close(first);
  assert.equal(store.value, null);
  const second = await openSession(login(2, 'B'), store);
  await assert.rejects(check(first), { status: 401 });
  assert.equal(requests.length, 0);
  assert.equal(currentAccessToken(second.accessToken), 'a2');
  await close(second);
});

test('콜드 스타트 시 복원 두 번이 같은 갱신을 기다리고 새 토큰을 보관한다', async t => {
  const { store, requests } = fixture(t, () => ok(login(2)), { origin, userId: 'A', refreshToken: 'r1' });
  const [view, other] = await Promise.all([restoreSession(store, noop), restoreSession(store, noop)]);
  assert.equal(view, other);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].path, '/api/v1/auth/refresh');
  assert.equal(requests[0].redirect, 'error');
  assert.deepEqual(JSON.parse(requests[0].body), { refreshToken: 'r1' });
  assert.equal(JSON.parse(store.value).refreshToken, 'r2');
  assert.equal(currentAccessToken(view.accessToken), 'a2');
  await close(view);
});

test('복원 중 서버 장애는 재시도 가능하고, 인증 거부·다른 계정·서버 변경 시에는 저장을 지운다', async t => {
  const original = { origin, userId: 'A', refreshToken: 'r1' };
  const { store, requests } = fixture(t, (_, n) => n === 1 ? fail(503) : n === 2 ? fail(401) : ok(login(2, 'B')), original);
  let discarded = 0;
  const restore = () => restoreSession(store, async () => { discarded++; });
  await assert.rejects(restore());
  assert.deepEqual(JSON.parse(store.value), original);
  assert.equal(discarded, 0);
  assert.equal(await restore(), null);
  assert.equal(store.value, null);
  store.value = JSON.stringify(original);
  assert.equal(await restore(), null);
  assert.equal(store.value, null);
  store.value = JSON.stringify({ ...original, origin: 'https://old.example.test' });
  assert.equal(await restore(), null);
  assert.equal(store.value, null);
  assert.equal(requests.length, 3);
  assert.equal(discarded, 3);
});

test('검수 상태 조회와 저장이 동시에 만료되어도 갱신 한 번으로 같은 화면에서 이어간다', async t => {
  const { requests, store } = fixture(t, async req => {
    if (req.path.endsWith('/refresh')) return ok(login(2));
    return req.headers.Authorization === 'Bearer a1' ? fail(401) : ok('완료');
  });
  const view = await openSession(login(), store);
  const key = view.accessToken;
  const options = { method: 'POST', body: { request: 1 }, idempotencyKey: 'one' };
  assert.deepEqual(await Promise.all([check(view), check(view), check(view, options)]), ['완료', '완료', '완료']);
  assert.equal(requests.filter(r => r.path.endsWith('/refresh')).length, 1);
  const writes = requests.filter(r => r.path === path && r.method === 'POST');
  assert.equal(writes.length, 2);
  assert.equal(writes[0].body, writes[1].body);
  assert.equal(writes[1].headers['Idempotency-Key'], 'one');
  assert.equal(writes[1].headers.Authorization, 'Bearer a2');
  assert.equal(view.accessToken, key);
  assert.equal(JSON.parse(store.value).refreshToken, 'r2');
  assert.equal(await check(view), '완료');
  assert.equal(requests.at(-1).headers.Authorization, 'Bearer a2');
  await closeSession(view, async token => { assert.equal(token, 'a2'); return true; }, noop);
  assert.equal(store.value, null);
});

test('검수 갱신 중 로그아웃하면 최신 토큰으로만 해제하고 기존 화면에서 재요청하지 않는다', async t => {
  const refreshing = Promise.withResolvers();
  const response = Promise.withResolvers();
  const { requests, store } = fixture(t, req => {
    if (!req.path.endsWith('/refresh')) return fail(401);
    refreshing.resolve();
    return response.promise;
  });
  const view = await openSession(login(), store);
  const pending = assert.rejects(check(view), { status: 401 });
  await refreshing.promise;
  const ending = closeSession(view, async token => { assert.equal(token, 'a2'); return true; }, noop);
  response.resolve(ok(login(2)));
  await Promise.all([pending, ending]);
  assert.equal(store.value, null);
  assert.equal(requests.length, 2);
});

test('서버 장애나 권한 거부·불명확한 저장 실패는 자동 재전송하지 않고, 갱신 장애도 재로그인을 유도하지 않는다', async t => {
  const { requests, store } = fixture(t, (_, n) => [fail(503), fail(403), fail(401, 'OTHER'), fail(401), fail(503)][n - 1]);
  const view = await openSession(login(), store);
  await assert.rejects(check(view), { status: 503 });
  await assert.rejects(check(view), { status: 403 });
  await assert.rejects(check(view, { method: 'POST' }), { status: 401 });
  await assert.rejects(check(view), { status: 0, code: 'REFRESH_UNAVAILABLE' });
  assert.equal(requests.length, 5);
  assert.equal(currentAccessToken(view.accessToken), 'a1');
  assert.equal(JSON.parse(store.value).refreshToken, 'r1');
  await close(view);
});

test('갱신도 거부되면 저장본을 지우고 반복 조회와 재전송을 막는다', async t => {
  const { requests, store } = fixture(t, () => fail(401));
  const view = await openSession(login(), store);
  await assert.rejects(check(view), { status: 401 });
  await assert.rejects(check(view), { status: 401 });
  assert.equal(store.value, null);
  assert.equal(requests.length, 2);
  let stopped = false;
  await closeSession(view, async () => assert.fail('만료된 토큰'), async () => { stopped = true; });
  assert.equal(stopped, true);
});

test('화면 이탈은 해당 요청만 취소하고 함께 기다리는 다른 화면의 재시도는 계속한다', async t => {
  const started = Promise.withResolvers();
  const response = Promise.withResolvers();
  const { requests } = fixture(t, req => {
    if (req.path.endsWith('/refresh')) { started.resolve(); return response.promise; }
    return req.headers.Authorization === 'Bearer a1' ? fail(401) : ok('완료');
  });
  const view = await openSession(login(), null);
  const controller = new AbortController();
  const cancelled = assert.rejects(check(view, { signal: controller.signal }));
  const active = check(view);
  await started.promise;
  controller.abort();
  response.resolve(ok(login(2)));
  await cancelled;
  assert.equal(await active, '완료');
  assert.equal(requests.filter(req => req.headers.Authorization === 'Bearer a2').length, 1);
  await close(view);
});

test('로그아웃 중 회전 후 해제가 실패하면 새 토큰으로 다시 시도할 수 있다', async t => {
  const { store } = fixture(t, () => ok(login(2)));
  const view = await openSession(login(), store);
  const first = async token => {
    if (token === 'a1') return false;
    throw new Error('기기 해제 실패');
  };
  await assert.rejects(closeSession(view, first, noop), /기기 해제 실패/);
  assert.equal(JSON.parse(store.value).refreshToken, 'r2');
  assert.equal(currentAccessToken(view.accessToken), 'a2');
  await closeSession(view, async token => { assert.equal(token, 'a2'); return true; }, noop);
  assert.equal(store.value, null);
});

test('기기 저장 실패 시 경고하고 이번 실행에서만 세션을 유지한다', async t => {
  const { store } = fixture(t, () => ok('학습'), { origin, userId: 'A', refreshToken: '이전' });
  let warned = false;
  store.write = async () => { throw new Error('저장 실패'); };
  store.onWriteError = () => { warned = true; };
  const view = await openSession(login(), store);
  assert.equal(warned, true);
  assert.equal(store.value, null);
  assert.equal(await check(view), '학습');
  await close(view);
});
