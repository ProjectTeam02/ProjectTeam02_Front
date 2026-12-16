/** 공통 진입점: 글꼴·인증·회원 상태와 정식 서버 화면의 접근 제어를 구성합니다. */
import { useFonts } from 'expo-font';
import { Stack, router, usePathname } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Platform } from 'react-native';
import LerenLaunchScreen from '../components/ui/LerenLaunchScreen';
import { NavigationMotionProvider, tabRoutes } from '../components/ui/NavigationMotion';
import { TutorDraftProvider } from '../screens/tutor/TutorDraftContext';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { SafeAreaProvider } from 'react-native-safe-area-context';
// 사용하는 굵기만 가져와 앱에 불필요한 한글 글꼴 파일이 함께 묶이지 않게 합니다.
import { NotoSansKR_400Regular } from '@expo-google-fonts/noto-sans-kr/400Regular';
import { NotoSansKR_500Medium } from '@expo-google-fonts/noto-sans-kr/500Medium';
import { NotoSansKR_700Bold } from '@expo-google-fonts/noto-sans-kr/700Bold';
import { PixelifySans_700Bold } from '@expo-google-fonts/pixelify-sans/700Bold';
import { LearningProgressProvider } from '../context/LearningProgressContext';
import { LearningContentProvider } from '../context/LearningContentContext';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { BackendProfileProvider, useBackendProfile } from '../context/BackendProfileContext';
import { PushNotificationProvider } from '../context/PushNotificationContext';
import { remotePushUnavailableReason } from '../services/notificationApi';
import { createReminderNavigation, type ReminderPath } from '../services/reminderNavigation';
import { COLORS } from '../constants/theme';
export default function RootLayout() {
  const [loaded, error] = useFonts({ NotoSansKR_400Regular, NotoSansKR_500Medium, NotoSansKR_700Bold, PixelifySans_700Bold });
  // 글꼴 준비가 끝나면 시작 화면 뒤에서 바로 앱을 구성한다. 로그인·화면 전환 시에는 재생하지 않는다.
  const ready = loaded || !!error;
  return <>
    {ready && <SafeAreaProvider><AuthProvider><LearningContentProvider><AuthenticatedScreens /></LearningContentProvider></AuthProvider></SafeAreaProvider>}
    <LerenLaunchScreen ready={ready} />
  </>;
}

/** 주소 직접 입력이나 뒤로 가기로 인증 없이 학습 화면에 들어가지 않게 합니다. 서버 권한 검사와는 별도입니다. */
function AuthenticatedScreens() {
  const { session, sessionRevision } = useAuth();
  const reduced = useReducedMotion();
  // 인증 상태 변경으로 하위 화면을 다시 만들 때도 최초 로그인 대기 중인 알림은 유지합니다.
  const [reminders] = useState(createReminderNavigation);
  return <BackendProfileProvider key={sessionRevision}><PushNotificationProvider><LearningProgressProvider><InitialJobGate reminders={reminders} /><StatusBar style="dark" />
    {/* 계정별로 교체되는 범위 안에 두어 탭 이동 중인 초안만 메모리에 유지합니다. */}
    <TutorDraftProvider><NavigationMotionProvider>
      <Stack screenListeners={Platform.OS === 'web' ? {
        // 접근성 트리에서 이전 화면이 숨겨질 때 포커스가 이전 버튼에 남지 않도록 합니다.
        blur: () => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); },
      } : undefined} screenOptions={({ route }) => ({
        headerShown: false, contentStyle: { backgroundColor: COLORS.surface },
        animation: reduced || Platform.OS === 'web' || route.name === 'result' || tabRoutes.some(tab => route.name === tab)
          ? 'none' : 'slide_from_right',
      })}>
        {/* 로그인 전용 경로는 인증이 끝나는 순간 방문 기록에서도 제외합니다. */}
        <Stack.Protected guard={!session}>
          <Stack.Screen name="index" />
          <Stack.Screen name="login" />
          <Stack.Screen name="signup" />
          <Stack.Screen name="auth/callback" />
        </Stack.Protected>
        <Stack.Protected guard={!!session}>
          {['home', 'explore', 'steps', 'lesson', 'quiz', 'result', 'learning-detail', 'review', 'tutor', 'mypage', 'my-learning', 'growth', 'calendar', 'statistics', 'wardrobe', 'shop', 'settings', 'profile', 'notifications', 'connections'].map((name) => <Stack.Screen key={name} name={name} />)}
        </Stack.Protected>
        <Stack.Screen name="reset-password" />
        <Stack.Screen name="jobs" />
      </Stack>
    </NavigationMotionProvider></TutorDraftProvider>
  </LearningProgressProvider></PushNotificationProvider></BackendProfileProvider>;
}
/** 최초 직업 선택을 우선하고, 현재 회원의 프로필이 확인된 뒤에만 알림 목적지를 엽니다. */
function InitialJobGate({ reminders }: { reminders: ReturnType<typeof createReminderNavigation> }) {
  const { session, sessionRevision } = useAuth();
  const profile = useBackendProfile();
  const pathname = usePathname();

  // 네이티브 리스너가 설치된 시점과 관계없이 클릭 당시의 계정과 경로를 사용합니다.
  const openReminder = useEffectEvent((path?: ReminderPath) => {
    const account = { userId: session?.user.userId ?? null, revision: sessionRevision };
    if (path) reminders.queue(path, account);
    const ready = profile.status === 'success' && profile.data?.userId === account.userId && !!profile.data?.characterClass;
    const destination = reminders.take({ ...account, pathname, ready });
    if (destination === '/login') router.replace('/login');
    else if (destination) router.push(destination);
  });

  useEffect(() => {
    if (remotePushUnavailableReason()) return;
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void import('expo-notifications').then(source => {
      if (!cancelled) unsubscribe = reminders.subscribe(source, path => openReminder(path));
    }).catch(() => {
      // 네이티브 알림 모듈이 없더라도 기존 로그인과 화면 이동은 계속 허용합니다.
    });
    return () => { cancelled = true; unsubscribe?.(); };
  }, [reminders]);

  useEffect(() => {
    if (session && profile.status === 'success' && profile.data?.characterClass === null && pathname !== '/jobs') {
      router.replace('/jobs');
      return;
    }
    openReminder();
  }, [session, profile.status, profile.data, pathname]);
  return null;
}
