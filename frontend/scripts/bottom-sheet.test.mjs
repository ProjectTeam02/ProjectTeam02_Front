/** 공통 시트의 손잡이에 실제 터치 콜백을 전달합니다. 타이머와 네이티브 요소는 대역입니다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const code = ts.transpileModule(readFileSync(new URL('../src/components/ui/BottomSheet.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

function sheet(t, reduced = false, preview) {
  let index = 0, handle;
  const rendered = [];
  const store = [];
  const onClose = t.mock.fn();
  const jsx = (type, props) => {
    if (typeof type === 'function') return type(props);
    if (props.onResponderGrant) handle = props;
    rendered.push(props);
    return props;
  };
  class Value {
    interpolate() {}
    setValue(value) { this.stopAnimation(); this.y = value; }
    stopAnimation() { this.end?.({ finished: false }); this.end = undefined; }
  }
  let offset;
  const modules = {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: {
      useRef: initial => (store[index++] ??= { current: initial }),
      useState: initial => {
        const i = index++;
        return [store[i] ??= typeof initial === 'function' ? initial() : initial, value => { store[i] = value; }];
      },
      useLayoutEffect: run => run(), useEffect: () => {},
    },
    'react-native': {
      Animated: { Value, add: drag => { offset = drag; }, timing: value => ({ start: end => { value.end = end; } }) },
      Easing: { out: () => {} }, Platform: { OS: 'web' }, StyleSheet: { create: styles => styles },
      useWindowDimensions: () => ({ width: 320, height: 560 }),
    },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '../../constants/theme': { COLORS: {}, LAYOUT: {}, TYPOGRAPHY: {} },
    '../../hooks/useScreenBack': { useScreenBack() {} },
    '../../hooks/useReducedMotion': { useReducedMotion: () => reduced },
  };
  const context = { exports: {}, require: key => modules[key] ?? {} };
  vm.runInNewContext(code, context);
  function render(busy) {
    index = 0;
    rendered.length = 0;
    context.exports.default({ visible: true, title: '확인', busy, onClose, preview, children: '전문' });
  }
  render(false);
  const event = pageY => ({ nativeEvent: { pageY } });
  const pull = distance => {
    handle.onResponderGrant(event(240));
    handle.onResponderMove(event(240 + distance));
    if (!preview) assert.equal(offset.y, Math.max(0, distance));
    handle.onResponderRelease(event(240 + distance));
  };
  return { render, pull, onClose, rendered, finish: () => offset.end?.({ finished: true }), enabled: () => handle.onStartShouldSetResponder() };
}

test('위로 당기거나 짧게 누르면 닫지 않고, 아래로 내리면 애니메이션이 끝날 때 한 번 닫는다', t => {
  const view = sheet(t);
  for (const distance of [-80, 12, 130]) {
    view.pull(distance);
    assert.equal(view.onClose.mock.callCount(), 0);
    view.finish();
  }
  assert.equal(view.onClose.mock.callCount(), 1);
});

test('처리 중에는 손잡이와 진행 중인 닫기를 차단하고 동작 줄이기에서는 즉시 닫는다', t => {
  const view = sheet(t);
  view.pull(130);
  view.render(true);
  assert.equal(view.enabled(), false);
  view.finish();
  assert.equal(view.onClose.mock.callCount(), 0);
  const accessible = sheet(t, true);
  accessible.pull(130);
  assert.equal(accessible.onClose.mock.callCount(), 1);
});

test('자료 창은 위로 당기면 전문이 나오고 아래로 내리면 미리보기로 돌아온 뒤 닫힌다', t => {
  const view = sheet(t, true, '요약');
  const content = () => view.rendered.find(props => props.keyboardShouldPersistTaps)?.children;
  assert.equal(content(), '요약');
  view.pull(-125);
  view.render(false);
  assert.equal(content(), '전문');
  view.pull(125);
  view.render(false);
  assert.equal(content(), '요약');
  assert.equal(view.onClose.mock.callCount(), 0);
  view.pull(125);
  assert.equal(view.onClose.mock.callCount(), 1);
});

test('끌기 없이 버튼으로 자료를 확대하고 접을 수 있으며 기기 뒤로가기는 창만 닫는다', t => {
  const view = sheet(t, true, '요약');
  view.rendered.find(p => p.title === '전체 화면으로 보기').onPress();
  view.render(false);
  view.rendered.find(p => p.accessibilityLabel === '미리보기로 접기').onPress();
  view.render(false);
  view.rendered.find(p => p.accessibilityLabel === '자료 확대').onPress();
  view.render(false);
  view.rendered.find(p => p.onRequestClose).onRequestClose();
  assert.equal(view.onClose.mock.callCount(), 1);
});
