/** 공통 진입점: 글꼴·인증·회원 상태와 정식 서버 화면의 접근 제어를 구성합니다. */
import { useFonts } from 'expo-font';
import { Stack, router, usePathname } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Platform, Text, View } from 'react-native';
import LerenButton from '../components/common/LerenButton';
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
import { PushNotificationProvider, usePushNotifications } from '../context/PushNotificationContext';
import { remotePushUnavailableReason } from '../services/notificationApi';
import { createReminderNavigation, type ReminderPath } from '../services/reminderNavigation';
import { COLORS, LAYOUT, TYPOGRAPHY } from '../constants/theme';
export default function RootLayout() {
  const [loaded, error] = useFonts({ NotoSansKR_400Regular, NotoSansKR_500Medium, NotoSansKR_700Bold, PixelifySans_700Bold });
  return <SafeAreaProvider><AuthProvider><AppStartup fontsReady={loaded || !!error} /></AuthProvider></SafeAreaProvider>;
}

/** 복원 결과가 확정된 뒤에만 로그인 경로와 알림 리스너를 엽니다. 장애가 나도 저장된 로그인은 유지합니다. */
function AppStartup({ fontsReady }: { fontsReady: boolean }) {
  const { restoration, retryRestore, forgetLogin } = useAuth();
  const ready = fontsReady && restoration !== 'checking';
  const busy = restoration === 'retrying' || restoration === 'forgetting';
  return <>
    {ready && (restoration === 'ready'
      ? <LearningContentProvider><AuthenticatedScreens /></LearningContentProvider>
      : <View style={{ flex: 1, justifyContent: 'center', padding: LAYOUT.screenPadding, gap: LAYOUT.gap, backgroundColor: COLORS.surface }}>
        <Text style={{ ...TYPOGRAPHY.heading, color: COLORS.ink }}>로그인 상태를 확인하지 못했어요</Text>
        <Text style={{ ...TYPOGRAPHY.body, color: COLORS.muted }}>연결을 확인하고 다시 시도해 주세요. 저장한 로그인은 그대로 남아 있어요.</Text>
        <LerenButton title="다시 시도" loading={restoration === 'retrying'} disabled={busy} onPress={retryRestore} />
        <LerenButton title="자동 로그인 해제하고 다시 로그인" variant="secondary" loading={restoration === 'forgetting'} disabled={busy} onPress={forgetLogin} />
      </View>)}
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
  const push = usePushNotifications();

  // 네이티브 리스너가 설치된 시점과 관계없이 클릭 당시의 계정과 경로를 사용합니다.
  const openReminder = useEffectEvent((path?: ReminderPath) => {
    const account = { userId: session?.user.userId ?? null, revision: sessionRevision };
    if (path) reminders.queue(path, account);
    const ready = profile.status === 'success' && profile.data?.userId === account.userId && !!profile.data?.characterClass;
    const destination = reminders.take({ ...account, pathname, ready });
    if (destination === '/login') router.replace('/login');
    // 현재 열어 둔 알림 설정을 중복으로 쌓아 저장 전 편집값을 가리지 않습니다.
    else if (destination && !(destination === '/notifications' && pathname === destination)) router.push(destination);
  });

  const openTest = useEffectEvent(async (testId: string) => {
    if (await push.test.confirmTap(testId)) openReminder('/notifications');
  });

  useEffect(() => {
    if (remotePushUnavailableReason()) return;
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void import('expo-notifications').then(source => {
      if (!cancelled) unsubscribe = reminders.subscribe(source, path => openReminder(path), id => { void openTest(id); });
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
