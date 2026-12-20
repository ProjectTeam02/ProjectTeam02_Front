/** 실제 복습 화면의 이동 콜백을 실행합니다. 네트워크·기기·화면 애니메이션은 사용하지 않습니다. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as learning from '../src/services/learningApi.ts';
import * as review from '../src/services/reviewApi.ts';
import * as notebook from '../src/screens/learning/reviewNotebook.ts';
import * as series from '../src/screens/learning/reserveSession.ts';

const id = n => '12345678-1234-4234-8234-' + String(n).padStart(12, '0');
const items = Array.from({ length: 11 }, (_, i) => ({
  reviewItemId: id(i), originalQuestionId: id(20 + i), questionId: id(40 + i),
  bookmarked: true, wrongCount: 1, title: '문제 ' + i, conceptId: id(60),
}));
const attemptId = id(80);
const compile = name => ts.transpileModule(readFileSync(new URL(`../src/screens/learning/${name}.tsx`, import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const rootCode = compile('ReviewScreen');
const missionCode = compile('ReviewMissionScreen');

async function render(params, attempt) {
  let index = 0, target;
  const state = [], nodes = [];
  const jsx = (type, props) => { nodes.push(props); return { type, props }; };
  const useState = initial => {
    const key = index++;
    if (!(key in state)) state[key] = typeof initial === 'function' ? initial() : initial;
    return [state[key], value => { state[key] = typeof value === 'function' ? value(state[key]) : value; }];
  };
  const router = { replace: route => { target = route; } };
  const imports = {
    react: {
      useState, useRef: value => useState({ current: value })[0], useMemo: fn => fn(), useCallback: fn => fn,
      useEffect: fn => { if (!attempt) fn(); }, useLayoutEffect() {},
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { StyleSheet: { create: styles => styles }, Animated: { Value: class { interpolate() {} } } },
    'expo-router': { router, useLocalSearchParams: () => params, useFocusEffect() {} },
    '../../constants/theme': { COLORS: {}, TYPOGRAPHY: {}, LAYOUT: {} },
    '../../context/AuthContext': { useAuth: () => ({ session: { user: { userId: id(90) }, accessToken: 'test' } }) },
    '../../hooks/useBackend': {
      useBackend: path => ({ data: path === review.REVIEW.attempt(attemptId) ? attempt : null }),
      useBackendAction: () => ({ run: async () => ({ attemptId }) }),
    },
    '../../hooks/useReducedMotion': { useReducedMotion: () => true },
    '../../services/learningApi': learning, '../../services/statisticsApi': { STATISTICS_PATHS: {} },
    '../../services/reviewApi': { ...review, loadNotebookItems: async () => items },
    './useReserveProgress': () => ({ reserve: {}, focused: { current: true } }),
    './reviewNotebook': notebook, './reserveSession': series,
  };
  const load = code => {
    const context = { exports: {}, require: name => imports[name] ?? {}, AbortController };
    vm.runInNewContext(code, context);
    return context.exports;
  };
  imports['./ReviewMissionScreen'] = load(missionCode);
  const Root = load(rootCode).default;
  function draw() {
    index = nodes.length = 0;
    let element = Root();
    while (typeof element.type === 'function') element = element.type(element.props);
    return element.props;
  }
  draw();
  await Promise.resolve();
  return { draw, nodes, target: () => target };
}

test('상세에서 시작한 원래 문제·유사 문항·추천 복습의 뒤로가기는 시작한 탭과 행을 복원한다', async () => {
  for (const [tab, reviewType] of [['original', 'SINGLE'], ['reserve', 'RESERVE'], ['recommended', 'AUTO']]) {
    const list = await render({ filter: 'BOOKMARK', page: '2' });
    list.draw();
    list.nodes.find(node => node.title === '문제 10').onPress();
    const detail = list.draw();
    if (tab === 'recommended') {
      detail.onStartRecommended();
      await new Promise(resolve => setImmediate(resolve));
    } else detail.onStarted(attemptId, tab);
    const params = list.target().params;
    assert.equal(params.reserveFor, tab === 'recommended' ? undefined : items[10].originalQuestionId);
    for (const status of ['IN_PROGRESS', 'COMPLETED']) {
      const mission = await render(params, { attemptId, reviewType, status, answers: [], submitted: 0, correct: 0 });
      const screen = mission.draw();
      assert.equal(screen.interceptBack, true);
      screen.onBack();
      const restored = mission.target().params;
      assert.equal(restored.attemptId, undefined);
      assert.equal(restored.reserveFor, undefined);
      const back = await render(restored);
      const item = back.draw();
      assert.equal(item.item, items[10]);
      assert.equal(item.startOnReserve, tab === 'reserve');
      item.onBack();
      assert.deepEqual({ ...back.target().params }, { filter: 'BOOKMARK', page: '2' });
      screen.onTabPress('/review');
      assert.equal(mission.target(), '/review');
    }
  }
});

test('목록에서 시작한 응시는 상세를 만들지 않고 외부 링크의 잘못된 값은 제외한다', () => {
  assert.deepEqual(notebook.notebookPosition({ attemptId, page: '3', filter: 'WRONG' }), { page: '3', filter: 'WRONG' });
  assert.deepEqual(notebook.notebookPosition({ page: '-1', filter: 'x', detailId: 'invalid', detailTab: 'reserve' }),
    { page: '1', filter: 'ALL' });
});

test('개념별 목록에서 푼 뒤에는 같은 필터와 페이지를 거쳐 원래 목록까지 돌아간다', async () => {
  const origin = { filter: 'WRONG', page: '2', conceptId: id(60), previousFilter: 'BOOKMARK', previousPage: '1' };
  const list = await render(origin);
  list.draw();
  list.nodes.find(node => node.title === '문제 10').onPress();
  list.draw().onStarted(attemptId, 'reserve');
  const mission = await render(list.target().params, { attemptId, reviewType: 'RESERVE', status: 'IN_PROGRESS', answers: [] });
  mission.draw().onBack();
  const detail = await render(mission.target().params);
  detail.draw().onBack();
  assert.deepEqual({ ...detail.target().params }, origin);
  const filtered = await render(detail.target().params);
  filtered.draw();
  filtered.nodes.find(node => node.title === '복습 노트').onBack();
  filtered.draw();
  assert.equal(filtered.nodes.some(node => node.selected === 'BOOKMARK'), true);
  assert.equal(filtered.nodes.some(node => node.title === '문제 0'), true);
});
