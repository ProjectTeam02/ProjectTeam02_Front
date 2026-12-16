/** 10번 로그인 화면의 재방문·입력·실패 상태와 실제 이메일·카카오 인증을 연결합니다. */
import { useRef, useState } from 'react';
import { router } from 'expo-router';
import { Platform, StyleSheet, Text, View, type TextInput } from 'react-native';
import Pressable from '../../components/common/MotionPressable';
import { Notice } from '../../components/ui/Primitives';
import LerenInput from '../../components/common/LerenInput';
import LerenButton from '../../components/common/LerenButton';
import { useAuth } from '../../context/AuthContext';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { InvalidCredentialsError } from '../../services/auth';
import { AuthTextLink } from './AuthFormUI';
import { AuthEntryLayout, KakaoBubble, LerenWordmark, LoginMage } from './AuthEntryUI';
import { isValidEmail } from './authValidation';

export interface LoginScreenProps {
  onLogin?: (email: string, password: string) => unknown;
  onKakaoLogin?: () => unknown;
  onSignup?: () => void;
  onResetPassword?: () => void;
  onBack?: () => void;
  returningUserName?: string;
}

export default function LoginScreen({
  onLogin, onKakaoLogin, onSignup, onResetPassword, onBack, returningUserName: previewName,
}: LoginScreenProps = {}) {
  const { signIn, startKakaoSignIn, returningName } = useAuth();
  const passwordField = useRef<React.ComponentRef<typeof TextInput>>(null);
  const username = previewName ?? returningName;
  const requestPending = useRef(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pendingMethod, setPendingMethod] = useState<'email' | 'kakao' | null>(null);
  const [error, setError] = useState<{ method: 'email' | 'kakao'; message: string } | null>(null);
  const validEmail = isValidEmail(email);
  const valid = validEmail && password.length > 0;
  const pending = pendingMethod !== null;

  // 이메일과 카카오 요청 중 하나만 진행하며, 실패한 입력은 같은 화면에서 수정할 수 있습니다.
  const submit = async () => {
    if (!valid || requestPending.current) return;
    requestPending.current = true;
    setPendingMethod('email');
    setError(null);
    try {
      if (onLogin) await onLogin(email.trim(), password);
      else await signIn(email.trim(), password);
      setPassword('');
      router.replace('/home');
    } catch (cause) {
      setError({ method: 'email', message: cause instanceof InvalidCredentialsError
        ? '이메일과 비밀번호를 다시 확인해 주세요.'
        : cause instanceof Error ? cause.message : '잠시 후 다시 시도해 주세요.' });
    } finally {
      requestPending.current = false;
      setPendingMethod(null);
    }
  };

  const social = async () => {
    if (requestPending.current) return;
    requestPending.current = true;
    setPendingMethod('kakao');
    setError(null);
    try {
      await (onKakaoLogin ?? startKakaoSignIn)();
      if (!onKakaoLogin && Platform.OS !== 'web') router.replace('/home');
    } catch (cause) {
      setError({ method: 'kakao', message: cause instanceof Error ? cause.message : '잠시 후 다시 시도해 주세요.' });
    } finally {
      requestPending.current = false;
      setPendingMethod(null);
    }
  };

  const title = username ? `${username}님, 다시 만나서\n반가워요!` : '다시 만나서\n반가워요!';

  return (
    <AuthEntryLayout kind="login">
      {onBack && <Pressable accessibilityRole="button" accessibilityLabel="뒤로가기" onPress={onBack} style={styles.back}>
        <Text style={styles.backLabel}>‹</Text>
      </Pressable>}
      <LerenWordmark compact />
      <View style={styles.content}>
        <View style={styles.greeting}>
          <Text accessibilityRole="header" style={styles.heading}>{title}</Text>
          <LoginMage />
        </View>
        <Text style={styles.description}>로그인하고 경제 탐험을 이어가세요.</Text>

        <View style={styles.fields}>
          <LerenInput variant="auth" leadingIcon="Mail" label="이메일" value={email}
            returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passwordField.current?.focus()}
            onChangeText={value => { setEmail(value); setError(null); }}
            placeholder="이메일을 입력해 주세요" keyboardType="email-address" autoComplete="email"
            editable={!pending} error={email.trim() && !validEmail ? '이메일 형식을 확인해 주세요.' : undefined} />
          <LerenInput variant="auth" leadingIcon="LockKeyhole" label="비밀번호" value={password}
            inputRef={passwordField} returnKeyType="go" onSubmitEditing={submit}
            onChangeText={value => { setPassword(value); setError(null); }}
            placeholder="비밀번호를 입력해 주세요" secure revealPassword autoComplete="current-password" editable={!pending} />
        </View>

        <AuthTextLink label="비밀번호 재설정" underline style={styles.recovery} disabled={pending}
          onPress={onResetPassword ?? (() => router.push('/reset-password'))} />
        <LerenButton title={error?.method === 'email' ? '다시 로그인' : '로그인'} textStyle={styles.buttonLabel}
          style={[styles.button, styles.login, !valid && !pending && styles.emptyLogin]} disabled={!valid || pending}
          loading={pendingMethod === 'email'} loadingLabel="로그인 중…" onPress={submit} />
        {error && <View style={styles.error}><Notice tone="error">{error.message}</Notice></View>}

        <View style={styles.divider}>
          <View style={styles.line} /><Text style={styles.or}>또는</Text><View style={styles.line} />
        </View>
        <LerenButton title="카카오로 시작하기" variant="secondary" textStyle={[styles.buttonLabel, styles.kakaoText]}
          leadingIcon={<KakaoBubble />} style={[styles.button, styles.kakao, pending && styles.kakaoDisabled]}
          loading={pendingMethod === 'kakao'} loadingLabel="카카오 연결 중…" disabled={pending} onPress={social} />
        <AuthTextLink prefix="계정이 없으신가요?" label="회원가입" underline disabled={pending} style={styles.account}
          onPress={onSignup ?? (() => router.push('/signup'))} />
      </View>
    </AuthEntryLayout>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 24 },
  back: { position: 'absolute', top: 42, left: 12, zIndex: 1, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  backLabel: { fontSize: 28, color: COLORS.ink },
  greeting: { flexDirection: 'row', alignItems: 'center', minHeight: 119, marginTop: 16, gap: 4 },
  heading: { ...TYPOGRAPHY.title, flex: 1, color: COLORS.ink, fontSize: 34, lineHeight: 41, letterSpacing: -0.8 },
  description: { ...TYPOGRAPHY.body, marginTop: 5, color: '#53657E', fontSize: 15, lineHeight: 28 },
  fields: { marginTop: 32, gap: 5 },
  recovery: { marginTop: 4, paddingRight: 0 },
  button: { minHeight: 52, borderRadius: 8 },
  login: { marginTop: 8 },
  // 초기 프레임의 기본 색을 살리면서 입력 전 제출은 기존대로 막습니다.
  emptyLogin: { backgroundColor: COLORS.primary },
  buttonLabel: { ...TYPOGRAPHY.label, lineHeight: 23, color: COLORS.surface },
  error: { marginTop: 8 },
  divider: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 13 },
  line: { height: 1, flex: 1, backgroundColor: COLORS.line },
  or: { ...TYPOGRAPHY.small, fontSize: 13, lineHeight: 18, color: COLORS.muted },
  kakao: { borderWidth: 0, backgroundColor: '#FEE500' },
  kakaoText: { color: '#302521' },
  kakaoDisabled: { backgroundColor: COLORS.disabled },
  account: { marginTop: 8 },
});
