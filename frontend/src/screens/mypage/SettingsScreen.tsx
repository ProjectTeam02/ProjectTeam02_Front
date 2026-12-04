
/** 피그마 26-01, 26-05의 계정·학습과 캐릭터 설정 목록과 로그아웃 확인을 표시합니다. */
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Screen from '../../components/ui/Screen';
import { Notice, Row, Body, Heading } from '../../components/ui/Primitives';
import LerenButton from '../../components/common/LerenButton';
import LerenIcon from '../../components/common/LerenIcon';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { useBackendProfile } from '../../context/BackendProfileContext';
import { useAuth } from '../../context/AuthContext';
import LerenCharacter from '../../components/common/LerenCharacter';
import { heroImage } from '../../constants/heroImage';
import { getCostumeImage } from '../../constants/costumeImages';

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
  const outfit = profile.data?.equippedCostumes?.find(c => c.name);
  const portrait = getCostumeImage('', outfit?.name ?? undefined) ?? heroImage(profile.data?.characterClass);

  const submitLogout = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try { await signOut(); setConfirmLogout(false); router.replace('/login'); }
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
    {profile.status === 'error' ? <Notice tone="error">{profile.error}</Notice> : null}
    <View style={styles.section}>
      <Heading>계정</Heading>
      <View>
        <SettingRow icon="Mail" title="이메일" value={email} />
        <SettingRow icon="UserRound" title="프로필 수정" value="닉네임 변경" onPress={() => router.push('/profile')} />
        <SettingRow icon="LockKeyhole" title="비밀번호 재설정" value="이메일로 재설정" onPress={() => router.push('/reset-password')} />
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
    <Modal visible={confirmLogout} transparent animationType="fade" onRequestClose={() => { if (!busy) setConfirmLogout(false); }}>
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: 'rgba(24,40,66,0.38)', padding: 24 }}>
        <View style={{ backgroundColor: COLORS.surface, borderRadius: 18, padding: 20, gap: 10 }}>
          <Text style={{ ...TYPOGRAPHY.heading, color: COLORS.ink }}>로그아웃할까요?</Text>
          <Text style={{ ...TYPOGRAPHY.small, color: COLORS.muted }}>다시 로그인하면 학습 기록을 이어서 볼 수 있어요.</Text>
          {error.length > 0 ? <Notice tone="error">{error}</Notice> : null}
          <LerenButton title="로그아웃" loading={busy} onPress={() => { void submitLogout(); }} />
          <LerenButton title="취소" variant="secondary" disabled={busy} onPress={() => setConfirmLogout(false)} />
        </View>
      </View>
    </Modal>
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
