/** 버튼의 배치와 실제 클릭 시점을 바꾸지 않고 눌림만 짧게 표현합니다. */
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { useReducedMotion } from '../../hooks/useReducedMotion';

const Surface = Animated.createAnimatedComponent(Pressable);
type Props = Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle> };

export default function MotionPressable({ style, onPressIn, onPressOut, disabled, ...props }: Props) {
  const [scale] = useState(() => new Animated.Value(1));
  const pressing = useRef(false);
  const shrinking = useRef(false);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (disabled || reduced) {
      pressing.current = shrinking.current = false;
      scale.setValue(1);
    }
    return () => scale.stopAnimation();
  }, [disabled, reduced, scale]);

  const animate = (toValue: number, duration: number) => Animated.timing(scale, {
    toValue, duration, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web',
  });
  const release = () => animate(1, 140).start();

  return <Surface {...props} disabled={disabled} style={[style, { transform: [{ scale }] }]}
    onPressIn={event => {
      if (!reduced) {
        pressing.current = shrinking.current = true;
        animate(0.973, 65).start(({ finished }) => {
          if (!finished) return;
          shrinking.current = false;
          // 빠른 탭도 클릭 자체를 지연하지 않으면서 눌렀다 떼는 동작을 끝냅니다.
          if (!pressing.current) release();
        });
      }
      onPressIn?.(event);
    }}
    onPressOut={event => {
      pressing.current = false;
      if (!reduced && !shrinking.current) release();
      onPressOut?.(event);
    }}
  />;
}
