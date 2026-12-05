/** 복습의 개념을 기존 튜터 대화로 전달합니다. 웹은 호버, 모바일은 탭으로 안내를 펼칩니다. */
import { useState } from 'react';
import { router } from 'expo-router';
import { X } from 'lucide-react-native';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import LerenButton from '../common/LerenButton';
import LerenCharacter from '../common/LerenCharacter';

const tutor = require('../../../assets/characters/leren_tutor.png');

export default function ReviewTutorLauncher({ concept, conceptId, stageId }: {
  concept?: string;
  conceptId: string;
  stageId?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [showHover, setShowHover] = useState(true);
  const expanded = open || (hovered && showHover);
  const dismiss = () => { setOpen(false); setShowHover(false); };
  const enter = () => { setHovered(true); setShowHover(true); };
  const ask = () => {
    dismiss();
    // 튜터의 기존 개념 진입 계약을 사용해 채팅·세션 동작을 공유합니다.
    router.push({ pathname: '/tutor', params: { concept: concept ?? '', conceptId, ...(stageId ? { stageId } : {}) } });
  };

  return <View style={styles.launcher}>
    <Pressable accessible={false} onHoverOut={() => setHovered(false)} style={styles.anchor}>
      {/* 확장 안내에도 호버 영역이 이어져 포인터가 버튼에서 말풍선으로 이동할 수 있습니다. */}
      {expanded && <View style={[styles.overlay, Platform.OS === 'web' && styles.webOverlay]}>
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
      <Pressable accessibilityRole="button" accessibilityLabel="AI 튜터 열기" accessibilityState={{ expanded }}
        onHoverIn={enter}
        onPress={() => open ? dismiss() : setOpen(true)} style={styles.trigger}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.avatar}>
          <LerenCharacter source={tutor} size={49} />
        </View>
      </Pressable>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  launcher: { minHeight: 68, alignItems: 'flex-end', justifyContent: 'flex-end', zIndex: 2 },
  anchor: { alignItems: 'flex-end', alignSelf: 'stretch' },
  overlay: { width: '100%', maxWidth: 314, zIndex: 2, paddingBottom: 10 },
  webOverlay: { position: 'absolute', right: 0, bottom: 62 },
  bubble: { paddingHorizontal: 16, paddingBottom: 16, borderRadius: 17, borderWidth: 1, borderColor: COLORS.line, backgroundColor: COLORS.soft, gap: 6 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginRight: -8 },
  title: { ...TYPOGRAPHY.label, flex: 1, color: COLORS.ink },
  description: { ...TYPOGRAPHY.small, color: COLORS.muted, marginBottom: 8 },
  tail: { position: 'absolute', right: 23, bottom: 6, width: 14, height: 14, transform: [{ rotate: '45deg' }], backgroundColor: COLORS.soft },
  trigger: { width: 64, height: 64, borderRadius: 32, borderWidth: 1, borderColor: COLORS.line, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 54, height: 54, borderRadius: 27, backgroundColor: COLORS.soft, alignItems: 'center', justifyContent: 'center' },
});
