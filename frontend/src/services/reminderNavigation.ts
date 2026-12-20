/** 알림을 눌렀을 때 허용된 목적지 하나만 보관하고 현재 계정의 인증·직업 선택이 끝나면 한 번 전달합니다. */
import type { NotificationResponse } from 'expo-notifications';

export type ReminderPath = '/calendar' | '/explore' | '/notifications' | `/review?reserveFor=${string}`;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
type Session = { userId: string | null; revision: number };
type Screen = Session & { pathname: string; ready: boolean };
type NotificationSource = Pick<typeof import('expo-notifications'),
  'DEFAULT_ACTION_IDENTIFIER' | 'getLastNotificationResponse' | 'clearLastNotificationResponse' | 'addNotificationResponseReceivedListener'>;

/** 로그인으로 화면 트리가 교체돼도 같은 알림을 두 번 열지 않도록 앱 루트에서 한 번 생성합니다. */
export function createReminderNavigation() {
  const seen = new Set<string>();
  let pending: (Session & { path: ReminderPath; prompted: boolean }) | null = null;

  /** 종료 상태에서 누른 알림과 실행 중 클릭 모두 같은 식별자·동작 검사를 거칩니다. */
  function subscribe(source: NotificationSource, onTap: (path: ReminderPath) => void, onTestTap: (id: string) => void) {
    const receive = (response: NotificationResponse) => {
      if (response.actionIdentifier !== source.DEFAULT_ACTION_IDENTIFIER) return;
      const request = response.notification?.request;
      if (!request?.identifier) return;
      const { type, originalQuestionId, testId } = request.content?.data ?? {};
      // 임의 URL은 열지 않습니다. 복습 화면에서 로그인한 회원의 오답과 일치할 때만 문항을 엽니다.
      let path: ReminderPath | null = null;
      if (type === 'SCHEDULE_REMINDER') path = '/calendar';
      else if (type === 'LEARNING_REMINDER') path = '/explore';
      else if (type === 'REVIEW_READY' && typeof originalQuestionId === 'string' && uuid.test(originalQuestionId)) {
        path = `/review?reserveFor=${originalQuestionId.toLowerCase()}`;
      } else if (type !== 'TEST_PUSH' || typeof testId !== 'string' || !uuid.test(testId)) return;
      if (!seen.has(request.identifier)) {
        seen.add(request.identifier);
        // 테스트 클릭은 해당 기기·계정의 요청과 대조한 뒤에만 설정 화면으로 보냅니다.
        if (path) onTap(path);
        else onTestTap(testId as string);
      }
      // 같은 응답이 다시 저장됐으면 지우되, 그사이 도착한 다른 알림은 남겨 둡니다.
      if (source.getLastNotificationResponse()?.notification?.request?.identifier === request.identifier) {
        source.clearLastNotificationResponse();
      }
    };
    const initial = source.getLastNotificationResponse();
    if (initial) receive(initial);
    const subscription = source.addNotificationResponseReceivedListener(receive);
    return () => subscription.remove();
  }

  /** 로그인 전에는 앱을 처음 열었을 때만 다음 로그인에 넘깁니다. 로그아웃 후 남은 알림은 무시합니다. */
  function queue(path: ReminderPath, { userId, revision }: Session) {
    if (!userId && revision !== 0) return;
    pending = { path, userId, revision: userId ? revision : 1, prompted: false };
  }

  /** 로그인·카카오 콜백·최초 직업 선택이 수행하는 홈 이동을 먼저 마치도록 기다립니다. */
  function take({ userId, revision, pathname, ready }: Screen): ReminderPath | '/login' | null {
    if (!pending) return null;
    if (!userId && revision === 0) {
      if (pathname !== '/' || pending.prompted) return null;
      pending.prompted = true;
      return '/login';
    }
    if (!userId || pending.revision !== revision || (pending.userId && pending.userId !== userId)) {
      pending = null;
      return null;
    }
    if (!ready || ['/', '/login', '/auth/callback', '/signup', '/reset-password', '/jobs'].includes(pathname)) return null;
    const { path } = pending;
    pending = null;
    return path;
  }

  return { subscribe, queue, take };
}
