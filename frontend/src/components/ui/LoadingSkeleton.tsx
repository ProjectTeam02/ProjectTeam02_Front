/** 읽기 요청을 기다릴 때만 보이는 자리 표시자. 동작 줄이기에서는 정지합니다. */
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { COLORS } from '../../constants/theme';
import { useReducedMotion } from '../../hooks/useReducedMotion';

export default function LoadingSkeleton({ label, rows = 1 }: { label: string; rows?: number }) {
  const reduced = useReducedMotion();
  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduced) { opacity.setValue(1); return; }
    const fade = (toValue: number) => Animated.timing(opacity, {
      toValue, duration: 680, easing: Easing.inOut(Easing.sin),
      isInteraction: false, useNativeDriver: Platform.OS !== 'web',
    });
    const pulse = Animated.loop(Animated.sequence([fade(0.45), fade(1)]));
    pulse.start();
    return () => pulse.stop();
  }, [opacity, reduced]);
  return <Animated.View accessible accessibilityRole="progressbar" accessibilityState={{ busy: true }}
    accessibilityLabel={label} style={[s.group, { opacity }]}>
    {Array.from({ length: rows }, (_, i) => <View key={i} style={s.row}>
      <View style={s.text}>
        <View style={[s.line, { width: i % 2 ? '48%' : '62%' }]} />
        <View style={[s.line, s.subtitle]} />
      </View>
      <View style={s.icon} />
    </View>)}
  </Animated.View>;
}

const s = StyleSheet.create({
  group: { gap: 12 },
  row: { padding: 15, backgroundColor: COLORS.soft, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  text: { flex: 1, gap: 10 },
  line: { height: 15, backgroundColor: COLORS.line, borderRadius: 6 },
  subtitle: { width: '90%', height: 11 },
  icon: { width: 42, height: 42, backgroundColor: COLORS.line, borderRadius: 21 },
});
