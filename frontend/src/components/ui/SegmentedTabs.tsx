/** 복습 필터와 통계 분류에 공통으로 사용하는 이동식 탭입니다. */
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import Pressable from '../common/MotionPressable';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { useReducedMotion } from '../../hooks/useReducedMotion';

export default function SegmentedTabs<T extends string>({ selected, onChange, labels }: {
  selected: T; onChange: (key: T) => void; labels: Record<T, string>;
}) {
  const keys = Object.keys(labels) as T[];
  const index = keys.indexOf(selected);
  const reduceMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const [position] = useState(() => new Animated.Value(index));
  // 양쪽 여백과 탭 간격을 뺀 실제 폭을 사용해 회전과 2개/3개 탭을 함께 지원합니다.
  const pitch = (width - tabGap) / keys.length;
  useEffect(() => {
    if (reduceMotion) { position.setValue(index); return; }
    const movement = Animated.timing(position, {
      toValue: index, duration: 230, easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web', isInteraction: false,
    });
    movement.start();
    return () => movement.stop();
  }, [index, position, reduceMotion]);

  const sliding = !reduceMotion && pitch > tabGap;
  return <View style={styles.tabs} accessibilityRole="tablist" onLayout={e => setWidth(e.nativeEvent.layout.width)}>
    {sliding && <Animated.View pointerEvents="none" aria-hidden style={[styles.selectedTab, styles.indicator, {
      width: pitch - tabGap, transform: [{ translateX: Animated.multiply(position, pitch) }],
    }]} />}
    {keys.map(key => <Pressable
      key={key} accessibilityRole="tab" accessibilityState={{ selected: selected === key }}
      onPress={() => onChange(key)} style={[styles.tab, !sliding && selected === key && styles.selectedTab]}>
      <Text style={[styles.tabText, selected === key && styles.selectedTabText]}>{labels[key]}</Text>
    </Pressable>)}
  </View>;
}

const tabGap = 4;
const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', borderRadius: 12, backgroundColor: '#F3F6FA', padding: tabGap, gap: tabGap },
  indicator: { position: 'absolute', left: tabGap, top: tabGap, bottom: tabGap, borderRadius: 9 },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  selectedTab: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.line },
  tabText: { ...TYPOGRAPHY.small, fontSize: 14, lineHeight: 20, color: COLORS.muted },
  selectedTabText: { ...TYPOGRAPHY.label, fontSize: 14, lineHeight: 20, color: COLORS.primary },
});
