/**
 * Figma 13번의 세 갈래 길과 지역 랜드마크를 그립니다.
 * 학습 입장, 잠금 안내, 클리어 표시는 기존 서버 진행도에 연결합니다.
 */
import { useId, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Check, LockKeyhole, MapPin, Play, type LucideIcon } from 'lucide-react-native';
import Svg, { Defs, FeColorMatrix, Filter, Image as SvgImage } from 'react-native-svg';
import {
  Image, Pressable, ScrollView, StyleSheet, Text, View,
  type LayoutChangeEvent, type ScrollViewInstance,
} from 'react-native';
import Screen from '../../components/ui/Screen';
import RegionInfoDialog, { type RegionDialogInfo } from '../../components/game/RegionInfoDialog';
import { ApiStatus } from '../../components/ui/ApiStatus';
import { mapArtwork, mapLandmarks } from '../../constants/mapAssets';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import {
  MAP_BASE_HEIGHT,
  MAP_BASE_WIDTH,
  MAP_LAYOUT,
  MAP_PREREQUISITES,
  MAP_TITLES,
  MAP_SUBJECTS,
  REGION_NUMBERS,
  type RegionNumber,
} from '../../constants/mapLayout';
import { useLearningQuery } from '../../hooks/useLearningQuery';
import {
  LEARNING_PATHS,
  topicsDecoder,
  stagesDecoder,
  type Topic,
} from '../../services/learningApi';

type RegionStatus =
  | 'loading'
  | 'locked'
  | 'available'
  | 'in_progress'
  | 'complete'
  | 'unavailable'
  | 'error';
const REGION_WIDTH = 110;
const LANDMARK_SIZE = 82;
const TITLE_WIDTH = 101;
const availableBadge = { label: '도전 가능', width: 78, color: '#205CAA', Icon: Play };
// 시작한 지역도 계속 입장할 수 있으므로 도전 가능 배지를 표시합니다.
const MAP_BADGES_BY_STATUS: Record<RegionStatus, { label: string; width: number; color: string; Icon?: LucideIcon }> = {
  locked: { label: '잠김', width: 60, color: '#302941', Icon: LockKeyhole },
  available: availableBadge,
  in_progress: availableBadge,
  complete: { label: '클리어', width: 66, color: '#226146', Icon: Check },
  loading: { label: '조회 중', width: 67, color: '#394663' },
  unavailable: { label: '준비 중', width: 67, color: '#394663' },
  error: { label: '재시도', width: 67, color: '#394663' },
};

function openTopic(topic: Topic) {
  router.push({ pathname: '/steps', params: { topicId: topic.topicId } });
}

/** 지역 그림, 이름표, 배지는 같은 터치 영역에 두고 서버의 Stage 진행도에 따라 갱신합니다. */
function RegionHotspot({
  number,
  topic,
  topicListStatus,
  reloadTopics,
  scale,
  onDialog,
}: {
  number: RegionNumber;
  topic?: Topic;
  topicListStatus: 'idle' | 'loading' | 'success' | 'error';
  reloadTopics: () => void;
  scale: number;
  onDialog: (info: RegionDialogInfo) => void;
}) {
  const path = topic ? LEARNING_PATHS.stages(topic.topicId) : null;
  const stages = useLearningQuery(path, stagesDecoder);

  const steps = stages.data?.items ?? [];

  // 배열 순서가 아닌 stageNo 기준으로 첫 Stage 식별
  const firstStage = [...steps].sort(
    (a, b) => a.stageNo - b.stageNo
  )[0];

  // Boss Stage 식별
  const bossStage = steps.find(
    stage => stage.stageType === 'BOSS'
  );

  // 기존 사용자 학습 진행 상태 확인
  const hasProgress = steps.some(
    stage =>
      stage.progressStatus === 'IN_PROGRESS' ||
      stage.progressStatus === 'PASSED'
  );

  // 지역 상태는 서버 응답을 기준으로 결정
  const status: RegionStatus =
    topicListStatus === 'loading' ||
    topicListStatus === 'idle'
      ? 'loading'
      : topicListStatus === 'error'
        ? 'error'
        : !topic
          ? 'unavailable'
          : stages.status === 'loading' ||
              stages.status === 'idle'
            ? 'loading'
            : stages.status === 'error'
              ? 'error'
              : !firstStage || !bossStage
                ? 'unavailable'
                : bossStage.progressStatus === 'PASSED'
                  ? 'complete'
                  : !firstStage.isUnlocked
                    ? 'locked'
                    : hasProgress
                      ? 'in_progress'
                      : 'available';

  const area = MAP_LAYOUT[number];
  const { label, width: badgeWidth, color, Icon } = MAP_BADGES_BY_STATUS[status];
  const title = MAP_TITLES[number];
  const landmarkSize = LANDMARK_SIZE * scale;
  const hasColor = status === 'available' || status === 'in_progress' || status === 'complete';
  const mutedFilterId = 'map-muted-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');

  const onPress = () => {
    if (status === 'loading') return;

    // 잠긴 섬 안내에는 테마명과 실제 학습 주제를 각각 표시합니다.
    const introduction = `이 지역에서는 ‘${MAP_SUBJECTS[number]}’ 주제를 배워요.`;

    if (status === 'error') {
      if (topicListStatus === 'error') {
        reloadTopics();
      } else if (topic) {
        stages.reload();
      }
      onDialog({
        kind: 'info',
        title,
        introduction,
        detail: '학습 정보를 불러오지 못했어요. 네트워크 연결을 확인한 뒤 다시 시도해 주세요.',
      });
      return;
    }

    if (status === 'unavailable') {
      onDialog({
        kind: 'info',
        title,
        introduction,
        detail: '아직 공개된 학습 정보가 없어요. 콘텐츠가 공개되면 입장할 수 있어요.',
      });
      return;
    }

    if (status === 'locked') {
      const previousNames = MAP_PREREQUISITES[number].map(n => `‘${MAP_TITLES[n]}’`).join(', ');
      onDialog({
        kind: 'locked',
        region: number,
        title,
        subject: MAP_SUBJECTS[number],
        detail: previousNames
          ? `${previousNames}의 보스를 통과하면 열려요.`
          : '선행 학습을 완료하면 열려요.',
      });
      return;
    }

    if (topic) openTopic(topic);
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${number}번 ${title}, ${status === 'in_progress' ? '진행 중, 도전 가능' : label}`}
      disabled={status === 'loading'}
      onPress={onPress}
      style={[
        styles.hotspot,
        {
          left: area.x * scale,
          top: area.y * scale,
          width: REGION_WIDTH * scale,
          height: 126 * scale,
        },
      ]}
    >
      {!hasColor ? (
        // 랜드마크의 이름은 버튼이 읽어 줍니다. 그림 숨김은 웹과 네이티브에서 공통 View가 처리합니다.
        <View aria-hidden>
          <Svg width={landmarkSize} height={landmarkSize}>
            <Defs>
              <Filter id={mutedFilterId}>
                <FeColorMatrix type="saturate" values={[0]} />
              </Filter>
            </Defs>
            <SvgImage href={mapLandmarks[number]} width={landmarkSize} height={landmarkSize}
              opacity={0.78} filter={`url(#${mutedFilterId})`} />
          </Svg>
        </View>
      ) : (
        <Image
          source={mapLandmarks[number]}
          resizeMode="contain"
          style={{ width: landmarkSize, height: landmarkSize }}
          accessible={false}
          accessibilityIgnoresInvertColors
        />
      )}
      <View style={[styles.nameplate, { top: 80 * scale, width: TITLE_WIDTH * scale, height: 22 * scale }]}>
        <Text maxFontSizeMultiplier={1} style={[styles.nameplateText, { fontSize: 11 * scale, lineHeight: 15 * scale }]}>
          {String(number).padStart(2, '0')}  {title}
        </Text>
      </View>
      <View style={[styles.badge, {
        top: 103 * scale,
        width: badgeWidth * scale,
        height: 23 * scale,
        borderRadius: 12 * scale,
        gap: 4 * scale,
        backgroundColor: color,
      }]}>
        {Icon && <Icon size={11 * scale} color={COLORS.surface} strokeWidth={2.5} />}
        <Text maxFontSizeMultiplier={1} style={[styles.badgeText, { fontSize: 10 * scale, lineHeight: 14 * scale }]}>{label}</Text>
      </View>
    </Pressable>
  );
}

export default function ExplorationMapScreen() {
  const topics = useLearningQuery(LEARNING_PATHS.topics, topicsDecoder);
  const allTopics = topics.data?.items ?? [];
  const topicByNumber = new Map<number, Topic>(allTopics.map((topic): [number, Topic] => [topic.topicNo, topic]));

  const [mapWidth, setMapWidth] = useState(MAP_BASE_WIDTH);
  const [dialog, setDialog] = useState<RegionDialogInfo | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);

  const scale = mapWidth / MAP_BASE_WIDTH;
  const mapHeight = MAP_BASE_HEIGHT * scale;
  // 세로로 스크롤되는 지도와 모든 클릭 영역을 실제 가로 너비에 맞춥니다.
  const onViewportLayout = (event: LayoutChangeEvent) => {
    const { width } = event.nativeEvent.layout;
    if (width > 0) {
      setMapWidth(width);
    }
  };

  // 지도는 시안의 첫 진입 위치에서 열고, 출발점 버튼으로 아래쪽 성장의 동굴을 찾을 수 있습니다.
  const scrollToStart = () => scrollRef.current?.scrollToEnd({ animated: true });

  return (
    <Screen
      title="경제 탐험"
      tabs
      scroll={false}
    >
      <RegionInfoDialog info={dialog} onClose={() => setDialog(null)} />
      <View style={styles.intro}>
        <View style={styles.introTitleRow}>
          <Text style={styles.heading}>경제 대륙 지도</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="출발점"
            accessibilityHint="성장의 동굴이 있는 곳으로 이동합니다" onPress={scrollToStart}
            hitSlop={8} style={styles.startPill}>
            <MapPin size={13} color={COLORS.primary} strokeWidth={2.5} />
            <Text style={styles.startPillText}>출발점</Text>
          </Pressable>
        </View>
        <Text style={styles.hint}>지역을 눌러 학습을 시작하거나 해금 조건을 확인하세요.</Text>
      </View>
      {topics.status === 'error' && <ApiStatus resource={topics} label="경제 학습 주제" />}
      <View style={styles.mapViewport} onLayout={onViewportLayout}>
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={{ height: mapHeight }}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
          bounces={false}
        >
          <View style={{ width: mapWidth, height: mapHeight }}>
            <Image
              source={mapArtwork}
              resizeMode="contain"
              style={{ width: mapWidth, height: mapHeight }}
              accessible={false}
              accessibilityIgnoresInvertColors
            />
            {REGION_NUMBERS.map(number => (
              <RegionHotspot
                key={number}
                number={number}
                topic={topicByNumber.get(number)}
                topicListStatus={topics.status}
                reloadTopics={topics.reload}
                scale={scale}
                onDialog={setDialog}
              />
            ))}
          </View>
        </ScrollView>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { marginLeft: 4, marginRight: 6 },
  introTitleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  heading: { ...TYPOGRAPHY.heading, flexShrink: 1, fontSize: 22, lineHeight: 27, color: '#131E46' },
  hint: { ...TYPOGRAPHY.micro, color: '#515475', lineHeight: 15, minHeight: 20, textAlignVertical: 'center', paddingVertical: 2.5 },
  startPill: {
    minWidth: 82, minHeight: 28, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8,
    borderRadius: 14, backgroundColor: '#EEF3FF',
  },
  startPillText: { ...TYPOGRAPHY.label, fontSize: 10, lineHeight: 14, color: COLORS.primary },
  mapViewport: { width: '100%', flex: 1, minHeight: 0, overflow: 'hidden', borderRadius: 14, backgroundColor: '#ADD369' },
  scroll: { flex: 1 },
  hotspot: { position: 'absolute', alignItems: 'center' },
  nameplate: {
    position: 'absolute', alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: '#3F332B', borderRadius: 4, backgroundColor: '#FFF1C8',
  },
  nameplateText: { ...TYPOGRAPHY.label, color: COLORS.ink },
  badge: { position: 'absolute', flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  badgeText: { ...TYPOGRAPHY.label, color: COLORS.surface },
});
