/** 계정의 일정 안내와 학습 시작 알림을 각각 설정하고, 기기 수신 상태를 따로 표시합니다. */
import { useState } from 'react';
import { router } from 'expo-router';
import { Linking, Platform, StyleSheet, Switch, Text, View } from 'react-native';
import Pressable from '../../components/common/MotionPressable';
import Screen from '../../components/ui/Screen';
import Reauthenticate from '../../components/ui/Reauthenticate';
import { Notice } from '../../components/ui/Primitives';
import LerenButton from '../../components/common/LerenButton';
import LerenIcon from '../../components/common/LerenIcon';
import ReminderTimePicker, { displayReminderTime } from './ReminderTimePicker';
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
  const enabled = editedEnabled ?? original?.reminderEnabled ?? false;
  const scheduleSupported = original?.scheduleReminderEnabled !== undefined;
  const scheduleEnabled = scheduleSupported && (editedSchedule ?? original?.scheduleReminderEnabled ?? false);
  const reviewSupported = original?.reviewReadyEnabled !== undefined;
  const reviewEnabled = reviewSupported && (editedReview ?? original?.reviewReadyEnabled ?? false);
  const anyEnabled = enabled || scheduleEnabled || reviewEnabled;
  const time = editedTime ?? original?.reminderTime ?? DEFAULT_START_TIME;
  const changed = !!original && (enabled !== original.reminderEnabled
    || (scheduleSupported && scheduleEnabled !== original.scheduleReminderEnabled)
    || (reviewSupported && reviewEnabled !== original.reviewReadyEnabled)
    || (enabled && time !== (original.reminderTime ?? DEFAULT_START_TIME)));
  const verified = saved && original && saved.reminderEnabled === original.reminderEnabled
    && saved.scheduleReminderEnabled === original.scheduleReminderEnabled
    && saved.reviewReadyEnabled === original.reviewReadyEnabled
    && (!saved.reminderEnabled || saved.reminderTime === original.reminderTime);
  const editing = () => { setSubmitted(false); setSettingsError(''); };
  const discard = () => { setEnabled(null); setSchedule(null); setReview(null); setTime(null); editing(); };
  // 실제 일정·완료 여부는 서버가 발송 시점에 판단합니다. 화면은 선택한 시각의 합산 기준만 안내합니다.
  const combined = Math.abs(time - SCHEDULE_TIME) <= 120;

  const handlePermission = async () => {
    if (!push.supported || push.busy) return;
    setSettingsError('');
    // 이미 허용되었거나 시스템이 재요청을 허용하지 않으면 OS 설정으로 이동합니다.
    if (push.permissionGranted === true || (push.permissionGranted === false && !push.canAskAgain)) {
      try { await Linking.openSettings(); }
      catch { setSettingsError('기기 설정을 열지 못했어요. 시스템 설정에서 직접 확인해 주세요.'); }
      return;
    }
    await push.requestPermission();
  };

  const save = async () => {
    if (!changed || action.busy || expired) return false;
    setSubmitted(true);
    setSettingsError('');
    // 구형 서버는 알 수 없는 필드를 거절합니다. 시작 알림을 끌 때는 기존 시각도 지우지 않습니다.
    const body = {
      reminderEnabled: enabled,
      ...(enabled ? { reminderTime: toServerTime(time) } : {}),
      ...(scheduleSupported ? { scheduleReminderEnabled: scheduleEnabled } : {}),
      ...(reviewSupported ? { reviewReadyEnabled: reviewEnabled } : {}),
      timezone: 'Asia/Seoul',
    };
    const result = await action.run(PATH, settingDecoder, 'PATCH', body);
    if (!result) return false;
    const confirmed = result.reminderEnabled === enabled && (!enabled || result.reminderTime === time)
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

  const permissionLabel = !push.supported ? push.unavailableReason
    : push.busy ? '알림 상태 확인 중'
    : push.permissionGranted === true ? '알림 허용됨 · 기기 설정 열기'
    : push.permissionGranted === false ? push.canAskAgain ? '알림 권한 허용하기' : '기기 설정에서 허용하기'
    : '알림 권한 확인하기';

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
          ? '한국 시간 오전 9시에 오늘 남은 학습 일정을 알려 드려요.'
          : '현재 서버에서는 일정 안내를 지원하지 않아요.'}</Text>
      </View>
      <View style={[styles.section, styles.startSection]}>
        <View style={styles.row}>
          <LerenIcon name="Bell" size={20} />
          <Text style={styles.title}>학습 시작 알림</Text>
          <Switch accessibilityLabel="학습 시작 알림" value={enabled} disabled={action.busy}
            trackColor={SWITCH_TRACK} hitSlop={8} onValueChange={value => { setEnabled(value); editing(); }} />
        </View>
        <Text style={styles.help}>일정이 없는 날에도 정한 시간에 알려 드려요.</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="학습 시작 시간" accessibilityValue={{ text: displayReminderTime(time) }}
          disabled={!enabled || action.busy} onPress={() => setPickerOpen(true)} style={[styles.time, !enabled && styles.disabled]}>
          <LerenIcon name="Clock" size={18} color={enabled ? COLORS.primary : COLORS.muted} />
          <Text style={[styles.title, { color: enabled ? COLORS.primary : COLORS.muted }]}>{displayReminderTime(time)}</Text>
          <Text style={styles.help}>한국 시간</Text>
          {enabled && <LerenIcon name="Pencil" size={16} />}
        </Pressable>
        {pickerOpen && <ReminderTimePicker initialTime={time} onCancel={() => setPickerOpen(false)}
          onConfirm={value => { setTime(value); editing(); setPickerOpen(false); }} />}
      </View>
      {enabled && scheduleEnabled && <Notice>{combined
        ? `두 알림의 간격이 2시간 이내라 일정이 있는 날에는 ${displayReminderTime(time)}에 한 번만 알려 드려요.`
        : '일정이 있는 날에는 오전 9시와 학습 시작 시간에 각각 알려 드려요.'}</Notice>}
      {scheduleSupported && (enabled || scheduleEnabled) && <Text style={styles.help}>오늘 일정을 모두 마치면 오늘의 일정 안내와 학습 시작 알림은 보내지 않아요.</Text>}
      {reviewSupported && <View style={[styles.section, styles.startSection]}>
        <View style={styles.row}>
          <LerenIcon name="BookOpen" size={20} />
          <Text style={styles.title}>새 문제 준비 알림</Text>
          <Switch accessibilityLabel="새 문제 준비 알림" value={reviewEnabled} disabled={action.busy}
            trackColor={SWITCH_TRACK} hitSlop={8} onValueChange={value => { setReview(value); editing(); }} />
        </View>
        <Text style={styles.help}>요청한 유사 문항이 검수를 통과하면 알려 드려요.</Text>
      </View>}
      {push.supported && !push.busy && push.permissionGranted === false && <View style={{ backgroundColor: '#FFF4E3', borderRadius: 12, padding: 14, gap: 5 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
          <LerenIcon name="BellOff" size={18} color="#94621D" />
          <Text style={{ ...TYPOGRAPHY.label, color: '#94621D', flexShrink: 1 }}>이 기기의 알림이 꺼져 있어요</Text>
        </View>
        <Text style={{ ...TYPOGRAPHY.small, color: COLORS.muted }}>{push.canAskAgain
          ? '아래에서 알림 권한을 허용해 주세요.'
          : Platform.OS === 'android'
            ? '기기 설정에서 LEREN 앱 알림과 ‘학습 알림’ 채널을 모두 켜 주세요.'
            : '기기 설정에서 LEREN 알림을 허용해 주세요.'}</Text>
      </View>}
      <Pressable accessibilityRole="button" disabled={!push.supported || push.busy || action.busy} onPress={() => { void handlePermission(); }}
        style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: COLORS.line, borderRadius: 12, padding: 12, gap: 10 }}>
        <View style={{ width: 30, height: 30, borderRadius: 9, backgroundColor: COLORS.soft, alignItems: 'center', justifyContent: 'center' }}>
          <LerenIcon name="Settings" size={18} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ ...TYPOGRAPHY.label, color: COLORS.ink }}>알림 권한</Text>
          <Text style={{ ...TYPOGRAPHY.small, color: COLORS.muted }}>{permissionLabel}</Text>
        </View>
      </Pressable>
      {!push.supported && <Notice>이 기기에서도 계정의 알림 설정을 저장할 수 있어요.</Notice>}
      {push.supported && push.busy && <Notice>기기 알림 연결을 확인하고 있어요.</Notice>}
      {push.supported && !push.busy && push.permissionGranted && push.registered && !push.error && <Notice tone="success">이 기기의 알림 권한과 푸시 등록을 확인했어요.</Notice>}
      {push.supported && !push.busy && push.permissionGranted === true && !push.registered && !push.error && <Notice>알림 권한은 허용됐지만 서버 기기 등록은 아직 완료되지 않았어요.</Notice>}
      {!!push.error && <>
        <Notice tone="error">{push.error}</Notice>
        <LerenButton title="기기 연결 다시 시도" variant="secondary" disabled={push.busy} onPress={() => { void push.refresh(); }} />
      </>}
      <Text style={{ ...TYPOGRAPHY.small, color: COLORS.muted }}>알림을 끄더라도 학습 달력의 일정은 확인할 수 있어요.</Text>
    </>}
  </Screen>;
}

const styles = StyleSheet.create({
  pending: { ...TYPOGRAPHY.small, color: COLORS.primary, textAlign: 'center' },
  section: { gap: 6 },
  startSection: { borderTopWidth: 1, borderColor: COLORS.line, paddingTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 10 },
  title: { ...TYPOGRAPHY.label, flex: 1, color: COLORS.ink },
  help: { ...TYPOGRAPHY.small, color: COLORS.muted, flexShrink: 1 },
  time: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 12, backgroundColor: COLORS.soft },
  disabled: { backgroundColor: '#F4F6FA' },
});
