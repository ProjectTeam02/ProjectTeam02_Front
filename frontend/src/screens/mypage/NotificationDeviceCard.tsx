/** 이 설치의 OS 권한·학습 알림 채널·서버 등록을 진단하고, 예약과 별도로 한 건만 발송합니다. */
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { CircleDashed, Smartphone } from 'lucide-react-native';
import LerenButton from '../../components/common/LerenButton';
import LerenIcon from '../../components/common/LerenIcon';
import Pressable from '../../components/common/MotionPressable';
import BottomSheet from '../../components/ui/BottomSheet';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { usePushNotifications } from '../../context/PushNotificationContext';
import { openNotificationSettings } from '../../services/notificationApi';

const tones = { good: '#14795B', warning: '#92510A', bad: COLORS.danger, pending: COLORS.muted };
type Status = [string, keyof typeof tones];
type Push = ReturnType<typeof usePushNotifications>;

/** 색을 구분하기 어려워도 항목별 상태를 읽을 수 있게 아이콘과 문구를 함께 둡니다. */
function StatusRow({ label, status: [value, tone] }: { label: string; status: Status }) {
  const color = tones[tone];
  return <View accessible accessibilityLabel={`${label}, ${value}`} style={s.row}>
    <Text style={[s.body, s.grow]}>{label}</Text>
    {tone === 'pending' ? <CircleDashed color={color} size={15} /> :
      <LerenIcon name={tone === 'good' ? 'CheckCircle2' : 'CircleAlert'} size={15} color={color} strokeWidth={2.4} />}
    <Text style={[s.bold, { color }]}>{value}</Text>
  </View>;
}

function CheckList({ push }: { push: Push }) {
  const app: Status = push.appGranted === null ? [push.busy ? '확인 중' : '확인 전', 'pending']
    : push.appGranted ? ['허용됨', 'good'] : push.canAskAgain ? ['허용 필요', 'warning'] : ['차단됨', 'bad'];
  const channel: Status = !push.appGranted || push.channelEnabled === null ? ['확인 전', 'pending']
    : push.channelEnabled ? ['켜짐', 'good'] : ['꺼짐', 'bad'];
  const device: Status = push.busy ? ['확인 중', 'pending'] : push.error ? ['연결 실패', 'bad']
    : push.registered ? ['등록 완료', 'good'] : ['대기 중', 'pending'];
  return <View style={s.checks} accessibilityLiveRegion="polite">
    <StatusRow label="앱 알림 권한" status={app} />
    {Platform.OS === 'android' && Number(Platform.Version) >= 26 &&
      <StatusRow label="학습 알림 채널" status={channel} />}
    <StatusRow label="기기 등록" status={device} />
  </View>;
}

/** 다시 보내기만 잠시 제한하고, 수신 확인·설정 이동·계정 설정 저장은 그대로 허용합니다. */
function SendButton({ test, disabled }: { test: Push['test']; disabled: boolean }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!test.retryAt || test.retryAt <= Date.now()) return;
    const timer = setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= test.retryAt) clearInterval(timer);
    }, 500);
    return () => clearInterval(timer);
  }, [test.retryAt]);
  const seconds = Math.min(15, Math.ceil((test.retryAt - now) / 1000));
  const retry = test.status !== 'idle' || !!test.retryAt;
  return <LerenButton title={seconds > 0 ? `${seconds}초 후 다시 보내기` : retry ? '테스트 알림 다시 보내기' : '테스트 알림 보내기'}
    disabled={disabled || seconds > 0} onPress={test.send} variant={retry ? 'secondary' : 'primary'}
    leadingIcon={<LerenIcon name="Send" size={17} color={seconds > 0 ? COLORS.muted : retry ? COLORS.primary : COLORS.surface} />} />;
}

export default function NotificationDeviceCard({ disabled }: { disabled: boolean }) {
  const push = usePushNotifications();
  const { test } = push;
  const [help, setHelp] = useState(false);
  const [openError, setOpenError] = useState('');
  const locked = disabled || push.busy || test.status === 'sending';

  // 권한 창을 자동으로 반복하지 않습니다. 앱 설정을 다녀오면 Provider가 실제 상태를 다시 확인합니다.
  const openSettings = async (channel = false) => {
    setHelp(false);
    setOpenError('');
    try { await openNotificationSettings(channel); }
    catch { setOpenError('기기 설정을 열지 못했어요. 설정에서 Leren 알림을 직접 확인해 주세요.'); }
  };
  const check = () => {
    setHelp(false);
    setOpenError('');
    test.resetIssue();
    void push.refresh();
  };

  // 차단을 먼저 해결한 뒤에만 기기 등록과 테스트 발송으로 넘어갑니다.
  function nextStep() {
    if (push.busy || test.status === 'sending') return <>
      <Text style={s.caption}>{push.busy ? '이 기기의 알림 설정과 연결을 확인하고 있어요.' : '이 기기로 테스트 알림을 요청하고 있어요.'}</Text>
      <LerenButton title="진행 중" loading loadingLabel={push.busy ? '확인 중' : '요청 중'} />
    </>;
    if (push.appGranted === false && push.canAskAgain) return <>
      <Text style={s.caption}>이 기기에서 학습 알림을 받으려면 알림을 허용해 주세요.</Text>
      <LerenButton title="알림 허용하기" disabled={disabled} onPress={() => { void push.requestPermission(); }}
        leadingIcon={<LerenIcon name="Bell" size={17} color={COLORS.surface} />} />
    </>;
    if (push.appGranted === false || push.channelEnabled === false) {
      const channel = push.appGranted === true;
      return <>
        <Text style={s.caption}>{channel ? '앱 알림은 허용돼 있어요. 기기 설정에서 ‘학습 알림’ 채널을 켜 주세요.'
          : '기기 설정에서 Leren의 알림을 허용한 뒤 앱으로 돌아와 주세요.'}</Text>
        <LerenButton title={channel ? '학습 알림 설정 열기' : '기기 설정 열기'} disabled={disabled} onPress={() => openSettings(channel)}
          leadingIcon={<LerenIcon name="Settings" size={17} color={COLORS.surface} />} />
      </>;
    }
    if (push.error || !push.registered || !push.permissionGranted) return <>
      <Text style={s.caption}>{push.error || '이 기기의 알림 권한과 등록 상태를 확인해 주세요.'}</Text>
      <LerenButton title="기기 연결 다시 시도" disabled={disabled} onPress={check}
        leadingIcon={<LerenIcon name="RefreshCw" size={17} color={COLORS.surface} />} />
    </>;
    if (test.status === 'waiting') return <>
      <View style={s.row}>
        <LerenIcon name="Bell" size={19} />
        <View style={s.grow}>
          <Text style={s.bold}>테스트 알림이 도착했나요?</Text>
          <Text style={s.body}>알림 창에서 Leren 알림을 확인해 주세요.</Text>
        </View>
      </View>
      <View style={s.actions}>
        <LerenButton title="아직 안 왔어요" variant="secondary" onPress={() => test.answer(false)} style={s.half} textStyle={s.smallButton} />
        <LerenButton title="알림을 받았어요" onPress={() => test.answer(true)} style={s.half} textStyle={s.smallButton} />
      </View>
    </>;
    if (test.status === 'missing') return <>
      <Text style={s.caption}>알림 창을 아래로 내려 확인해 보세요. 알림이 없다면 기기 상태를 다시 확인해 주세요.</Text>
      <LerenButton title="알림 문제 확인하기" onPress={() => setHelp(true)}
        leadingIcon={<LerenIcon name="CircleAlert" size={17} color={COLORS.surface} />} />
      <Pressable accessibilityRole="button" accessibilityLabel="이제 알림을 받았어요" style={s.link} onPress={() => test.answer(true)}>
        <Text style={s.bold}>이제 알림을 받았어요</Text>
      </Pressable>
    </>;
    return <>
      {test.status === 'received' ? <View style={s.row}>
        <LerenIcon name="CheckCircle2" color={tones.good} size={19} />
        <View style={s.grow}>
          <Text style={[s.bold, { color: tones.good }]}>테스트 알림 수신을 확인했어요.</Text>
          <Text style={s.caption}>예약 알림은 학습 일정에 따라 달라져요.</Text>
        </View>
      </View> : <Text style={[s.caption, !!test.error && { color: tones.bad }]}>
        {test.error || '예약 시간과 관계없이 이 기기에만 테스트 알림을 보내요.'}
      </Text>}
      <SendButton test={test} disabled={disabled} />
    </>;
  }

  return <View style={s.card}>
    <View style={s.row}>
      <Smartphone size={19} color={COLORS.primary} />
      <Text style={s.title} accessibilityRole="header">이 기기의 알림 상태</Text>
      {push.supported && <Pressable accessibilityRole="button" accessibilityLabel="기기 상태 다시 확인" style={s.link}
        disabled={locked} hitSlop={5} onPress={check}>
        <LerenIcon name="RefreshCw" size={14} color={locked ? COLORS.muted : COLORS.primary} />
        <Text style={[s.bold, locked && { color: COLORS.muted }]}>다시 확인</Text>
      </Pressable>}
    </View>
    {push.supported ? <>
      <CheckList push={push} />
      <View accessibilityLiveRegion="polite" style={s.step}>
        {!!openError && <Text style={[s.body, { color: tones.bad }]}>{openError}</Text>}
        {nextStep()}
      </View>
      {help && test.status === 'missing' && <BottomSheet visible title="알림이 보이지 않나요?" onClose={() => setHelp(false)}>
        <Text style={s.body}>배너가 뜨지 않았다면 알림 창과 방해 금지 모드를 확인해 주세요.</Text>
        <Text style={s.body}>{Platform.OS === 'android'
          ? 'Leren 앱 알림과 ‘학습 알림’ 채널을 켜 주세요. 에뮬레이터에서는 Google Play 서비스와 인터넷 연결도 확인해 주세요.'
          : '인터넷 연결과 Leren 앱의 알림 표시 설정을 확인해 주세요.'}</Text>
        <LerenButton title="기기 설정 열기" onPress={() => openSettings()} />
        <LerenButton title="기기 상태 다시 확인" variant="secondary" disabled={locked} onPress={check} />
      </BottomSheet>}
    </> : <Text style={s.caption}>{push.unavailableReason}</Text>}
  </View>;
}

const s = StyleSheet.create({
  card: { borderWidth: 1, borderColor: '#CFDDFA', borderRadius: 16, padding: 14, paddingTop: 9, gap: 9, backgroundColor: '#F9FBFF' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  grow: { flex: 1 },
  title: { ...TYPOGRAPHY.label, color: COLORS.ink, flex: 1 },
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 36 },
  checks: { borderColor: COLORS.line, borderTopWidth: 1, borderBottomWidth: 1, paddingVertical: 10, gap: 9 },
  body: { ...TYPOGRAPHY.small, color: COLORS.ink },
  bold: { ...TYPOGRAPHY.label, fontSize: 13, lineHeight: 20, color: COLORS.primary },
  caption: { ...TYPOGRAPHY.small, color: '#4C6081' },
  step: { gap: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  half: { flexGrow: 1, flexBasis: 128, paddingHorizontal: 6 },
  smallButton: { fontSize: 14, lineHeight: 21 },
});
