/** Expo 알림 응답과 인증 상태를 모의로 바꿔 클릭 이동을 검증합니다. 네트워크 요청과 푸시 발송은 없습니다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createReminderNavigation } from '../src/services/reminderNavigation.ts';

const guest = { userId: null, revision: 0, pathname: '/', ready: false };
const member = { userId: 'first', revision: 1, pathname: '/home', ready: true };
const logout = { ...guest, revision: 2, pathname: '/login' };
const other = { ...member, userId: 'second', revision: 3 };
const response = (identifier, type, extra = {}) => ({
  actionIdentifier: 'tap',
  notification: { request: { identifier, content: { data: { type, ...extra } } } },
});

/** 네이티브 모듈이 마지막 응답을 기억했다가 리스너에도 같은 응답을 전달하는 상황을 재현합니다. */
function fixture(initial = null) {
  let listener;
  let last = initial;
  const source = {
    DEFAULT_ACTION_IDENTIFIER: 'tap',
    getLastNotificationResponse: () => last,
    clearLastNotificationResponse: () => { last = null; },
    addNotificationResponseReceivedListener: callback => {
      listener = callback;
      return { remove: () => { listener = undefined; } };
    },
  };
  const reminders = createReminderNavigation();
  return {
    source, reminders,
    subscribe: (session, onTest = () => {}) => reminders.subscribe(source, path => reminders.queue(path, session), onTest),
    tap: event => { last = event; listener?.(event); },
  };
}

test('테스트 알림은 유효한 식별자를 한 번만 대조하고 확인 전에는 화면을 열지 않는다', () => {
  const testId = '46564bc5-19ff-47fd-8525-779a57ad4277';
  const event = response('push-test', 'TEST_PUSH', { testId, path: '/profile' });
  const { reminders, subscribe, source, tap } = fixture(event);
  const seen = [];
  subscribe(member, id => seen.push(id));
  assert.equal(source.getLastNotificationResponse(), null);
  tap(event);
  tap(response('invalid', 'TEST_PUSH', { testId: '../home' }));
  assert.deepEqual(seen, [testId]);
  assert.equal(reminders.take(member), null);
  reminders.queue('/notifications', member);
  assert.equal(reminders.take(member), '/notifications');
});

test('새 문제 준비 알림은 원문 UUID만 전달하고 중복 클릭과 임의 경로는 무시한다', () => {
  const { reminders, subscribe, tap } = fixture();
  const originalQuestionId = '158b0416-8a8a-4d29-acad-9199b56bd94c';
  const stop = subscribe(member);
  for (const id of [null, [], 'https://example.org', originalQuestionId + '&attemptId=bad']) {
    tap(response('bad', 'REVIEW_READY', { originalQuestionId: id }));
    assert.equal(reminders.take(member), null);
  }
  const event = response('ready', 'REVIEW_READY', { originalQuestionId, url: '/login' });
  tap(event);
  assert.equal(reminders.take(member), '/review?reserveFor=' + originalQuestionId);
  tap(event);
  assert.equal(reminders.take(member), null);
  stop();
});

test('종료 상태에서 일정 알림을 누르면 로그인과 최초 직업 선택이 끝나고 오늘 달력을 한 번 연다', () => {
  const event = response('schedule', 'SCHEDULE_REMINDER', { scheduledDate: '2026-12-14', url: '/settings' });
  const { reminders, source, subscribe, tap } = fixture(event);
  const stop = subscribe(guest);
  assert.equal(source.getLastNotificationResponse(), null);
  assert.equal(reminders.take(guest), '/login');
  assert.equal(reminders.take(guest), null);
  stop();
  subscribe(member);
  assert.equal(reminders.take({ ...member, pathname: '/auth/callback' }), null);
  assert.equal(reminders.take({ ...member, ready: false }), null);
  assert.equal(reminders.take({ ...member, pathname: '/jobs' }), null);
  assert.equal(reminders.take(member), '/calendar');
  tap(event);
  assert.equal(source.getLastNotificationResponse(), null);
  assert.equal(reminders.take(member), null);
});

test('로그인 중에는 두 기본 클릭만 처리하고 경로·URL·사용자 지정 동작을 무시한다', () => {
  const { reminders, subscribe, tap } = fixture();
  const stop = subscribe(member);
  tap(response('unknown', 'OTHER', { url: '/profile', path: '/calendar' }));
  tap({ ...response('action', 'SCHEDULE_REMINDER'), actionIdentifier: 'other' });
  tap(response('', 'LEARNING_REMINDER'));
  assert.equal(reminders.take(member), null);
  const event = response('learning', 'LEARNING_REMINDER', { path: '/profile', url: 'https://example.org' });
  tap(event);
  assert.equal(reminders.take(member), '/explore');
  tap(response('schedule', 'SCHEDULE_REMINDER'));
  assert.equal(reminders.take(member), '/calendar');
  tap(event);
  assert.equal(reminders.take(member), null);
  stop();
  tap(response('unmounted', 'LEARNING_REMINDER'));
  assert.equal(reminders.take(member), null);
});

test('로그아웃과 계정 교체 후 이전 세션에서 대기하던 클릭을 전달하지 않는다', () => {
  const { reminders, subscribe, tap } = fixture();
  const stop = subscribe(member);
  tap(response('first', 'SCHEDULE_REMINDER'));
  assert.equal(reminders.take({ ...member, ready: false }), null);
  assert.equal(reminders.take(other), null);
  tap(response('second', 'LEARNING_REMINDER'));
  stop();
  assert.equal(reminders.take(logout), null);
  subscribe(logout);
  tap(response('stale', 'SCHEDULE_REMINDER'));
  assert.equal(reminders.take(other), null);
});

test('여러 알림이 로그인 전에 눌리면 마지막 유효한 목적지만 최초 로그인에서 연다', () => {
  const { reminders, subscribe, tap } = fixture();
  subscribe(guest);
  tap(response('early', 'SCHEDULE_REMINDER'));
  tap(response('latest', 'LEARNING_REMINDER'));
  tap(response('ignore', 'OTHER'));
  assert.equal(reminders.take({ ...guest, pathname: '/login' }), null);
  assert.equal(reminders.take({ ...member, pathname: '/login' }), null);
  assert.equal(reminders.take(member), '/explore');
  assert.equal(reminders.take(member), null);
});
