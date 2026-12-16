/** 피그마 20-01~20-05: 학습 상태별 홈 대시보드 */
import { useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import Pressable from '../../components/common/MotionPressable';
import LoadingSkeleton from '../../components/ui/LoadingSkeleton';
import { getStageTheme } from '../../constants/stageImages';
import Screen from '../../components/ui/Screen';
import { Heading, LinkRow } from '../../components/ui/Primitives';
import BottomSheet from '../../components/ui/BottomSheet';
import { ApiStatus } from '../../components/ui/ApiStatus';
import { FeaturedCard, GrowthSummary } from './HomeAdventure';
import LerenIcon from '../../components/common/LerenIcon';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { useBackendProfile } from '../../context/BackendProfileContext';
import { useLearningQuery } from '../../hooks/useLearningQuery';
import { PATHS, historyDecoder, monthDecoder } from '../../services/backend';
import { activeProgressDecoder, isLearningId, LEARNING_PATHS, stageDetailDecoder, stagesDecoder, topicsDecoder, type StageDetail } from '../../services/learningApi';

function HomeLink({ title, detail, onPress, last = false, icon }: { title: string; detail?: string; onPress: () => void; last?: boolean; icon?: React.ComponentProps<typeof LerenIcon>['name'] }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={{ minHeight: 44, paddingVertical: 11, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', borderBottomWidth: last ? 0 : 1, borderBottomColor: COLORS.line, gap: 8 }}>
    {icon && <LerenIcon name={icon} size={19} />}
    <Text style={{ ...TYPOGRAPHY.label, color: COLORS.ink, flex: 1 }}>{title}</Text>
    {!!detail && <Text style={{ ...TYPOGRAPHY.micro, color: COLORS.muted }}>{detail}</Text>}
    <Text style={{ fontSize: 16, color: COLORS.muted }}>›</Text>
  </Pressable>;
}

function HomeLinks({ children }: { children: React.ReactNode }) {
  return <View style={{ borderWidth: 1, borderColor: COLORS.line, borderRadius: 12, overflow: 'hidden', backgroundColor: COLORS.surface }}>
    {children}
  </View>;
}

function HomeSection({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={{ gap: 9 }}>
    <Heading>{title}</Heading>
    {children}
  </View>;
}

function SummaryBox({ value, label }: { value: string; label: string }) {
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 12 }}>
    <Text style={{ ...TYPOGRAPHY.heading, color: COLORS.primary, textAlign: 'center' }}>{value}</Text>
    <Text style={{ ...TYPOGRAPHY.micro, color: COLORS.muted, textAlign: 'center' }}>{label}</Text>
  </View>;
}

function SummaryRow({ items }: { items: { value: string; label: string }[] }) {
  return <View style={{ flexDirection: 'row', borderWidth: 1, borderColor: COLORS.line, borderRadius: 12, backgroundColor: COLORS.surface }}>
    {items.map((item, index) => <View key={item.label} style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
      {index > 0 && <View style={{ width: 1, height: 30, backgroundColor: COLORS.line }} />}
      <SummaryBox value={item.value} label={item.label} />
    </View>)}
  </View>;
}

function WardrobeShortcut() {
  return <Pressable accessibilityRole="button" accessibilityLabel="옷장 열기" onPress={() => router.push('/wardrobe')}
    hitSlop={6} style={{ backgroundColor: COLORS.soft, width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 11 }}>
    <LerenIcon name="Shirt" />
  </Pressable>;
}

/** 한 단계에 개념이 여럿이면 저장된 쪽 번호를 개념 번호로 추정하지 않고 직접 고르게 합니다. */
function HomeTutorLink({ stage }: { stage: StageDetail | null }) {
  const [choosing, setChoosing] = useState(false);
  if (!stage?.concepts.length) {
    return <HomeLink icon="MessageCircle" title="AI 튜터에게 질문" detail="자유 질문" onPress={() => router.push('/tutor')} />;
  }
  const ask = (concept: StageDetail['concepts'][number]) => {
    setChoosing(false);
    router.push({ pathname: '/tutor', params: { stageId: stage.stageId, conceptId: concept.conceptId, concept: concept.title } });
  };
  const multiple = stage.concepts.length > 1;
  return <>
    <HomeLink icon="MessageCircle" title="AI 튜터에게 질문" detail={multiple ? '개념 선택' : '현재 학습 개념'}
      onPress={() => multiple ? setChoosing(true) : ask(stage.concepts[0])} />
    <BottomSheet visible={choosing} title="어떤 개념이 궁금한가요?" onClose={() => setChoosing(false)}>
      {stage.concepts.map(concept => <LinkRow key={concept.conceptId} title={concept.title} onPress={() => ask(concept)} />)}
    </BottomSheet>
  </>;
}

export default function HomeScreen() {
  // 홈으로 복귀할 때 같은 계정의 직전 카드만 재사용합니다. 단계 ID가 달라지면 새 응답을 기다립니다.
  const progress = useLearningQuery(LEARNING_PATHS.active, activeProgressDecoder, true);
  const active = progress.data?.[0];
  const profile = useBackendProfile();
  const p = profile.data;
  const history = useLearningQuery(PATHS.history + '?page=1&pageSize=1', historyDecoder, true);
  const topics = useLearningQuery(LEARNING_PATHS.topics, topicsDecoder, true);
  const first = topics.data?.items.find(t => t.topicNo === 1);
  // 최근 완료한 지역과 이어볼 단계의 지역이 다를 수 있습니다. 단계 조회 실패 시에도 다른 지역의 진도를 섞지 않습니다.
  const recent = history.data?.items[0];
  // 클리어한 보스에 재도전하면 진도 목록은 비어 있어도 최근 이력에는 진행 중인 응시가 있습니다.
  // 새 응시를 만들지 않고 이력의 응시 ID를 사용합니다. 다른 수업의 진행 정보는 덮지 않습니다.
  const bossAttempt = recent?.recordType === 'LEARNING' && recent.status === 'IN_PROGRESS'
    && recent.stage?.stageType === 'BOSS' && (!active || active.stageId === recent.stage.stageId)
    && isLearningId(recent.stage.stageId) && isLearningId(recent.recordId) ? recent : undefined;
  const resume = bossAttempt?.stage
    ? { stageId: bossAttempt.stage.stageId, title: bossAttempt.stage.title, boss: true, position: 1 }
    : active;
  const lookupId = resume?.stageId ?? (!recent?.topic && progress.status === 'success' ? recent?.stage?.stageId : undefined);
  const activeStage = useLearningQuery(lookupId ? LEARNING_PATHS.stage(lookupId) : null, stageDetailDecoder, true);
  const topicId = lookupId ? activeStage.data?.topicId
    : progress.status === 'success' && history.data ? recent?.topic?.topicId ?? first?.topicId : undefined;
  const stages = useLearningQuery(topicId ? LEARNING_PATHS.stages(topicId) : null, stagesDecoder, true);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const month = parts.find(v => v.type === 'year')?.value + '-' + parts.find(v => v.type === 'month')?.value;
  const calendar = useLearningQuery(PATHS.calendar + '?month=' + month, monthDecoder, true);
  const items = [...(stages.data?.items ?? [])].sort((a, b) => a.stageNo - b.stageNo);
  const next = items.find(s => s.isUnlocked && s.progressStatus !== 'PASSED');
  const done = items.filter(s => s.progressStatus === 'PASSED').length;
  const today = month + '-' + parts.find(v => v.type === 'day')?.value;
  const daily = calendar.data?.days.find(day => day.date === today);
  const continuing = next?.progressStatus === 'IN_PROGRESS';
  const continuingStage = useLearningQuery(!resume && continuing ? LEARNING_PATHS.stage(next.stageId) : null, stageDetailDecoder, true);
  const currentStage = resume ? activeStage : continuingStage;
  const resumeBoss = currentStage.data ? currentStage.data.stageType === 'BOSS' : resume?.boss ?? next?.stageType === 'BOSS';
  const firstLesson = !resume && !continuing && p?.completedStageCount === 0 && history.data?.total === 0;
  const completedToday = daily?.hasCompletedLearning === true;
  const allStagesDone = items.length > 0 && done === items.length;
  const hasActiveLearning = !!resume || continuing;
  // 학습 대상이 확인되기 전에는 임의로 첫 단계를 열지 않습니다. 달력과 회원 조회는 수업을 막지 않습니다.
  const waiting = progress.status === 'loading' || currentStage.status === 'loading' || activeStage.status === 'loading'
    || (!resume && (history.status === 'loading' || stages.status === 'loading' || (!topicId && topics.status === 'loading')));
  const missingProgress = progress.status === 'error' || (!resume && (activeStage.status === 'error' || history.status === 'error'
    || stages.status === 'error' || (!topicId && topics.status === 'error')));
  const view = waiting || missingProgress ? 'pending' : firstLesson ? 'first' : hasActiveLearning ? 'resume'
    : completedToday ? 'completed' : allStagesDone ? 'review' : 'default';

  // 방금 완료한 단계를 다시 여는 일을 막되 달력 갱신이나 바로가기 이용은 서로 기다리지 않습니다.
  const updatingNext = progress.refreshing || (!!bossAttempt && history.refreshing)
    || (!resume && (history.refreshing || stages.refreshing));
  const openNext = () => {
    if (updatingNext) return;
    if (bossAttempt?.stage) {
      router.push({ pathname: '/quiz', params: { stageId: bossAttempt.stage.stageId, attemptId: bossAttempt.recordId, kind: 'boss' } });
      return;
    }
    if (resume) {
      router.push({ pathname: resumeBoss ? '/quiz' : '/lesson', params: { stageId: resume.stageId } });
      return;
    }
    if (next) {
      router.push({ pathname: continuing && resumeBoss ? '/quiz' : '/lesson', params: { stageId: next.stageId } });
      return;
    }
    router.push('/explore');
  };

  const nextTitle = currentStage.data?.title ?? resume?.title ?? (resume ? '이어서 학습하기' : next?.title ?? '경제 대륙 지도');
  // 지역 주제와 실제 발판을 하나의 기준으로 묶어 배경·단계명·진도 막대가 함께 바뀌게 합니다.
  const topic = stages.data?.topic ?? topics.data?.items.find(item => item.topicId === topicId);
  const theme = topic && getStageTheme(topic.topicNo);
  const topicTitle = topic?.title ?? '경제 탐험';
  const locationName = theme?.title ?? topicTitle;
  const focusId = resume?.stageId ?? (view === 'completed' ? recent?.stage?.stageId : next?.stageId);
  const player = items.find(item => item.stageId === focusId) ?? (!resume ? next ?? items.filter(item => item.progressStatus === 'PASSED').at(-1) : undefined);
  const place = { topicNo: topic?.topicNo, items, playerId: player?.stageId, complete: done };
  const caption = !player || !topic ? locationName : `${locationName}  ·  ${topic.topicNo}-${player.stageNo}`;

  return <Screen title="홈" back={false} tabs right={<WardrobeShortcut />}>
    <ApiStatus resource={profile} label="내 정보" />
    {p && <View style={{ gap: 5 }}>
      <Heading>{view === 'completed' ? '오늘 목표 달성!' : view === 'review' ? '오늘의 복습' : `반가워요, ${p.nickname}님`}</Heading>
      <GrowthSummary place={place} />
    </View>}

    {waiting && <LoadingSkeleton label="학습 진도를 불러오고 있어요." />}
    {progress.status === 'error' && <ApiStatus resource={progress} label="진행 중인 학습" />}
    {!resume && activeStage.status === 'error' && <ApiStatus resource={activeStage} label="최근 학습 지역" />}
    {currentStage.status === 'error' && <ApiStatus resource={currentStage} label="진행 중인 단계 정보" />}
    {history.status === 'error' && <ApiStatus resource={history} label="최근 학습" />}
    {topics.status === 'error' && <ApiStatus resource={topics} label="경제 대륙" />}
    {stages.status === 'error' && <ApiStatus resource={stages} label="지역 진도" />}

    {view === 'first' && <>
      <FeaturedCard place={place} eyebrow={caption} title={next?.title ?? '경제 탐험 시작하기'} description="짧은 지식과 퀴즈를 풀고 성장해요." action="첫 학습 시작하기" onPress={openNext} updating={updatingNext} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 4, paddingVertical: 6, alignItems: 'center' }}>
        {(['개념 읽기', '퀴즈 전투', '보상 획득'] as const).map((label, i) => <View key={label} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 2 }}>
          {i > 0 && <LerenIcon name="ChevronRight" color={COLORS.muted} size={14} />}
          <Text style={{ ...TYPOGRAPHY.small, flex: 1, color: COLORS.ink, textAlign: 'center' }}>{label}</Text>
        </View>)}
      </View>
      <HomeSection title="미리 둘러보기">
        <HomeLinks>
          <HomeLink icon="Map" title="전체 탐험 지도" detail="9개 지역" onPress={() => router.push('/explore')} />
          <HomeLink icon="Shirt" title="내 캐릭터" last detail="직업과 코스튬" onPress={() => router.push('/wardrobe')} />
        </HomeLinks>
      </HomeSection>
    </>}

    {view === 'resume' && <>
      <FeaturedCard place={place} eyebrow={caption} title={nextTitle} description={resume && !resumeBoss ? `마지막으로 본 ${resume.position}쪽` : '마지막으로 공부한 곳부터 이어가요.'} action={resumeBoss ? '보스 전투 이어가기' : '학습 이어보기'} onPress={openNext} updating={updatingNext} />
      <HomeSection title="학습 도구">
        <HomeLinks>
          <HomeLink icon="Map" title="전체 탐험 지도" detail="9개 지역" onPress={() => router.push('/explore')} />
          <HomeTutorLink stage={currentStage.data} />
          {topicId && <HomeLink icon="Flag" title="다른 단계 둘러보기" detail={topicTitle} last onPress={() => router.push({ pathname: '/steps', params: { topicId } })} />}
        </HomeLinks>
      </HomeSection>
    </>}

    {view === 'completed' && <>
      <FeaturedCard place={place} eyebrow={caption} title={`${daily?.completedCount ?? 0}건 학습 완료`} description="오늘도 경제 탐험을 진행했어요." action="오늘의 학습 기록 보기" onPress={() => router.push('/calendar')} />
      <HomeSection title="오늘의 학습 결과">
        <SummaryRow items={[
          { value: `${daily?.completedCount ?? 0}건`, label: '완료 학습' },
          { value: p ? `${p.completedStageCount}단계` : '—', label: '누적 완료' },
          { value: `${calendar.data?.streakDays ?? 0}일`, label: '연속 학습' },
        ]} />
      </HomeSection>
      <HomeSection title="학습 마무리">
        <HomeLinks>
          <HomeLink icon="BookOpen" title="오늘의 복습" detail="오답 확인" onPress={() => router.push('/review')} />
          <HomeLink icon="ChartNoAxesColumn" title="학습 통계 보기" detail="개념별 성과" onPress={() => router.push('/statistics')} />
          <HomeLink icon="Map" title="탐험 지도 보기" detail="다음 지역" last onPress={() => router.push('/explore')} />
        </HomeLinks>
      </HomeSection>
    </>}

    {view === 'review' && <>
      <FeaturedCard place={place} eyebrow={locationName} title="놓친 개념을 다시 만나봐요" description="틀린 문제와 헷갈린 개념 다시 확인하기" action="복습하기" onPress={() => router.push('/review')} />
      <HomeSection title="복습 노트와 학습">
        <HomeLinks>
          <HomeLink title="전체 복습 노트" detail="전체 목록" onPress={() => router.push('/review')} />
          <HomeLink title="나의 학습 개념" detail="학습 통계" onPress={() => router.push('/statistics')} />
          <HomeLink title="새로운 학습 시작" detail="다음 탐험" onPress={() => router.push('/explore')} />
        </HomeLinks>
      </HomeSection>
    </>}

    {(view === 'default' || view === 'pending') && <>
      {view === 'default' && <FeaturedCard place={place} eyebrow={caption} title={nextTitle} action={next ? '다음 학습 시작하기' : '탐험 지도 열기'} onPress={openNext} updating={updatingNext} />}
      <HomeSection title="오늘의 현황">
        <SummaryRow items={[
          { value: calendar.data ? `${calendar.data.streakDays}일` : '—', label: '연속 학습' },
          { value: calendar.data ? `${daily?.completedCount ?? 0}건` : '—', label: '오늘의 학습' },
          { value: p?.coinBalance?.toLocaleString() ?? '—', label: '보유 코인' },
        ]} />
      </HomeSection>
      <HomeSection title="학습 바로가기">
        <HomeLinks>
          <HomeLink title="오늘의 복습" detail="복습 노트 보기" onPress={() => router.push('/review')} />
          <HomeLink title="학습 달력" detail="이번 달 기록" onPress={() => router.push('/calendar')} />
          <HomeLink icon="Map" title="전체 탐험 지도" detail="9개 지역" last onPress={() => router.push('/explore')} />
        </HomeLinks>
      </HomeSection>
    </>}

    {calendar.status === 'error' && <ApiStatus resource={calendar} label="연속 학습" />}
  </Screen>;
}
