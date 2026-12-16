/**
 * 실제 이메일 로그인·로그아웃과 현재 사용자/토큰을 관리합니다.
 * 비밀번호는 보관하지 않으며 토큰은 메모리에만 둡니다. 새로고침·앱 재시작 후에는 다시 로그인합니다.
 */
import { createContext, useContext, useRef, useState, useCallback, type ReactNode } from 'react';
import { Alert, Platform } from 'react-native';
import { endSessionWithRefresh, login, logout, type LoginResult } from '../services/auth';
import { clearKakaoWebFlow, getKakaoWebFlow } from '../services/kakao';
import { detachPushDevice, pauseDeviceSync, resumeDeviceSync, stopExpiredSessionPush } from '../services/notificationApi';

interface AuthState {
  session: LoginResult | null;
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
  const [session, setSession] = useState<LoginResult | null>(null);
  const [sessionRevision, setSessionRevision] = useState(0);
  const [returningName, setReturningName] = useState<string>();
  const pending = useRef(false);
  const currentSession = useRef<LoginResult | null>(null);
  const kakaoCompletion = useRef<Promise<void> | null>(null);

  // 로그아웃은 서버의 전체 기기 해제를, 계정 전환은 이 설치의 기기 해제만 요청합니다.
  const disconnectSession = useCallback(async (previous: LoginResult, reason: 'logout' | 'switch') => {
    let retrySession = previous;
    await pauseDeviceSync(previous.accessToken);
    try {
      const deactivate = reason === 'logout' ? logout : detachPushDevice;
      const confirmed = await endSessionWithRefresh(previous, deactivate, rotated => { retrySession = rotated; });
      if (!confirmed) {
        try { await stopExpiredSessionPush(); }
        catch (error) {
          if (reason === 'switch') throw error;
          Alert.alert('기기 알림을 확인해 주세요', '로그인 정보가 만료되어 이 기기의 알림 해제를 확인하지 못했어요. 기기 설정에서 알림을 끌 수 있어요.');
        }
      }
    } catch (error) {
      // 토큰이 이미 회전한 뒤 요청이 실패해도 유효한 새 토큰으로 다시 시도합니다.
      currentSession.current = retrySession;
      setSession(retrySession);
      resumeDeviceSync(retrySession.accessToken);
      throw error;
    }
  }, []);

  // 로그인이나 가입으로 받은 세션은 같은 초기화 경로를 거쳐 메모리에만 반영합니다.
  const startSession = useCallback(async (result: LoginResult) => {
    const previous = currentSession.current;
    if (previous && previous.user.userId !== result.user.userId) await disconnectSession(previous, 'switch');
    currentSession.current = result;
    setSession(result);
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
  return <AuthContext.Provider value={{ session, returningName, sessionRevision, signIn, completeSignup, startKakaoSignIn, finishKakaoSignIn, signOut, reauthenticate }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('AuthProvider 안에서 사용해 주세요.');
  return context;
}
