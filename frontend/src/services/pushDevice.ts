
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';

import { backendRequest, object } from './backend';

const DEVICE_UUID_KEY = 'leren.notifications.deviceUuid.v1';
const DEVICES_API = '/api/v1/users/me/devices';

async function getOrCreateDeviceUuid(): Promise<string> {
  const savedUuid = await SecureStore.getItemAsync(DEVICE_UUID_KEY);

  if (savedUuid) {
    return savedUuid;
  }

  const newUuid = Crypto.randomUUID();
  await SecureStore.setItemAsync(DEVICE_UUID_KEY, newUuid);
  return newUuid;
}

function deviceDecoder(value: unknown) {
  const data = object(value);

  if (
    typeof data.deviceUuid !== 'string' ||
    typeof data.notificationPermission !== 'boolean' ||
    typeof data.pushTokenRegistered !== 'boolean'
  ) {
    throw new Error('기기 등록 응답 형식이 올바르지 않습니다.');
  }

  return {
    deviceUuid: data.deviceUuid,
    notificationPermission: data.notificationPermission,
    pushTokenRegistered: data.pushTokenRegistered,
  };
}

export async function registerAndroidPushDevice(accessToken: string) {
  if (Platform.OS !== 'android') {
    throw new Error('현재 안드로이드 기기만 지원합니다.');
  }

  if (!Device.isDevice) {
    throw new Error('갤럭시 실기기에서 테스트해 주세요.');
  }

  // Android에서는 푸시 토큰 발급 전에 알림 채널이 필요합니다.
  await Notifications.setNotificationChannelAsync('default', {
    name: '학습 알림',
    importance: AndroidImportance.HIGH,  });

  const currentPermission = await Notifications.getPermissionsAsync();

  const permission = currentPermission.granted
    ? currentPermission
    : await Notifications.requestPermissionsAsync();

  const deviceUuid = await getOrCreateDeviceUuid();

  // 권한을 거부한 기기는 기존 토큰을 해제합니다.
  if (!permission.granted) {
    return backendRequest(accessToken, DEVICES_API, deviceDecoder, {
      method: 'PUT',
      body: {
        deviceUuid,
        platform: 'ANDROID',
        notificationPermission: false,
        pushToken: null,
      },
    });
  }

  const projectId =
    Constants.easConfig?.projectId ??
    Constants.expoConfig?.extra?.eas?.projectId;

  if (typeof projectId !== 'string' || !projectId) {
    throw new Error('Expo EAS 프로젝트 ID가 없습니다.');
  }

  const pushToken = (
    await Notifications.getExpoPushTokenAsync({ projectId })
  ).data;

  return backendRequest(accessToken, DEVICES_API, deviceDecoder, {
    method: 'PUT',
    body: {
      deviceUuid,
      platform: 'ANDROID',
      notificationPermission: true,
      pushToken,
    },
  });
}
