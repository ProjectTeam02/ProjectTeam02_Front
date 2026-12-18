/** 기존 APK와 호환되는 생성 상태를 읽고, 사용자 동작으로만 새 문항을 요청하는지 확인합니다. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as review from '../src/services/reviewApi.ts';

const id = n => '12345678-1234-4234-8234-' + String(n).padStart(12, '0');
const failed = { requestId: id(1), conceptId: id(2), status: 'FAILED', questionCount: 0,
  failureCode: 'GENERATOR_REPORTED_FAILURE', canRetry: true };
const available = { job: null, retryableJob: failed };
const accepted = { ...failed, requestId: id(3), status: 'ACCEPTED', failureCode: null, canRetry: false };
const code = ts.transpileModule(readFileSync(new URL('../src/screens/learning/ReserveGenerationPanel.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

test('GET의 별도 실패 이력과 POST의 작업을 읽고 허용 값이 없거나 잘못되면 재요청하지 않는다', () => {
  const retry = review.reserveGeneration(available);
  assert.equal(retry.canRetry, true);
  assert.deepEqual(retry, review.reserveGeneration({ job: failed }));
  assert.equal(review.reserveGeneration({ job: null }), null);
  assert.equal(review.reserveGeneration({ job: { ...failed, canRetry: undefined } }).canRetry, false);
  assert.equal(review.reserveGeneration({ job: accepted, retryableJob: failed }).canRetry, false);
  for (const invalid of [{ canRetry: 'true' }, { canRetry: false }, { status: 'READY' }, { questionCount: 1 }]) {
    assert.throws(() => review.reserveGeneration({ job: null, retryableJob: { ...failed, ...invalid } }));
  }
});

// 컴포넌트의 실제 이벤트를 실행하고 훅의 네트워크 경계에서 호출 순서와 키만 기록합니다.
function panel(t) {
  const reload = t.mock.fn();
  const action = { run: t.mock.fn(async () => accepted) };
  let data, serial = 0;
  const ref = { current: null };
  const buttons = new Map();
  const jsx = (_, props) => {
    if (props?.onPress) buttons.set(props.title, props.onPress);
    return null;
  };
  const modules = {
    react: { useRef: () => ref, useCallback: fn => fn, useEffect: fn => fn() },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'expo-router': { useFocusEffect: fn => fn() },
    'expo-crypto': { randomUUID: () => id(++serial + 10) },
    '../../services/reviewApi': review,
    '../../hooks/useBackend': {
      useBackend: (_, decode) => ({ data: decode(data), status: 'success', reload }),
      useBackendAction: () => action,
    },
  };
  const context = { exports: {}, require: name => modules[name] ?? {}, setTimeout: t.mock.fn(), clearTimeout() {} };
  vm.runInNewContext(code, context);
  function render(payload, checkingProgress = false) {
    buttons.clear();
    data = payload;
    context.exports.default({ originalId: id(4), onReady() {}, checkingProgress });
    return [...buttons.keys()];
  }
  return { render, action, reload, press: async title => { buttons.get(title)(); await Promise.resolve(); } };
}

test('소진 확인 뒤 허용된 실패에만 새 버튼을 보여 주고 재시도 불가 상태는 조회만 한다', async t => {
  const { render, action, reload, press } = panel(t);
  assert.deepEqual(render(available, true), []);
  assert.deepEqual(render(available), ['새 문제 다시 요청']);
  assert.deepEqual(render({ job: null }), ['새 문제 요청']);
  assert.deepEqual(render({ job: accepted }), []);
  for (const failureCode of ['GENERATOR_OUTCOME_UNKNOWN', 'REVIEW_REJECTED']) {
    assert.deepEqual(render({ job: { ...failed, failureCode, canRetry: false } }), ['요청 상태 다시 확인']);
    await press('요청 상태 다시 확인');
  }
  assert.equal(reload.mock.callCount(), 2);
  assert.equal(action.run.mock.callCount(), 0);
});

test('응답이 끊기면 같은 요청 키를 유지하고 새 실패 작업을 확인하면 다른 키로 다시 요청한다', async t => {
  const { render, action, press } = panel(t);
  action.run.mock.mockImplementation(async () => null);
  for (const requestId of [id(1), id(1), id(3)]) {
    render({ job: null, retryableJob: { ...failed, requestId } });
    await press('새 문제 다시 요청');
  }
  const calls = action.run.mock.calls.map(call => call.arguments);
  assert.equal(calls.length, 3);
  const [path, decode, method, body, key] = calls[0];
  assert.equal(path, review.REVIEW.reserveGeneration(id(4)));
  assert.equal(decode, review.reserveGeneration);
  assert.equal(method, 'POST');
  assert.equal(body, undefined);
  assert.ok(key);
  assert.equal(calls[1][4], key);
  assert.notEqual(calls[2][4], key);
});
