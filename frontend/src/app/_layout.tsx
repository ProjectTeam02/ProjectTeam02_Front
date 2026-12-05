
/** 공통 진입점: 글꼴·인증·회원 상태와 정식 서버 화면의 접근 제어를 구성합니다. */
import { useEffect } from 'react';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';

import { NotoSansKR_400Regular } from '@expo-google-fonts/noto-sans-kr/400Regular';
import { NotoSansKR_500Medium } from '@expo-google-fonts/noto-sans-kr/500Medium';
import { NotoSansKR_700Bold } from '@expo-google-fonts/noto-sans-kr/700Bold';
import { PixelifySans_700Bold } from '@expo-google-fonts/pixelify-sans/700Bold';

import { LearningProgressProvider } from '../context/LearningProgressContext';
import { LearningContentProvider } from '../context/LearningContentContext';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { BackendProfileProvider } from '../context/BackendProfileContext';
import { COLORS } from '../constants/theme';
import { registerAndroidPushDevice } from '../services/pushDevice';

const DEVICE_UUID_KEY = 'leren.notifications.deviceUuid.v1';

export default function RootLayout() {
  const [loaded, error] = useFonts({
    NotoSansKR_400Regular,
    NotoSansKR_500Medium,
    NotoSansKR_700Bold,
    PixelifySans_700Bold,
  });

  if (!loaded && !error) {
    return (
      <View style={s.loading}>
        <ActivityIndicator color={COLORS.primary} />
        <Text>화면을 준비하고 있어요.</Text>
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <LearningContentProvider>
          <AuthenticatedScreens />
        </LearningContentProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

/**
 * 이미 기기 등록을 시도했고 알림 권한이 허용된 경우에만
 * 로그인 후 푸시 토큰을 자동 갱신합니다.
 *
 * 처음 사용하는 사용자에게 권한 팝업을 자동으로 띄우지 않습니다.
 */
function AuthenticatedScreens() {
  const { session, sessionRevision } = useAuth();
  const accessToken = session?.accessToken;

  useEffect(() => {
    if (Platform.OS !== 'android' || !accessToken) {
      return;
    }

    let cancelled = false;

    const syncPushDevice = async () => {
      // 등록 버튼을 누른 적이 있는 설치인지 확인
      const savedDeviceUuid =
        await SecureStore.getItemAsync(DEVICE_UUID_KEY);

      if (!savedDeviceUuid || cancelled) {
        return;
      }

      // 로그인만으로 권한 팝업을 띄우지 않음
      const permission =
        await Notifications.getPermissionsAsync();

      if (!permission.granted || cancelled) {
        return;
      }

      // 현재 로그인한 계정의 토큰으로 기기 등록 갱신
      await registerAndroidPushDevice(accessToken);
    };

    void syncPushDevice().catch(() => {
      // 자동 등록 실패가 로그인이나 앱 실행을 막지 않도록 처리
      // 사용자는 알림 설정 화면에서 다시 등록할 수 있음
    });

    return () => {
      cancelled = true;
    };
  }, [accessToken, sessionRevision]);

  return (
    <BackendProfileProvider key={sessionRevision}>
      <LearningProgressProvider>
        <StatusBar style="dark" />

        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: {
              backgroundColor: COLORS.surface,
            },
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="login" />
          <Stack.Screen name="signup" />
          <Stack.Screen name="reset-password" />
          <Stack.Screen name="jobs" />
          <Stack.Screen name="auth/callback" />

          <Stack.Protected guard={!!session}>
            {[
              'home',
              'explore',
              'steps',
              'lesson',
              'quiz',
              'result',
              'review',
              'tutor',
              'mypage',
              'calendar',
              'statistics',
              'wardrobe',
              'shop',
              'settings',
              'profile',
              'notifications',
              'connections',
            ].map((name) => (
              <Stack.Screen key={name} name={name} />
            ))}
          </Stack.Protected>
        </Stack>
      </LearningProgressProvider>
    </BackendProfileProvider>
  );
}

const s = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: COLORS.surface,
  },
});
