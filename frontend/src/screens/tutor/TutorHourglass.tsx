/** Figma 픽셀 모래시계의 좁은 목을 따라 모래 알갱이가 흘러가는 대기 표시입니다. */
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Platform, StyleSheet, View } from 'react-native';

const hourglass = require('../../../assets/figma06/tutor-hourglass.png');

export default function TutorHourglass() {
  const [reduceMotion, setReduceMotion] = useState(true);
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (Platform.OS === 'web' && typeof globalThis.matchMedia === 'function') {
      const preference = globalThis.matchMedia('(prefers-reduced-motion: reduce)');
      const update = () => setReduceMotion(preference.matches);
      update();
      preference.addEventListener('change', update);
      return () => preference.removeEventListener('change', update);
    }

    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (mounted) setReduceMotion(value);
    }).catch(() => {});
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { mounted = false; listener.remove(); };
  }, []);

  useEffect(() => {
    if (reduceMotion) return;
    // 대기 말풍선이 사라지면 루프를 즉시 정리하고, 채팅의 스크롤을 막지 않습니다.
    const flow = Animated.loop(Animated.timing(progress, {
      toValue: 1,
      duration: 980,
      easing: Easing.linear,
      useNativeDriver: Platform.OS !== 'web',
      isInteraction: false,
    }));
    flow.start();
    return () => { flow.stop(); progress.setValue(0); };
  }, [progress, reduceMotion]);

  const firstFall = progress.interpolate({ inputRange: [0, 0.18, 0.75, 1], outputRange: [0, 0, 13, 13] });
  const firstOpacity = progress.interpolate({ inputRange: [0, 0.18, 0.29, 0.67, 0.82, 1], outputRange: [0, 0, 1, 1, 0, 0] });
  const secondFall = progress.interpolate({ inputRange: [0, 0.48, 0.98, 1], outputRange: [0, 0, 11, 11] });
  const secondOpacity = progress.interpolate({ inputRange: [0, 0.43, 0.55, 0.9, 1], outputRange: [0, 0, 0.9, 0.9, 0] });

  return <View style={styles.glass} pointerEvents="none" aria-hidden>
    <Image source={hourglass} resizeMode="contain" style={styles.glass} accessible={false} />
    {!reduceMotion && <>
      <Animated.View style={[styles.grain, { opacity: firstOpacity, transform: [{ translateY: firstFall }] }]} />
      <Animated.View style={[styles.grain, styles.smallGrain, { opacity: secondOpacity, transform: [{ translateY: secondFall }] }]} />
    </>}
  </View>;
}

const styles = StyleSheet.create({
  glass: { width: 37, height: 48 },
  grain: { position: 'absolute', top: 20, left: 17, width: 2, height: 3, backgroundColor: '#E49B2A' },
  smallGrain: { left: 18, width: 1, height: 2, backgroundColor: '#FFD86E' },
});
