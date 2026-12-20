/** 실제 테스트 발송 훅에 지연 가능한 서버 대역을 연결해 접수·수신 순서와 중복 탭을 재현합니다. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { BackendError } from '../src/services/backend.ts';

const code = ts.transpileModule(readFileSync(new URL('../src/hooks/usePushTest.ts', import.meta.url), 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;

function mount(t) {
  let index = 0;
  const state = [];
  const request = Promise.withResolvers();
  const lost = t.mock.fn();
  const send = t.mock.fn(() => request.promise);
  let unmount;
  let now = Date.now();
  const modules = {
    react: {
      useState(value) {
        const key = index++;
        state[key] ??= value;
        return [state[key], next => { state[key] = typeof next === 'function' ? next(state[key]) : next; }];
      },
      useRef: value => state[index++] ??= { current: value },
      useEffect: setup => { unmount ??= setup(); },
    },
    'expo-crypto': { randomUUID: () => 'new-test' },
    '../services/backend': { BackendError },
    '../services/notificationApi': {
      requestTestPush: send,
      isRecentPushTest: async (user, id) => user === 'first' && id === 'new-test',
    },
  };
  const context = { require: id => modules[id], exports: {}, Date: { now: () => now } };
  vm.runInNewContext(code, context);
  const render = (ready = true) => {
    index = 0;
    return context.exports.usePushTest('session', 'first', ready, lost);
  };
  return { render, request, send, lost, unmount: () => unmount(), advance: ms => { now += ms; } };
}

test('미등록 시 요청하지 않고 동시에 누르면 한 건만 접수하며 수신을 자동으로 단정하지 않는다', async t => {
  const { render, request, send, advance } = mount(t);
  await render(false).send();
  assert.equal(send.mock.callCount(), 0);
  const before = render();
  const pending = before.send();
  await before.send();
  assert.equal(send.mock.callCount(), 1);
  assert.equal(render().status, 'sending');
  request.resolve();
  await pending;
  assert.equal(render().status, 'waiting');
  assert.equal(await render().confirmTap('old-test'), false);
  render().answer(false);
  assert.equal(render().status, 'missing');
  render().answer(true);
  assert.equal(render().status, 'received');
  await render().send();
  assert.equal(send.mock.callCount(), 1);
  advance(15000);
  await render().send();
  assert.equal(send.mock.callCount(), 2);
});

test('접수 응답보다 실제 알림을 먼저 눌러도 수신 확인을 유지하고 해제된 세션에서는 열지 않는다', async t => {
  const { render, request, unmount } = mount(t);
  const pending = render().send();
  assert.equal(await render().confirmTap('new-test'), true);
  request.resolve();
  await pending;
  assert.equal(render().status, 'received');
  const old = render();
  unmount();
  assert.equal(await old.confirmTap('new-test'), false);
});

test('이전 서버, 과도한 재요청, 발송 실패, 무효 토큰을 구분해 복구한다', async t => {
  for (const [status, code, pattern] of [[404, 'API_NOT_CONNECTED', /지원하지 않아요/],
    [429, 'RATE_LIMITED', /잠시 후/], [503, 'PUSH_SEND_FAILED', /발송 서비스/], [409, 'PUSH_DEVICE_NOT_READY']]) {
    const { render, request, lost } = mount(t);
    const pending = render().send();
    request.reject(new BackendError('내부 오류', status, code));
    await pending;
    assert.equal(lost.mock.callCount(), status === 409 ? 1 : 0);
    if (pattern) assert.match(render().error, pattern);
    assert.equal(render().status, status === 409 ? 'idle' : 'failed');
    if (status === 429) assert.ok(render().retryAt > 0);
  }
});
