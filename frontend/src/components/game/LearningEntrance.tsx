/** 학습 카드와 채점 안내는 짧게 나타나고, 현재 페이지의 진행 표시만 왼쪽부터 채웁니다. */
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, Platform, type ViewProps } from 'react-native';
import { useReducedMotion } from '../../hooks/useReducedMotion';

// 부모가 페이지나 문항을 키로 지정하므로 저장 상태가 바뀔 때는 다시 재생하지 않습니다.
export function useEntrance(duration: number) {
  const reduced = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(reduced ? 1 : 0));
  useEffect(() => {
    if (reduced) { progress.setValue(1); return; }
    const animation = Animated.timing(progress, {
      toValue: 1, duration, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web',
    });
    animation.start();
    return () => animation.stop();
  }, [duration, progress, reduced]);
  return progress;
}

export function LearningEntrance({ children, onLayout, style }: Pick<ViewProps, 'onLayout' | 'style'> & { children: ReactNode }) {
  const progress = useEntrance(210);
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [6, 0] });
  return <Animated.View onLayout={onLayout} style={[style, { opacity: progress, transform: [{ translateY }] }]}>
    {children}
  </Animated.View>;
}
