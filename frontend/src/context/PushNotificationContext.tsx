/** 로그인, 앱 복귀 및 토큰 변경에 맞춰 실제 기기 알림을 동기화합니다. */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import type { DevicePushToken } from 'expo-notifications';
import { useAuth } from './AuthContext';
import { usePushTest } from '../hooks/usePushTest';
import {
  activatePushSession,
  cancelPendingPushPermission,
  deactivatePushSession,
  remotePushUnavailableReason,
  syncPushDevice,
  type PushPermission,
  type PushRegistration,
} from '../services/notificationApi';

type PushContextValue = {
  supported: boolean;
  unavailableReason: string | null;
  busy: boolean;
  permissionGranted: boolean | null;
  appGranted: boolean | null;
  channelEnabled: boolean | null;
  test: ReturnType<typeof usePushTest>;
  canAskAgain: boolean;
  registered: boolean;
  error: string;
  refresh: () => Promise<PushRegistration | null>;
  requestPermission: () => Promise<PushRegistration | null>;
  cancelPendingPermission: () => void;
};

const PushContext = createContext<PushContextValue | null>(null);

export function PushNotificationProvider({
  children,
}: {
  children: ReactNode;
}) {
  const { session } = useAuth();
  const accessToken = session?.accessToken;
  const unavailableReason = remotePushUnavailableReason();
  const supported = unavailableReason === null;

  const [permission, setPermission] =
    useState<PushPermission | null>(null);
  const [registered, setRegistered] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const mounted = useRef(false);
  const revision = useRef(0);
  const pendingCount = useRef(0);

  // 서버가 만료된 등록을 거절하면 새 토큰을 연결하기 전까지 발송 버튼을 숨깁니다.
  const test = usePushTest(accessToken, session?.user.userId, supported && registered && !busy && !error, () => {
    setRegistered(false);
    setError('기기 등록이 만료됐어요. 다시 연결해 주세요.');
  });

  const sync = useCallback(
    async (
      ask = false,
      token?: DevicePushToken,
    ): Promise<PushRegistration | null> => {
      if (!accessToken || !supported || !mounted.current) {
        return null;
      }

      const id = ++revision.current;
      pendingCount.current += 1;

      setBusy(true);
      setError('');
      setRegistered(false);
      setPermission(null);

      const isLatest = () =>
        mounted.current && revision.current === id;

      try {
        const result = await syncPushDevice(
          accessToken,
          ask,
          value => {
            if (isLatest()) {
              setPermission(value);
            }
          },
          token,
        );

        if (isLatest() && result) {
          setPermission(result);
          setRegistered(result.registered);
        }

        return result;
      } catch (cause) {
        if (isLatest()) {
          setError(
            cause instanceof Error
              ? cause.message
              : '기기 알림을 연결하지 못했어요.',
          );
        }

        return null;
      } finally {
        pendingCount.current -= 1;

        if (isLatest()) {
          setBusy(false);
        }
      }
    },
    [accessToken, supported],
  );

  useEffect(() => {
    mounted.current = true;

    // 세션 변경 시 상위 Provider가 재생성되므로
    // useEffect 내부에서 상태를 다시 초기화하지 않습니다.
    if (!accessToken || !supported) {
      return () => {
        mounted.current = false;
        revision.current += 1;
      };
    }

    let cancelled = false;
    let tokenSubscription: { remove: () => void } | undefined;

    activatePushSession(accessToken);

    // 초기 알림 동기화를 비동기로 실행합니다.
    // Effect가 종료된 경우에는 실행하지 않습니다.
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void sync();
      }
    });

    const appStateSubscription = AppState.addEventListener(
      'change',
      state => {
        // 권한 팝업 복귀 중 중복 조회를 방지합니다.
        // 실제 앱 설정에서 복귀하면 권한을 다시 조회합니다.
        if (state === 'active' && pendingCount.current === 0) {
          void sync();
        }
      },
    );

    void import('expo-notifications')
      .then(Notifications => {
        if (cancelled) return;

        Notifications.setNotificationHandler({
          handleNotification: async () => ({
            shouldShowBanner: true,
            shouldShowList: true,
            shouldPlaySound: true,
            shouldSetBadge: false,
          }),
        });

        tokenSubscription = Notifications.addPushTokenListener(
          token => {
            void sync(false, token);
          },
        );
      })
      .catch(() => {
        if (!cancelled) {
          setError('알림 수신 기능을 초기화하지 못했어요.');
        }
      });

    return () => {
      cancelled = true;
      mounted.current = false;
      revision.current += 1;

      appStateSubscription.remove();
      tokenSubscription?.remove();

      deactivatePushSession(accessToken);
    };
  }, [accessToken, supported, sync]);

  return (
    <PushContext.Provider
      value={{
        supported,
        unavailableReason,
        busy,
        permissionGranted: permission?.granted ?? null,
        appGranted: permission?.appGranted ?? null,
        channelEnabled: permission?.channelEnabled ?? null,
        test,
        canAskAgain: permission?.canAskAgain ?? false,
        registered,
        error,
        refresh: () => sync(),
        requestPermission: () => sync(true),
        cancelPendingPermission: () => {
          // 로그아웃 직전 저장한 응답으로 다음 계정의 권한 요청을 취소하지 않습니다.
          if (mounted.current && accessToken && supported) cancelPendingPushPermission();
        },
      }}
    >
      {children}
    </PushContext.Provider>
  );
}

export function usePushNotifications() {
  const context = useContext(PushContext);

  if (!context) {
    throw new Error(
      'PushNotificationProvider 안에서 사용해 주세요.',
    );
  }

  return context;
}
