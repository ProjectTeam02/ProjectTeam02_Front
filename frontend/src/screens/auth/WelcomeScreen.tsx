/** Figma 09번 초기 화면입니다. 진입 버튼을 누르면 기존 이메일·카카오 로그인 화면을 엽니다. */
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import LerenButton from '../../components/common/LerenButton';
import LerenIcon from '../../components/common/LerenIcon';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { AuthTextLink } from './AuthFormUI';
import { AuthEntryLayout, LerenWordmark, WelcomeScene } from './AuthEntryUI';

export default function WelcomeScreen() {
  return (
    <AuthEntryLayout kind="welcome">
      <LerenWordmark />
      <Text accessibilityRole="header" style={styles.title}>{'게임처럼 배우는\n경제 탐험'}</Text>
      <Text style={styles.description}>{'퀴즈를 풀고 경제 개념을 익히며\n새로운 지역을 열어 보세요.'}</Text>
      <WelcomeScene />
      <View style={styles.actions}>
        <LerenButton title="탐험 시작하기" style={styles.start} textStyle={styles.startLabel}
          trailingIcon={<LerenIcon name="ChevronRight" size={20} color={COLORS.surface} />}
          onPress={() => router.push('/login')} />
        <AuthTextLink prefix="처음 오셨나요?" label="회원가입" underline style={styles.signup}
          onPress={() => router.push('/signup')} />
      </View>
    </AuthEntryLayout>
  );
}

const styles = StyleSheet.create({
  title: { ...TYPOGRAPHY.title, marginTop: 6, marginHorizontal: 24, textAlign: 'center', color: COLORS.ink, fontSize: 32, lineHeight: 39, letterSpacing: -0.8 },
  description: { ...TYPOGRAPHY.body, marginTop: 10, marginBottom: 8, marginHorizontal: 24, textAlign: 'center', color: '#53657E', lineHeight: 23 },
  actions: { marginTop: 34, marginHorizontal: 24 },
  start: { minHeight: 52, borderRadius: 8 },
  startLabel: { ...TYPOGRAPHY.label, fontSize: 17, lineHeight: 22 },
  signup: { marginTop: 6 },
});
