/** 비로그인 경로 분류와 재설정 링크가 바뀔 때의 폼 수명을 검사합니다. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as authValidation from '../src/screens/auth/authValidation.ts';

const appDirectory = new URL('../src/app/', import.meta.url);
const require = createRequire(import.meta.url);

test('명시한 공개 화면 이외의 모든 주소는 인증된 스택에 등록한다', () => {
  const publicScreens = ['index', 'login', 'signup', 'reset-password', 'jobs', 'auth/callback'];
  const routes = readdirSync(appDirectory, { recursive: true })
    .map(name => name.replaceAll('\\', '/'))
    .filter(name => name.endsWith('.tsx') && !name.startsWith('_') && !name.startsWith('+'))
    .map(name => name.slice(0, -4));
  const layout = readFileSync(new URL('_layout.tsx', appDirectory), 'utf8');
  const protectedRoutes = layout.match(/<Stack\.Protected guard=\{!!session\}>([\s\S]*?)<\/Stack\.Protected>/)?.[1];
  assert.ok(protectedRoutes);
  for (const route of routes) {
    assert.equal(protectedRoutes.includes(`'${route}'`), !publicScreens.includes(route), route);
  }
});

test('로그인 이후에는 시작·로그인·가입·인증 콜백 경로가 남지 않고 홈이 첫 화면이다', () => {
  const layout = readFileSync(new URL('_layout.tsx', appDirectory), 'utf8');
  const guests = layout.match(/<Stack\.Protected guard=\{!session\}>([\s\S]*?)<\/Stack\.Protected>/)?.[1];
  assert.ok(guests);
  assert.deepEqual([...guests.matchAll(/<Stack\.Screen name="([^"]+)"/g)].map(match => match[1]),
    ['index', 'login', 'signup', 'auth/callback']);
  assert.match(layout, /<Stack\.Protected guard=\{!!session\}>\s*\{\['home'/);
});

test('재설정 메일 안내는 이메일 입력으로 한 단계 돌아가고 복귀 버튼은 시작한 화면으로 이동한다', async () => {
  const source = readFileSync(new URL('../src/screens/auth/ResetPasswordScreen.tsx', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  for (const [session, from, label, destination] of [
    [null, undefined, '로그인으로 돌아가기', '/login'],
    [null, 'settings', '로그인으로 돌아가기', '/login'],
    [{}, 'settings', '설정으로 돌아가기', '/settings'],
    [{}, undefined, '홈으로 돌아가기', '/home'],
  ]) {
    const actions = [];
    const controls = [];
    const state = [];
    let index = 0;
    const jsx = (type, props) => { controls.push(props); return { type, props }; };
    const modules = {
      react: { useState: value => {
        const key = index++;
        if (!(key in state)) state[key] = value;
        return [state[key], next => { state[key] = next; }];
      } },
      'react/jsx-runtime': { jsx, jsxs: jsx },
      'expo-router': { useLocalSearchParams: () => ({ from }), router: { dismissTo: path => actions.push(path) } },
      '../../constants/theme': { COLORS: {}, TYPOGRAPHY: {} },
      '../../context/AuthContext': { useAuth: () => ({ session }) },
      '../../services/passwordResetApi': { requestPasswordReset: async () => {} },
      './authValidation': authValidation,
    };
    const context = { exports: {}, require: id => modules[id] ?? {} };
    vm.runInNewContext(outputText, context);
    const form = context.exports.default();
    // JSX 뷰는 실제 컴포넌트 대신 속성만 수집해 폼 버튼과 헤더를 함께 실행합니다.
    function render() {
      index = controls.length = 0;
      return form.type(form.props).props;
    }
    render();
    controls.find(item => item.label === '이메일').onChangeText('test@example.org');
    render();
    controls.find(item => item.title === '재설정 안내 받기').onPress();
    await new Promise(resolve => setImmediate(resolve));
    const sent = render();
    assert.equal(sent.interceptBack, true);
    const exit = controls.find(item => item.title === label);
    sent.onBack();
    assert.deepEqual(actions, []);
    const email = render();
    assert.equal(email.interceptBack, false);
    assert.equal(controls.find(item => item.label === '이메일').value, 'test@example.org');
    email.onBack();
    controls.find(item => item.title === label).onPress();
    exit.onPress();
    assert.deepEqual(actions, [destination, destination, destination]);
  }
});

test('재설정 링크의 토큰이 바뀌면 입력·요청 상태를 보유한 React 폼도 교체한다', () => {
  const source = readFileSync(new URL('../src/screens/auth/ResetPasswordScreen.tsx', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  let params = {};
  const context = { exports: {}, require: id => {
    if (id === 'expo-router') return { useLocalSearchParams: () => params };
    if (id === 'react' || id === 'react/jsx-runtime') return require(id);
    return {};
  } };
  vm.runInNewContext(outputText, context);
  const render = context.exports.default;
  const email = render();
  params = { token: 'first-link' };
  const first = render();
  params = { resetToken: 'second-link' };
  const second = render();
  assert.equal(first.type, second.type);
  assert.notEqual(email.key, first.key);
  assert.notEqual(first.key, second.key);
  assert.deepEqual([email.props.token, first.props.token, second.props.token], ['', 'first-link', 'second-link']);
  assert.equal(render().key, second.key);
  params = {};
  assert.equal(render().key, email.key);
});
