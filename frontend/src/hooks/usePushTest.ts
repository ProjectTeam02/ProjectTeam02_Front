/** 계정별 Provider에 테스트 한 건만 유지합니다. 앱에서 나갔다 돌아와도 접수와 실제 확인을 구분합니다. */
import { useEffect, useRef, useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { BackendError } from '../services/backend';
import { isRecentPushTest, requestTestPush } from '../services/notificationApi';

type TestState = {
  status: 'idle' | 'sending' | 'waiting' | 'missing' | 'received' | 'failed';
  error?: string;
};

function failureMessage(error: unknown) {
  if (error instanceof BackendError) {
    if (error.status === 401) return '로그인이 만료됐어요. 다시 로그인해 주세요.';
    if (error.status === 404 || error.code === 'API_NOT_CONNECTED') return '현재 서버에서는 테스트 알림을 지원하지 않아요.';
    if (error.status === 429) return '방금 테스트를 요청했어요. 잠시 후 다시 보내 주세요.';
    if (error.code === 'PUSH_SEND_FAILED') return '알림 발송 서비스에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.';
    if (error.code === 'NETWORK_ERROR') return '인터넷 연결을 확인하고 다시 시도해 주세요.';
  }
  return '테스트 알림 접수 여부를 확인하지 못했어요. 알림 창을 확인한 뒤 다시 시도해 주세요.';
}

export function usePushTest(accessToken: string | undefined, userId: string | undefined,
  ready: boolean, registrationLost: () => void) {
  const [state, setState] = useState<TestState>({ status: 'idle' });
  const [retryAt, setRetryAt] = useState(0);
  const inFlight = useRef(false);
  const currentId = useRef<string | null>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // 중복 탭은 렌더링 전에도 막습니다. 서버 응답보다 알림 클릭이 빠르면 수신 완료를 그대로 둡니다.
  const send = async () => {
    if (!ready || !accessToken || !userId || inFlight.current || retryAt > Date.now()) return;
    inFlight.current = true;
    setState({ status: 'sending' });
    try {
      const testId = randomUUID();
      currentId.current = testId;
      await requestTestPush(accessToken, userId, testId);
      if (!mounted.current) return;
      setRetryAt(Date.now() + 15_000);
      setState(previous => previous.status === 'received' ? previous : { status: 'waiting' });
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof BackendError && error.code === 'PUSH_DEVICE_NOT_READY') {
        registrationLost();
        setState({ status: 'idle' });
        return;
      }
      if (error instanceof BackendError && error.status === 429) setRetryAt(Date.now() + 15_000);
      setState(previous => previous.status === 'received' ? previous : { status: 'failed', error: failureMessage(error) });
    } finally {
      inFlight.current = false;
    }
  };

  // 다른 계정이나 예전 테스트의 알림은 현재 사용자에게 성공 표시나 화면 이동을 일으키지 않습니다.
  const confirmTap = async (testId: string) => {
    if (!userId || !await isRecentPushTest(userId, testId) || !mounted.current ||
        (currentId.current && currentId.current !== testId)) return false;
    setState({ status: 'received' });
    return true;
  };
  const answer = (received: boolean) => {
    setState(previous => previous.status === 'waiting' || previous.status === 'missing'
      ? { status: received ? 'received' : 'missing' } : previous);
  };
  // 사용자가 직접 재점검한 경우만 안내를 닫습니다. 단순 앱 복귀는 확인 대기 상태를 유지합니다.
  const resetIssue = () => setState(previous =>
    previous.status === 'missing' || previous.status === 'failed' ? { status: 'idle' } : previous);
  return { ...state, retryAt, send, confirmTap, answer, resetIssue };
}
