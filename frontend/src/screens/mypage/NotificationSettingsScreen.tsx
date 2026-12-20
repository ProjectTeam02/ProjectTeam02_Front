/** 계정에 저장하는 세 종류의 알림과 이 기기에서의 수신 테스트를 독립적으로 제공합니다. */
import { useState } from 'react';
import { router } from 'expo-router';
import { StyleSheet, Switch, Text, View } from 'react-native';
import Pressable from '../../components/common/MotionPressable';
import Screen from '../../components/ui/Screen';
import Reauthenticate from '../../components/ui/Reauthenticate';
import { Notice } from '../../components/ui/Primitives';
import LerenButton from '../../components/common/LerenButton';
import LerenIcon from '../../components/common/LerenIcon';
import ReminderTimePicker, { displayReminderTime } from './ReminderTimePicker';
import NotificationDeviceCard from './NotificationDeviceCard';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { useBackend, useBackendAction } from '../../hooks/useBackend';
import { useFormExit } from '../../hooks/useFormExit';
import { usePushNotifications } from '../../context/PushNotificationContext';
import { object, BackendError } from '../../services/backend';

const PATH = '/api/v1/users/me/notification-settings';
const SCHEDULE_TIME = 9 * 60;
const DEFAULT_START_TIME = 20 * 60;
const SWITCH_TRACK = { false: '#A2B0C5', true: COLORS.primary };

/** 서버가 응답에 포함한 알림 종류만 편집합니다. */
const settingDecoder = (value: unknown) => {
  const data = object(value);
  if (typeof data.reminderEnabled !== 'boolean') throw new BackendError('알림 설정 응답이 올바르지 않습니다.');
  if (data.scheduleReminderEnabled !== undefined && typeof data.scheduleReminderEnabled !== 'boolean') {
    throw new BackendError('일정 안내 설정을 확인할 수 없어요.');
  }
  if (data.reviewReadyEnabled !== undefined && typeof data.reviewReadyEnabled !== 'boolean') {
    throw new BackendError('새 문제 준비 알림 설정을 확인할 수 없어요.');
  }
  // 알림은 분 단위로 발송합니다. 기기 현지 시각으로 변환하거나 5분 단위로 반올림하지 않습니다.
  let reminderTime: number | null = null;
  if (data.reminderTime != null) {
    if (typeof data.reminderTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(data.reminderTime)) {
      throw new BackendError('알림 시간 응답이 올바르지 않습니다.');
    }
    const [hours, minutes] = data.reminderTime.split(':').map(Number);
    reminderTime = hours * 60 + minutes;
  }
  return { reminderEnabled: data.reminderEnabled, reminderTime, scheduleReminderEnabled: data.scheduleReminderEnabled,
    reviewReadyEnabled: data.reviewReadyEnabled };
};

function toServerTime(time: number) {
  return `${String(Math.floor(time / 60)).padStart(2, '0')}:${String(time % 60).padStart(2, '0')}:00`;
}

export default function NotificationSettingsScreen() {
  const settings = useBackend(PATH, settingDecoder, true);
  const action = useBackendAction();
  const push = usePushNotifications();
  const [editedEnabled, setEnabled] = useState<boolean | null>(null);
  const [editedSchedule, setSchedule] = useState<boolean | null>(null);
  const [editedReview, setReview] = useState<boolean | null>(null);
  const [editedTime, setTime] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saved, setSaved] = useState<ReturnType<typeof settingDecoder> | null>(null);
  const [settingsError, setSettingsError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  // 저장 직후 다시 편집해도 재조회 중이거나 조회 실패 시에는 마지막으로 확인한 저장 결과를 기준으로 삼습니다.
  const original = saved && (settings.refreshing || !settings.data) ? saved : settings.data;
  const expired = action.httpStatus === 401 || settings.httpStatus === 401;
  const saveError = submitted ? action.error : '';
  const initialized = original !== null;
  // 이전 API로 스위치만 켠 계정은 시각이 없어 발송되지 않습니다. 직접 켜기 전에는 기본 시각을 적용하지 않습니다.
  const activeStart = original?.reminderEnabled === true && original.reminderTime !== null;
  const enabled = editedEnabled ?? activeStart;
  const missingStartTime = !enabled && original?.reminderEnabled === true && original.reminderTime === null;
  const scheduleSupported = original?.scheduleReminderEnabled !== undefined;
  const scheduleEnabled = scheduleSupported && (editedSchedule ?? original?.scheduleReminderEnabled ?? false);
  const reviewSupported = original?.reviewReadyEnabled !== undefined;
  const reviewEnabled = reviewSupported && (editedReview ?? original?.reviewReadyEnabled ?? false);
  const anyEnabled = enabled || scheduleEnabled || reviewEnabled;
  const time = editedTime ?? original?.reminderTime ?? DEFAULT_START_TIME;
  const timeLabel = missingStartTime ? '시간 미설정' : displayReminderTime(time);
  const changed = !!original && (enabled !== activeStart
    || (scheduleSupported && scheduleEnabled !== original.scheduleReminderEnabled)
    || (reviewSupported && reviewEnabled !== original.reviewReadyEnabled)
    || (enabled && time !== original.reminderTime));
  const verified = saved && original && saved.reminderEnabled === original.reminderEnabled
    && saved.scheduleReminderEnabled === original.scheduleReminderEnabled
    && saved.reviewReadyEnabled === original.reviewReadyEnabled
    && (!saved.reminderEnabled || saved.reminderTime === original.reminderTime);
  const editing = () => { setSubmitted(false); setSettingsError(''); };
  const discard = () => { setEnabled(null); setSchedule(null); setReview(null); setTime(null); editing(); };
  // 실제 일정·완료 여부는 서버가 발송 시점에 판단합니다. 화면은 선택한 시각의 합산 기준만 안내합니다.
  const combined = Math.abs(time - SCHEDULE_TIME) <= 120;

  const save = async () => {
    if (!changed || action.busy || expired) return false;
    setSubmitted(true);
    setSettingsError('');
    // 구형 서버는 알 수 없는 필드를 거절합니다. 시각 미설정 상태에서 다른 알림만 저장할 때는 시작 알림을 건드리지 않습니다.
    const body = {
      ...(!missingStartTime ? { reminderEnabled: enabled } : {}),
      ...(enabled ? { reminderTime: toServerTime(time) } : {}),
      ...(scheduleSupported ? { scheduleReminderEnabled: scheduleEnabled } : {}),
      ...(reviewSupported ? { reviewReadyEnabled: reviewEnabled } : {}),
      timezone: 'Asia/Seoul',
    };
    const result = await action.run(PATH, settingDecoder, 'PATCH', body);
    if (!result) return false;
    const startConfirmed = missingStartTime
      ? result.reminderTime === null
      : result.reminderEnabled === enabled && (!enabled || result.reminderTime === time);
    const confirmed = startConfirmed
      && (!scheduleSupported || result.scheduleReminderEnabled === scheduleEnabled)
      && (!reviewSupported || result.reviewReadyEnabled === reviewEnabled);
    if (!confirmed) {
      setSettingsError('저장된 설정이 선택한 내용과 달라요. 알림 설정을 다시 확인해 주세요.');
      return false;
    }
    setEnabled(null);
    setSchedule(null);
    setReview(null);
    setTime(null);
    setSaved(result);
    settings.reload();
    if (!push.supported) return true;
    // 알림을 모두 끄면 로그인 동기화 뒤에 대기 중인 권한 창을 취소합니다.
    if (anyEnabled) void push.requestPermission();
    else push.cancelPendingPermission();
    return true;
  };

  const exit = useFormExit({
    title: '알림 설정을 저장할까요?', changed, busy: action.busy, onSave: save,
    saveDisabled: expired, error: expired ? '저장하려면 다시 로그인해 주세요.' : saveError || settingsError,
    onLeave: () => router.canGoBack() ? router.back() : router.replace('/mypage'),
    onDiscard: discard,
  });

  // 본문을 스크롤하지 않아도 변경 여부와 저장 버튼을 하단 탭 위에서 찾을 수 있습니다.
  const footer = initialized && settings.httpStatus !== 401 && (expired ? <Reauthenticate /> : <>
    {!!saveError ? <Notice tone="error">{saveError}</Notice>
      : !!settingsError ? <Notice tone="error">{settingsError}</Notice>
      : changed ? <Text accessibilityLiveRegion="polite" style={styles.pending}>저장하지 않은 변경 사항이 있어요.</Text>
      : submitted && saved && !action.busy && settings.status === 'success' && (verified
        ? anyEnabled && (!push.supported || push.busy || !push.permissionGranted || !push.registered || push.error)
          ? <Notice>{push.busy ? '설정을 저장했어요. 이 기기의 연결을 확인하고 있어요.' : '설정은 저장됐어요. 이 기기에서는 아직 알림을 받을 수 없어요.'}</Notice>
          : <Notice tone="success">{anyEnabled ? '계정에 학습 알림 설정을 저장했어요.' : '계정의 학습 알림을 껐어요.'}</Notice>
        : <Notice tone="error">다시 불러온 설정이 달라요. 현재 값을 확인해 주세요.</Notice>)}
    <LerenButton title="설정 저장" loading={action.busy} disabled={!changed || action.busy} onPress={() => { void save(); }} />
  </>);
  return <Screen title="학습 알림" back tabs footer={footer} {...exit.screenProps}>
    {exit.dialog}
    {settings.status === 'loading' && <Notice>학습 알림 설정을 불러오는 중이에요.</Notice>}
    {settings.status === 'idle' && <Notice>학습 알림을 설정하려면 로그인이 필요해요.</Notice>}
    {settings.status === 'error' && <>
      <Notice tone="error">{settings.error}</Notice>
      {/* 만료된 인증으로 같은 조회를 반복하지 않습니다. */}
      {settings.httpStatus === 401 ? <Reauthenticate /> :
        <LerenButton title="다시 조회" variant="secondary" onPress={settings.reload} />}
    </>}
    {initialized && <>
      <View style={styles.section}>
        <View style={styles.row}>
          <LerenIcon name="CalendarDays" size={20} />
          <Text style={styles.title}>일정 안내</Text>
          <Switch accessibilityLabel="일정 안내" value={scheduleEnabled} disabled={action.busy || !scheduleSupported}
            trackColor={SWITCH_TRACK} hitSlop={8} onValueChange={value => { setSchedule(value); editing(); }} />
        </View>
        <Text style={styles.help}>{scheduleSupported
          ? '오전 9시(한국 시간)에 오늘 남은 일정을 알려 드려요.'
          : '현재 서버에서는 일정 안내를 지원하지 않아요.'}</Text>
      </View>
      <View style={[styles.section, styles.startSection]}>
        <View style={styles.row}>
          <LerenIcon name="Bell" size={20} />
          <Text style={styles.title}>학습 시작 알림</Text>
          <Switch accessibilityLabel="학습 시작 알림" value={enabled} disabled={action.busy}
            trackColor={SWITCH_TRACK} hitSlop={8} onValueChange={value => { setEnabled(value); editing(); }} />
        </View>
        <Text style={styles.help}>{missingStartTime
          ? '시작 알림을 켜고 시간을 저장해 주세요.'
          : '정한 시간에 하루 한 번 학습 시작을 알려 드려요.'}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="학습 시작 시간" accessibilityValue={{ text: timeLabel }}
          disabled={!enabled || action.busy} onPress={() => setPickerOpen(true)} style={[styles.time, !enabled && styles.disabled]}>
          <LerenIcon name="Clock" size={18} color={enabled ? COLORS.primary : COLORS.muted} />
          <Text style={[styles.title, { color: enabled ? COLORS.primary : COLORS.muted }]}>{timeLabel}</Text>
          <Text style={styles.help}>한국 시간</Text>
          {enabled && <LerenIcon name="Pencil" size={16} />}
        </Pressable>
        {pickerOpen && <ReminderTimePicker initialTime={time} onCancel={() => setPickerOpen(false)}
          onConfirm={value => { setTime(value); editing(); setPickerOpen(false); }} />}
      </View>
      {enabled && scheduleEnabled && <Notice>{combined
        ? `두 알림의 간격이 2시간 이내라 일정이 있는 날에는 ${displayReminderTime(time)}에 한 번만 알려 드려요.`
        : '일정이 있는 날에는 오전 9시와 학습 시작 시간에 각각 알려 드려요.'}</Notice>}
      {reviewSupported && <View style={[styles.section, styles.startSection]}>
        <View style={styles.row}>
          <LerenIcon name="BookOpen" size={20} />
          <Text style={styles.title}>새 문제 준비 알림</Text>
          <Switch accessibilityLabel="새 문제 준비 알림" value={reviewEnabled} disabled={action.busy}
            trackColor={SWITCH_TRACK} hitSlop={8} onValueChange={value => { setReview(value); editing(); }} />
        </View>
        <Text style={styles.help}>요청한 유사 문항이 검수를 통과하면 알려 드려요.</Text>
      </View>}
      <NotificationDeviceCard disabled={action.busy || expired} />
      {/* 테스트와 정시 발송의 조건이 다름을 안내하되, 긴 설명이 권한 버튼을 밀어내지 않게 합니다. */}
      {enabled || scheduleEnabled ? <View style={styles.rules}>
        <Text style={styles.ruleTitle}>예약 알림이 오지 않는 경우</Text>
        <Text style={styles.help}>오늘 일정을 다 마치면 예약 알림은 더 이상 오지 않아요.</Text>
        {enabled && <Text style={styles.help}>일정이 없는 날은 학습이나 복습을 마치면 시작 알림을 보내지 않아요.</Text>}
        {scheduleSupported && <Text style={styles.help}>일정 안내와 시작 알림은 한 번 받으면 2시간 동안 다시 오지 않아요. 테스트 알림은 이 제한에 포함되지 않아요.</Text>}
      </View> : <Text style={styles.help}>알림을 꺼도 학습 달력에서 일정을 확인할 수 있어요.</Text>}
    </>}
  </Screen>;
}

const styles = StyleSheet.create({
  pending: { ...TYPOGRAPHY.small, color: COLORS.primary, textAlign: 'center' },
  section: { gap: 3 },
  startSection: { borderTopWidth: 1, borderColor: COLORS.line, paddingTop: 5 },
  rules: { gap: 6, paddingTop: 4 },
  ruleTitle: { ...TYPOGRAPHY.label, color: COLORS.ink, fontSize: 14, lineHeight: 21 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 10 },
  title: { ...TYPOGRAPHY.label, flex: 1, color: COLORS.ink },
  help: { ...TYPOGRAPHY.small, color: COLORS.muted, flexShrink: 1 },
  time: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, backgroundColor: COLORS.soft },
  disabled: { backgroundColor: '#F4F6FA' },
});
