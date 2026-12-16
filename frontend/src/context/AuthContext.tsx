/**
 * 모바일은 기기 보안 저장소의 갱신 토큰으로 로그인 상태를 복원합니다.
 * 웹은 탭 메모리만 사용합니다. 어느 환경에서도 비밀번호를 저장하지 않습니다.
 */
import { createContext, useContext, useRef, useState, useCallback, useEffect, type ReactNode } from 'react';
import { Alert, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { login, logout, type LoginResult } from '../services/auth';
import { closeSession, openSession, restoreSession, type ClientSession, type RefreshStore } from '../services/authSession';
import { clearKakaoWebFlow, getKakaoWebFlow } from '../services/kakao';
import { detachPushDevice, pauseDeviceSync, resumeDeviceSync, stopExpiredSessionPush } from '../services/notificationApi';

const loginKey = 'leren.login.v1';
const mobileStore: RefreshStore | null = Platform.OS === 'android' || Platform.OS === 'ios' ? {
  read: () => SecureStore.getItemAsync(loginKey),
  write: value => SecureStore.setItemAsync(loginKey, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
  remove: () => SecureStore.deleteItemAsync(loginKey),
  onWriteError: () => Alert.alert('자동 로그인을 저장하지 못했어요', '현재 학습은 계속할 수 있어요. 앱을 다시 열면 로그인이 필요할 수 있어요.'),
} : null;

async function stopPreviousPush() {
  try { await stopExpiredSessionPush(); }
  catch {
    Alert.alert('기기 알림을 확인해 주세요', '이 기기의 알림 해제를 확인하지 못했어요. 기기 설정에서 알림을 끌 수 있어요.');
  }
}

interface AuthState {
  session: ClientSession | null;
  restoration: 'checking' | 'failed' | 'retrying' | 'forgetting' | 'ready';
  retryRestore: () => void;
  forgetLogin: () => Promise<void>;
  sessionRevision: number;
  returningName?: string;
  signIn: (email: string, password: string) => Promise<void>;
  completeSignup: (result: LoginResult) => Promise<void>;
  startKakaoSignIn: () => Promise<void>;
  finishKakaoSignIn: () => Promise<void>;
  signOut: (nickname?: string) => Promise<void>;
  reauthenticate: () => Promise<void>;
}
const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<ClientSession | null>(null);
  const [restoration, setRestoration] = useState<AuthState['restoration']>(mobileStore ? 'checking' : 'ready');
  const [sessionRevision, setSessionRevision] = useState(0);
  const [returningName, setReturningName] = useState<string>();
  const pending = useRef(false);
  const currentSession = useRef<ClientSession | null>(null);
  const kakaoCompletion = useRef<Promise<void> | null>(null);

  useEffect(() => {
    if (!mobileStore || (restoration !== 'checking' && restoration !== 'retrying')) return;
    let cancelled = false;
    void restoreSession(mobileStore, stopPreviousPush).then(view => {
      if (cancelled) return;
      currentSession.current = view;
      setSession(view);
      if (view) setSessionRevision(1);
      setRestoration('ready');
    }, () => { if (!cancelled) setRestoration('failed'); });
    return () => { cancelled = true; };
  }, [restoration]);

  const retryRestore = () => {
    if (!pending.current && restoration === 'failed') setRestoration('retrying');
  };
  // 연결 실패 시에는 저장한 로그인을 유지합니다. 사용자가 직접 새 로그인을 선택할 때만 해제합니다.
  const forgetLogin = async () => {
    if (!mobileStore || pending.current || restoration !== 'failed') return;
    pending.current = true;
    setRestoration('forgetting');
    try {
      await mobileStore.remove();
      await stopPreviousPush();
      setRestoration('ready');
    } catch {
      setRestoration('failed');
      Alert.alert('자동 로그인을 해제하지 못했어요', '기기 잠금을 해제한 뒤 다시 시도해 주세요.');
    } finally { pending.current = false; }
  };

  // 로그아웃은 서버의 전체 기기 해제를, 계정 전환은 이 설치의 기기 해제만 요청합니다.
  const disconnectSession = useCallback(async (previous: ClientSession, reason: 'logout' | 'switch') => {
    await pauseDeviceSync(previous.accessToken);
    try {
      const deactivate = reason === 'logout' ? logout : detachPushDevice;
      await closeSession(previous, deactivate, reason === 'logout' ? stopPreviousPush : stopExpiredSessionPush);
    } catch (error) {
      resumeDeviceSync(previous.accessToken);
      throw error;
    }
  }, []);

  // 로그인·가입·카카오가 모두 같은 세션을 시작하고, 계정이 바뀔 때만 하위 화면을 교체합니다.
  const startSession = useCallback(async (result: LoginResult) => {
    const previous = currentSession.current;
    if (previous) await disconnectSession(previous, 'switch');
    const next = await openSession(result, mobileStore);
    currentSession.current = next;
    setSession(next);
    setSessionRevision(value => value + 1);
  }, [disconnectSession]);

  const completeSignup = async (result: LoginResult) => {
    if (pending.current) throw new Error('인증 요청을 처리하고 있어요. 잠시 후 다시 시도해 주세요.');
    pending.current = true;
    kakaoCompletion.current = null;
    try { await startSession(result); } finally { pending.current = false; }
  };

  /** 웹은 같은 탭으로 이동하고, 모바일은 인증 창의 복귀 결과를 기다려 세션을 반영합니다. */
  const startKakaoSignIn = async () => {
    if (pending.current) throw new Error('인증 요청을 처리하고 있어요. 잠시 후 다시 시도해 주세요.');
    pending.current = true;
    kakaoCompletion.current = null;
    try {
      if (Platform.OS === 'web') { await getKakaoWebFlow().begin(); return; }
      // Router 콜백과 시작 화면이 같은 Promise를 기다리므로 exchange·세션 반영이 중복되지 않습니다.
      kakaoCompletion.current = (async () => {
        const { signInWithKakaoNative } = await import('../services/kakaoNative');
        const result = await signInWithKakaoNative();
        await startSession(result);
      })();
      await kakaoCompletion.current;
    } finally { pending.current = false; }
  };

  /** 콜백 화면이 재실행돼도 세션 반영과 일회용 코드 교환은 한 번만 처리합니다. */
  const finishKakaoSignIn = useCallback((): Promise<void> => {
    if (kakaoCompletion.current) return kakaoCompletion.current;
    if (Platform.OS !== 'web') return Promise.reject(new Error('이 앱에서 시작한 로그인 정보가 없어요. 로그인 화면에서 다시 시작해 주세요.'));
    kakaoCompletion.current = (async () => {
      if (pending.current) throw new Error('다른 인증 요청을 처리하고 있어요.');
      pending.current = true;
      try {
        const result = await getKakaoWebFlow().finish();
        await startSession(result);
      } finally { clearKakaoWebFlow(); pending.current = false; }
    })();
    return kakaoCompletion.current;
  }, [startSession]);

  const signIn = async (email: string, password: string) => {
    if (pending.current) throw new Error('인증 요청을 처리하고 있어요. 잠시 후 다시 시도해 주세요.');
    pending.current = true;
    try {
      const result = await login(email, password);
      await startSession(result);
    } finally { pending.current = false; }
  };

  const endSession = async (reason: 'logout' | 'switch', nickname?: string) => {
    if (!session) return;
    if (pending.current) throw new Error('인증 요청을 처리하고 있어요. 잠시 후 다시 시도해 주세요.');
    pending.current = true;
    try {
      await disconnectSession(session, reason);
      kakaoCompletion.current = null;
      // 프로필을 편집한 뒤에는 로그인할 때의 옛 이름 대신 최근에 확인한 닉네임으로 인사합니다.
      setReturningName(nickname?.trim() || session.user.nickname);
      currentSession.current = null;
      setSession(null);
      setSessionRevision((value) => value + 1);
    } finally { pending.current = false; }
  };

  // 만료된 세션에서 다시 로그인할 때는 이 기기만 분리해 다른 기기의 알림을 유지합니다.
  const signOut = (nickname?: string) => endSession('logout', nickname);
  const reauthenticate = () => endSession('switch');
  return <AuthContext.Provider value={{ session, restoration, retryRestore, forgetLogin, returningName, sessionRevision, signIn, completeSignup, startKakaoSignIn, finishKakaoSignIn, signOut, reauthenticate }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('AuthProvider 안에서 사용해 주세요.');
  return context;
}
