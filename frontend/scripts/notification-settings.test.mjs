/** 실제 알림 화면의 저장 버튼을 실행하되 서버와 기기 권한은 대역으로 바꿉니다. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { BackendError, object } from '../src/services/backend.ts';

function compile(name) {
  const source = readFileSync(new URL(`../src/screens/mypage/${name}.tsx`, import.meta.url), 'utf8');
  return ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
}
const screenCode = compile('NotificationSettingsScreen');
const pickerCode = compile('ReminderTimePicker');
const cardCode = compile('NotificationDeviceCard');

function screen(t, { enabled = true, schedule, time = null, supported = true, busy = false, os = 'android' } = {}) {
  const data = { reminderEnabled: enabled, reminderTime: time, ...(schedule === undefined ? {} : { scheduleReminderEnabled: schedule }) };
  // PATCH가 성공한 뒤 재조회하면 방금 저장한 서버 값이 보입니다.
  const run = t.mock.fn(async (_path, decode, _method, body) => decode(Object.assign(data, body)));
  const query = { status: 'success', reload: t.mock.fn() };
  const action = { run, busy: false };
  const reauthenticate = t.mock.fn();
  const push = {
    supported, busy, requestPermission: t.mock.fn(), cancelPendingPermission: t.mock.fn(), refresh: t.mock.fn(),
    appGranted: null, channelEnabled: null, unavailableReason: supported ? null : '웹에서는 설정만 저장돼요.',
    test: { status: 'idle', retryAt: 0, send: t.mock.fn(), answer: t.mock.fn(), resetIssue: t.mock.fn() },
  };
  const openSettings = t.mock.fn();
  // 저장 결과와 기기 상태가 따로 바뀔 때마다 화면의 안내와 버튼을 다시 확인합니다.
  let state = [];
  const cardState = [];
  let index = 0;
  function useState(initial) {
    const owner = state;
    const key = index++;
    const current = owner[key] ?? (typeof initial === 'function' ? initial() : initial);
    return [current, value => { owner[key] = typeof value === 'function' ? value(current) : value; }];
  }
  const nodes = [];
  const jsx = (type, props) => {
    if (typeof type === 'function') return type(props);
    nodes.push(props);
    return null;
  };
  const modules = {
    react: { useState, useEffect: () => {} }, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { Platform: { OS: os, Version: 36 }, StyleSheet: { create: styles => styles } },
    '../../constants/theme': { COLORS: {}, TYPOGRAPHY: {} },
    // 공통 시트에서 닫기·뒤로가기·배경 터치가 모두 호출하는 콜백을 검증합니다.
    '../../components/ui/BottomSheet': { __esModule: true, default: ({ visible, onClose }) => {
      if (visible) nodes.push({ accessibilityLabel: '닫기', onPress: onClose });
      return null;
    } },
    '../../components/ui/Reauthenticate': { __esModule: true, default: () => {
      nodes.push({ title: '다시 로그인', onPress: reauthenticate });
      return null;
    } },
    '../../hooks/useBackend': {
      useBackend: (_path, decode) => ({ ...query, data: query.status === 'success' ? decode(data) : null }),
      useBackendAction: () => action,
    },
    '../../hooks/useFormExit': { useFormExit: options => ({ screenProps: { interceptBack: options.changed } }) },
    '../../services/backend': { object, BackendError },
    '../../services/notificationApi': { openNotificationSettings: openSettings },
    '../../context/PushNotificationContext': { usePushNotifications: () => push },
  };
  function load(code) {
    const context = { exports: {}, require: id => modules[id] ?? {} };
    vm.runInNewContext(code, context);
    return context.exports;
  }
  modules['./ReminderTimePicker'] = load(pickerCode);
  // 카드의 도움말·재시도 시계 상태가 별도 컴포넌트인 시간 선택기의 훅 슬롯을 덮지 않게 합니다.
  const card = load(cardCode).default;
  modules['./NotificationDeviceCard'] = { __esModule: true, default: props => {
    const parent = { state, index };
    state = cardState;
    index = 0;
    const result = card(props);
    state.length = index;
    ({ state, index } = parent);
    return result;
  } };
  const renderScreen = load(screenCode).default;
  function render() {
    nodes.length = index = 0;
    renderScreen();
    // 선택창을 닫으면 해당 컴포넌트에서만 쓰는 임시 시각을 버립니다.
    state.length = index;
    return nodes.map(node => node.children).filter(value => typeof value === 'string').join('\n');
  }
  function control(label) {
    render();
    const node = nodes.find(item => item.accessibilityLabel === label || item.title === label);
    assert.ok(node, label);
    return node;
  }
  function press(label) {
    const button = control(label);
    assert.ok(!button.disabled, label);
    if (button.onValueChange) button.onValueChange(!button.value);
    else button.onPress();
  }
  async function save() {
    press('설정 저장');
    await new Promise(resolve => setImmediate(resolve));
    return render();
  }
  return { run, push, save, render, press, control, query, action, reauthenticate, data, openSettings };
}

test('알림의 저장 버튼과 이탈 확인은 실제로 달라진 값이 있을 때만 활성화한다', async t => {
  const { control, press, save, run } = screen(t, { time: '17:37', schedule: false });
  assert.equal(control('설정 저장').disabled, true);
  assert.equal(control('학습 알림').interceptBack, false);
  press('일정 안내');
  assert.equal(control('설정 저장').disabled, false);
  assert.equal(control('학습 알림').interceptBack, true);
  press('일정 안내');
  assert.equal(control('설정 저장').disabled, true);
  for (const label of ['학습 시작 시간', '1분 늦추기', '시간 적용']) press(label);
  assert.equal(run.mock.callCount(), 0);
  await save();
  assert.equal(run.mock.callCount(), 1);
  assert.equal(control('설정 저장').disabled, true);
  assert.equal(control('학습 알림').interceptBack, false);
});

test('예전 계정에 시작 시각이 없으면 직접 켜고 저장하기 전에는 발송 시각을 만들지 않는다', async t => {
  const { control, press, save, run, data, render } = screen(t, { enabled: true, time: null, schedule: false });
  assert.equal(control('학습 시작 알림').value, false);
  assert.equal(control('학습 시작 시간').disabled, true);
  assert.equal(control('학습 시작 시간').accessibilityValue.text, '시간 미설정');
  assert.match(render(), /시작 알림을 켜고 시간을 저장/);
  assert.equal(control('학습 알림').interceptBack, false);
  assert.equal(control('설정 저장').disabled, true);
  press('학습 시작 알림');
  assert.equal(control('학습 시작 시간').accessibilityValue.text, '오후 8:00');
  assert.equal(control('학습 알림').interceptBack, true);
  assert.equal(run.mock.callCount(), 0);
  await save();
  assert.equal(data.reminderTime, '20:00:00');
  assert.equal(control('학습 시작 알림').value, true);
  assert.equal(control('설정 저장').disabled, true);
  assert.doesNotMatch(render(), /시간 미설정/);
});

test('시작 시각이 없는 계정에서 다른 알림만 저장해도 시작 시각과 기존 스위치 값은 유지한다', async t => {
  for (const label of ['일정 안내', '새 문제 준비 알림']) {
    const { press, control, save, run, data } = screen(t, { enabled: true, time: null, schedule: false });
    data.reviewReadyEnabled = false;
    // 시작 알림을 잠시 켰다가 취소한 뒤에도 다른 설정에 기본 시각을 끼워 보내지 않습니다.
    press('학습 시작 알림');
    press('학습 시작 알림');
    assert.equal(control('학습 알림').interceptBack, false);
    press(label);
    await save();
    const body = run.mock.calls[0].arguments[3];
    assert.equal('reminderTime' in body, false);
    assert.equal('reminderEnabled' in body, false);
    assert.equal(data.reminderTime, null);
    assert.equal(data.reminderEnabled, true);
    assert.equal(control(label).value, true);
    assert.equal(control('학습 시작 알림').value, false);
    assert.equal(control('설정 저장').disabled, true);
  }
});

test('자정도 유효한 알림 시각이며 하루 횟수와 완료·간격에 따른 미발송 조건을 안내한다', t => {
  const { render, control } = screen(t, { enabled: true, time: '00:00:00', schedule: false });
  assert.equal(control('학습 시작 알림').value, true);
  assert.equal(control('학습 시작 시간').accessibilityValue.text, '오전 12:00');
  assert.match(render(), /하루 한 번/);
  assert.match(render(), /일정이 없는 날.*학습이나 복습/);
  assert.match(render(), /일정 안내와 시작 알림.*2시간 동안 다시 오지 않아요/);
  assert.match(render(), /테스트 알림은 이 제한에 포함되지 않아요/);
});

test('저장 후 재조회가 늦거나 실패해도 다른 스위치를 바꿀 때 방금 저장한 시각이 남는다', async t => {
  const { control, press, query, save, run } = screen(t, { schedule: false, time: '17:37' });
  for (const label of ['학습 시작 시간', '1분 늦추기', '시간 적용']) press(label);
  // 재조회가 지연되면 기존 GET에는 이전 값이 들어 있고 PATCH만 새 값을 확인한 상태입니다.
  run.mock.mockImplementationOnce(async (_path, decode, _method, body) => decode(body));
  query.refreshing = true;
  await save();
  press('일정 안내');
  assert.equal(control('학습 시작 시간').accessibilityValue.text, '오후 5:38');
  Object.assign(query, { refreshing: false, status: 'error', httpStatus: 503 });
  assert.equal(control('학습 알림').interceptBack, true);
  assert.equal(control('학습 시작 시간').accessibilityValue.text, '오후 5:38');
  await save();
  assert.equal(run.mock.calls[1].arguments[3].reminderTime, '17:38:00');
  assert.equal(run.mock.calls[1].arguments[3].scheduleReminderEnabled, true);
});

test('조회·저장 인증 만료는 재로그인으로, 통신 오류는 다시 조회로 연결한다', async t => {
  const read = screen(t);
  Object.assign(read.query, { status: 'error', httpStatus: 401, error: '만료' });
  read.press('다시 로그인');
  assert.equal(read.reauthenticate.mock.callCount(), 1);
  assert.equal(read.query.reload.mock.callCount(), 0);
  read.query.httpStatus = 503;
  read.press('다시 조회');
  assert.equal(read.query.reload.mock.callCount(), 1);

  const write = screen(t);
  write.press('학습 시작 알림');
  write.run.mock.mockImplementation(async () => {
    Object.assign(write.action, { httpStatus: 401, error: '만료' });
    return null;
  });
  await write.save();
  write.press('다시 로그인');
  assert.equal(write.reauthenticate.mock.callCount(), 1);
  assert.equal(write.run.mock.callCount(), 1);
  assert.equal(write.push.requestPermission.mock.callCount(), 0);
});

test('초기 동기화 중에도 켜기 저장이 성공한 뒤 권한 요청과 기기 등록을 한 번 예약한다', async t => {
  const { run, push, save, render, press, data } = screen(t, { busy: true, enabled: false });
  press('학습 시작 알림');
  const patch = Promise.withResolvers();
  run.mock.mockImplementation(async (_path, decode) => decode(Object.assign(data, await patch.promise)));
  const saving = save();
  assert.equal(push.requestPermission.mock.callCount(), 0);
  const [path, , method, body] = run.mock.calls[0].arguments;
  assert.equal(path, '/api/v1/users/me/notification-settings');
  assert.equal(method, 'PATCH');
  assert.deepEqual({ ...body }, { reminderEnabled: true, reminderTime: '20:00:00', timezone: 'Asia/Seoul' });
  patch.resolve(body);
  const pending = await saving;
  assert.equal(push.requestPermission.mock.callCount(), 1);
  assert.equal(push.refresh.mock.callCount(), 0);
  assert.match(pending, /설정을 저장했어요. 이 기기의 연결을 확인/);
  assert.doesNotMatch(pending, /등록 완료/);
  Object.assign(push, { busy: false, permissionGranted: true, appGranted: true, channelEnabled: true, registered: true });
  assert.match(render(), /등록 완료/);
});

test('기기 연결 중 전체 끄기가 저장되면 앞선 권한 요청을 취소하고 다시 켜면 새로 요청한다', async t => {
  const { press, save, push, run } = screen(t, { enabled: false, schedule: true, busy: true });
  press('학습 시작 알림');
  const pending = Promise.withResolvers();
  push.requestPermission.mock.mockImplementationOnce(() => pending.promise);
  await save();
  press('학습 시작 알림');
  await save();
  assert.equal(push.cancelPendingPermission.mock.callCount(), 0);
  press('일정 안내');
  run.mock.mockImplementationOnce(async () => null);
  await save();
  assert.equal(push.cancelPendingPermission.mock.callCount(), 0);
  await save();
  assert.equal(push.cancelPendingPermission.mock.callCount(), 1);
  pending.resolve(null);
  press('일정 안내');
  await save();
  assert.equal(push.requestPermission.mock.callCount(), 3);
  assert.equal(push.cancelPendingPermission.mock.callCount(), 1);
});

test('기존 서버는 일정 안내만 비활성화하고 시작 시간의 분 단위 값과 기존 PATCH 형식을 유지한다', async t => {
  const { control, render, run, save, press } = screen(t, { time: '17:37:00', enabled: false });
  press('학습 시작 알림');
  assert.equal(control('일정 안내').disabled, true);
  assert.match(render(), /일정 안내를 지원하지 않아요/);
  assert.equal(control('학습 시작 시간').accessibilityValue.text, '오후 5:37');
  await save();
  assert.deepEqual({ ...run.mock.calls[0].arguments[3] }, {
    reminderEnabled: true, reminderTime: '17:37:00', timezone: 'Asia/Seoul',
  });
});

test('오전 9시 일정 안내만 켜면 시작 시각을 덮어쓰지 않고 등록하며 두 알림을 끄면 요청하지 않는다', async t => {
  const { control, press, save, run, push } = screen(t, { enabled: false, schedule: false, time: '18:23' });
  assert.equal(control('일정 안내').disabled, false);
  press('일정 안내');
  assert.equal(control('학습 시작 알림').value, false);
  assert.equal(control('학습 시작 시간').disabled, true);
  Object.assign(push, { permissionGranted: true, registered: true });
  assert.match(await save(), /계정에 학습 알림 설정을 저장/);
  assert.deepEqual({ ...run.mock.calls[0].arguments[3] }, {
    reminderEnabled: false, scheduleReminderEnabled: true, timezone: 'Asia/Seoul',
  });
  assert.equal(push.requestPermission.mock.callCount(), 1);
  press('일정 안내');
  assert.match(await save(), /계정의 학습 알림을 껐어요/);
  assert.equal(run.mock.calls[1].arguments[3].scheduleReminderEnabled, false);
  assert.equal(push.requestPermission.mock.callCount(), 1);
  press('학습 시작 알림');
  await save();
  assert.equal(run.mock.calls[2].arguments[3].reminderTime, '18:23:00');
  assert.equal(push.requestPermission.mock.callCount(), 2);
});

test('두 알림이 모두 켜졌을 때 일정이 있는 날의 합산 안내는 오전 7시부터 11시까지 양끝을 포함한다', async t => {
  for (const [time, combined] of [['06:59', false], ['07:00', true], ['09:00', true], ['11:00', true], ['11:01', false]]) {
    const { render, save, run, press, push } = screen(t, { time, schedule: false });
    press('일정 안내');
    assert.equal(render().includes('한 번만 알려'), combined, time);
    assert.equal(render().includes('각각 알려'), !combined, time);
    assert.match(render(), /일정이 있는 날에는/);
    await save();
    assert.equal(run.mock.calls[0].arguments[3].reminderTime, `${time}:00`);
    assert.equal(run.mock.calls[0].arguments[3].scheduleReminderEnabled, true);
    assert.equal(push.requestPermission.mock.callCount(), 1);
    press('일정 안내');
    assert.doesNotMatch(render(), /한 번만 알려|각각 알려/);
  }
});

test('시트를 닫으면 임시 시각을 버리고 다시 열어도 마지막 확인 시각을 유지한다', async t => {
  const { control, press, run } = screen(t, { time: '17:37:00' });
  for (const label of ['학습 시작 시간', '1분 늦추기', '시간 적용', '학습 시작 시간', '오전', '7시', '닫기']) press(label);
  assert.equal(control('학습 시작 시간').accessibilityValue.text, '오후 5:38');
  press('학습 시작 시간');
  assert.equal(control('오후').accessibilityState.selected, true);
  assert.equal(control('시 선택').accessibilityValue.text, '5시');
  assert.equal(control('분 선택').accessibilityValue.text, '38분');
  assert.equal(run.mock.callCount(), 0);
});

test('시간 선택은 취소 시 원래 분을 보존하고 오전·오후와 1분 조정은 확인한 뒤에만 저장한다', async t => {
  const { control, press, run, save } = screen(t, { time: '17:37:00', schedule: false });
  for (const label of ['학습 시작 시간', '오전', '7시', '취소']) press(label);
  assert.equal(control('학습 시작 시간').accessibilityValue.text, '오후 5:37');
  for (const label of ['학습 시작 시간', '오전', '12시', '0분', '1분 앞당기기', '시간 적용']) press(label);
  assert.equal(control('학습 시작 시간').accessibilityValue.text, '오후 11:59');
  for (const label of ['학습 시작 시간', '1분 늦추기', '시간 적용']) press(label);
  assert.equal(control('학습 시작 시간').accessibilityValue.text, '오전 12:00');
  for (const label of ['학습 시작 시간', '오후', '분 선택', '15분', '1분 늦추기', '시간 적용']) press(label);
  assert.equal(control('학습 시작 시간').accessibilityValue.text, '오후 12:16');
  assert.equal(run.mock.callCount(), 0);
  await save();
  assert.equal(run.mock.calls[0].arguments[3].reminderTime, '12:16:00');
});

test('끄기·미지원 기기·저장 실패·서버에서 비활성으로 응답한 경우에는 권한을 묻지 않는다', async t => {
  for (const options of [{ enabled: false }, { supported: false }, { failed: true }, { inactive: true }]) {
    const { run, push, save, press } = screen(t, { ...options, enabled: options.enabled === false, time: '20:00:00' });
    press('학습 시작 알림');
    if (options.failed) run.mock.mockImplementation(async () => null);
    if (options.inactive) run.mock.mockImplementation(async () => ({ reminderEnabled: false, reminderTime: null }));
    const text = await save();
    assert.equal(run.mock.callCount(), 1);
    assert.equal(push.requestPermission.mock.callCount(), 0);
    if (options.failed) assert.doesNotMatch(text, /계정에 학습 알림 설정을 저장/);
  }
});

test('차단 시 계정 저장과 기기 수신을 구분하고 Android에서만 학습 알림 채널을 안내한다', async t => {
  for (const os of ['android', 'ios']) {
    const { push, save, press, openSettings } = screen(t, { os, enabled: false });
    press('학습 시작 알림');
    Object.assign(push, { appGranted: false, permissionGranted: false, canAskAgain: false });
    const text = await save();
    assert.match(text, /설정은 저장됐어요. 이 기기에서는 아직 알림을 받을 수 없어요/);
    assert.match(text, /차단됨/);
    assert.equal(text.includes('학습 알림 채널'), os === 'android');
    assert.doesNotMatch(text, /등록 완료/);
    press('기기 설정 열기');
    assert.equal(openSettings.mock.calls[0].arguments[0], false);
  }
});

test('설정값을 바꾸지 않고 권한 요청, 채널 복구, 기기 등록 재시도와 수신 테스트를 실행한다', t => {
  const { push, render, press, control, run, openSettings } = screen(t, { enabled: false, schedule: false });
  Object.assign(push, { appGranted: false, permissionGranted: false, canAskAgain: true });
  assert.match(render(), /허용 필요/);
  press('알림 허용하기');
  assert.equal(push.requestPermission.mock.callCount(), 1);
  Object.assign(push, { appGranted: true, channelEnabled: false, canAskAgain: false });
  assert.match(render(), /허용됨[\s\S]*꺼짐[\s\S]*대기 중/);
  press('학습 알림 설정 열기');
  assert.equal(openSettings.mock.calls[0].arguments[0], true);
  Object.assign(push, { permissionGranted: true, channelEnabled: true, error: '연결이 끊겼어요.' });
  assert.match(render(), /연결 실패/);
  press('기기 연결 다시 시도');
  assert.equal(push.refresh.mock.callCount(), 1);
  Object.assign(push, { registered: true, error: '' });
  press('테스트 알림 보내기');
  assert.equal(push.test.send.mock.callCount(), 1);
  assert.equal(control('설정 저장').disabled, true);
  assert.equal(run.mock.callCount(), 0);
});

test('서버 접수 뒤에는 수신을 물어보고 미수신 안내와 뒤늦은 수신 확인을 제공한다', t => {
  const { push, render, press, control } = screen(t);
  Object.assign(push, { appGranted: true, channelEnabled: true, permissionGranted: true, registered: true });
  push.test.status = 'sending';
  assert.equal(control('기기 상태 다시 확인').disabled, true);
  push.test.status = 'waiting';
  assert.match(render(), /도착했나요/);
  assert.doesNotMatch(render(), /수신을 확인했어요/);
  press('아직 안 왔어요');
  assert.equal(push.test.answer.mock.calls[0].arguments[0], false);
  push.test.status = 'missing';
  press('알림 문제 확인하기');
  assert.match(render(), /Google Play 서비스/);
  press('닫기');
  press('이제 알림을 받았어요');
  assert.equal(push.test.answer.mock.calls[1].arguments[0], true);
  Object.assign(push.test, { status: 'received', retryAt: Date.now() + 15_000 });
  assert.match(render(), /수신을 확인했어요/);
  assert.equal(control('15초 후 다시 보내기').disabled, true);
});

test('웹에서는 실제 알림 진단이나 발송을 제안하지 않고 계정 설정을 유지한다', t => {
  const { render, push } = screen(t, { os: 'web', supported: false });
  assert.match(render(), /웹에서는 설정만/);
  assert.doesNotMatch(render(), /앱 알림 권한|테스트 알림|기기 등록/);
  assert.equal(push.test.send.mock.callCount(), 0);
});

test('지원 서버에서 새 문제 알림만 켜도 저장과 권한 요청이 동작하고 끄면 대기를 취소한다', async t => {
  const { data, push, press, save, run, control, render } = screen(t, { enabled: false, schedule: false });
  assert.doesNotMatch(render(), /새 문제 준비 알림/);
  data.reviewReadyEnabled = false;
  press('새 문제 준비 알림');
  assert.equal(control('학습 알림').interceptBack, true);
  await save();
  assert.deepEqual({ ...run.mock.calls[0].arguments[3] }, {
    reviewReadyEnabled: true, scheduleReminderEnabled: false, reminderEnabled: false, timezone: 'Asia/Seoul',
  });
  assert.equal(push.requestPermission.mock.callCount(), 1);
  assert.equal(control('새 문제 준비 알림').value, true);
  assert.equal(control('설정 저장').disabled, true);
  press('새 문제 준비 알림');
  await save();
  assert.equal(push.cancelPendingPermission.mock.callCount(), 1);
});
