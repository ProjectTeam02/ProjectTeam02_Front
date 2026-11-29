/**
 * Figma 13번 경제 대륙 지도입니다. 섬 위치는 원본 삽화 좌표를 사용하고,
 * 도전 가능·잠금·완료 표시는 API가 내려주는 진행도에서 결정합니다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Check, LockKeyhole, Play } from 'lucide-react-native';
import {
  Image, Pressable, ScrollView, StyleSheet, Text, View,
  type LayoutChangeEvent, type ScrollViewInstance,
} from 'react-native';
import Screen from '../../components/ui/Screen';
import RegionInfoDialog, { type RegionDialogInfo } from '../../components/game/RegionInfoDialog';
import { ApiStatus } from '../../components/ui/ApiStatus';
import { mapArtwork } from '../../constants/mapAssets';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import {
  MAP_BASE_HEIGHT,
  MAP_BASE_WIDTH,
  MAP_LAYOUT,
  MAP_BADGES,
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
// Figma 기준 너비 366에서 배지의 아이콘과 한글 문구를 같은 비율로 배치합니다.
const DESIGN_MAP_WIDTH = 366;
const MAP_BADGES_BY_STATUS = {
  locked: { label: '잠김', width: 60, color: '#302B40', Icon: LockKeyhole },
  available: { label: '도전 가능', width: 86, color: '#175ABB', Icon: Play },
  in_progress: { label: '진행 중', width: 86, color: '#175ABB', Icon: Play },
  complete: { label: '완료', width: 62, color: '#16663C', Icon: Check },
  loading: { label: '조회 중', width: 78, color: '#394663', Icon: null },
  unavailable: { label: '준비 중', width: 78, color: '#394663', Icon: null },
  error: { label: '재시도', width: 78, color: '#394663', Icon: null },
} satisfies Record<RegionStatus, { label: string; width: number; color: string; Icon: typeof Check | null }>;

function openTopic(topic: Topic) {
  router.push({ pathname: '/steps', params: { topicId: topic.topicId } });
}

/** 9개 지역 각각에 고정된 터치 영역. 상태는 백엔드가 내려준 Stage 진행도로 결정한다. */
function RegionHotspot({
  number,
  topic,
  topicListStatus,
  reloadTopics,
  scale,
  onStatusChange,
  onDialog,
}: {
  number: RegionNumber;
  topic?: Topic;
  topicListStatus: 'idle' | 'loading' | 'success' | 'error';
  reloadTopics: () => void;
  scale: number;
  onStatusChange: (number: RegionNumber, status: RegionStatus) => void;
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

  useEffect(() => {
    onStatusChange(number, status);
  }, [number, status, onStatusChange]);

  const area = MAP_LAYOUT[number];
  const badge = MAP_BADGES_BY_STATUS[status];
  const { Icon } = badge;
  const badgeScale = scale * MAP_BASE_WIDTH / DESIGN_MAP_WIDTH;
  const badgeWidth = badge.width * badgeScale;
  const badgeHeight = 23 * badgeScale;

  const onPress = () => {
    if (status === 'loading') return;

    // 잠긴 섬 안내에는 테마명과 실제 학습 주제를 각각 표시합니다.
    const title = MAP_TITLES[number];
    const introduction = `이 섬에서는 ‘${MAP_SUBJECTS[number]}’ 주제를 배워요.`;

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
      accessibilityLabel={`${number}번 ${MAP_TITLES[number]}, ${badge.label}`}
      disabled={status === 'loading'}
      onPress={onPress}
      style={[
        styles.hotspot,
        {
          left: area.x * scale,
          top: area.y * scale,
          width: area.width * scale,
          height: area.height * scale,
        },
      ]}
    >
      <View
        style={[
          styles.badge,
          {
            top: (MAP_BADGES[number].y - area.y) * scale,
            left: (MAP_BADGES[number].cx - area.x) * scale - badgeWidth / 2,
            width: badgeWidth,
            height: badgeHeight,
            borderRadius: badgeHeight / 2,
            backgroundColor: badge.color,
            paddingHorizontal: 6 * badgeScale,
            gap: 4 * badgeScale,
          },
          !Icon && styles.pendingBadge,
        ]}
      >
        {Icon && (
          <Icon
            size={12 * badgeScale}
            color={COLORS.surface}
            fill={Icon === Play ? COLORS.surface : undefined}
            strokeWidth={2.35}
          />
        )}
        <Text
          maxFontSizeMultiplier={1}
          style={[styles.badgeText, { fontSize: 11 * badgeScale, lineHeight: 14 * badgeScale }]}
        >
          {badge.label}
        </Text>
      </View>
    </Pressable>
  );
}

export default function ExplorationMapScreen() {
  const topics = useLearningQuery(LEARNING_PATHS.topics, topicsDecoder);
  const allTopics = topics.data?.items ?? [];
  const topicByNumber = new Map<number, Topic>(allTopics.map((topic): [number, Topic] => [topic.topicNo, topic]));

  const [mapWidth, setMapWidth] = useState(DESIGN_MAP_WIDTH);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [statuses, setStatuses] = useState<Partial<Record<RegionNumber, RegionStatus>>>({});
  const [dialog, setDialog] = useState<RegionDialogInfo | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const initialScrollDone = useRef(false);

  const scale = mapWidth / MAP_BASE_WIDTH;
  const mapHeight = MAP_BASE_HEIGHT * scale;
  const onStatusChange = useCallback((number: RegionNumber, status: RegionStatus) => {
    setStatuses(prev => prev[number] === status ? prev : { ...prev, [number]: status });
  }, []);

  // 진행 중인 지역을 우선하고, 도전 가능·완료 순으로 현재 지역을 표시합니다.
  const inProgressNo = REGION_NUMBERS.find(n => statuses[n] === 'in_progress');
  const availableNo = REGION_NUMBERS.find(n => statuses[n] === 'available');
  const completeNo = REGION_NUMBERS.find(n => statuses[n] === 'complete');
  const currentRegionNo = inProgressNo ?? availableNo ?? completeNo ?? 1;

  const onViewportLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && Math.abs(width - mapWidth) > 0.5) {
      initialScrollDone.current = false;
      setMapWidth(width);
    }
    if (height > 0 && Math.abs(height - viewportHeight) > 0.5) {
      setViewportHeight(height);
    }
  };

  // 이미지가 준비되고 뷰포트 크기가 정해진 뒤 지도 맨 아래(1번 섬)로 이동.
  const scrollToStartIsland = useCallback(() => {
    if (initialScrollDone.current || viewportHeight <= 0 || mapHeight <= viewportHeight) return;
    scrollRef.current?.scrollToEnd({ animated: false });
    initialScrollDone.current = true;
  }, [mapHeight, viewportHeight]);
  useEffect(() => {
    if (!viewportHeight) return;
    const frame = requestAnimationFrame(scrollToStartIsland);
    return () => cancelAnimationFrame(frame);
  }, [viewportHeight, scrollToStartIsland]);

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
          <View style={styles.regionPill}>
            <Text style={styles.regionPillText}>현재 지역 {String(currentRegionNo).padStart(2, '0')}</Text>
          </View>
        </View>
        <Text style={styles.hint}>섬을 눌러 학습을 시작하거나 해금 조건을 확인하세요.</Text>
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
          onContentSizeChange={scrollToStartIsland}
        >
          <View style={{ width: mapWidth, height: mapHeight }}>
            <Image
              source={mapArtwork}
              resizeMode="stretch"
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
                onStatusChange={onStatusChange}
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
  regionPill: { backgroundColor: '#E6EEFF', paddingVertical: 5, paddingHorizontal: 11, borderRadius: 20 },
  regionPillText: { color: '#2D4F95', fontSize: 11, fontWeight: '700' },
  mapViewport: { width: '100%', flex: 1, minHeight: 0, overflow: 'hidden', borderRadius: 14, backgroundColor: '#3BADEC' },
  scroll: { flex: 1 },
  hotspot: { position: 'absolute' },
  badge: { position: 'absolute', flexDirection: 'row', alignItems: 'center' },
  pendingBadge: { justifyContent: 'center' },
  badgeText: { ...TYPOGRAPHY.label, color: COLORS.surface },
});
