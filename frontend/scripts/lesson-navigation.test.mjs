/** 실제 학습·전투 화면의 이동 콜백을 검증합니다. 네트워크와 기기 내비게이션은 호출하지 않습니다. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as learning from '../src/services/learningApi.ts';

const compile = name => ts.transpileModule(readFileSync(new URL(`../src/screens/learning/${name}.tsx`, import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const lessonCode = compile('MicroLearningScreen');
const quizCode = compile('QuizBattleScreen');
const resultCode = compile('ResultScreen');
const stageId = '077a590d-275b-462b-a4ee-ed8f69b2bf98';
const topicId = '536dc811-d673-4930-8ec9-ba37abd2a7cb';
const attemptId = '3fd84261-1849-4ed3-848d-d1be19a19fac';
const questionId = '3ac8dcc6-de5d-4cb2-950d-a4d78039ef81';

async function screen(t, { progressStatus = 'IN_PROGRESS', quiz = false, boss = false, result, hasNextRegion = false } = {}) {
  const concept = { conceptId: stageId, title: '학습 개념', cards: [1, 2, 3].map(pageNo => ({ pageNo, body: '본문' })) };
  const stage = { stageId, topicId, stageType: boss ? 'BOSS' : 'NORMAL', isUnlocked: true, title: '수업', progressStatus, concepts: [concept] };
  const attemptPath = boss ? learning.LEARNING_PATHS.bossAttempt(attemptId) : learning.LEARNING_PATHS.attempt(attemptId);
  const data = {
    [learning.LEARNING_PATHS.stage(stageId)]: stage,
    [learning.LEARNING_PATHS.active]: [{ stageId, position: 2 }],
    [learning.LEARNING_PATHS.topics]: { items: [{ topicId, topicNo: 2, title: '지역' }] },
    [attemptPath]: {
      stageId, attemptId, status: 'IN_PROGRESS', submittedCount: 0,
      currentQuestion: { id: questionId, choices: [{ id: '1f32a440-21ca-4504-8702-d927c361fff5', content: '첫 보기' }] },
    },
  };
  if (hasNextRegion) data[learning.LEARNING_PATHS.topics].items.push({ topicId: questionId, topicNo: 3, title: '다음 지역' });
  if (result) {
    stage.requiredCorrectCount = 4;
    data[boss ? attemptPath : learning.LEARNING_PATHS.result(attemptId)] = {
      stageId, attemptId, maxQuestionCount: 5, submittedCount: 5, correctCount: 3, status: 'FAILED', hp: 12, ...result,
    };
    data[learning.LEARNING_PATHS.resultRewards] = [
      { type: 'COIN', stageId, coins: 20 }, { type: 'EXP', stageId: 'another', totalExp: 15, economyExp: 10 },
    ];
  }
  const router = { back: t.mock.fn(), replace: t.mock.fn(), dismissTo: t.mock.fn(), push: t.mock.fn(), canGoBack: () => true };
  const run = t.mock.fn(async () => ({}));
  const action = { run, busy: false };
  // 실제 조회 훅과 마찬가지로 재조회 시작부터 응답 성공 전까지는 기존 데이터를 숨깁니다.
  const trackedPath = quiz ? attemptPath : learning.LEARNING_PATHS.active;
  const tracked = { status: 'success', data: data[trackedPath], reload: () => setQuery('loading') };
  function setQuery(status, next = data[trackedPath]) {
    tracked.status = status;
    tracked.data = status === 'success' ? next : null;
  }
  const query = path => path === trackedPath ? tracked : { status: 'success', data: data[path] };
  const state = [], effects = [], nodes = [];
  let cursor = 0, onFocus, submission = 0;
  // 같은 화면을 다시 그릴 때 상태와 ref를 유지하고 렌더가 끝난 뒤 이동 효과를 실행합니다.
  const react = {
    useState(initial) {
      const key = cursor++;
      if (!(key in state)) state[key] = initial;
      return [state[key], value => { state[key] = value; }];
    },
    useRef: initial => state[cursor++] ??= { current: initial },
    useCallback: fn => fn,
    useEffect(fn, deps) {
      const previous = state[cursor];
      state[cursor++] = deps;
      if (!previous || deps.some((value, i) => value !== previous[i])) effects.push(fn);
    },
  };
  const jsx = (type, props) => {
    if (type?.name === 'Lesson') return type(props);
    nodes.push(props);
    return null;
  };
  const modules = {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { StyleSheet: { create: styles => styles } },
    'expo-router': { router, useLocalSearchParams: () => ({ stageId, attemptId: quiz || result ? attemptId : undefined, kind: boss ? 'boss' : 'normal' }), useFocusEffect: fn => { onFocus = fn; } },
    'expo-crypto': { randomUUID: () => `submission-${++submission}` },
    '../../constants/theme': { COLORS: {}, TYPOGRAPHY: {}, LAYOUT: {} },
    '../../context/AuthContext': { useAuth: () => ({ session: { accessToken: 'fixture' } }) },
    '../../hooks/useBackend': { useBackend: query, useBackendAction: () => action },
    '../../hooks/useLearningQuery': { useLearningQuery: query },
    '../../hooks/useReducedMotion': { useReducedMotion: () => true },
    '../../context/BackendProfileContext': { useBackendProfile: () => ({ data: null, reload() {} }) },
    '../../components/game/BattleArt': { battleHero: () => ({ hero: '내 영웅' }) },
    '../../constants/stageImages': { getStageTheme: topicNo => ({ artwork: '배경' + topicNo }) },
    '../../services/learningHistoryPath': { learningHistoryDetailPath: () => '/mock/history' },
    '../../services/learningApi': learning,
    '../../services/backend': { backendRequest: async () => concept },
    './lessonSummary': { getLessonSummary: () => null },
  };
  const timers = [];
  const context = { exports: {}, AbortController, require: id => modules[id] ?? {},
    setTimeout: (callback, delay) => timers.push({ callback, delay }), clearTimeout: () => {} };
  vm.runInNewContext(result ? resultCode : quiz ? quizCode : lessonCode, context);
  function render() {
    cursor = nodes.length = 0;
    context.exports.default();
    for (const effect of effects.splice(0)) effect();
    return nodes.find(node => Object.hasOwn(node, 'interceptBack'));
  }
  render();
  await new Promise(resolve => setImmediate(resolve));
  const control = title => nodes.find(node => (node.title === title || node.accessibilityLabel === title) && node.onPress);
  return {
    nodes, render, run, action, router, control, setQuery, tracked, focus: () => onFocus(),
    finishFeedback: () => timers.splice(0).forEach(timer => timer.callback()),
    dialog: () => nodes.find(node => node.onConfirm && node.visible) ?? nodes.find(node => node.onConfirm),
    press: title => control(title).onPress(),
  };
}

test('실패 결과는 일반 단계의 부족한 정답 수와 보스의 잔여 체력을 구분하고 같은 단계로 재도전한다', async t => {
  for (const boss of [false, true]) {
    const page = await screen(t, { boss, result: {} });
    const outcome = page.nodes.find(node => Object.hasOwn(node, 'passed'));
    assert.equal(outcome.boss, boss);
    assert.equal(outcome.passed, false);
    assert.equal(outcome.hero, '내 영웅');
    assert.equal(outcome.backdrop, '배경2');
    assert.ok(page.nodes.some(node => node.children === (boss ? '보스 HP가 12 남았어요' : '한 문제만 더 맞히면 돼요')));
    assert.equal(page.control('다시 도전하기').variant, undefined);
    assert.equal(page.control('개념 다시 학습').variant, 'secondary');
    page.press('다시 도전하기');
    const target = page.router.replace.mock.calls[0].arguments[0];
    assert.equal(target.pathname, '/quiz');
    assert.equal(target.params.mode, 'retry');
    assert.equal(target.params.stageId, stageId);
    assert.equal(page.run.mock.callCount(), 0);
  }
});

test('첫 통과 시 해당 단계의 지급액만 보여주고 해설과 다음 단계로 이동한다', async t => {
  const page = await screen(t, { result: { status: 'PASSED', correctCount: 4, rewardGranted: true, hp: 0 } });
  const { amounts } = page.nodes.find(node => node.amounts);
  assert.equal(amounts.length, 1);
  assert.equal(amounts[0].label, '코인');
  assert.equal(amounts[0].value, 20);
  page.press('해설 보기');
  assert.equal(page.router.push.mock.calls[0].arguments[0].params.recordId, attemptId);
  page.press('다음 단계 보기');
  assert.equal(page.router.dismissTo.mock.calls[0].arguments[0].params.topicId, topicId);
});

test('첫 통과한 보스 뒤에 다른 지역이 있을 때만 다음 지역을 안내한다', async t => {
  const result = { status: 'PASSED', correctCount: 5, rewardGranted: true, hp: 0 };
  const last = await screen(t, { boss: true, result });
  assert.ok(last.control('전체 탐험 지도 보기'));
  const early = await screen(t, { boss: true, result, hasNextRegion: true });
  assert.ok(early.control('다음 지역 보기'));
  const again = await screen(t, { boss: true, result: { ...result, rewardGranted: false }, hasNextRegion: true });
  assert.ok(again.control('전체 탐험 지도 보기'));
});

test('보상이 없는 일반 재학습은 과거 지급액을 다시 표시하지 않는다', async t => {
  const page = await screen(t, { result: { status: 'PASSED', correctCount: 5, rewardGranted: false, hp: 0 } });
  assert.equal(page.nodes.some(node => node.amounts), false);
  assert.ok(page.control('학습으로 돌아가기'));
});

test('탭 이동을 취소하면 저장하지 않고, 저장 실패 후 재시도하면 선택한 탭으로 한 번만 이동한다', async t => {
  const page = await screen(t);
  const cancelled = t.mock.fn(), navigate = t.mock.fn();
  page.render().onTabPress('/home', cancelled);
  page.render();
  assert.equal(page.dialog().visible, true);
  page.dialog().onCancel();
  assert.equal(page.run.mock.callCount(), 0);
  page.render().onTabPress('/review', navigate);
  page.render();
  page.run.mock.mockImplementationOnce(async () => null);
  await page.dialog().onConfirm();
  assert.equal(page.render().interceptBack, true);
  assert.equal(page.dialog().visible, true);
  assert.equal(navigate.mock.callCount(), 0);
  await page.dialog().onConfirm();
  const [path, , method, body] = page.run.mock.calls[1].arguments;
  assert.equal(path, learning.LEARNING_PATHS.progress(stageId));
  assert.equal(method, 'PUT');
  assert.equal(body.contentPosition, 2);
  assert.equal(navigate.mock.callCount(), 0);
  assert.equal(page.render().interceptBack, false);
  page.render();
  assert.equal(navigate.mock.callCount(), 1);
  assert.equal(cancelled.mock.callCount(), 0);
  page.focus();
  assert.equal(page.render().interceptBack, true);
});

test('저장 장애가 계속될 때 사용자가 저장 없이 나가기를 직접 선택할 수 있다', async t => {
  const page = await screen(t);
  const navigate = t.mock.fn();
  page.render().onTabPress('/home', navigate);
  page.render();
  page.run.mock.mockImplementationOnce(async () => null);
  await page.dialog().onConfirm();
  assert.equal(page.render().interceptBack, true);
  assert.equal(navigate.mock.callCount(), 0);
  page.press('저장하지 않고 나가기');
  assert.equal(page.render().interceptBack, false);
  assert.equal(navigate.mock.callCount(), 1);
  assert.equal(page.run.mock.callCount(), 1);
});

test('위치 조회가 실패하면 쪽 이동이나 나가기로 이전 진도를 덮어쓰지 않는다', async t => {
  const page = await screen(t);
  page.setQuery('error');
  page.render();
  page.press('3쪽 보기');
  assert.equal(page.render().interceptBack, true);
  assert.equal(page.control('3쪽 보기').accessibilityState.selected, true);
  const navigate = t.mock.fn();
  page.render().onTabPress('/explore', navigate);
  page.render();
  assert.equal(page.dialog().confirmLabel, '저장하지 않고 나가기');
  page.dialog().onCancel();
  assert.equal(navigate.mock.callCount(), 0);
  page.render().onBack();
  page.render();
  await page.dialog().onConfirm();
  page.render();
  assert.equal(page.router.back.mock.callCount(), 1);
  assert.equal(page.run.mock.callCount(), 0);
});

test('위치를 다시 불러오면 임시로 읽은 쪽 대신 서버의 위치를 복원하고 저장을 재개한다', async t => {
  const page = await screen(t);
  page.setQuery('error');
  page.render();
  page.press('3쪽 보기');
  page.render();
  page.press('읽던 위치 다시 불러오기');
  page.render();
  assert.equal(page.tracked.status, 'loading');
  assert.equal(page.run.mock.callCount(), 0);
  page.setQuery('success');
  page.render();
  assert.equal(page.control('2쪽 보기').accessibilityState.selected, true);
  page.render().onBack();
  page.render();
  await page.dialog().onConfirm();
  assert.equal(page.run.mock.calls[0].arguments[3].contentPosition, 2);
});

test('조회에 성공한 빈 목록은 첫 학습으로 처리하고 다음 쪽을 정상 저장한다', async t => {
  const page = await screen(t, { progressStatus: 'NOT_STARTED' });
  page.setQuery('success', []);
  page.render();
  assert.equal(page.control('1쪽 보기').accessibilityState.selected, true);
  page.press('2쪽 보기');
  assert.equal(page.run.mock.callCount(), 1);
  assert.equal(page.run.mock.calls[0].arguments[3].contentPosition, 2);
});

test('뒤로가기는 핵심 정리부터 닫고 본문에서 승인했을 때만 이전 화면으로 이동한다', async t => {
  const page = await screen(t);
  page.render();
  page.press('핵심 정리 보기');
  const summary = page.render();
  assert.equal(summary.title, '핵심 정리');
  summary.onBack();
  assert.equal(page.render().title, '수업');
  assert.equal(page.dialog().visible, false);
  page.render().onBack();
  page.render();
  assert.equal(page.dialog().visible, true);
  assert.equal(page.router.back.mock.callCount(), 0);
  await page.dialog().onConfirm();
  assert.equal(page.render().interceptBack, false);
  assert.equal(page.router.back.mock.callCount(), 1);
});

test('완료한 단계는 저장 확인을 건너뛰며 전투 시작 시 수업을 이력에 남기지 않는다', async t => {
  const page = await screen(t, { progressStatus: 'PASSED' });
  const navigate = t.mock.fn();
  const reading = page.render();
  assert.equal(reading.interceptBack, false);
  reading.onTabPress('/explore', navigate);
  assert.equal(navigate.mock.callCount(), 1);
  assert.equal(page.run.mock.callCount(), 0);
  page.focus();
  page.render();
  page.press('핵심 정리 보기');
  page.render();
  page.run.mock.mockImplementationOnce(async () => ({ stageId, attemptId: 'attempt' }));
  page.press('전투 시작');
  await new Promise(resolve => setImmediate(resolve));
  const [destination] = page.router.replace.mock.calls[0].arguments;
  assert.equal(destination.pathname, '/quiz');
  assert.equal(destination.params.attemptId, 'attempt');
});

test('선택한 답을 제출하지 않고 전투에서 나가도 포기 요청을 보내지 않는다', async t => {
  const page = await screen(t, { quiz: true });
  page.render();
  page.press('첫 보기');
  page.render().onBack();
  page.render();
  assert.match(page.dialog().message, /제출하지 않은 선택/);
  page.dialog().onCancel();
  assert.equal(page.router.back.mock.callCount(), 0);
  const navigate = t.mock.fn();
  page.render().onTabPress('/review', navigate);
  page.render();
  assert.equal(page.dialog().confirmLabel, '나가기');
  page.dialog().onConfirm();
  assert.equal(page.render().interceptBack, false);
  assert.equal(navigate.mock.callCount(), 1);
  assert.equal(page.run.mock.callCount(), 0);
});

test('답안 전송 중에만 이동을 막고 응답 확인 실패 후에는 설명과 함께 나가기를 허용한다', async t => {
  const page = await screen(t, { quiz: true });
  const request = Promise.withResolvers();
  page.run.mock.mockImplementationOnce(async () => {
    page.action.busy = true;
    try { return await request.promise; }
    finally { page.action.busy = false; }
  });
  page.render();
  page.press('첫 보기');
  page.render();
  page.press('답 제출하기');
  const navigate = t.mock.fn();
  const sending = page.render();
  sending.onBack();
  sending.onTabPress('/home', navigate);
  page.render();
  assert.equal(page.dialog().visible, false);
  assert.equal(navigate.mock.callCount(), 0);
  request.resolve(null);
  await new Promise(resolve => setImmediate(resolve));
  page.render().onBack();
  page.render();
  assert.match(page.dialog().message, /저장 여부를 확인하지 못했어요/);
  page.dialog().onConfirm();
  page.render();
  assert.equal(page.router.back.mock.callCount(), 1);
  assert.equal(page.run.mock.callCount(), 1);
});

// 첫 문제에는 직전 채점 기록이 없어 재조회 중 이탈 판단에 현재 전송 증빙이 꼭 필요합니다.
async function rechecking(t, boss = false) {
  const page = await screen(t, { quiz: true, boss });
  page.run.mock.mockImplementation(async () => null);
  page.render();
  page.press('첫 보기');
  page.render();
  page.press('답 제출하기');
  await new Promise(resolve => setImmediate(resolve));
  page.render();
  page.press('진행 상태 다시 확인');
  assert.equal(page.tracked.status, 'loading');
  return page;
}

for (const boss of [false, true]) {
  test(`${boss ? '보스' : '일반'} 첫 답안 재조회 지연·실패 중에도 이탈을 확인하고 같은 답과 요청 번호로 재시도한다`, async t => {
    const page = await rechecking(t, boss);
    const navigate = t.mock.fn();
    page.render().onBack();
    page.render();
    assert.match(page.dialog().message, /저장 여부를 확인하지 못했어요/);
    page.dialog().onCancel();
    page.setQuery('error');
    page.render().onTabPress('/home', navigate);
    page.render();
    assert.equal(page.dialog().visible, true);
    assert.equal(navigate.mock.callCount(), 0);
    page.dialog().onCancel();
    page.setQuery('success');
    page.render();
    assert.equal(page.control('첫 보기').state, 'selected');
    assert.equal(page.control('첫 보기').disabled, true);
    page.press('같은 답안 다시 전송');
    await new Promise(resolve => setImmediate(resolve));
    const [first, retry] = page.run.mock.calls.map(call => call.arguments);
    assert.equal(first[0], retry[0]);
    assert.deepEqual(first[3], retry[3]);
    if (boss) assert.equal(retry[3].submissionId, 'submission-1');
    else assert.equal(retry[4], learning.submissionKey(attemptId, questionId));
  });
}

test('새 문항이 확인되면 이전 답안을 잠금 해제하고 이후 재조회에 지난 전송 경고를 남기지 않는다', async t => {
  const page = await rechecking(t);
  page.setQuery('success', { attemptId, stageId, status: 'IN_PROGRESS', submittedCount: 1,
    currentQuestion: { id: 'next', choices: [{ id: 'next-choice', content: '새 보기' }] } });
  page.render();
  assert.equal(page.control('같은 답안 다시 전송'), undefined);
  assert.equal(page.control('새 보기').disabled, false);
  assert.equal(page.control('답 제출하기').disabled, true);
  page.setQuery('loading');
  assert.equal(page.render().interceptBack, false);
});

test('재조회 도중 응시 종료를 확인하면 열린 중단 창을 닫고 저장된 결과로 이동할 수 있다', async t => {
  const page = await rechecking(t);
  page.render().onBack();
  page.render();
  assert.equal(page.dialog().visible, true);
  page.setQuery('success', { attemptId, stageId, status: 'PASSED', submittedCount: 1, currentQuestion: null });
  assert.equal(page.render().interceptBack, false);
  assert.equal(page.dialog().visible, false);
  page.press('저장된 결과 보기');
  assert.equal(page.router.replace.mock.calls[0].arguments[0].pathname, '/result');
  assert.equal(page.run.mock.callCount(), 1);
});

test('오답 채점 뒤에는 선택과 정답만 남기고 펼치면 원래 번호대로 모든 보기를 보여 준다', async t => {
  const page = await screen(t, { quiz: true });
  const choices = [
    { id: 'a', content: '첫 보기' }, { id: 'b', content: '둘째 보기' }, { id: 'c', content: '셋째 보기' },
  ];
  page.setQuery('success', { attemptId, stageId, status: 'IN_PROGRESS', submittedCount: 0, currentQuestion: { id: questionId, choices } });
  page.run.mock.mockImplementationOnce(async () => ({
    attemptId, quizId: questionId, status: 'IN_PROGRESS', submittedCount: 1, choiceId: 'a', isCorrect: false,
    choiceFeedbacks: [{ choiceId: 'c', isCorrect: true }, { choiceId: 'a', isCorrect: false }],
  }));
  page.render();
  page.press('첫 보기');
  page.render();
  page.press('답 제출하기');
  await new Promise(resolve => setImmediate(resolve));
  page.render();
  assert.equal(page.control('첫 보기').state, 'wrong');
  assert.equal(page.control('둘째 보기'), undefined);
  assert.equal(page.control('셋째 보기').state, 'correct');
  assert.equal(page.control('셋째 보기').number, 3);
  page.nodes.find(node => node.accessibilityState?.expanded === false).onPress();
  page.render();
  assert.equal(page.control('둘째 보기').disabled, true);
  assert.equal(page.control('둘째 보기').number, 2);
  assert.equal(page.run.mock.callCount(), 1);
});

test('마지막 채점이 확정되면 중단 확인 없이 결과로 이동한다', async t => {
  const page = await screen(t, { quiz: true });
  page.run.mock.mockImplementationOnce(async () => ({ attemptId, quizId: questionId, status: 'PASSED', submittedCount: 1 }));
  page.render();
  page.press('첫 보기');
  page.render();
  page.press('답 제출하기');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.render().interceptBack, false);
  assert.equal(page.control('저장된 결과 보기').disabled, true);
  page.press('저장된 결과 보기');
  assert.equal(page.router.replace.mock.callCount(), 0);
  page.finishFeedback();
  page.render();
  page.press('저장된 결과 보기');
  const [result] = page.router.replace.mock.calls[0].arguments;
  assert.equal(result.pathname, '/result');
  assert.equal(result.params.attemptId, attemptId);
});

test('응시 포기를 명시적으로 확정한 경우에만 서버에 요청하고 기존 지역 단계로 돌아간다', async t => {
  const page = await screen(t, { quiz: true });
  page.render();
  page.press('전투 메뉴');
  page.render();
  assert.equal(page.dialog().title, '전투 메뉴');
  page.dialog().onConfirm();
  page.render();
  assert.equal(page.dialog().title, '응시를 포기할까요?');
  assert.equal(page.dialog().confirmLabel, '응시 포기');
  assert.equal(page.run.mock.callCount(), 0);
  page.dialog().onConfirm();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.run.mock.callCount(), 1);
  assert.equal(page.run.mock.calls[0].arguments[0], learning.LEARNING_PATHS.abandon(attemptId));
  const [steps] = page.router.dismissTo.mock.calls[0].arguments;
  assert.equal(steps.pathname, '/steps');
  assert.equal(steps.params.topicId, topicId);
});
