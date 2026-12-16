/** 복습 결과는 실제로 제출한 수와 맞힌 수로 정답률을 표시합니다. */
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { useReducedMotion } from '../../hooks/useReducedMotion';

const CIRCUMFERENCE = 2 * Math.PI * 44;

// SVG 획만 갱신해서 숫자와 접근성 값은 애니메이션 중에도 정확한 최종값을 읽을 수 있습니다.
function AccuracyRing({ accuracy, size }: { accuracy: number; size: number }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? accuracy : 0);
  useEffect(() => {
    if (reduced) return;
    const progress = new Animated.Value(0);
    const listener = progress.addListener(({ value }) => setShown(value));
    const animation = Animated.timing(progress, {
      toValue: accuracy, duration: 560, easing: Easing.out(Easing.cubic), useNativeDriver: false, isInteraction: false,
    });
    animation.start();
    return () => { progress.removeListener(listener); animation.stop(); };
  }, [accuracy, reduced]);
  const filled = reduced ? accuracy : shown;
  return <View accessible accessibilityRole="progressbar" accessibilityLabel="정답률"
    accessibilityValue={{ min: 0, max: 100, now: accuracy, text: `${accuracy}%` }}
    style={[s.ring, { width: size, height: size }]}>
    <Svg width={size} height={size} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
      <Circle cx={50} cy={50} r={44} stroke="#D1DEFA" strokeWidth={10} fill="none" />
      {filled > 0 && <Circle cx={50} cy={50} r={44} stroke="#275BCA" strokeWidth={10} fill="none"
        transform="rotate(-90 50 50)" strokeLinecap="round" strokeDasharray={[CIRCUMFERENCE, CIRCUMFERENCE]}
        strokeDashoffset={CIRCUMFERENCE * (1 - filled / 100)} />}
    </Svg>
    <Text maxFontSizeMultiplier={1.08} style={[s.percent, { fontSize: Math.round(size * 0.22) }]}>{accuracy}%</Text>
  </View>;
}

export default function ReviewStats({ count, correct }: { count: number; correct: number }) {
  const { width, height, fontScale } = useWindowDimensions();
  const accuracy = count > 0 ? Math.round(correct / count * 100) : 0;
  const compact = width < 360 || height < 680;
  return <View style={[s.stats, (width / fontScale < 285 || fontScale > 1.35) && s.stacked]}>
    <AccuracyRing accuracy={accuracy} size={compact ? 86 : 106} />
    <View style={s.values}>
      <View style={[s.row, s.divider]}>
        <Text style={s.label}>푼 문제</Text><Text style={s.number}>{count}개</Text>
      </View>
      <View style={s.row}>
        <Text style={s.label}>맞힌 문제</Text><Text style={s.number}>{correct}개</Text>
      </View>
    </View>
  </View>;
}

const s = StyleSheet.create({
  stats: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.soft, borderRadius: 16, padding: 16, gap: 16 },
  stacked: { flexDirection: 'column', gap: 8 },
  ring: { alignItems: 'center', justifyContent: 'center' },
  percent: { ...TYPOGRAPHY.heading, color: COLORS.primary, fontVariant: ['tabular-nums'] },
  values: { flexGrow: 1, alignSelf: 'stretch', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, paddingVertical: 7 },
  divider: { borderBottomWidth: 1, borderColor: '#CEDAF0' },
  label: { ...TYPOGRAPHY.small, color: COLORS.ink, flexShrink: 1 },
  number: { ...TYPOGRAPHY.heading, color: COLORS.primary, fontVariant: ['tabular-nums'] },
});
