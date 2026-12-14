/** 지역별 진행도와 사용자의 캐릭터를 보여 주고, 서버 상태에 따라 학습 또는 해금 안내를 엽니다. */
import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Screen from '../../components/ui/Screen';
import { Body, Empty, Heading, Notice, Progress } from '../../components/ui/Primitives';
import { ApiStatus } from '../../components/ui/ApiStatus';
import LerenButton from '../../components/common/LerenButton';
import RegionInfoDialog from '../../components/game/RegionInfoDialog';
import StageRegionMap from '../../components/game/StageRegionMap';
import { getStageTheme } from '../../constants/stageImages';
import {
  canOpenStage, getStagePages, getStageProgress, getStageState, stagePage, stageStatusColor, stageTitle,
} from '../../constants/regionStageLayout';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { getCostumeImage } from '../../constants/costumeImages';
import { heroImage } from '../../constants/heroImage';
import { useBackendProfile } from '../../context/BackendProfileContext';
import { useLearningQuery } from '../../hooks/useLearningQuery';
import { isLearningId, LEARNING_PATHS, stagesDecoder, type Stage } from '../../services/learningApi';

function returnToMap() {
  router.dismissTo('/explore');
}

const stateText = { locked: '잠김', available: '도전 가능', inProgress: '이어서 학습', passed: '완료 · 다시 보기' } as const;
const stateIcon = { locked: 'lock-closed-outline', available: 'play-outline', inProgress: 'play-outline', passed: 'checkmark' } as const;
const economyLandmark = require('../../../assets/figma06/stage-region01.png');

export default function StageStepsScreen() {
  const { topicId } = useLocalSearchParams<{ topicId?: string }>();
  const stages = useLearningQuery(isLearningId(topicId) ? LEARNING_PATHS.stages(topicId) : null, stagesDecoder);
  const profile = useBackendProfile().data;
  const { fontScale, width } = useWindowDimensions();
  const [selection, setSelection] = useState<{ topicId: string; playerStageId?: string; page: number } | null>(null);
  const [lockedStageId, setLockedStageId] = useState<string | null>(null);
  const topic = stages.data?.topic;
  const { ordered: items, done, next, player, bossPassed } = getStageProgress(stages.data?.items ?? []);
  const theme = topic && getStageTheme(topic.topicNo);
  const completed = items.length > 0 && done === items.length;
  const regionComplete = completed || bossPassed;
  const boss = items.find(stage => stage.stageType === 'BOSS');

  // 마이페이지와 같은 회원 정보로 착용 중인 코스튬 또는 현재 직업의 캐릭터를 표시합니다.
  const outfit = profile?.equippedCostumes.find(costume => costume.name);
  const outfitImage = getCostumeImage('', outfit?.name ?? undefined);
  const playerImage = outfitImage ?? heroImage(profile?.characterClass);
  const playerName = outfitImage ? outfit?.name : profile?.characterClass?.name;

  // 진행도 재조회로 해금된 단계의 안내는 닫고, 이전 단계의 이름을 표시합니다.
  const lockedStage = lockedStageId ? items.find(stage => stage.stageId === lockedStageId && !canOpenStage(stage)) : undefined;
  const previousStage = lockedStage && items.find(stage => stage.stageNo === lockedStage.stageNo - 1);

  // 발판, 화면 하단 버튼, 작은 화면의 목록 모두 같은 서버 잠금 기준으로 입장합니다.
  const pressStage = (stage: Stage) => {
    if (canOpenStage(stage)) {
      router.push({ pathname: '/lesson', params: { stageId: stage.stageId } });
      return;
    }
    setLockedStageId(stage.stageId);
  };

  // 좁은 화면과 큰 글꼴 설정에서는 모든 단계와 제목을 읽을 수 있도록 목록을 제공합니다.
  const illustrated = !!theme && items.length > 0 && width >= 350 && fontScale <= 1.15;
  const pages = illustrated ? getStagePages(items) : [];
  const defaultPage = player ? stagePage(pages, player.stageId) : 0;
  const page = selection && selection.topicId === topic?.topicId && selection.playerStageId === player?.stageId
    ? Math.min(selection.page, Math.max(0, pages.length - 1)) : defaultPage;
  const visibleStages = illustrated ? pages[page] ?? [] : items;
  const choosePage = (value: number) => {
    if (topic) setSelection({ topicId: topic.topicId, playerStageId: player?.stageId, page: value });
  };

  if (!isLearningId(topicId)) return <Screen title="학습 단계" tabs><Empty title="학습 주제를 선택해 주세요" action="경제 탐험 보기" onPress={returnToMap} /></Screen>;

  const nextTitle = next ? stageTitle(next, theme?.bossTitle) : '';
  const nextLabel = next?.stageType === 'BOSS' ? '보스' : `${next?.stageNo ?? ''}단계`;
  const replayStage = illustrated && regionComplete ? items.find(canOpenStage) : undefined;
  const actionStage = next ?? replayStage;
  const actionTitle = next
    ? illustrated
      ? `${nextLabel} ${next.progressStatus === 'IN_PROGRESS' ? '이어서 학습' : next.stageType === 'BOSS' ? '도전하기' : '학습 시작'}`
      : `${nextTitle} ${next.stageType === 'BOSS' ? '도전하기' : '학습하기'}`
    : replayStage ? '처음부터 다시 보기' : '다른 지역 탐험하기';
  // 다시 보기도 기존 학습 경로를 사용해 저장된 진행 기록을 유지합니다.
  const action = (actionStage || regionComplete) && <View>
    <LerenButton title={actionTitle} onPress={() => actionStage ? pressStage(actionStage) : returnToMap()}
      style={illustrated && [s.illustratedAction, { backgroundColor: theme.accent }]}
      textStyle={illustrated && s.actionText} />
    {illustrated && <View pointerEvents="none" style={s.actionArrow}>
      <Ionicons name="chevron-forward" size={17} color={COLORS.surface} />
    </View>}
  </View>;

  const cards = !illustrated && items.map(stage => {
    const state = getStageState(stage);
    const title = stageTitle(stage, theme?.bossTitle);
    return <Pressable key={stage.stageId} accessibilityRole="button"
      onPress={() => pressStage(stage)} accessibilityLabel={`${stage.stageNo}단계 ${title}, ${stateText[state]}`}
      accessibilityHint={state === 'locked' ? '해금 조건 안내를 엽니다.' : undefined}
      style={[s.listCard, state === 'passed' && s.listPassed, (state === 'available' || state === 'inProgress') && s.listActive]}>
      <View style={s.listIcon}><Ionicons name={stateIcon[state]} size={18} color={state === 'locked' ? COLORS.muted : COLORS.primary} /></View>
      <View style={s.introText}>
        <Text style={[s.listTitle, state === 'locked' && { color: COLORS.muted }]}>{stage.stageType === 'BOSS' ? 'BOSS' : `${topic?.topicNo}-${stage.stageNo}`} · {title}</Text>
        <Text style={s.listMeta}>{stateText[state]}</Text>
      </View>
      <Ionicons name="chevron-forward" size={15} color={COLORS.muted} />
    </Pressable>;
  });

  const headerIcon = !illustrated && topic && (topic.topicNo === 1 ? economyLandmark : theme?.icon);
  return <Screen title={illustrated ? '경제 대륙 지도' : topic?.title ?? '학습 단계'} illustratedStage={illustrated}
    tabs back onBack={returnToMap} right={headerIcon ? <Image source={headerIcon} style={s.headerIcon} accessible={false} /> : undefined}
    footer={illustrated ? action : undefined}>
    {(stages.status !== 'success' || !items.length) && <ApiStatus resource={stages} label="학습 단계" empty={items.length === 0} />}
    {topic && items.length > 0 && <>
      <View style={illustrated && s.illustratedBody}>
        <View style={[s.intro, illustrated && s.themeIntro]}>
          <View style={[s.introRow, illustrated ? s.themeIntroRow : s.listIntro]}>
            <View style={s.introText}>
              <Text accessibilityRole="header" style={[s.heading, illustrated && s.themeHeading]}>{illustrated ? theme.title : `STAGE ${topic.topicNo} · ${topic.title}`}</Text>
              {illustrated ? <Text style={s.themeDescription}>지역 {String(topic.topicNo).padStart(2, '0')} · {topic.title}</Text>
                : <Text style={s.description}>{theme?.description ?? topic.description}</Text>}
            </View>
            {illustrated ? <Text style={[s.badge, { color: theme.accent, backgroundColor: theme.surface }]}>{done}/{items.length} 완료</Text>
              : <View style={s.listIcon}><Ionicons name="map-outline" size={21} color={COLORS.primary} /></View>}
          </View>
          {illustrated ? <View style={s.segments}>{visibleStages.map(stage => {
            const state = getStageState(stage);
            const color = illustrated && state !== 'locked' ? stageStatusColor(state, theme.accent) : undefined;
            return <View key={stage.stageId} style={s.segmentColumn}>
              {illustrated && <Text style={[s.segmentLabel, color && { color: COLORS.surface, backgroundColor: color }]}>
                {stage.stageType === 'BOSS' ? 'BOSS' : stage.stageNo}
              </Text>}
              <View style={[s.segment, color && { backgroundColor: color }]} />
            </View>;
          })}</View> : <>
            <View style={s.listProgress}>
              <Text style={s.listTitle}>지역 진행도</Text>
              <Text style={s.nextLabel}>{done} / {items.length} 단계 완료</Text>
            </View>
            <Progress value={done / items.length} />
          </>}
        </View>
        {illustrated && <StageRegionMap topicNo={topic.topicNo} theme={theme} stages={visibleStages}
          playerStageId={player?.stageId} playerImage={playerImage} playerName={playerName ? `내 캐릭터 · ${playerName}` : undefined}
          onStagePress={pressStage} />}
      </View>
      {illustrated && pages.length > 1 && <View style={s.pager}>
        <Pressable accessibilityRole="button" accessibilityLabel="이전 구간" accessibilityState={{ disabled: page === 0 }} disabled={page === 0} onPress={() => choosePage(page - 1)} style={s.pagerButton}>
          <Ionicons name="chevron-back" size={18} color={page === 0 ? COLORS.muted : COLORS.primary} />
        </Pressable>
        <Text style={s.pagerText}>탐험 구간 {page + 1} / {pages.length} · 전체 {items.length}단계</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="다음 구간" accessibilityState={{ disabled: page >= pages.length - 1 }} disabled={page >= pages.length - 1} onPress={() => choosePage(page + 1)} style={s.pagerButton}>
          <Ionicons name="chevron-forward" size={18} color={page >= pages.length - 1 ? COLORS.muted : COLORS.primary} />
        </Pressable>
      </View>}
      {cards}
      {next ? illustrated && <View style={s.themeNotice}>
        <Text style={s.nextTitle}>{nextLabel} · {nextTitle}</Text>
      </View> : regionComplete ? (
        <View style={[s.next, illustrated && s.themeNotice]}>
          <Heading>{illustrated ? '지역 탐험 완료' : '스테이지 완료!'}</Heading>
          {boss ? <Body muted>보스 완료 · {stageTitle(boss, theme?.bossTitle)}</Body> : <Body muted>{topic.title}의 모든 학습을 마쳤어요!</Body>}
        </View>
      ) : <Notice>이전 단계 또는 선수 주제를 먼저 완료해 주세요.</Notice>}
      {!illustrated && action}
    </>}
    <RegionInfoDialog
      info={lockedStage ? {
        kind: 'lockedStage',
        title: stageTitle(lockedStage, theme?.bossTitle),
        stepLabel: `${lockedStage.stageNo}단계${lockedStage.stageType === 'BOSS' ? ' · BOSS' : ''}`,
        detail: previousStage
          ? `${previousStage.stageNo}단계 ‘${stageTitle(previousStage, theme?.bossTitle)}’ 완료 후 열려요.`
          : lockedStage.stageNo > 1 ? '이전 단계를 완료하면 열려요.' : '선행 지역의 보스를 통과하면 열려요.',
      } : null}
      onClose={() => setLockedStageId(null)}
    />
  </Screen>;
}

const s = StyleSheet.create({
  illustratedBody: { gap: 6, marginHorizontal: 4 },
  intro: { gap: 10 },
  themeIntro: { gap: 5 },
  introRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  themeIntroRow: { alignItems: 'flex-start' },
  headerIcon: { width: 32, height: 32, borderRadius: 8, backgroundColor: COLORS.soft },
  listIntro: { backgroundColor: COLORS.soft, padding: 16, borderRadius: 16, minHeight: 88 },
  listProgress: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  listIcon: { minWidth: 33, minHeight: 33, borderRadius: 10, backgroundColor: COLORS.surface, justifyContent: 'center', alignItems: 'center' },
  introText: { flex: 1, minWidth: 0 },
  heading: { ...TYPOGRAPHY.heading, color: COLORS.ink },
  themeHeading: { ...TYPOGRAPHY.title, fontSize: 28, lineHeight: 34, color: COLORS.ink },
  description: { fontSize: 11, lineHeight: 15, color: COLORS.muted },
  themeDescription: { ...TYPOGRAPHY.body, fontSize: 14, lineHeight: 20, marginTop: 2, color: COLORS.muted },
  badge: { ...TYPOGRAPHY.label, fontSize: 11, lineHeight: 16, color: '#185D42', backgroundColor: '#E9F6EF', borderRadius: 13, paddingHorizontal: 10, paddingVertical: 4, marginTop: 3 },
  segments: { flexDirection: 'row', gap: 5 },
  segmentColumn: { flex: 1, alignItems: 'center', gap: 3 },
  segmentLabel: { ...TYPOGRAPHY.label, minWidth: 25, textAlign: 'center', fontSize: 11, lineHeight: 18, paddingHorizontal: 6, borderRadius: 5, color: '#475362', backgroundColor: '#E5E9ED' },
  segment: { width: '100%', height: 5, borderRadius: 3, backgroundColor: '#C9CFD7' },
  illustratedAction: { minHeight: 49, borderRadius: 13, paddingHorizontal: 36 },
  actionText: { fontSize: 15 },
  actionArrow: { position: 'absolute', top: 0, right: 20, bottom: 0, justifyContent: 'center' },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pagerButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  pagerText: { ...TYPOGRAPHY.micro, color: COLORS.primary },
  next: { gap: 4 },
  themeNotice: { minHeight: 54, marginHorizontal: 4, paddingVertical: 8, justifyContent: 'center' },
  nextLabel: { ...TYPOGRAPHY.label, fontSize: 12, lineHeight: 17, color: COLORS.primary },
  nextTitle: { ...TYPOGRAPHY.heading, fontSize: 17, lineHeight: 24, color: COLORS.ink },
  listCard: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: COLORS.line, borderRadius: 12, padding: 14, backgroundColor: '#F3F6FA', gap: 10 },
  listPassed: { backgroundColor: COLORS.surface },
  listActive: { borderColor: COLORS.soft, backgroundColor: COLORS.soft },
  listMeta: { ...TYPOGRAPHY.micro, color: COLORS.muted },
  listTitle: { ...TYPOGRAPHY.label, color: COLORS.ink },
});
