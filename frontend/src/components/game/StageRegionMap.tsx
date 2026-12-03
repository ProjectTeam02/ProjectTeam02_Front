/** Figma 13-2의 테마 배경에 학습 발판, 상태 배지, 사용자의 캐릭터를 겹쳐 표시합니다. */
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import LerenCharacter from '../common/LerenCharacter';
import {
  BOSS_BADGE_OFFSET, BOSS_BADGE_WIDTH, STAGE_BADGE_WIDTH, STAGE_MAP_HEIGHT, STAGE_MAP_WIDTH,
  STAGE_PLATFORM_RADIUS, STAGE_TOUCH_HEIGHT, getStageSlot, getStageState, stageStatusColor, stageTitle,
} from '../../constants/regionStageLayout';
import type { StageTheme } from '../../constants/stageImages';
import { TYPOGRAPHY } from '../../constants/theme';
import type { Stage } from '../../services/learningApi';

const stageLabels = { locked: '잠김', available: '도전', inProgress: '진행', passed: '완료' } as const;
const PLAYER_SIZE = 56;

interface Props {
  topicNo: number;
  theme: StageTheme;
  stages: readonly Stage[];
  playerStageId?: string;
  playerImage?: ImageSourcePropType;
  playerName?: string;
  onStagePress: (stage: Stage) => void;
}

export default function StageRegionMap({ topicNo, theme, stages, playerStageId, playerImage, playerName, onStagePress }: Props) {
  const [width, setWidth] = useState(0);
  const scale = width / STAGE_MAP_WIDTH;
  const touchHeight = Math.max(STAGE_TOUCH_HEIGHT, STAGE_TOUCH_HEIGHT * scale);
  // 페이지를 직접 바꾼 경우 캐릭터가 있는 발판이 이 페이지에 속할 때만 그립니다.
  const playerSlot = getStageSlot(topicNo, stages.findIndex(stage => stage.stageId === playerStageId), stages);

  return (
    <View style={styles.map} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      <Image source={theme.artwork} resizeMode="cover" style={[StyleSheet.absoluteFill, styles.background]} accessible={false} />
      {width > 0 && stages.map((stage, index) => {
        const slot = getStageSlot(topicNo, index, stages);
        if (!slot) return null;
        const [x, y] = slot;
        const state = getStageState(stage);
        const boss = stage.stageType === 'BOSS';
        const badgeWidth = boss ? BOSS_BADGE_WIDTH : STAGE_BADGE_WIDTH;
        const badgeOffset = boss ? BOSS_BADGE_OFFSET : STAGE_PLATFORM_RADIUS;
        const badgeHeight = 23 * scale;
        return (
          <Pressable key={stage.stageId} accessibilityRole="button"
            accessibilityLabel={`${boss ? '보스' : `${stage.stageNo}단계`} ${stageTitle(stage, theme.bossTitle)}, ${stageLabels[state]}`}
            accessibilityHint={state === 'locked' ? '해금 조건 안내를 엽니다.' : undefined}
            onPress={() => onStagePress(stage)}
            style={({ pressed }) => [styles.platform, {
              left: (x - STAGE_PLATFORM_RADIUS) * scale,
              top: y * scale - touchHeight / 2,
              width: (STAGE_PLATFORM_RADIUS + badgeOffset + badgeWidth) * scale,
              height: touchHeight,
              opacity: pressed ? 0.78 : 1,
            }]}
          >
            <View style={[styles.badge, {
              left: (STAGE_PLATFORM_RADIUS + badgeOffset) * scale,
              top: (touchHeight - badgeHeight) / 2 - 2 * scale,
              width: badgeWidth * scale,
              height: badgeHeight,
              backgroundColor: stageStatusColor(state, theme.accent),
            }]}
            >
              <Text maxFontSizeMultiplier={1} style={[styles.badgeText, { fontSize: 11 * scale }]}>{boss ? 'BOSS' : stage.stageNo}</Text>
              <View style={styles.badgeDivider} />
              <Text maxFontSizeMultiplier={1} style={[styles.badgeText, { fontSize: 10 * scale }]}>{stageLabels[state]}</Text>
            </View>
          </Pressable>
        );
      })}
      {width > 0 && playerImage && playerSlot && (
        <View pointerEvents="none" style={[styles.player, {
          left: (playerSlot[0] - PLAYER_SIZE / 2) * scale,
          top: (playerSlot[1] - PLAYER_SIZE - 8) * scale,
          width: PLAYER_SIZE * scale,
        }]}>
          <View style={[styles.shadow, { left: 11 * scale, top: (PLAYER_SIZE + 2) * scale, width: 34 * scale, height: 8 * scale }]} />
          <LerenCharacter source={playerImage} size={PLAYER_SIZE * scale} accessibilityLabel={playerName ?? '내 캐릭터'} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  map: { width: '100%', aspectRatio: STAGE_MAP_WIDTH / STAGE_MAP_HEIGHT, borderRadius: 14, overflow: 'hidden', backgroundColor: '#F2EEF9' },
  background: { width: '100%', height: '100%' },
  platform: { position: 'absolute' },
  badge: { position: 'absolute', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 8, borderWidth: 1, borderColor: '#FFFFFF' },
  badgeText: { ...TYPOGRAPHY.label, color: '#FFFFFF', lineHeight: undefined },
  badgeDivider: { width: 1, height: '48%', backgroundColor: 'rgba(255,255,255,0.5)' },
  player: { position: 'absolute' },
  shadow: { position: 'absolute', borderRadius: 999, backgroundColor: 'rgba(19, 12, 39, 0.38)' },
});
