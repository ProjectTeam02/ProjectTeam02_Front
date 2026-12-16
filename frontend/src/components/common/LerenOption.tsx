/**
 * 퀴즈 선택지의 표시 컴포넌트. 선택/정답/오답 상태를 받아 그리며, 채점과 선택 상태 관리는 부모가 담당합니다.
 */
import React from 'react';
import { Check, X } from 'lucide-react-native';
import type { PressableProps } from 'react-native';
import Pressable from './MotionPressable';
import {
  Text,
  StyleSheet,
  View,
} from 'react-native';

import {
  COLORS,
  LAYOUT,
  TYPOGRAPHY,
} from '../../constants/theme';

// 각 상태의 [배경색, 테두리색]. 정답 여부는 이 컴포넌트에서 계산하지 않습니다.
const STATES = {
  default: [COLORS.surface, COLORS.line],
  selected: [COLORS.soft, COLORS.primary],
  correct: [COLORS.successBg, COLORS.success],
  wrong: [COLORS.dangerBg, COLORS.danger],
};

export interface LerenOptionProps {
  number?: number;
  title?: string;
  state?: keyof typeof STATES;
  onPress?: PressableProps['onPress'];
  disabled?: boolean;
  singleChoice?: boolean;
}

export default function LerenOption({
  number = 1,
  title = '선택지',
  state = 'default',
  onPress,
  disabled = false,
  singleChoice = false,
}: LerenOptionProps = {}) {
  const [backgroundColor, borderColor] =
    STATES[state] || STATES.default;
  const marked = state !== 'default';
  const Mark = state === 'wrong' ? X : Check;
  const status = state === 'correct' ? '정답' : state === 'wrong' ? '오답' : '';

  return (
    <Pressable
      accessibilityLabel={`${number}번 ${title}${status ? ', ' + status : ''}`}
      accessibilityRole={singleChoice ? 'radio' : 'button'}
      accessibilityState={{
        ...(singleChoice ? { checked: state === 'selected' } : { selected: state === 'selected' }),
        disabled,
      }}
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.option,
        { backgroundColor, borderColor },
      ]}
    >
      {/* 번호 폭을 분리해 긴 보기의 다음 줄이 번호 아래로 넘어가지 않게 합니다. */}
      <View style={[styles.index, marked && { backgroundColor: borderColor }]}>
        <Text style={[styles.number, marked && { color: COLORS.surface }]}>{number}</Text>
      </View>
      <Text style={styles.text}>{title}</Text>
      {/* 선택 순간에도 줄바꿈과 다음 보기의 위치가 달라지지 않도록 표시 공간을 확보합니다. */}
      <View style={styles.mark}>{marked && <Mark color={borderColor} size={18} strokeWidth={2.8} />}</View>
    </Pressable>
  );
}

// 이 화면/컴포넌트의 배치·색상·크기 정의. 최종 UI는 디자인 기준과 기기에서 확인합니다.
const styles = StyleSheet.create({
  option: {
    width: '100%',
    minHeight: 50,
    paddingVertical: 10,
    paddingHorizontal: 11,
    borderWidth: 1,
    borderRadius: LAYOUT.buttonRadius,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  mark: { width: 18 },
  index: { minWidth: 26, minHeight: 26, paddingHorizontal: 4, borderRadius: 18,
    backgroundColor: '#EDF1F8', alignItems: 'center', justifyContent: 'center' },
  number: { ...TYPOGRAPHY.label, color: COLORS.ink, fontSize: 14, lineHeight: 20 },
  text: {
    ...TYPOGRAPHY.body,
    color: COLORS.ink,
    flex: 1,
  },
});
