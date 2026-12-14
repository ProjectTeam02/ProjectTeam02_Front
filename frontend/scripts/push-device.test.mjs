/** 단말과 서버를 대역으로 바꿔 권한 요청, 만료, 계정 전환 중 기기 등록의 순서를 확인합니다. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { BackendError } from '../src/services/backend.ts';

const source = readFileSync(new URL('../src/services/notificationApi.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

function fixture() {
  const calls = [];
  const constants = { executionEnvironment: 'standalone', expoConfig: { extra: { androidPushConfigured: false, eas: { projectId: 'test' } } } };
  const notifications = {
    AndroidImportance: { HIGH: 4 }, IosAuthorizationStatus: { PROVISIONAL: 3 },
    setNotificationChannelAsync: async () => {},
    getPermissionsAsync: async () => ({ granted: true, canAskAgain: true }),
    getExpoPushTokenAsync: async () => ({ data: 'test-push-token' }),
    setAutoServerRegistrationEnabledAsync: async enabled => { calls.push(['auto', enabled]); },
    unregisterForNotificationsAsync: async () => { calls.push(['unregister']); },
  };
  const backend = { BackendError, object: value => value, str: value => value, bool: value => value,
    backendRequest: async (token, path, decode, { method, body }) => {
      calls.push([method, token, path]);
      return decode(method === 'DELETE' ? { deviceUuid: 'test-install', isActive: false } :
        { ...body, deviceId: 'test-id', isActive: true, pushTokenRegistered: true });
    } };
  const modules = {
    'react-native': { Platform: { OS: 'android' } },
    'expo-constants': { __esModule: true, default: constants, ExecutionEnvironment: { StoreClient: 'storeClient' } },
    'expo-device': { isDevice: true }, 'expo-crypto': {}, 'expo-secure-store': { getItemAsync: async () => 'test-install' },
    'expo-notifications': notifications, './backend': backend,
  };
  const context = { exports: {}, require: name => { assert.ok(name in modules, name); return modules[name]; }, setTimeout, clearTimeout };
  vm.runInNewContext(outputText, context);
  return { api: context.exports, calls, constants, notifications, backend, modules };
}

test('설정 없는 Android·Expo Go·웹은 등록하지 않고 설정된 실제 기기만 PUT을 보낸다', async () => {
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
