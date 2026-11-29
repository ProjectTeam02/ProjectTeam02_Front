/** 지역 일러스트와 발판, 단계 카드를 같은 좌표계로 배치하고 서버가 허용한 학습을 엽니다. */
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { G, Line } from 'react-native-svg';
import {
  canOpenStage, getStageConnector, getStageSlot, getStageState, stageCardTitle, stageTitle,
  STAGE_CARD_HEIGHT, STAGE_CARD_WIDTH, STAGE_MAP_HEIGHT, STAGE_MAP_WIDTH,
  STAGE_MARKER_HEIGHT, STAGE_MARKER_TOUCH, STAGE_MARKER_WIDTH,
} from '../../constants/regionStageLayout';
import type { StageTheme } from '../../constants/stageImages';
import { TYPOGRAPHY } from '../../constants/theme';
import type { Stage } from '../../services/learningApi';

const markers = {
  locked: require('../../../assets/stages/stage-marker-locked.png'),
  passed: require('../../../assets/stages/stage-marker-check.png'),
  available: require('../../../assets/stages/stage-marker-play.png'),
};

const cards = {
  locked: { fill: 'rgba(240,237,251,0.97)', border: '#C9C1E9', label: '#423C62' },
  available: { fill: 'rgba(240,246,255,0.97)', border: '#599CF1', label: '#17468D' },
  passed: { fill: 'rgba(238,249,239,0.97)', border: '#A3D6AE', label: '#19663E' },
  bossLocked: { fill: 'rgba(247,240,250,0.97)', border: '#D9BDDE', label: '#553759' },
  boss: { fill: 'rgba(255,247,228,0.97)', border: '#DEA329', label: '#855313' },
  bossPassed: { fill: 'rgba(237,247,232,0.97)', border: '#A3D6AE', label: '#19663E' },
};

type Props = {
  topicNo: number;
  theme: StageTheme;
  stages: readonly Stage[];
  onOpen: (stage: Stage) => void;
};

export default function StageRegionMap({ topicNo, theme, stages, onOpen }: Props) {
  const [width, setWidth] = useState(0);
  const scale = width / STAGE_MAP_WIDTH;
  const items = stages.flatMap((stage, index) => {
    const slot = getStageSlot(topicNo, index, stages);
    return slot ? [{ stage, slot }] : [];
  });

  return (
    <View style={styles.map} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      <Image source={theme.artwork} resizeMode="cover" style={[StyleSheet.absoluteFill, styles.background]} accessible={false} />
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${STAGE_MAP_WIDTH} ${STAGE_MAP_HEIGHT}`}>
          {items.map(({ stage, slot }) => {
            const { fromX, fromY, toX, toY } = getStageConnector(slot);
            const coordinates = { x1: fromX, y1: fromY, x2: toX, y2: toY, strokeDasharray: '3 3', strokeLinecap: 'round' as const };
            return <G key={stage.stageId}>
              <Line {...coordinates} stroke="#16243B" strokeOpacity={0.48} strokeWidth={2} />
              <Line {...coordinates} stroke="#FFFFFF" strokeOpacity={0.91} strokeWidth={1.1} />
            </G>;
          })}
        </Svg>
      </View>
      {width > 0 && items.map(({ stage, slot: [x, y, cardX, cardY] }) => {
        const state = getStageState(stage);
        const status = state === 'inProgress' ? 'available' : state;
        const boss = stage.stageType === 'BOSS';
        const palette = boss ? cards[status === 'available' ? 'boss' : status === 'locked' ? 'bossLocked' : 'bossPassed'] : cards[status];
        const label = state === 'locked' ? '잠김' : state === 'passed' ? (boss ? '보스 완료' : '완료')
          : state === 'inProgress' ? '이어서 학습' : boss ? '보스 도전' : '도전 가능';
        const title = stageTitle(stage, theme.bossTitle);
        const canOpen = canOpenStage(stage);
        const tapSize = Math.max(STAGE_MARKER_TOUCH, STAGE_MARKER_TOUCH * scale);
        // 좁은 지도에서 늘어난 터치 폭을 오른쪽에 두어 왼쪽 4단계 카드를 가리지 않습니다.
        const touchShift = (tapSize - STAGE_MARKER_TOUCH * scale) / 2;
        const stepText = boss ? `${stage.stageNo} · BOSS` : `${stage.stageNo}단계`;

        return (
          <View key={stage.stageId} style={StyleSheet.absoluteFill} pointerEvents="box-none">
            {/* 발판과 카드는 같은 학습을 엽니다. 스크린 리더에는 카드만 노출합니다. */}
            <Pressable
              accessible={false}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              tabIndex={-1}
              disabled={!canOpen}
              onPress={() => onOpen(stage)}
              style={[styles.marker, { left: x * scale - tapSize / 2 + touchShift, top: y * scale - tapSize / 2, width: tapSize, height: tapSize }]}
            >
              <Image source={markers[status]} resizeMode="contain" accessible={false}
                style={{ width: STAGE_MARKER_WIDTH * scale, height: STAGE_MARKER_HEIGHT * scale, transform: [{ translateX: -touchShift }] }} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${stepText} ${title}, ${label}`}
              accessibilityState={{ disabled: !canOpen }}
              disabled={!canOpen}
              onPress={() => onOpen(stage)}
              style={[styles.card, {
                left: cardX * scale, top: cardY * scale, width: STAGE_CARD_WIDTH * scale, height: STAGE_CARD_HEIGHT * scale,
                backgroundColor: palette.fill, borderColor: palette.border, borderRadius: 12 * scale,
                borderWidth: (status === 'available' ? 1.75 : 1) * scale,
              }]}
            >
              <View style={[styles.badge, {
                top: 4 * scale, left: 9 * scale, minWidth: (boss ? 62 : 45) * scale, height: 16 * scale,
                borderRadius: 9 * scale, backgroundColor: boss ? '#6C4818' : palette.label,
              }]}>
                <Text allowFontScaling={false} style={[styles.badgeText, { fontSize: 9 * scale, lineHeight: 12 * scale }]}>{stepText}</Text>
              </View>
              <View style={[styles.title, { top: 21 * scale, left: 9 * scale, right: 9 * scale, height: 28 * scale }]}>
                <Text allowFontScaling={false} textBreakStrategy="highQuality" lineBreakStrategyIOS="hangul-word" numberOfLines={2}
                  style={[styles.titleText, { fontSize: 12 * scale, lineHeight: 14 * scale, letterSpacing: -0.45 * scale }]}>{stageCardTitle(title)}</Text>
              </View>
              <Text allowFontScaling={false} numberOfLines={1} style={[styles.status, {
                top: 49 * scale, left: 9 * scale, right: 9 * scale, fontSize: 10 * scale, lineHeight: 12 * scale, color: palette.label,
              }]}>{label}</Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  map: { width: '100%', aspectRatio: STAGE_MAP_WIDTH / STAGE_MAP_HEIGHT, borderRadius: 14, overflow: 'hidden', backgroundColor: '#F2EEF9' },
  background: { width: '100%', height: '100%' },
  marker: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  card: { position: 'absolute', boxShadow: '0px 2px 7px rgba(21,32,64,0.19)' },
  badge: { position: 'absolute', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, borderWidth: 1, borderColor: '#FFFFFF' },
  badgeText: { ...TYPOGRAPHY.label, color: '#FFFFFF', textAlign: 'center' },
  title: { position: 'absolute', justifyContent: 'center' },
  titleText: { ...TYPOGRAPHY.label, color: '#131E46' },
  status: { ...TYPOGRAPHY.label, position: 'absolute' },
});
