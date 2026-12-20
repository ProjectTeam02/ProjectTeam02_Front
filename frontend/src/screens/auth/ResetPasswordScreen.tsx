
/** 피그마 27번: 이메일 요청 → 메일 확인 → 새 비밀번호 설정 → 완료 */
import { useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import Screen from '../../components/ui/Screen';
import { useAuth } from '../../context/AuthContext';
import Reauthenticate from '../../components/ui/Reauthenticate';
import { Notice } from '../../components/ui/Primitives';
import LerenButton from '../../components/common/LerenButton';
import LerenCard from '../../components/common/LerenCard';
import LerenInput from '../../components/common/LerenInput';
import LerenIcon from '../../components/common/LerenIcon';
import { requestPasswordReset, confirmPasswordReset } from '../../services/passwordResetApi';
import { isValidEmail, newPasswordError } from './authValidation';

type Step = 'email' | 'sent' | 'password' | 'complete';

export default function ResetPasswordScreen() {
  const params = useLocalSearchParams<{ token?: string; resetToken?: string; from?: string }>();
  const token = typeof params.resetToken === 'string' ? params.resetToken : typeof params.token === 'string' ? params.token : '';
  // 같은 화면에서 다른 링크가 열려도 기존 요청의 완료 상태나 입력한 비밀번호를 가져오지 않습니다.
  return <ResetPasswordForm key={token} token={token} fromSettings={params.from === 'settings'} />;
}

function ResetPasswordForm({ token, fromSettings }: { token: string; fromSettings: boolean }) {
  const { session } = useAuth();
  const [step, setStep] = useState<Step>(token ? 'password' : 'email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const validEmail = isValidEmail(email);
  const passwordError = newPasswordError(password);
  const validPassword = password.length > 0 && !passwordError;
  const validConfirm = password === confirm && confirm.length > 0;
  // 설정에서 메일만 요청한 회원은 기존 세션과 원래 설정 화면을 유지합니다.
  const destination = !session ? '/login' : fromSettings ? '/settings' : '/home';
  const returnLabel = !session ? '로그인으로 돌아가기' : fromSettings ? '설정으로 돌아가기' : '홈으로 돌아가기';
  const finish = () => router.dismissTo(destination);
  // 발송 안내의 뒤로가기는 주소를 다시 확인할 수 있게 합니다. 하단 복귀 버튼은 원래 화면으로 이동합니다.
  const editEmail = () => {
    if (busy) return;
    setError('');
    setStep('email');
  };

  const send = async () => {
    if (!validEmail || busy) return;
    setBusy(true); setError('');
    try { await requestPasswordReset(email.trim()); setStep('sent'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : '재설정 안내를 요청하지 못했어요.'); }
    finally { setBusy(false); }
  };

  const change = async () => {
    if (!validPassword || !validConfirm || !token || busy) return;
    setBusy(true); setError('');
    try {
      await confirmPasswordReset(token, password);
      setPassword(''); setConfirm(''); setStep('complete');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '비밀번호를 변경하지 못했어요.'); }
    finally { setBusy(false); }
  };

  return <Screen title={step === 'email' || step === 'sent' ? '비밀번호 재설정' : step === 'password' ? '새 비밀번호 설정' : '비밀번호 변경 완료'}
    onBack={step === 'sent' ? editEmail : finish} interceptBack={step === 'sent'} back={step !== 'complete'}>
    {step === 'email' && <>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.soft, borderRadius: 12, padding: 14, gap: 12 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ ...TYPOGRAPHY.label, color: COLORS.ink }}>비밀번호를 잊으셨나요?</Text>
          <Text style={{ ...TYPOGRAPHY.small, color: COLORS.muted }}>가입할 때 사용한 이메일을 입력해 주세요.</Text>
        </View>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center' }}>
          <LerenIcon name="LockKeyhole" size={20} color={COLORS.primary} />
        </View>
      </View>
      <LerenInput label="이메일" value={email} onChangeText={value => { setEmail(value); setError(''); }} placeholder="가입할 때 사용한 이메일" keyboardType="email-address" autoComplete="email" editable={!busy} error={email.length > 0 && !validEmail ? '올바른 이메일 형식으로 입력해 주세요' : ''} />
      <LerenButton title="재설정 안내 받기" disabled={!validEmail} loading={busy} onPress={() => { void send(); }} />
      <LerenButton title={returnLabel} variant="secondary" onPress={finish} />
    </>}

    {step === 'sent' && <>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.soft, borderRadius: 12, padding: 14, gap: 12 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ ...TYPOGRAPHY.label, color: COLORS.ink }}>메일함을 확인해 주세요</Text>
          <Text style={{ ...TYPOGRAPHY.small, color: COLORS.muted }}>입력한 이메일로 안내를 확인할 수 있어요.</Text>
        </View>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center' }}>
          <LerenIcon name="Mail" size={20} color={COLORS.primary} />
        </View>
      </View>
      <LerenCard title={email} description={'등록된 계정이라면 비밀번호 재설정 안내가 발송돼요.\n메일의 링크에서 새 비밀번호를 설정해 주세요.'} />
      <LerenCard title="LEREN 비밀번호 재설정 메일" description="새 비밀번호 설정" />
      <Text style={{ ...TYPOGRAPHY.small, color: COLORS.muted }}>메일이 보이지 않으면 스팸함도 확인해 주세요.</Text>
      <LerenButton title="이메일 다시 보내기" variant="secondary" loading={busy} onPress={() => { void send(); }} />
      <LerenButton title={returnLabel} onPress={finish} />
    </>}

    {step === 'password' && <>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.soft, borderRadius: 12, padding: 14, gap: 12 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ ...TYPOGRAPHY.label, color: COLORS.ink }}>새 비밀번호를 정해 주세요</Text>
          <Text style={{ ...TYPOGRAPHY.small, color: COLORS.muted }}>자주 사용하는 다른 비밀번호와 다르게 설정해요.</Text>
        </View>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center' }}>
          <LerenIcon name="LockKeyhole" size={20} color={COLORS.primary} />
        </View>
      </View>
      {/* 변경 버튼을 누르기 전에도 길이와 공백 조건을 알 수 있도록 입력 중에 안내합니다. */}
      <LerenInput label="새 비밀번호" value={password} onChangeText={value => { setPassword(value); setError(''); }}
        placeholder="새 비밀번호" secure autoComplete="new-password" editable={!busy}
        hint="비밀번호는 8~128자로 입력해 주세요." error={passwordError} />
      <LerenInput label="새 비밀번호 확인" value={confirm} onChangeText={value => { setConfirm(value); setError(''); }} placeholder="새 비밀번호 확인" secure autoComplete="new-password" editable={!busy} hint="같은 비밀번호를 한 번 더 입력해 주세요" error={confirm.length > 0 && !validConfirm ? '비밀번호가 일치하지 않습니다.' : ''} />
      <LerenButton title="비밀번호 변경" disabled={!validPassword || !validConfirm || !token} loading={busy} onPress={() => { void change(); }} />
      <LerenButton title={returnLabel} variant="secondary" onPress={finish} />
    </>}

    {step === 'complete' && <>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.soft, borderRadius: 12, padding: 14, gap: 12 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ ...TYPOGRAPHY.label, color: COLORS.ink }}>비밀번호를 변경했어요</Text>
          <Text style={{ ...TYPOGRAPHY.small, color: COLORS.muted }}>새 비밀번호로 로그인해 모험을 이어가세요.</Text>
        </View>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center' }}>
          <LerenIcon name="CheckCircle2" size={20} color={COLORS.primary} />
        </View>
      </View>
      <LerenCard title="학습 기록이 기다리고 있어요" description="완료한 학습과 캐릭터 성장은 계정에 그대로 남아 있어요." />
      {session ? <Reauthenticate /> : <LerenButton title="로그인하기" onPress={finish} />}
    </>}

    {!!error && <Notice tone="error">{error}</Notice>}
  </Screen>;
}
