/** 지역별 진행도를 보여 주고, 단계의 서버 상태에 따라 학습 또는 해금 안내를 엽니다. */
import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Screen from '../../components/ui/Screen';
import { Body, Empty, Heading, Notice } from '../../components/ui/Primitives';
import { ApiStatus } from '../../components/ui/ApiStatus';
import LerenButton from '../../components/common/LerenButton';
import RegionInfoDialog from '../../components/game/RegionInfoDialog';
import StageRegionMap from '../../components/game/StageRegionMap';
import { getStageTheme } from '../../constants/stageImages';
import {
  canOpenStage, getStagePages, getStageProgress, getStageState, stagePage, stageTitle,
} from '../../constants/regionStageLayout';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { useLearningQuery } from '../../hooks/useLearningQuery';
import { isLearningId, LEARNING_PATHS, stagesDecoder, type Stage } from '../../services/learningApi';

function returnToMap() {
  router.dismissTo('/explore');
}

const stateText = { locked: '잠김', available: '도전 가능', inProgress: '이어서 학습', passed: '완료 · 다시 보기' } as const;

export default function StageStepsScreen() {
  const { topicId } = useLocalSearchParams<{ topicId?: string }>();
  const stages = useLearningQuery(isLearningId(topicId) ? LEARNING_PATHS.stages(topicId) : null, stagesDecoder);
  const { fontScale, width } = useWindowDimensions();
  const [selection, setSelection] = useState<{ topicId: string; nextId?: string; page: number } | null>(null);
  const [lockedStageId, setLockedStageId] = useState<string | null>(null);
  const topic = stages.data?.topic;
  const { ordered: items, done, next, bossPassed } = getStageProgress(stages.data?.items ?? []);
  const theme = topic && getStageTheme(topic.topicNo);
  const description = theme?.description ?? topic?.description;
  const completed = items.length > 0 && done === items.length;
  const regionComplete = completed || bossPassed;

  // 새로 조회한 진행도에서 해금된 단계의 안내는 닫고, 바로 앞 단계의 이름을 표시합니다.
  const lockedStage = lockedStageId ? items.find(stage => stage.stageId === lockedStageId && !canOpenStage(stage)) : undefined;
  const previousStage = lockedStage && items.find(stage => stage.stageNo === lockedStage.stageNo - 1);

  // 지도 발판과 카드, 작은 화면의 목록에서 같은 서버 잠금 기준을 사용합니다.
  const pressStage = (stage: Stage) => {
    if (canOpenStage(stage)) {
      router.push({ pathname: '/lesson', params: { stageId: stage.stageId } });
      return;
    }
    setLockedStageId(stage.stageId);
  };

  // 작은 화면과 큰 글꼴에서도 카드가 잘리지 않도록 동일한 단계의 목록을 제공합니다.
  const illustrated = !!theme && items.length > 0 && width >= 350 && fontScale <= 1.15;
  const pages = illustrated ? getStagePages(items) : [];
  const defaultPage = next || regionComplete ? stagePage(pages, next?.stageId) : 0;
  // 최신 진행 단계가 바뀌면 수동으로 골랐던 구간보다 서버의 다음 단계를 우선합니다.
  const page = selection && selection.topicId === topic?.topicId && selection.nextId === next?.stageId
    ? Math.min(selection.page, Math.max(0, pages.length - 1)) : defaultPage;
  const choosePage = (value: number) => { if (topic) setSelection({ topicId: topic.topicId, nextId: next?.stageId, page: value }); };

  if (!isLearningId(topicId)) return <Screen title="학습 단계" tabs><Empty title="학습 주제를 선택해 주세요" action="경제 탐험 보기" onPress={returnToMap} /></Screen>;
  const nextTitle = next ? stageTitle(next, theme?.bossTitle) : '';
  const bossNext = next?.stageType === 'BOSS';
  const resume = next?.progressStatus === 'IN_PROGRESS';
  const startLabel = illustrated
    ? bossNext ? (resume ? '보스 이어하기' : '보스 도전하기') : (resume ? '학습 이어하기' : '학습 시작하기')
    : nextTitle + (bossNext ? ' 도전하기' : ' 학습하기');
  const actionStyle = illustrated ? s.illustratedAction : undefined;
  const action = next ? <LerenButton title={startLabel} onPress={() => pressStage(next)} style={actionStyle} />
    : regionComplete ? <LerenButton title={illustrated ? '경제 대륙 지도로 돌아가기' : '다른 지역 탐험하기'} onPress={returnToMap} style={actionStyle} /> : undefined;

  const cards = !illustrated && items.map(stage => {
    const state = getStageState(stage);
    const title = stageTitle(stage, theme?.bossTitle);
    return <Pressable key={stage.stageId} accessibilityRole="button"
      onPress={() => pressStage(stage)} accessibilityLabel={`${stage.stageNo}단계 ${title}, ${stateText[state]}`}
      accessibilityHint={state === 'locked' ? '해금 조건 안내를 엽니다.' : undefined}
      style={[s.listCard, state === 'passed' && s.listPassed, (state === 'available' || state === 'inProgress') && s.listActive]}>
      <Text style={s.listMeta}>{stage.stageNo}단계{stage.stageType === 'BOSS' ? ' · BOSS' : ''} · {stateText[state]}</Text>
      <Text style={s.listTitle}>{title}</Text>
      {!!stage.description && <Body muted>{stage.description}</Body>}
    </Pressable>;
  });

  const title = topic && illustrated ? `지역 ${String(topic.topicNo).padStart(2, '0')} · ${topic.title}` : topic?.title ?? '학습 단계';

  return <Screen title={title} illustratedStage={illustrated} tabs onBack={illustrated ? returnToMap : undefined} footer={illustrated ? action : undefined}>
    {(stages.status !== 'success' || !items.length) && <ApiStatus resource={stages} label="학습 단계" empty={items.length === 0} />}
    {topic && items.length > 0 && <>
      <View style={[s.intro, illustrated && s.themeIntro]}>
        <View style={[s.introRow, illustrated && s.themeIntroRow]}>
          {theme && <Image source={theme.icon} style={[s.icon, illustrated && s.themeIcon]} accessible={false} />}
          <View style={s.introText}>
            <Text style={[s.heading, illustrated && s.themeHeading]}>{theme?.title ?? '스테이지 진행도'}</Text>
            {!!description && <Text style={[s.description, illustrated && s.themeDescription]}>{description}</Text>}
          </View>
          <Text style={[s.badge, illustrated && [s.themeBadge, {
            color: regionComplete ? '#19663E' : theme?.accent,
            backgroundColor: regionComplete ? '#EEF9EF' : theme?.surface,
          }]]}>{done} / {items.length} 완료</Text>
        </View>
        <View style={s.segments}>{items.map(stage => <View key={stage.stageId} style={[s.segment,
          stage.progressStatus === 'PASSED' && { backgroundColor: theme?.accent ?? COLORS.success },
        ]} />)}</View>
      </View>
      {illustrated && theme ? <>
        <StageRegionMap topicNo={topic.topicNo} theme={theme} stages={pages[page] ?? []} onStagePress={pressStage} />
        {pages.length > 1 && <View style={s.pager}>
          <Pressable accessibilityRole="button" accessibilityLabel="이전 구간" accessibilityState={{ disabled: page === 0 }} disabled={page === 0} onPress={() => choosePage(page - 1)} style={s.pagerButton}>
            <Ionicons name="chevron-back" size={18} color={page === 0 ? COLORS.muted : COLORS.primary} />
          </Pressable>
          <Text style={s.pagerText}>탐험 구간 {page + 1} / {pages.length} · 전체 {items.length}단계</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="다음 구간" accessibilityState={{ disabled: page >= pages.length - 1 }} disabled={page >= pages.length - 1} onPress={() => choosePage(page + 1)} style={s.pagerButton}>
            <Ionicons name="chevron-forward" size={18} color={page >= pages.length - 1 ? COLORS.muted : COLORS.primary} />
          </Pressable>
        </View>}
      </> : cards}
      {next ? <View style={[s.next, illustrated && s.themeNotice]}>
        <Text style={s.nextLabel}>{illustrated && bossNext ? '마지막 보스' : '다음 학습'}</Text>
        <Text style={s.nextTitle}>{nextTitle}</Text>
      </View> : regionComplete ? (
        illustrated ? <View style={[s.next, s.themeNotice, s.completeNotice]}>
          <Text style={[s.nextLabel, s.completeLabel]}>스테이지 완료!</Text>
          <Text style={s.completeText}>{completed ? '이 지역의 학습을 모두 마쳤어요.' : '이 지역의 보스를 통과했어요.'}</Text>
        </View> : <View>
          <Heading>스테이지 완료!</Heading>
          {theme && <Body muted>{completed ? `${topic.title}의 모든 학습을 마쳤어요!` : '이 지역의 보스를 통과했어요.'}</Body>}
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
          ? `${previousStage.stageNo}단계 ‘${stageTitle(previousStage, theme?.bossTitle)}’를 완료하면 열려요.`
          : lockedStage.stageNo > 1 ? '이전 단계를 완료하면 열려요.' : '선행 지역의 보스를 통과하면 열려요.',
      } : null}
      onClose={() => setLockedStageId(null)}
    />
  </Screen>;
}

const s = StyleSheet.create({
  intro: { gap: 10 },
  themeIntro: { gap: 6, marginHorizontal: 4 },
  introRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  themeIntroRow: { minHeight: 54, alignItems: 'flex-start', gap: 12 },
  icon: { width: 51, height: 51, borderRadius: 12 },
  themeIcon: { width: 48, height: 48, borderRadius: 11, marginTop: 4 },
  introText: { flex: 1, minWidth: 0 },
  heading: { ...TYPOGRAPHY.heading, color: COLORS.ink },
  themeHeading: { ...TYPOGRAPHY.title, fontSize: 25, lineHeight: 32, color: '#131E46', paddingRight: 84 },
  description: { fontSize: 11, lineHeight: 15, color: COLORS.muted },
  themeDescription: { ...TYPOGRAPHY.micro, fontSize: 12, lineHeight: 17, marginTop: 2, color: '#515475' },
  badge: { ...TYPOGRAPHY.label, fontSize: 11, lineHeight: 16, color: '#087B33', backgroundColor: '#CFF4DA', borderRadius: 13, paddingHorizontal: 8, paddingVertical: 5 },
  themeBadge: { position: 'absolute', top: 3, right: 0, minWidth: 84, textAlign: 'center' },
  illustratedAction: { minHeight: 50, backgroundColor: '#213B80', borderRadius: 14 },
  segments: { flexDirection: 'row', gap: 5 },
  segment: { flex: 1, height: 6, borderRadius: 3, backgroundColor: COLORS.line },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pagerButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  pagerText: { ...TYPOGRAPHY.micro, color: COLORS.primary },
  next: { gap: 3 },
  themeNotice: { minHeight: 70, marginHorizontal: 4, paddingHorizontal: 12, paddingVertical: 8, justifyContent: 'center', borderRadius: 13, borderWidth: 1, borderColor: COLORS.line, backgroundColor: '#F4F7FD' },
  nextLabel: { ...TYPOGRAPHY.label, fontSize: 12, lineHeight: 17, color: '#1F459A' },
  nextTitle: { ...TYPOGRAPHY.heading, fontSize: 17, lineHeight: 24, color: '#131E46' },
  completeNotice: { borderColor: '#BCDCC6', backgroundColor: '#EEF9EF' },
  completeLabel: { color: '#19663E' },
  completeText: { ...TYPOGRAPHY.label, fontSize: 15, lineHeight: 22, color: '#131E46' },
  listCard: { borderWidth: 1, borderColor: COLORS.line, borderRadius: 12, padding: 12, backgroundColor: COLORS.surface, gap: 4 },
  listPassed: { backgroundColor: COLORS.successBg },
  listActive: { borderColor: COLORS.primary, backgroundColor: COLORS.soft },
  listMeta: { ...TYPOGRAPHY.small, color: COLORS.muted },
  listTitle: { ...TYPOGRAPHY.label, color: COLORS.ink },
});
