
/** 피그마 26-01, 26-05의 계정·학습과 캐릭터 설정 목록과 로그아웃 확인을 표시합니다. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Pressable from '../../components/common/MotionPressable';
import { router } from 'expo-router';
import Screen from '../../components/ui/Screen';
import { ApiStatus } from '../../components/ui/ApiStatus';
import BottomSheet from '../../components/ui/BottomSheet';
import { Notice, Row, Body, Heading } from '../../components/ui/Primitives';
import LerenButton from '../../components/common/LerenButton';
import LerenIcon from '../../components/common/LerenIcon';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { useBackendProfile } from '../../context/BackendProfileContext';
import { useAuth } from '../../context/AuthContext';
import LerenCharacter from '../../components/common/LerenCharacter';
import { getPlayerAppearance } from '../../constants/playerAppearance';

function SettingRow({ icon, title, value, onPress }: {
  icon: React.ComponentProps<typeof LerenIcon>['name'];
  title: string;
  value: string;
  onPress?: () => void;
}) {
  const content = <>
    <View style={styles.settingLabel}>
      <View style={styles.settingIcon}><LerenIcon name={icon} size={18} /></View>
      <Text style={styles.settingTitle}>{title}</Text>
    </View>
    <View style={styles.settingValue}>
      <Text style={styles.valueText}>{value}</Text>
      {onPress && <LerenIcon name="ChevronRight" size={14} />}
    </View>
  </>;

  // 이메일은 조회만 할 수 있고, 다른 화면으로 이동하는 항목에만 버튼 역할을 부여합니다.
  if (!onPress) return <View style={styles.settingRow}>{content}</View>;

  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={value}
    onPress={onPress} style={styles.settingRow}>{content}</Pressable>;
}

export default function SettingsScreen() {
  const profile = useBackendProfile();
  const { signOut } = useAuth();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const nickname = profile.data?.nickname ?? '';
  const email = profile.data?.email?.trim() || (profile.status === 'success' ? '등록된 이메일 없음' : '—');
  const { hero: portrait } = getPlayerAppearance(profile.data);

  const submitLogout = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try { await signOut(nickname); setConfirmLogout(false); router.replace('/login'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : '로그아웃하지 못했어요. 다시 시도해 주세요.'); }
    finally { setBusy(false); }
  };

  return <Screen title="프로필·설정" back tabs>
    {nickname.length > 0 ? <View style={styles.profileCard}>
      <Row style={styles.profileRow}>
        <View style={styles.portrait}>
          {portrait ? <LerenCharacter source={portrait} size={46} /> : null}
        </View>
        <View style={styles.profileText}>
          <Heading>{nickname}님의 학습 환경</Heading>
          <Body muted style={TYPOGRAPHY.small}>나에게 맞게 프로필과 알림을 설정해요.</Body>
        </View>
      </Row>
    </View> : null}
    {profile.status === 'loading' ? <Notice>프로필을 불러오는 중이에요.</Notice> : null}
    {profile.status === 'error' && <ApiStatus resource={profile} label="프로필 조회" />}
    <View style={styles.section}>
      <Heading>계정</Heading>
      <View>
        <SettingRow icon="Mail" title="이메일" value={email} />
        <SettingRow icon="UserRound" title="프로필 수정" value="닉네임 변경" onPress={() => router.push('/profile')} />
        {/* 설정에서 연 재설정 화면을 취소할 때는 기존 로그인 상태와 복귀 경로를 유지합니다. */}
        <SettingRow icon="LockKeyhole" title="비밀번호 재설정" value="이메일로 재설정"
          onPress={() => router.push({ pathname: '/reset-password', params: { from: 'settings' } })} />
      </View>
    </View>
    <View style={[styles.section, styles.learningSection]}>
      <Heading>학습과 캐릭터</Heading>
      <View>
        <SettingRow icon="Bell" title="학습 알림 설정" value="알림 시간" onPress={() => router.push('/notifications')} />
        <SettingRow icon="Shirt" title="캐릭터 설정" value="옷장 열기" onPress={() => router.push('/wardrobe')} />
      </View>
    </View>
    <View style={styles.logout}>
      <LerenButton title="로그아웃" variant="secondary" onPress={() => { setError(''); setConfirmLogout(true); }} />
    </View>
    {/* 로그아웃 요청이 끝날 때까지 배경과 닫기 버튼도 함께 잠급니다. */}
    <BottomSheet visible={confirmLogout} title="로그아웃할까요?" busy={busy} onClose={() => setConfirmLogout(false)}>
      <Text style={{ ...TYPOGRAPHY.small, color: COLORS.muted }}>이 계정으로 로그인한 모든 기기에서 로그아웃되고 알림이 중단돼요. 다시 로그인하면 학습 기록을 이어서 볼 수 있어요.</Text>
      {error.length > 0 ? <Notice tone="error">{error}</Notice> : null}
      <LerenButton title="로그아웃" loading={busy} onPress={() => { void submitLogout(); }} />
      <LerenButton title="취소" variant="secondary" disabled={busy} onPress={() => setConfirmLogout(false)} />
    </BottomSheet>
  </Screen>;
}

const styles = StyleSheet.create({
  profileCard: { backgroundColor: COLORS.soft, borderRadius: 16, padding: 16 },
  profileRow: { gap: 12 },
  portrait: {
    width: 58, height: 58, borderRadius: 29, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center',
  },
  profileText: { flex: 1, gap: 4 },
  section: { gap: 12 },
  learningSection: { marginTop: 12 },
  settingRow: {
    minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8,
    borderTopWidth: 1, borderColor: COLORS.line,
  },
  settingLabel: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  settingIcon: {
    width: 32, height: 32, borderRadius: 9, backgroundColor: '#F3F5FA', alignItems: 'center', justifyContent: 'center',
  },
  settingTitle: { ...TYPOGRAPHY.label, color: COLORS.ink, flexShrink: 1 },
  settingValue: { maxWidth: '52%', flexDirection: 'row', flexShrink: 1, alignItems: 'center', gap: 12 },
  valueText: { ...TYPOGRAPHY.small, fontSize: 13, color: COLORS.muted, textAlign: 'right', flexShrink: 1 },
  logout: { marginTop: 48 },
});
