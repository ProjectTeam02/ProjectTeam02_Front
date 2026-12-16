/**
 * Figma 13번의 세 갈래 길과 지역 랜드마크를 그립니다.
 * 학습 입장, 잠금 안내, 클리어 표시는 기존 서버 진행도에 연결합니다.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { router } from 'expo-router';
import { ArrowRight, Check, LockKeyhole, LocateFixed, Play, type LucideIcon } from 'lucide-react-native';
import Svg, { Defs, FeColorMatrix, Filter, Image as SvgImage } from 'react-native-svg';
import {
  Image, Pressable, ScrollView, StyleSheet, Text, View,
  type LayoutChangeEvent, type ScrollViewInstance,
} from 'react-native';
import Screen from '../../components/ui/Screen';
import RegionInfoDialog, { type RegionDialogInfo } from '../../components/game/RegionInfoDialog';
import { ApiStatus } from '../../components/ui/ApiStatus';
import LerenButton from '../../components/common/LerenButton';
import { useBackendProfile } from '../../context/BackendProfileContext';
import { getPlayerAppearance } from '../../constants/playerAppearance';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { historyDecoder, PATHS } from '../../services/backend';
import { getRegionStatus, getWorldMapPosition, mapScrollOffset } from './worldMapLocation';
import WorldMapMarker from './WorldMapMarker';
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
  activeProgressDecoder,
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
const MAP_BADGES_BY_STATUS: Record<RegionStatus, { label: string; width: number; color: string; Icon?: LucideIcon }> = {
  locked: { label: '잠김', width: 35, color: '#302941', Icon: LockKeyhole },
  available: { label: '도전 가능', width: 76, color: '#205CAA', Icon: Play },
  in_progress: { label: '진행 중', width: 68, color: '#1D48AE', Icon: Play },
  complete: { label: '클리어', width: 66, color: '#226146', Icon: Check },
  loading: { label: '조회 중', width: 67, color: '#394663' },
  unavailable: { label: '준비 중', width: 67, color: '#394663' },
  error: { label: '재시도', width: 67, color: '#394663' },
};

function openTopic(topic: Topic) {
  router.push({ pathname: '/steps', params: { topicId: topic.topicId } });
}

// 응답 순서에 상관없이 정해진 아홉 자리에 같은 훅을 연결합니다.
// 지역 정보가 갱신되어도 기존 경로를 유지해 위치와 발판 상태를 따로 요청하지 않습니다.
function useRegionStages(topic?: Topic) {
  return useLearningQuery(topic ? LEARNING_PATHS.stages(topic.topicId) : null, stagesDecoder, true);
}

function useWorldStages(topics: Map<number, Topic>) {
  return {
    1: useRegionStages(topics.get(1)), 2: useRegionStages(topics.get(2)), 3: useRegionStages(topics.get(3)),
    4: useRegionStages(topics.get(4)), 5: useRegionStages(topics.get(5)), 6: useRegionStages(topics.get(6)),
    7: useRegionStages(topics.get(7)), 8: useRegionStages(topics.get(8)), 9: useRegionStages(topics.get(9)),
  };
}

/** 지역 그림, 이름표, 배지는 같은 터치 영역에 두고 서버의 Stage 진행도에 따라 갱신합니다. */
function RegionHotspot({
  number,
  topic,
  topicListStatus,
  stages,
  current,
  player,
  reloadTopics,
  scale,
  onDialog,
}: {
  number: RegionNumber;
  topic?: Topic;
  topicListStatus: 'idle' | 'loading' | 'success' | 'error';
  stages: ReturnType<typeof useRegionStages>;
  current: boolean;
  player: ReturnType<typeof getPlayerAppearance>;
  reloadTopics: () => void;
  scale: number;
  onDialog: (info: RegionDialogInfo) => void;
}) {
  const status: RegionStatus = topicListStatus === 'error' ? 'error'
    : topicListStatus !== 'success' ? 'loading'
    : !topic ? 'unavailable'
    : stages.status === 'error' ? 'error'
    : !stages.data ? 'loading'
    : getRegionStatus(stages.data.items);

  const area = MAP_LAYOUT[number];
  const { label, width: badgeWidth, color, Icon } = MAP_BADGES_BY_STATUS[status];
  const title = MAP_TITLES[number];
  const landmarkSize = (current ? 78 : LANDMARK_SIZE) * scale;
  const hasColor = status === 'available' || status === 'in_progress' || status === 'complete';
  const mutedFilterId = 'map-muted-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const retryRequested = useRef(false);
  const introduction = `이 지역에서는 ‘${MAP_SUBJECTS[number]}’ 주제를 배워요.`;

  // 재조회 버튼을 누른 순간의 오류는 이전 요청의 결과입니다. 새 요청이 끝난 뒤에만 실패를 알립니다.
  useEffect(() => {
    if (!retryRequested.current || status === 'loading') return;
    retryRequested.current = false;
    if (status === 'error') {
      onDialog({ kind: 'info', title, introduction,
        detail: '학습 정보를 불러오지 못했어요. 네트워크 연결을 확인한 뒤 다시 시도해 주세요.' });
    }
  }, [status, title, introduction, onDialog]);

  const onPress = () => {
    if (status === 'loading') return;

    if (status === 'error') {
      retryRequested.current = true;
      if (topicListStatus === 'error') {
        reloadTopics();
      } else if (topic) {
        stages.reload();
      }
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
      accessibilityLabel={`${number}번 ${title}, ${label}${current ? ', 내 위치' : ''}`}
      accessibilityHint={current ? player.name : undefined}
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
          style={{ width: landmarkSize, height: landmarkSize, marginLeft: current ? 16 * scale : 0 }}
          accessible={false}
          accessibilityIgnoresInvertColors
        />
      )}
      {current && <WorldMapMarker scale={scale} hero={player.hero} />}
      <View style={[styles.nameplate, current && styles.currentName, { top: 80 * scale, width: TITLE_WIDTH * scale, height: 22 * scale }]}>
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
        {status !== 'locked' && <Text maxFontSizeMultiplier={1} style={[styles.badgeText, { fontSize: 10 * scale, lineHeight: 14 * scale }]}>{label}</Text>}
      </View>
    </Pressable>
  );
}

export default function ExplorationMapScreen() {
  const topics = useLearningQuery(LEARNING_PATHS.topics, topicsDecoder, true);
  const progress = useLearningQuery(LEARNING_PATHS.active, activeProgressDecoder, true);
  const history = useLearningQuery(PATHS.history + '?page=1&pageSize=1', historyDecoder, true);
  const topicByNumber = new Map((topics.data?.items ?? []).map(topic => [topic.topicNo, topic]));
  const regions = useWorldStages(topicByNumber);
  const player = getPlayerAppearance(useBackendProfile().data);
  const activeId = progress.data?.[0]?.stageId;
  const position = progress.data ? getWorldMapPosition(regions, activeId, history.data) : undefined;
  const number = position?.number;
  const checking = topics.refreshing || progress.refreshing || (!activeId && history.refreshing)
    || (number !== undefined && regions[number].refreshing);
  const reduced = useReducedMotion();
  const [viewport, setViewport] = useState({ width: MAP_BASE_WIDTH, height: 0 });
  const [dialog, setDialog] = useState<RegionDialogInfo | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const centered = useRef<string | null>(null);

  const mapWidth = viewport.width;
  const scale = mapWidth / MAP_BASE_WIDTH;
  const mapHeight = MAP_BASE_HEIGHT * scale;
  const onViewportLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) setViewport({ width, height });
  };

  // 새 지역에 진입하거나 실제 표시 크기가 달라질 때만 이동합니다.
  // 같은 지역에서 상세 화면을 다녀오면 사용자가 마지막으로 둘러보던 위치를 유지합니다.
  const y = number && mapScrollOffset(number, scale, viewport.height);
  const placement = number && viewport.height ? `${number}/${scale}/${viewport.height}` : null;
  useEffect(() => {
    if (checking || !placement || centered.current === placement || y === undefined) return;
    const frame = requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ y, animated: false });
      centered.current = placement;
    });
    return () => cancelAnimationFrame(frame);
  }, [checking, placement, y]);

  // 진도를 확인하지 못해도 지도 자체는 탐색할 수 있고, 잠긴 단계로의 바로가기는 만들지 않습니다.
  const failed = progress.status === 'error' ? progress
    : !activeId && history.status === 'error' ? history : undefined;
  const waiting = topics.status === 'loading' || progress.status === 'loading'
    || (!activeId && history.status === 'loading')
    || REGION_NUMBERS.some(n => regions[n].status === 'loading');
  const footer = topics.status === 'error' ? undefined : position
    ? <LerenButton title={position.label} disabled={checking} trailingIcon={<ArrowRight size={19} color={COLORS.surface} />}
        onPress={() => { if (!checking) router.push(position.href); }} />
    : failed
      ? <ApiStatus<unknown> resource={failed} label="내 위치" />
      : waiting ? <LerenButton title="내 위치 확인 중" loading loadingLabel="내 위치 확인 중" /> : undefined;

  return (
    <Screen
      title="경제 탐험"
      tabs
      scroll={false}
      footer={footer}
    >
      <RegionInfoDialog info={dialog} onClose={() => setDialog(null)} />
      <View style={styles.intro}>
        <View style={styles.introTitleRow}>
          <Text style={styles.heading}>경제 대륙 지도</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="내 위치"
            accessibilityHint={number ? MAP_TITLES[number] + ' 지역으로 이동합니다' : undefined}
            disabled={y === undefined} onPress={() => scrollRef.current?.scrollTo({ y, animated: !reduced })}
            hitSlop={6} style={[styles.locate, !number && styles.inactive]}>
            <LocateFixed size={16} color={COLORS.primary} strokeWidth={2.4} />
            <Text style={styles.locateText}>내 위치</Text>
          </Pressable>
        </View>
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
                stages={regions[number]}
                current={position?.number === number}
                player={player}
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
  locate: {
    minWidth: 84, minHeight: 34, flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    gap: 5, paddingHorizontal: 11, borderRadius: 18, backgroundColor: '#EEF3FF',
  },
  inactive: { opacity: 0.55 },
  locateText: { ...TYPOGRAPHY.label, fontSize: 13, lineHeight: 19, color: COLORS.primary },
  mapViewport: { width: '100%', flex: 1, minHeight: 0, overflow: 'hidden', borderRadius: 14, backgroundColor: '#ADD369' },
  scroll: { flex: 1 },
  hotspot: { position: 'absolute', alignItems: 'center' },
  nameplate: {
    position: 'absolute', alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: '#3F332B', borderRadius: 4, backgroundColor: '#FFF1C8',
  },
  currentName: { borderWidth: 1.5, borderColor: '#874800', backgroundColor: '#FFE79A' },
  nameplateText: { ...TYPOGRAPHY.label, color: COLORS.ink },
  badge: { position: 'absolute', flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  badgeText: { ...TYPOGRAPHY.label, color: COLORS.surface },
});
