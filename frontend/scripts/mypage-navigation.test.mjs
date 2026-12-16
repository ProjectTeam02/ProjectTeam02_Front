/** 모바일 화면의 실제 이벤트 핸들러를 실행합니다. 화면 이동·포커스·인증 요청은 대역으로 교체합니다. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const flush = () => new Promise(resolve => setImmediate(resolve));

function compile(path) {
  const source = readFileSync(new URL(`../src/${path}.tsx`, import.meta.url), 'utf8');
  return ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
}

function screen(name, overrides = {}) {
  const state = [], nodes = [], routes = [];
  let index = 0, focus;
  const useState = initial => {
    const key = index++;
    if (!(key in state)) state[key] = typeof initial === 'function' ? initial() : initial;
    return [state[key], value => { state[key] = typeof value === 'function' ? value(state[key]) : value; }];
  };
  const jsx = (_type, props) => { nodes.push(props); return props; };
  const router = {
    canGoBack: () => true, back: () => routes.push('back'), push: path => routes.push(path),
    replace: path => routes.push('replace:' + path), dismissTo: path => routes.push('dismiss:' + path),
  };
  const profile = { status: 'success', data: { nickname: '처음', characterClass: { name: '검사', classCode: 'WARRIOR' } }, reload() {} };
  const modules = {
    react: { useState, useRef: value => useState({ current: value })[0], useCallback: fn => fn, useEffect: fn => fn() },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { StyleSheet: { create: styles => styles }, useWindowDimensions: () => ({ width: 390 }) },
    'expo-router': { router, useLocalSearchParams: () => ({ from: 'wardrobe' }), useFocusEffect: fn => { focus = fn; } },
    '../../constants/theme': { COLORS: {}, TYPOGRAPHY: {}, LAYOUT: { screenPadding: 24, gap: 12 } },
    '../../constants/heroImage': { heroImage: () => 1 },
    '../../constants/playerAppearance': { getPlayerAppearance: () => ({ hero: 1 }) },
    '../../constants/stageImages': { getStageTheme: () => undefined },
    '../../constants/costumeImages': { getCostumeImage: () => null },
    '../../components/ui/NavigationMotion': { returnToTab: path => routes.push('tab:' + path) },
    '../../context/BackendProfileContext': { useBackendProfile: () => profile },
    '../../context/LearningProgressContext': { useLearningProgress: () => ({ setNickname() {} }) },
    '../../context/AuthContext': { useAuth: () => ({ session: { accessToken: 'fixture' } }) },
    '../../hooks/useBackend': { useBackend: () => ({}), useBackendAction: () => ({ run: async () => ({ nickname: '수정' }) }) },
    ...overrides,
  };
  const context = { exports: {}, require: key => modules[key] ?? {}, AbortController };
  // 프로필의 확인 창 상태와 이동 승인 과정은 앱의 실제 공통 훅으로 검증합니다.
  if (name === 'mypage/ProfileEditScreen') {
    const hook = { ...context, exports: {} };
    vm.runInNewContext(compile('hooks/useFormExit'), hook);
    modules['../../hooks/useFormExit'] = hook.exports;
  }
  vm.runInNewContext(compile('screens/' + name), context);
  function render() {
    index = nodes.length = 0;
    return context.exports.default();
  }
  function find(label) {
    render();
    const props = nodes.find(node => [node.title, node.accessibilityLabel, node.label].includes(label));
    assert.ok(props, label);
    return props;
  }
  function press(label) {
    const props = find(label);
    assert.ok(!props.disabled, label);
    props.onPress();
  }
  function backTo(title) {
    const current = render();
    assert.equal(current.interceptBack, true, current.title);
    current.onBack();
    assert.equal(render().title, title);
    assert.deepEqual(routes, []);
  }
  return { render, find, press, backTo, profile, routes, enter: () => focus(), nodes };
}

test('홈은 달력만 늦으면 수업을 열고, 진도를 갱신하는 동안에는 이전 단계로 진입하지 않는다', () => {
  const progress = { status: 'success', data: [] };
  const stage = { stageId: 'start', stageNo: 1, title: '선택과 기회비용', isUnlocked: true };
  const queries = {
    progress,
    history: { status: 'success', data: { items: [], total: 0 } },
    topics: { status: 'success', data: { items: [{ topicNo: 1, topicId: 'region' }] } },
    region: { status: 'success', data: { topic: { title: '경제 탐험' }, items: [stage] } },
    calendar: { status: 'loading', data: null },
  };
  const home = screen('home/HomeScreen', {
    '../../services/backend': { PATHS: { history: 'history', calendar: 'calendar' } },
    '../../services/learningApi': { LEARNING_PATHS: { active: 'progress', topics: 'topics', stages: id => id } },
    '../../hooks/useLearningQuery': {
      useLearningQuery: path => path ? queries[path.split('?')[0]] : { status: 'idle' },
    },
  });
  Object.assign(home.profile.data, { completedStageCount: 0, coinBalance: 450 });
  home.find(stage.title).onPress();
  assert.equal(home.routes[0].params.stageId, stage.stageId);
  progress.refreshing = true;
  const card = home.find(stage.title);
  assert.equal(card.updating, true);
  card.onPress();
  assert.equal(home.routes.length, 1);
  Object.assign(progress, { status: 'loading', refreshing: false, data: null });
  home.find('학습 바로가기');
  assert.ok(!home.nodes.some(node => node.action === '첫 학습 시작하기'));
  assert.equal(home.nodes.find(node => node.items)?.items[2].value, '450');
});

test('최근 보스 재도전이 진행 중이면 홈은 기존 응시로 돌아가고 완료 후에는 다시 열지 않는다', () => {
  const boss = { stageId: 'boss', stageType: 'BOSS', title: '지역 종합 평가', topicId: 'region',
    stageNo: 5, progressStatus: 'PASSED', isUnlocked: true };
  const recent = { recordType: 'LEARNING', recordId: 'try1', status: 'IN_PROGRESS', stage: boss, topic: { topicId: 'region' } };
  const queries = {
    progress: { status: 'success', data: [] },
    history: { status: 'success', data: { items: [recent], total: 2 } },
    topics: { status: 'success', data: { items: [{ topicNo: 1, topicId: 'region' }] } },
    region: { status: 'success', data: { topic: { title: '경제 탐험' }, items: [boss] } },
    boss: { status: 'success', data: boss },
    calendar: { status: 'loading', data: null },
  };
  const home = screen('home/HomeScreen', {
    '../../services/backend': { PATHS: { history: 'history', calendar: 'calendar' } },
    '../../services/learningApi': { isLearningId: Boolean,
      LEARNING_PATHS: { active: 'progress', topics: 'topics', stages: id => id, stage: id => id } },
    '../../hooks/useLearningQuery': {
      useLearningQuery: path => path ? queries[path.split('?')[0]] : { status: 'idle' },
    },
  });
  queries.history.refreshing = true;
  home.find(boss.title).onPress();
  assert.equal(home.routes.length, 0);
  queries.history.refreshing = false;
  home.find(boss.title).onPress();
  assert.equal(home.routes[0].pathname, '/quiz');
  assert.equal(home.routes[0].params.kind, 'boss');
  assert.equal(home.routes[0].params.attemptId, recent.recordId);
  recent.status = 'PASSED';
  home.render();
  assert.ok(!home.nodes.some(node => node.action === '보스 전투 이어가기'));
});

test('프로필 저장 후 원래 화면으로 돌아가거나 기존 설정·마이 탭으로 복귀한다', async () => {
  const page = screen('mypage/ProfileEditScreen');
  page.find('닉네임').onChangeText('수정');
  page.press('변경 내용 저장');
  await flush();
  page.render().onBack();
  page.press('설정 계속하기');
  page.press('마이페이지로 돌아가기');
  assert.deepEqual(page.routes, ['back', 'dismiss:/settings', 'tab:/mypage']);
});

test('프로필을 계속 수정하거나 입력을 버리면 저장 요청 없이 선택한 탭으로만 이동한다', () => {
  const page = screen('mypage/ProfileEditScreen', {
    '../../hooks/useBackend': { useBackendAction: () => ({ run: () => assert.fail('저장 요청이 없어야 합니다.') }) },
  });
  page.find('닉네임').onChangeText('임시');
  assert.equal(page.render().interceptBack, true);
  page.render().onBack();
  assert.equal(page.find('수정한 닉네임을 저장할까요?').visible, true);
  page.press('계속 수정하기');
  assert.equal(page.find('닉네임').value, '임시');
  page.render().onTabPress('/tutor', () => page.routes.push('/tutor'));
  assert.deepEqual(page.routes, []);
  page.press('저장하지 않고 나가기');
  assert.equal(page.find('닉네임').value, '처음');
  assert.deepEqual(page.routes, ['/tutor']);
});

test('저장하고 나가기는 유효성 검사와 저장 성공 후에만 진행하며, 처리 중 추가 이동을 막는다', async () => {
  const deferred = Promise.withResolvers();
  const submitted = [];
  const page = screen('mypage/ProfileEditScreen', {
    '../../hooks/useBackend': { useBackendAction: () => ({ run: (_url, _decode, method, body) => {
      submitted.push([method, body.nickname]);
      return submitted.length === 1 ? null : deferred.promise;
    } }) },
  });
  for (const value of ['  ', '수정']) {
    page.find('닉네임').onChangeText(value);
    page.press('취소');
    if (value.trim()) page.press('저장하고 나가기');
    else {
      assert.equal(page.find('저장하고 나가기').disabled, true);
      page.press('계속 수정하기');
      assert.deepEqual(submitted, []);
    }
    await flush();
    assert.equal(page.find('닉네임').value, value);
    assert.deepEqual(page.routes, []);
  }
  page.render().onTabPress('/review', () => page.routes.push('/review'));
  page.press('저장하고 나가기');
  assert.equal(page.find('저장하고 나가기').disabled, true);
  page.render().onBack();
  assert.deepEqual(page.routes, []);
  deferred.resolve({ nickname: '수정' });
  await flush();
  assert.equal(page.render().interceptBack, false);
  assert.deepEqual(submitted, [['PATCH', '수정'], ['PATCH', '수정']]);
  assert.deepEqual(page.routes, ['/review']);
});

test('회원 정보를 불러오지 못해도 설정과 로그아웃이 열리고 재설정에 진입 경로를 전달한다', () => {
  const my = screen('mypage/MyPageScreen');
  const settings = screen('mypage/SettingsScreen');
  for (const page of [my, settings]) Object.assign(page.profile, { data: null, status: 'error' });
  my.press('프로필 · 설정');
  assert.deepEqual(my.routes, ['/settings']);
  settings.press('비밀번호 재설정');
  assert.equal(settings.routes[0].pathname, '/reset-password');
  assert.equal(settings.routes[0].params.from, 'settings');
  settings.press('로그아웃');
  assert.equal(settings.find('로그아웃할까요?').visible, true);
});

const mage = { classCode: 'MAGE', name: '마법사' };
const warrior = { classCode: 'WARRIOR', name: '검사' };
function jobsPage() {
  const save = Promise.withResolvers(), calls = [];
  const page = screen('auth/JobSelectionScreen', {
    '../../services/jobApi': { JOB_PATHS: { list: 'list', initial: 'initial', change: 'change' } },
    '../../hooks/useBackend': {
      useBackend: () => ({ status: 'success', data: { items: [mage, warrior] } }),
      useBackendAction: () => ({ run: path => { calls.push(path); return save.promise; } }),
    },
    '../../services/backend': { PATHS: { me: 'me' }, backendRequest: () => calls.push('추가 GET') },
  });
  page.profile.reload = () => {
    calls.push('조회');
    Object.assign(page.profile, { status: 'loading', data: null });
  };
  return { page, save, calls };
}

test('직업 저장과 검증 도중 화면을 나가면 재진입 후에도 늦게 도착한 응답으로 이동하지 않는다', async () => {
  for (const leaveAt of ['save', 'verify', 'stay']) {
    const { page, save, calls } = jobsPage();
    page.render();
    const leave = page.enter();
    page.press('검사 선택');
    assert.equal(page.find('현재 직업이에요').disabled, true);
    page.press('마법사 선택');
    const submit = page.find('마법사로 변경하기').onPress;
    submit(); submit();
    if (leaveAt === 'save') { leave(); page.enter(); }
    save.resolve(mage);
    await flush();
    if (leaveAt === 'verify') { leave(); page.enter(); }
    Object.assign(page.profile, { status: 'success', data: { characterClass: mage } });
    page.render(); page.render();
    assert.deepEqual(calls, ['change', '조회']);
    assert.deepEqual(page.routes, leaveAt === 'stay' ? ['back'] : []);
  }
});

test('직업 저장 요청 자체가 실패한 경우에만 다시 저장하기가 열린다', async () => {
  const { page, save, calls } = jobsPage();
  page.render(); page.enter();
  page.press('마법사 선택');
  page.press('마법사로 변경하기');
  save.resolve(null);
  await flush();
  assert.equal(page.find('다시 저장하기').disabled, false);
  assert.deepEqual(calls, ['change']);
  assert.deepEqual(page.routes, []);
});

test('최초 직업 저장에 성공하면 조회 오류·불일치가 반복돼도 변경 요청 대신 회원 정보만 재조회한다', async () => {
  const { page, save, calls } = jobsPage();
  page.profile.data.characterClass = null;
  page.render(); page.enter();
  page.press('마법사 선택');
  page.press('마법사로 모험 시작');
  save.resolve({ characterClass: mage, onboardingCompleted: true });
  await flush();
  assert.equal(page.find('직업 다시 조회').disabled, true);
  Object.assign(page.profile, { status: 'error', httpStatus: 503 });
  assert.equal(page.render().title, '직업 선택');
  assert.ok(page.find('직업을 저장했어요'));
  page.press('직업 다시 조회');
  Object.assign(page.profile, { status: 'success', data: { characterClass: warrior } });
  page.press('직업 다시 조회');
  assert.deepEqual(page.routes, []);
  Object.assign(page.profile, { status: 'success', data: { characterClass: mage } });
  page.render(); page.render();
  assert.deepEqual(calls, ['initial', '조회', '조회', '조회']);
  assert.deepEqual(page.routes, ['replace:/home']);
});

test('달력에서 일정 작성·날짜별 상세의 뒤로가기는 선택한 날짜의 달력으로 돌아간다', () => {
  const page = screen('mypage/CalendarScreen', {
    '../../services/calendarUtils': { seoulToday: () => '2026-12-14', previewDates: () => [], dateLabel: d => d },
    '../../services/backend': { PATHS: { calendar: 'calendar' } },
    '../../services/learningApi': { LEARNING_PATHS: { topics: 'topics' } },
    '../../hooks/useLearningQuery': {
      useLearningQuery: path => ({ status: 'success', data: path?.includes('/days/')
        ? { learningRecords: [{}], schedules: [] } : { days: [{ completedCount: 1, scheduledCount: 0 }] } }),
    },
  });
  page.render();
  page.nodes.find(node => node.onDate).onDate('2026-12-16');
  page.press('학습 일정 추가');
  page.backTo('학습 달력');
  page.nodes.find(node => node.onDetail).onDetail();
  assert.equal(page.render().title, '2026-12-16의 학습');
  page.backTo('학습 달력');
  assert.equal(page.nodes.find(node => node.onDate).date, '2026-12-16');
  page.press('학습 일정 추가');
  page.render();
  const form = page.nodes.find(node => node.draft);
  form.onChange({ ...form.draft, goal: '수업 복습' });
  page.render().onBack();
  const dialog = page.find('일정 작성을 그만할까요?');
  assert.equal(dialog.visible, true);
  dialog.onCancel();
  page.render();
  assert.equal(page.nodes.find(node => node.draft).draft.goal, '수업 복습');
  page.render().onTabPress('/review', () => page.routes.push('/review'));
  assert.deepEqual(page.routes, []);
  page.find('일정 작성을 그만할까요?').onConfirm();
  assert.equal(page.render().title, '학습 달력');
  page.render();
  assert.deepEqual(page.routes, ['/review']);
});

test('옷장 장착을 연속으로 눌러도 한 번만 요청하고, 직업과 의상이 함께 확인된 뒤에만 완료를 표시한다', async () => {
  for (const first of ['inventory', 'profile']) {
    const save = Promise.withResolvers(), calls = [];
    const item = { itemId: 'mage', classCode: 'MAGE', name: '마법사 의상' };
    const inventory = {
      data: { purchasedItems: [item], equipped: [] },
      reload() { calls.push('인벤토리'); this.data = null; },
    };
    const page = screen('mypage/WardrobeScreen', {
      '../../components/game/CostumeDisplay': { costumeGrid: { row: {} } },
      '../../services/costumeApi': {
        COSTUME_PATHS: { inventory: 'inventory' }, costumeClassName: () => '마법사', equipCostumePath: id => id,
      },
      '../../hooks/useLearningQuery': { useLearningQuery: () => inventory },
      '../../hooks/useBackend': { useBackendAction: () => ({ run: (_path, _decoder, method) => {
        calls.push(method); return save.promise;
      } }) },
    });
    page.profile.reload = () => { calls.push('회원'); page.profile.data = null; };
    page.press('장착하기 ›');
    const submit = page.find('장착하기').onPress;
    submit(); submit();
    page.backTo('코스튬 장착');
    save.resolve({ itemId: item.itemId });
    await flush();
    const equipped = { purchasedItems: [item], equipped: [{ itemId: item.itemId }] };
    if (first === 'inventory') inventory.data = equipped;
    else page.profile.data = { characterClass: mage };
    page.render();
    assert.equal(page.nodes.some(node => node.label === '장착하기 ›' || node.tone === 'success'), false);

    // 두 조회가 끝나도 직업이 다르면 PUT 대신 재조회만 허용합니다.
    inventory.data = equipped;
    page.profile.data = { characterClass: warrior };
    page.press('장착 상태 다시 조회');
    inventory.data = equipped;
    page.profile.data = { characterClass: mage };
    assert.equal(page.find('장착 중').equipped, true);
    assert.ok(page.nodes.some(node => node.status === '현재 장착 중'));
    assert.ok(page.nodes.some(node => node.tone === 'success'));
    assert.deepEqual(calls, ['PUT', '인벤토리', '회원', '인벤토리', '회원']);
  }
});

test('옷장과 상점에서 뒤로가기는 내부 화면부터 닫고, 구매 응답을 기다리는 동안 상세를 유지한다', async () => {
  const purchase = Promise.withResolvers();
  const item = { itemId: 'id', name: '테스트 의상', priceCoin: 300 };
  const shop = { items: [item], total: 1, size: 10 };
  const modules = {
    'expo-crypto': { randomUUID: () => 'request' },
    '../../components/game/CostumeDisplay': { costumeGrid: { row: {} } },
    '../../services/costumeApi': {
      costumeClassName: () => '', COSTUME_PATHS: { shop: 'shop', detail: () => 'detail', inventory: 'inventory' },
    },
    '../../hooks/useBackend': { useBackendAction: () => ({ run: () => purchase.promise }) },
    '../../hooks/useLearningQuery': {
      useLearningQuery: path => ({
        data: path === 'inventory' ? { purchasedItems: [item], equipped: [] } : path === 'detail' ? item : shop,
        reload() {},
      }),
    },
  };
  const wardrobe = screen('mypage/WardrobeScreen', modules);
  wardrobe.press('장착하기 ›');
  wardrobe.backTo('내 옷장');
  const page = screen('mypage/CostumeShopScreen', modules);
  page.profile.data.coinBalance = 500;
  page.press(item.name);
  page.press('300코인으로 구매하기');
  page.find('코스튬을 구매할까요?').onConfirm();
  assert.equal(page.find('다른 코스튬 보기').disabled, true);
  page.backTo('코스튬 상세');
  purchase.resolve({ coinBalance: 200 });
  await flush();
  assert.equal(page.render().title, '구매 완료');
  page.backTo('코스튬 상세');
  page.backTo('코스튬 상점');
});
