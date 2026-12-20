/** 단말과 서버를 대역으로 바꿔 권한·채널 설정, 만료, 계정 전환에 따른 기기 등록을 확인합니다. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { BackendError, object, str, bool } from '../src/services/backend.ts';

const source = readFileSync(new URL('../src/services/notificationApi.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

function fixture() {
  const calls = [];
  const writes = [];
  const constants = { executionEnvironment: 'standalone', expoConfig: { extra: { androidPushConfigured: false, eas: { projectId: 'test' } } } };
  const notifications = {
    AndroidImportance: { NONE: 2, HIGH: 6 }, IosAuthorizationStatus: { PROVISIONAL: 3 },
    setNotificationChannelAsync: async (id, options) => ({ id, importance: options.importance }),
    getPermissionsAsync: async () => ({ granted: true, canAskAgain: true }),
    getExpoPushTokenAsync: async () => ({ data: 'test-push-token' }),
    setAutoServerRegistrationEnabledAsync: async enabled => { calls.push(['auto', enabled]); },
    unregisterForNotificationsAsync: async () => { calls.push(['unregister']); },
  };
  // 서버는 PUT으로 받은 토큰의 존재 여부만 돌려줍니다. null 전송과 필드 누락은 구별합니다.
  const backend = { BackendError, object, str, bool,
    backendRequest: async (token, path, decode, { method, body }) => {
      calls.push([method, token, path]);
      if (method === 'DELETE') return decode({ deviceUuid: 'test-install', isActive: false });
      assert.equal(method, 'PUT');
      const { deviceUuid, notificationPermission, pushToken } = body;
      writes.push({ notificationPermission, pushToken });
      return decode({ deviceUuid, notificationPermission, deviceId: 'test-id', isActive: true, pushTokenRegistered: Boolean(pushToken) });
    } };
  const modules = {
    'react-native': { Platform: { OS: 'android' } },
    'expo-constants': { __esModule: true, default: constants, ExecutionEnvironment: { StoreClient: 'storeClient' } },
    'expo-device': { isDevice: true }, 'expo-crypto': {}, 'expo-secure-store': { __esModule: true, getItemAsync: async () => 'test-install' },
    'expo-notifications': notifications, './backend': backend,
  };
  const context = { exports: {}, require: name => { assert.ok(name in modules, name); return modules[name]; }, setTimeout, clearTimeout };
  vm.runInNewContext(outputText, context);
  return { api: context.exports, calls, writes, constants, notifications, backend, modules };
}

/** 설정된 Android 앱에서 한 계정의 권한 상태를 여러 차례 동기화합니다. */
function androidSession() {
  const device = fixture();
  device.constants.expoConfig.extra.androidPushConfigured = true;
  device.api.activatePushSession('A');
  return device;
}

test('첫 로그인은 권한을 묻지 않고, 사용자가 요청해 거부한 뒤 다시 허용하면 토큰을 등록한다', async t => {
  const { api, notifications, writes } = androidSession();
  notifications.getPermissionsAsync = async () => ({ granted: false, canAskAgain: true });
  notifications.requestPermissionsAsync = t.mock.fn(async () => ({ granted: false, canAskAgain: true }));
  const token = t.mock.method(notifications, 'getExpoPushTokenAsync');
  assert.equal((await api.syncPushDevice('A')).registered, false);
  assert.equal(notifications.requestPermissionsAsync.mock.callCount(), 0);
  const denied = await api.syncPushDevice('A', true);
  assert.deepEqual({ ...denied }, { appGranted: false, channelEnabled: true, granted: false, canAskAgain: true, registered: false });
  assert.equal(token.mock.callCount(), 0);
  notifications.requestPermissionsAsync.mock.mockImplementation(async () => ({ granted: true, canAskAgain: true }));
  assert.equal((await api.syncPushDevice('A', true)).registered, true);
  assert.equal(notifications.requestPermissionsAsync.mock.callCount(), 2);
  assert.equal(token.mock.callCount(), 1);
  assert.deepEqual(writes, [
    { notificationPermission: false, pushToken: null },
    { notificationPermission: false, pushToken: null },
    { notificationPermission: true, pushToken: 'test-push-token' },
  ]);
});

test('전체 끄기 저장은 초기 동기화 뒤에 대기하던 권한 요청만 취소하고 이후 요청은 허용한다', async t => {
  const { api, notifications, writes } = androidSession();
  const started = Promise.withResolvers();
  const resume = Promise.withResolvers();
  notifications.getPermissionsAsync = async () => {
    started.resolve();
    await resume.promise;
    return { granted: false, canAskAgain: true };
  };
  notifications.requestPermissionsAsync = t.mock.fn(async () => ({ granted: true, canAskAgain: true }));

  // 로그인 직후 권한 확인이 지연된 동안 켜기 → 전체 끄기 → 다시 켜기 순으로 저장합니다.
  const initial = api.syncPushDevice('A');
  await started.promise;
  const first = api.syncPushDevice('A', true);
  const second = api.syncPushDevice('A', true);
  api.cancelPendingPushPermission();
  const next = api.syncPushDevice('A', true);
  resume.resolve();

  const results = await Promise.all([initial, first, second, next]);
  assert.deepEqual(results.map(result => result.registered), [false, false, false, true]);
  assert.deepEqual(writes.map(write => write.notificationPermission), [false, false, false, true]);
  assert.equal(notifications.requestPermissionsAsync.mock.callCount(), 1);
});

test('기기 권한 조회 중 전체 끄기를 저장하면 팝업을 생략하고 실제 권한은 동기화한다', async t => {
  const { api, notifications, writes } = androidSession();
  const started = Promise.withResolvers();
  const status = Promise.withResolvers();
  notifications.getPermissionsAsync = () => { started.resolve(); return status.promise; };
  notifications.requestPermissionsAsync = t.mock.fn(async () => ({ granted: true, canAskAgain: true }));
  const request = api.syncPushDevice('A', true);
  await started.promise;
  api.cancelPendingPushPermission();
  status.resolve({ granted: false, canAskAgain: true });
  assert.equal((await request).registered, false);
  assert.equal(notifications.requestPermissionsAsync.mock.callCount(), 0);
  assert.deepEqual(writes, [{ notificationPermission: false, pushToken: null }]);
});

test('이미 열린 시스템 권한 창은 취소하지 않고 허용 결과의 등록과 재동기화를 마친다', async t => {
  const { api, notifications, writes } = androidSession();
  const opened = Promise.withResolvers();
  const answer = Promise.withResolvers();
  notifications.getPermissionsAsync = async () => ({ granted: false, canAskAgain: true });
  notifications.requestPermissionsAsync = t.mock.fn(() => { opened.resolve(); return answer.promise; });
  const request = api.syncPushDevice('A', true);
  await opened.promise;
  const refresh = api.syncPushDevice('A');
  api.cancelPendingPushPermission();
  notifications.getPermissionsAsync = async () => ({ granted: true, canAskAgain: true });
  answer.resolve({ granted: true, canAskAgain: true });
  assert.equal((await request).registered, true);
  assert.equal((await refresh).registered, true);
  assert.equal(notifications.requestPermissionsAsync.mock.callCount(), 1);
  assert.deepEqual(writes.map(write => write.notificationPermission), [true, true]);
});

test('권한 요청 취소 직후 계정이 바뀌면 새 계정의 요청과 기기 등록만 실행한다', async t => {
  const { api, notifications, calls } = androidSession();
  notifications.getPermissionsAsync = async () => ({ granted: false, canAskAgain: true });
  notifications.requestPermissionsAsync = t.mock.fn(async () => ({ granted: true, canAskAgain: true }));
  const previous = api.syncPushDevice('A', true);
  api.cancelPendingPushPermission();
  api.activatePushSession('B');
  assert.equal(await previous, null);
  assert.equal((await api.syncPushDevice('B', true)).registered, true);
  assert.equal(notifications.requestPermissionsAsync.mock.callCount(), 1);
  assert.deepEqual(calls, [['PUT', 'B', '/api/v1/users/me/devices']]);
});

test('OS에서 재요청을 막았으면 권한 팝업과 토큰 발급 없이 등록을 해제한다', async t => {
  const { api, notifications, writes } = androidSession();
  notifications.getPermissionsAsync = async () => ({ granted: false, canAskAgain: false });
  notifications.requestPermissionsAsync = t.mock.fn();
  const token = t.mock.method(notifications, 'getExpoPushTokenAsync');
  const denied = await api.syncPushDevice('A', true);
  assert.deepEqual({ ...denied }, { appGranted: false, channelEnabled: true, granted: false, canAskAgain: false, registered: false });
  assert.equal(notifications.requestPermissionsAsync.mock.callCount(), 0);
  assert.equal(token.mock.callCount(), 0);
  assert.deepEqual(writes, [{ notificationPermission: false, pushToken: null }]);
});

test('앱 권한이 있어도 학습 알림 채널 차단 시 토큰을 지우고 설정에서 복원하면 재등록한다', async t => {
  const { api, notifications, writes } = androidSession();
  const token = t.mock.method(notifications, 'getExpoPushTokenAsync');
  let importance = notifications.AndroidImportance.HIGH;
  notifications.setNotificationChannelAsync = async id => {
    assert.equal(id, 'default');
    return { id, importance };
  };
  assert.equal((await api.syncPushDevice('A')).registered, true);
  importance = notifications.AndroidImportance.NONE;
  const blocked = await api.syncPushDevice('A', true, permission => {
    assert.deepEqual({ ...permission }, { appGranted: true, channelEnabled: false, granted: false, canAskAgain: false });
  });
  assert.deepEqual({ ...blocked }, { appGranted: true, channelEnabled: false, granted: false, canAskAgain: false, registered: false });
  assert.equal(token.mock.callCount(), 1);
  importance = notifications.AndroidImportance.HIGH;
  assert.equal((await api.syncPushDevice('A')).registered, true);
  assert.equal(token.mock.callCount(), 2);
  assert.deepEqual(writes, [
    { notificationPermission: true, pushToken: 'test-push-token' },
    { notificationPermission: false, pushToken: null },
    { notificationPermission: true, pushToken: 'test-push-token' },
  ]);
});

test('Android가 채널을 지원하지 않아 null을 반환하면 앱 권한으로 등록한다', async () => {
  const { api, notifications } = androidSession();
  notifications.setNotificationChannelAsync = async () => null;
  assert.equal((await api.syncPushDevice('A')).registered, true);
});

test('차단 사유에 맞춰 Android 앱 또는 기본 채널을 열고 지원하지 않는 환경에서 앱 설정으로 복귀한다', async t => {
  const { api, constants, modules } = androidSession();
  constants.expoConfig.android = { package: 'com.example.test' };
  const rn = modules['react-native'];
  rn.Platform.Version = 36;
  rn.Linking = { sendIntent: t.mock.fn(), openSettings: t.mock.fn() };
  await api.openNotificationSettings();
  await api.openNotificationSettings(true);
  const [app, channel] = rn.Linking.sendIntent.mock.calls;
  assert.equal(app.arguments[0], 'android.settings.APP_NOTIFICATION_SETTINGS');
  assert.equal(channel.arguments[0], 'android.settings.CHANNEL_NOTIFICATION_SETTINGS');
  assert.deepEqual(Array.from(channel.arguments[1], item => ({ ...item })), [
    { key: 'android.provider.extra.APP_PACKAGE', value: 'com.example.test' },
    { key: 'android.provider.extra.CHANNEL_ID', value: 'default' },
  ]);
  rn.Linking.sendIntent.mock.mockImplementation(() => { throw new Error('지원 안 함'); });
  await api.openNotificationSettings();
  rn.Platform.OS = 'ios';
  await api.openNotificationSettings();
  assert.equal(rn.Linking.openSettings.mock.callCount(), 2);
});

test('현재 설치의 UUID와 테스트 ID만 보내며, 재시작 뒤 최근 같은 계정의 알림만 확인한다', async () => {
  const { api, backend, modules } = androidSession();
  const testId = '46564bc5-19ff-47fd-8525-779a57ad4277';
  const store = new Map([['leren-device-uuid', 'test-install']]);
  Object.assign(modules['expo-secure-store'], { getItemAsync: async key => store.get(key), setItemAsync: async (key, value) => store.set(key, value) });
  backend.backendRequest = async (token, path, decode, options) => {
    assert.equal(token, 'A');
    assert.equal(path, '/api/v1/users/me/devices/test-push');
    assert.equal(options.method, 'POST');
    assert.deepEqual({ ...options.body }, { deviceUuid: 'test-install', testId });
    return decode({ accepted: true, testId });
  };
  await api.requestTestPush('A', 'first', testId);
  const next = androidSession();
  Object.assign(next.modules['expo-secure-store'], modules['expo-secure-store']);
  assert.equal(await next.api.isRecentPushTest('first', testId), true);
  assert.equal(await next.api.isRecentPushTest('other', testId), false);
  assert.equal(await next.api.isRecentPushTest('first', 'stale'), false);
  store.set('leren-last-push-test', JSON.stringify({ userId: 'first', testId, sentAt: Date.now() - 600001 }));
  assert.equal(await next.api.isRecentPushTest('first', testId), false);
  backend.backendRequest = async (_key, _path, decode) => decode({ accepted: true, testId: 'old' });
  await assert.rejects(api.requestTestPush('A', 'first', testId), { code: 'INVALID_RESPONSE' });
  backend.backendRequest = async (_key, _path, decode) => decode({ accepted: false, testId });
  await assert.rejects(api.requestTestPush('A', 'first', testId), { code: 'INVALID_RESPONSE' });
});

test('테스트 준비 중 세션이 바뀌면 발송하지 않는다', async t => {
  const { api, backend, modules } = androidSession();
  backend.backendRequest = t.mock.fn();
  modules['expo-secure-store'].setItemAsync = async () => api.activatePushSession('B');
  await assert.rejects(api.requestTestPush('A', 'first', 'test-id'), /기기 연결/);
  assert.equal(backend.backendRequest.mock.callCount(), 0);
});

test('Android 에뮬레이터는 토큰 발급 시에만 등록하고 iOS 시뮬레이터는 건너뛴다', async () => {
  const { api, modules, notifications, writes } = androidSession();
  modules['expo-device'].isDevice = false;
  assert.equal(api.remotePushUnavailableReason(), null);
  assert.equal((await api.syncPushDevice('A')).registered, true);
  notifications.getExpoPushTokenAsync = async () => { throw new Error('unavailable'); };
  await assert.rejects(api.syncPushDevice('A'), /Google Play/);
  modules['react-native'].Platform.OS = 'ios';
  assert.equal(await api.syncPushDevice('A'), null);
  assert.equal(writes.length, 1);
});

test('Google 기기 인증 실패와 Expo 연결 오류를 나누고 원본 오류나 토큰은 화면에 노출하지 않는다', async () => {
  const { api, modules, notifications, writes } = androidSession();
  for (const [real, code, detail, expected] of [
    [false, 'E_REGISTRATION_FAILED', 'AUTHENTICATION_FAILED', /에뮬레이터의 Google 푸시 인증/],
    [true, 'E_REGISTRATION_FAILED', 'FIS_AUTH_ERROR', /Google 푸시 인증/],
    [true, 'E_REGISTRATION_FAILED', 'INVALID_SENDER', /Firebase 설정/],
    [true, 'ERR_NOTIFICATIONS_SERVER_ERROR', '', /등록 서비스에서/],
    [false, 'ERR_NOTIFICATIONS_NETWORK_ERROR', '', /인터넷 연결/],
  ]) {
    modules['expo-device'].isDevice = real;
    notifications.getExpoPushTokenAsync = async () => { throw Object.assign(new Error(detail + ' private-value'), { code }); };
    await assert.rejects(api.syncPushDevice('A'), error => {
      assert.match(error.message, expected);
      assert.doesNotMatch(error.message, /private-value/);
      return true;
    });
  }
  assert.equal(writes.length, 0);
});

test('설정 없는 Android·Expo Go·웹은 등록하지 않고 설정된 Android 앱은 PUT을 보낸다', async () => {
  const { api, calls, constants, modules } = fixture();
  api.activatePushSession('A');
  assert.match(api.remotePushUnavailableReason(), /이 Android 빌드/);
  assert.equal(await api.syncPushDevice('A'), null);
  constants.expoConfig.extra.androidPushConfigured = true;
  constants.executionEnvironment = 'storeClient';
  assert.equal(await api.syncPushDevice('A'), null);
  constants.executionEnvironment = 'standalone';
  modules['react-native'].Platform.OS = 'web';
  assert.equal(await api.syncPushDevice('A'), null);
  assert.deepEqual(calls, []);
  modules['react-native'].Platform.OS = 'android';
  assert.equal((await api.syncPushDevice('A')).registered, true);
  await api.pauseDeviceSync('A');
  await api.detachPushDevice('A');
  assert.deepEqual(calls, [['PUT', 'A', '/api/v1/users/me/devices'], ['DELETE', 'A', '/api/v1/users/me/devices/test-install']]);
});

test('늦게 도착한 이전 계정의 토큰은 서버에 등록하지 않고 인증 만료 시 단말 수신을 해제한다', async () => {
  const { api, calls, constants, notifications, backend } = fixture();
  constants.expoConfig.extra.androidPushConfigured = true;
  const pending = Promise.withResolvers();
  const started = Promise.withResolvers();
  notifications.getExpoPushTokenAsync = () => { started.resolve(); return pending.promise; };
  api.activatePushSession('old');
  const sync = api.syncPushDevice('old');
  await started.promise;
  await api.pauseDeviceSync('old');
  backend.backendRequest = async () => { throw new BackendError('만료', 401); };
  assert.equal(await api.detachPushDevice('old'), false);
  await api.stopExpiredSessionPush();
  pending.resolve({ data: 'test-push-token' });
  assert.equal(await sync, null);
  assert.deepEqual(calls, [['auto', false], ['unregister'], ['auto', false], ['unregister']]);
  api.activatePushSession('new');
  backend.backendRequest = async (token, path, decode) => {
    calls.push(['PUT', token, path]);
    return decode({ deviceId: 'test-id', deviceUuid: 'test-install', notificationPermission: true, isActive: true, pushTokenRegistered: true });
  };
  assert.equal((await api.syncPushDevice('new')).registered, true);
  assert.deepEqual(calls.at(-1), ['PUT', 'new', '/api/v1/users/me/devices']);
});
