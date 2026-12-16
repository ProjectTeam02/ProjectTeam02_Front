/** OS 알림 권한과 Android 학습 알림 채널 상태에 맞춰 서버의 기기별 Expo 푸시 토큰을 갱신합니다. */
import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import type { DevicePushToken, NotificationPermissionsStatus } from 'expo-notifications';
import { BackendError, backendRequest, object, bool, str } from './backend';

const DEVICE_PATH = '/api/v1/users/me/devices';
const DEVICE_UUID_KEY = 'leren-device-uuid';

export type PushPermission = { granted: boolean; canAskAgain: boolean };
export type PushRegistration = PushPermission & { registered: boolean };

export function remotePushUnavailableReason(): string | null {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return '웹에서는 설정만 저장돼요. 설치한 앱에서 알림을 허용해 주세요.';
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return 'Expo Go에서는 푸시를 받을 수 없어요. 설치한 Leren 앱을 이용해 주세요.';
  // Google Play 서비스가 있는 Android 에뮬레이터는 실제 토큰 발급 결과로 수신 가능 여부를 확인합니다.
  if (Platform.OS === 'ios' && !Device.isDevice) return 'iOS에서는 실제 기기에 설치한 앱을 이용해 주세요.';
  if (Platform.OS === 'android' && Constants.expoConfig?.extra?.androidPushConfigured !== true) {
    return '이 Android 빌드에는 푸시 알림 설정이 포함되지 않았어요.';
  }
  return null;
}

let uuidTask: Promise<string> | undefined;
function getDeviceUuid(): Promise<string> {
  if (!uuidTask) {
    uuidTask = (async () => {
      const stored = await SecureStore.getItemAsync(DEVICE_UUID_KEY);
      if (stored) return stored;
      const uuid = Crypto.randomUUID();
      await SecureStore.setItemAsync(DEVICE_UUID_KEY, uuid);
      return uuid;
    })().catch(error => { uuidTask = undefined; throw error; });
  }
  return uuidTask;
}

const deviceDecoder = (value: unknown) => {
  const data = object(value);
  return {
    deviceId: str(data.deviceId),
    deviceUuid: str(data.deviceUuid),
    notificationPermission: bool(data.notificationPermission),
    pushTokenRegistered: bool(data.pushTokenRegistered),
    isActive: bool(data.isActive),
  };
};

// 세션 세대가 바뀌면 이전 권한/토큰 조회가 뒤늦게 완료되어도 등록하지 않습니다.
let activeToken: string | null = null;
let generation = 0;
let permissionRequestVersion = 0;
let queue: Promise<unknown> = Promise.resolve();
let activeWrite: Promise<unknown> | null = null;
let nativePushStopped = false;
let nativeStop: Promise<void> | null = null;

/** 전체 끄기 저장 전에 예약한 권한 창만 무효화합니다. 세션과 기기 등록 대기열은 유지합니다. */
export function cancelPendingPushPermission(): void {
  permissionRequestVersion += 1;
}

export function activatePushSession(accessToken: string): void {
  if (activeToken === accessToken) return;
  activeToken = accessToken;
  generation += 1;
  queue = Promise.resolve();
}

export function deactivatePushSession(accessToken: string): void {
  if (activeToken !== accessToken) return;
  activeToken = null;
  generation += 1;
  queue = Promise.resolve();
}

/** 로그아웃 전에 새 등록을 막고, 이미 전송한 PUT만 종료될 때까지 기다립니다. */
export async function pauseDeviceSync(accessToken: string): Promise<void> {
  deactivatePushSession(accessToken);
  if (activeWrite) await activeWrite.catch(() => undefined);
}

export function resumeDeviceSync(accessToken: string): void {
  activatePushSession(accessToken);
}

/** 두 인증 토큰이 모두 만료되어 서버 기기를 해제할 수 없을 때 이 설치의 네이티브 수신을 중단합니다. */
export async function stopExpiredSessionPush(): Promise<void> {
  if (remotePushUnavailableReason()) return;
  nativePushStopped = true;
  if (!nativeStop) {
    nativeStop = (async () => {
      const notifications = await import('expo-notifications');
      try { await notifications.setAutoServerRegistrationEnabledAsync(false); }
      finally { await notifications.unregisterForNotificationsAsync(); }
    })().finally(() => { nativeStop = null; });
  }
  await nativeStop;
}

/** 계정을 바로 바꿀 때는 이전 계정의 다른 기기를 유지하고 이 설치만 해제합니다. */
export async function detachPushDevice(accessToken: string): Promise<boolean> {
  if (remotePushUnavailableReason()) return true;
  const uuid = await SecureStore.getItemAsync(DEVICE_UUID_KEY);
  if (!uuid) return true;
  try {
    await backendRequest(accessToken, `${DEVICE_PATH}/${encodeURIComponent(uuid)}`, value => {
      const result = object(value);
      if (result.deviceUuid !== uuid || result.isActive !== false) throw new Error('이전 계정의 기기 해제를 확인하지 못했어요.');
    }, { method: 'DELETE' });
    return true;
  } catch (error) {
    if (!(error instanceof BackendError) || error.status !== 401) throw error;
    return false;
  }
}

function withTimeout<T>(task: Promise<T>, milliseconds: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('푸시 토큰 발급 시간이 초과되었어요. 다시 시도해 주세요.')), milliseconds);
  });
  return Promise.race([task, timeout]).finally(() => clearTimeout(timer));
}

async function registerDevice(
  accessToken: string,
  requestVersion: number | null,
  isCurrent: () => boolean,
  onPermission: (permission: PushPermission) => void,
  devicePushToken?: DevicePushToken,
): Promise<PushRegistration | null> {
  if (!isCurrent() || remotePushUnavailableReason()) return null;
  const Notifications = await import('expo-notifications');
  if (!isCurrent()) return null;

  // Android 13 이상에서는 권한 요청 전에 알림 채널을 준비합니다.
  let channelBlocked = false;
  if (Platform.OS === 'android') {
    const channel = await Notifications.setNotificationChannelAsync('default', {
      name: '학습 알림', importance: Notifications.AndroidImportance.HIGH, sound: 'default',
    });
    // OS가 돌려준 실제 채널 설정을 매번 확인합니다. 채널 미지원 기기(null)는 앱 권한만 적용합니다.
    channelBlocked = channel?.importance === Notifications.AndroidImportance.NONE;
  }
  if (!isCurrent()) return null;

  const granted = (permission: NotificationPermissionsStatus) =>
    permission.granted || permission.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
  let permission = await Notifications.getPermissionsAsync();
  if (!isCurrent()) return null;
  // 권한 조회 도중에도 전체 끄기가 저장될 수 있어 시스템 창을 열기 직전에 확인합니다.
  if (!channelBlocked && requestVersion === permissionRequestVersion && !granted(permission) && permission.canAskAgain) {
    permission = await Notifications.requestPermissionsAsync();
  }
  if (!isCurrent()) return null;
  // 개별 채널은 앱 권한 팝업으로 복구할 수 없으므로 기기 설정으로 안내하고 기존 토큰을 비웁니다.
  const permissionState = channelBlocked
    ? { granted: false, canAskAgain: false }
    : { granted: granted(permission), canAskAgain: permission.canAskAgain };
  onPermission(permissionState);
  const deviceUuid = await getDeviceUuid();
  if (!isCurrent()) return null;

  let pushToken: string | null = null;
  if (permissionState.granted) {
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (typeof projectId !== 'string' || !projectId) throw new Error('Expo 프로젝트 ID가 설정되지 않았어요.');
    if (nativeStop) await nativeStop;
    if (!isCurrent()) return null;
    nativePushStopped = false;
    const tokenRequest = Notifications.getExpoPushTokenAsync({
      projectId, ...(devicePushToken ? { devicePushToken } : {}),
    }).then(async token => {
      // SDK는 토큰 조회 성공 시 자동 갱신을 다시 켭니다. 로그아웃 뒤 늦게 완료된 경우 수신 중단을 다시 적용합니다.
      if (nativePushStopped) await stopExpiredSessionPush();
      return token;
    });
    try {
      const result = await withTimeout(tokenRequest, 20000);
      if (!result.data?.trim()) throw new Error('푸시 토큰을 받지 못했어요.');
      pushToken = result.data;
    } catch (error) {
      if (Platform.OS === 'android' && !Device.isDevice) {
        throw new Error('푸시 토큰을 받지 못했어요. 에뮬레이터의 Google Play 서비스와 인터넷 연결을 확인해 주세요.');
      }
      throw error;
    }
  }
  if (!isCurrent()) return null;
  // 이전 세션이 시작한 PUT과 겹치지 않게 한 뒤 세션을 다시 확인합니다.
  if (activeWrite) await activeWrite.catch(() => undefined);
  if (!isCurrent()) return null;

  // 권한 거부/해제는 실제 상태를 기록하고 기존 푸시 토큰을 명시적으로 제거합니다.
  const write = backendRequest(accessToken, DEVICE_PATH, deviceDecoder, {
    method: 'PUT',
    body: {
      deviceUuid,
      platform: Platform.OS === 'ios' ? 'IOS' : 'ANDROID',
      notificationPermission: permissionState.granted,
      pushToken,
      osVersion: Device.osVersion?.slice(0, 30) ?? null,
      appVersion: Constants.expoConfig?.version?.slice(0, 30) ?? null,
      deviceModel: Device.modelName?.slice(0, 100) ?? null,
    },
  });
  activeWrite = write;
  try {
    const result = await write;
    if (!isCurrent()) return null;
    if (result.deviceUuid !== deviceUuid || result.notificationPermission !== permissionState.granted ||
        !result.isActive || result.pushTokenRegistered !== permissionState.granted) {
      throw new Error('서버의 기기 등록 상태가 요청과 일치하지 않아요. 다시 시도해 주세요.');
    }
    return { ...permissionState, registered: permissionState.granted && result.pushTokenRegistered };
  } finally {
    if (activeWrite === write) activeWrite = null;
  }
}

/** 같은 세션의 등록은 순서대로 처리합니다. 오래된 세션의 대기 작업은 실행하지 않습니다. */
export function syncPushDevice(
  accessToken: string,
  requestPermission = false,
  onPermission: (permission: PushPermission) => void = () => {},
  devicePushToken?: DevicePushToken,
): Promise<PushRegistration | null> {
  const captured = generation;
  const isCurrent = () => activeToken === accessToken && generation === captured;
  // 요청을 등록한 시점의 버전을 보관합니다. 자동 동기화는 항상 권한 창을 생략합니다.
  const requestVersion = requestPermission ? permissionRequestVersion : null;
  const task = queue.then(() => registerDevice(accessToken, requestVersion, isCurrent, onPermission, devicePushToken));
  queue = task.catch(() => undefined);
  return task;
}
