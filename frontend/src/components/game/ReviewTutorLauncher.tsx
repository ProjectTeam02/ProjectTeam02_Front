/** 복습의 개념을 기존 튜터 대화로 전달합니다. 해설을 가리지 않도록 사용자가 누를 때만 안내를 펼칩니다. */
import { useState } from 'react';
import { router } from 'expo-router';
import { X } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import Pressable from '../common/MotionPressable';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import LerenButton from '../common/LerenButton';
import LerenCharacter from '../common/LerenCharacter';

const tutor = require('../../../assets/characters/leren_tutor.png');

export default function ReviewTutorLauncher({ concept, conceptId, stageId }: {
  concept?: string;
  conceptId?: string | null;
  stageId?: string | null;
}) {
  const [expanded, setExpanded] = useState(false);
  const dismiss = () => setExpanded(false);
  const ask = () => {
    dismiss();
    // 튜터의 기존 개념 진입 계약을 사용해 채팅·세션 동작을 공유합니다.
    router.push({ pathname: '/tutor', params: { concept: concept ?? '', ...(conceptId && { conceptId }), ...(stageId && { stageId }) } });
  };

  return <View style={styles.launcher}>
    {expanded && <View style={styles.overlay}>
      <View style={styles.bubble}>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={styles.title}>AI 튜터에게 질문할까요?</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="AI 튜터 안내 닫기" onPress={dismiss} style={styles.close}>
            <X size={19} color={COLORS.primary} />
          </Pressable>
        </View>
        <Text style={styles.description}>{concept ? `${concept} 개념을 함께 확인해요.` : '이 문제에 필요한 개념을 함께 확인해요.'}</Text>
        <LerenButton title="AI 튜터에게 질문" onPress={ask} />
      </View>
      <View accessible={false} style={styles.tail} />
    </View>}
    <Pressable accessibilityRole="button" accessibilityLabel={expanded ? 'AI 튜터 접기' : 'AI 튜터 열기'}
      accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} style={styles.trigger}>
      <Text style={styles.triggerLabel}>AI 튜터에게 물어보기</Text>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.avatar}>
        <LerenCharacter source={tutor} size={49} />
      </View>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  launcher: { minHeight: 68, alignItems: 'flex-end', justifyContent: 'flex-end', zIndex: 2 },
  overlay: { width: '100%', maxWidth: 314, zIndex: 2, paddingBottom: 10 },
  bubble: { paddingHorizontal: 16, paddingBottom: 16, borderRadius: 17, borderWidth: 1, borderColor: COLORS.line, backgroundColor: COLORS.soft, gap: 6 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginRight: -8 },
  title: { ...TYPOGRAPHY.label, flex: 1, color: COLORS.ink },
  description: { ...TYPOGRAPHY.small, color: COLORS.muted, marginBottom: 8 },
  tail: { position: 'absolute', right: 23, bottom: 6, width: 14, height: 14, transform: [{ rotate: '45deg' }], backgroundColor: COLORS.soft },
  trigger: { maxWidth: '100%', minHeight: 64, flexDirection: 'row', gap: 10, paddingLeft: 16, paddingRight: 4, borderRadius: 32, borderWidth: 1, borderColor: COLORS.line, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center' },
  triggerLabel: { ...TYPOGRAPHY.label, flexShrink: 1, fontSize: 14, color: COLORS.primary },
  avatar: { width: 54, height: 54, borderRadius: 27, backgroundColor: COLORS.soft, alignItems: 'center', justifyContent: 'center' },
});
