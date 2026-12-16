/** 퀴즈 응시·채점과 명시적 응시 포기를 서버에 반영합니다. */
import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ArrowRight, Check, ChevronDown, ChevronUp, Ellipsis, X } from 'lucide-react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import ReviewBookmark from '../../components/game/ReviewBookmark';
import LearningReferences from '../../components/game/LearningReferences';
import BattleScene, { BattleStatus } from '../../components/game/BattleScene';
import { battleHero } from '../../components/game/BattleArt';
import { LearningEntrance } from '../../components/game/LearningEntrance';
import { getStageTheme } from '../../constants/stageImages';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import Pressable from '../../components/common/MotionPressable';
import Screen from '../../components/ui/Screen';
import { returnToTab } from '../../components/ui/NavigationMotion';
import { Body, Empty, Heading, Notice } from '../../components/ui/Primitives';
import { ApiStatus } from '../../components/ui/ApiStatus';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import Reauthenticate from '../../components/ui/Reauthenticate';
import LerenButton from '../../components/common/LerenButton';
import LerenCard from '../../components/common/LerenCard';
import LerenOption from '../../components/common/LerenOption';
import { useBackend, useBackendAction } from '../../hooks/useBackend';
import { useLearningQuery } from '../../hooks/useLearningQuery';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useBackendProfile } from '../../context/BackendProfileContext';
import { abandonedAttemptDecoder, attemptDecoder, bossRulesDecoder, isLearningId, LEARNING_PATHS, quizStartRequest, stageDetailDecoder, submissionDecoder, submissionKey, topicsDecoder, type Question, type Submission } from '../../services/learningApi';

type GrowthBefore = { level: number; totalExp: number };
type BattleFeedback = Submission & { stageId: string; growthBefore?: GrowthBefore; fighter: ReturnType<typeof battleHero> };
type QuizScroll = ComponentRef<typeof ScrollView>;

/** 전투에서 나갈 때는 승인한 동작을 한 번만 실행합니다. */
function useConfirmedExit() {
  const [phase, setPhase] = useState<'idle' | 'confirm' | 'approved'>('idle');
  const pending = useRef<(() => void) | null>(null);
  const cancel = useCallback(() => { pending.current = null; setPhase('idle'); }, []);
  useFocusEffect(cancel);
  const request = (navigate: () => void) => {
    if (pending.current || phase !== 'idle') return;
    pending.current = navigate;
    setPhase('confirm');
  };
  // 뒤로가기 가로채기가 해제된 다음에만 목적지로 이동합니다.
  useEffect(() => {
    if (phase !== 'approved') return;
    const navigate = pending.current;
    pending.current = null;
    navigate?.();
  }, [phase]);
  return { confirming: phase === 'confirm', approved: phase === 'approved', request, cancel,
    approve: () => setPhase('approved') };
}

export default function QuizBattleScreen() {
  const { stageId, attemptId, kind, mode } = useLocalSearchParams<{ stageId?: string; attemptId?: string; kind?: string; mode?: string }>();
  const boss = kind === 'boss';
  const attempt = useLearningQuery(isLearningId(attemptId) ? (boss ? LEARNING_PATHS.bossAttempt(attemptId) : LEARNING_PATHS.attempt(attemptId)) : null, attemptDecoder);
  const [feedback, setFeedback] = useState<BattleFeedback | null>(null);
  const scroll = useRef<QuizScroll>(null);
  const reduced = useReducedMotion();
  const latestFeedback = feedback?.attemptId === attemptId ? feedback : null;
  const activeStageId = attempt.data?.stageId ?? latestFeedback?.stageId ?? stageId;
  const stage = useLearningQuery(isLearningId(activeStageId) ? LEARNING_PATHS.stage(activeStageId) : null, stageDetailDecoder);
  const topics = useBackend(isLearningId(activeStageId) ? LEARNING_PATHS.topics : null, topicsDecoder);
  // 응시 복원과 보스 전투도 실제 스테이지의 주제 ID로 같은 지역 배경을 찾습니다.
  const topicId = stage.data?.topicId;
  const topic = topics.data?.items.find(item => item.topicId === topicId);
  const backdrop = topic && getStageTheme(topic.topicNo)?.artwork;
  const isBossStage = stage.data?.stageType === 'BOSS';
  // 보스의 체력과 문제 수는 일반 스테이지에 저장된 값과 다를 수 있습니다.
  const bossRules = useLearningQuery(isBossStage && isLearningId(activeStageId) ? LEARNING_PATHS.bossDetail(activeStageId) : null, bossRulesDecoder);
  const combatRules = isBossStage ? bossRules.data : stage.data;
  const isRelearn = stage.data?.progressStatus === 'PASSED' && !isBossStage;
  const action = useBackendAction();
  const abandonment = useBackendAction();
  const [menu, setMenu] = useState<'closed' | 'open' | 'abandon'>('closed');
  const [allChoicesId, setAllChoicesId] = useState<string>();
  const [scrolled, setScrolled] = useState(false);
  const [collapsedId, setCollapsedId] = useState<string>();
  const [canContinueId, setCanContinueId] = useState<string>();
  const reading = useRef(false);
  const viewportHeight = useRef(0);
  // 응답 직후 같은 위치를 다시 탭해 해설을 건너뛰지 않게 합니다. 타격 도중 읽기 시작한 경우 본문을 당기지 않습니다.
  useEffect(() => {
    if (!latestFeedback) return;
    const next = setTimeout(() => setCanContinueId(latestFeedback.quizId), 300);
    const fold = setTimeout(() => {
      if (!reading.current) setCollapsedId(latestFeedback.quizId);
    }, 1080);
    return () => { clearTimeout(next); clearTimeout(fold); };
  }, [latestFeedback]);
  const pause = useConfirmedExit();
  const profile = useBackendProfile();
  const fighter = battleHero(profile.data);
  const [selection, setSelection] = useState<{ questionId: string; choiceId: string } | null>(null);
  const [proof, setProof] = useState<{ submissionId: string; attemptId: string; questionId: string; choiceId: string; growthBefore?: GrowthBefore } | null>(null);
  // 재조회 중이거나 실패하면 응시 데이터가 일시적으로 비어도 보낸 답과 요청 번호는 유지합니다.
  const retryProof = proof && proof.attemptId === attemptId && (!attempt.data || (
    attempt.data.attemptId === attemptId && attempt.data.status === 'IN_PROGRESS'
    && attempt.data.currentQuestion?.id === proof.questionId
  )) ? proof : null;
  // 다음 문항 또는 응시 종료가 확인되면 이후 재조회에서도 지난 답안의 경고를 다시 띄우지 않습니다.
  if (proof && !retryProof) setProof(null);
  if ((attemptId !== undefined && !isLearningId(attemptId)) || (!attemptId && !isLearningId(stageId))) {
    return <Screen title="퀴즈" tabs><Empty title="학습할 단계를 선택해 주세요" action="경제 탐험 보기" onPress={() => returnToTab('/explore')} /></Screen>;
  }
  // 새로 채점된 결과에서만 제출 직전의 실제 성장 정보를 결과 화면으로 전달합니다.
  const openResult = (id: string, growthBefore?: GrowthBefore) => router.replace({
    pathname: '/result',
    params: {
      attemptId: id, kind: boss ? 'boss' : 'normal',
      ...(growthBefore ? { levelBefore: String(growthBefore.level), expBefore: String(growthBefore.totalExp) } : {}),
    },
  });
  const start = async () => {
    if (!stage.data || !stage.data.isUnlocked) return;
    // 현재 서버의 단계 상태로 시작 API를 선택합니다. 응시가 생성되면 응시 ID로 이어갑니다.
    const { path, body } = quizStartRequest(stage.data, mode === 'retry');
    const result = await action.run(path, attemptDecoder, 'POST', body);
    if (result) router.replace({ pathname: '/quiz', params: { stageId: result.stageId, attemptId: result.attemptId, kind: isBossStage ? 'boss' : 'normal' } });
  };
  const question = attempt.data?.currentQuestion;
  const shownFeedback = latestFeedback?.quizId === question?.id ? latestFeedback : null;
  // 다음 문제 조회 중에도 이번 응시의 마지막 채점 결과로 전투 위치를 유지합니다.
  const battleProgress = latestFeedback && latestFeedback.submittedCount > (attempt.data?.submittedCount ?? -1)
    ? latestFeedback : attempt.data;
  const selected = selection?.questionId === question?.id ? selection?.choiceId : null;
  const markedId = shownFeedback?.choiceId ?? retryProof?.choiceId ?? selected;
  const correctId = shownFeedback?.isCorrect ? shownFeedback.choiceId : shownFeedback?.choiceFeedbacks?.find(entry => entry.isCorrect)?.choiceId;
  const allChoices = !shownFeedback || allChoicesId === question?.id;
  const collapsed = !!shownFeedback && (reduced || collapsedId === question?.id);
  // 서버 문항이 내려가 응시 조회가 503이어도, 알려진 응시 ID로 포기할 수 있습니다.
  const canAbandon = (attempt.data?.status === 'IN_PROGRESS' || attempt.httpStatus === 503)
    && (!latestFeedback || latestFeedback.status === 'IN_PROGRESS');
  // 포기한 응시와 진입 과정은 닫고 이미 열려 있는 지역 단계나 탐험 지도로 돌아갑니다.
  const returnToMap = () => {
    if (stage.data && !isBossStage) router.dismissTo({ pathname: '/steps', params: { topicId: stage.data.topicId } });
    else returnToTab('/explore');
  };
  // 진행 중인 전투에서 화면만 닫는 동작은 응시 포기와 구분합니다. 전송 중인 답안은 응답을 먼저 기다립니다.
  const submitting = !!attemptId && action.busy;
  const inProgress = battleProgress?.status === 'IN_PROGRESS';
  const guardExit = !pause.approved && menu === 'closed' && (submitting || inProgress || !!retryProof);
  const requestPause = (navigate: () => void) => {
    if (!submitting) pause.request(navigate);
  };
  const back = () => router.canGoBack() ? router.back() : returnToMap();
  const pauseMessage = retryProof
    ? '보낸 답안의 저장 여부를 확인하지 못했어요. 계속 풀기를 선택하면 진행 상태를 다시 확인할 수 있어요.'
    : selected && !shownFeedback
      ? '제출하지 않은 선택은 저장되지 않아요. 이미 채점된 답은 기록에 남아요.'
      : '이미 채점된 답은 기록에 남아요. 전투에서 나가도 응시 포기로 처리되지 않아요.';
  // 명시적인 응시 포기를 확정한 경우에만 서버에 종료를 요청합니다.
  const abandon = async () => {
    if (menu !== 'abandon' || !isLearningId(attemptId) || !canAbandon || action.busy || abandonment.busy) return;
    const result = await abandonment.run(LEARNING_PATHS.abandon(attemptId), abandonedAttemptDecoder, 'POST');
    if (result) {
      setMenu('closed');
      returnToMap();
    }
  };
  const submit = async () => {
    if (!attempt.data || !question || shownFeedback || action.busy || (!selected && !retryProof)) return;
    // 첫 전송의 답을 고정합니다. 통신 오류 뒤 다른 답으로 바뀌어 중복 키 충돌이 나지 않게 합니다.
    const member = profile.data;
    const growthBefore = profile.status === 'success' && member?.level != null && member.totalExp != null
      ? { level: member.level, totalExp: member.totalExp } : undefined;
    const pending = retryProof ?? { submissionId: randomUUID(), attemptId: attempt.data.attemptId, questionId: question.id, choiceId: selected!, growthBefore };
    setProof(pending);
    setSelection(null);
    const result = boss
      ? await action.run(LEARNING_PATHS.bossAnswer(pending.attemptId), submissionDecoder, 'POST', {
        submissionId: pending.submissionId, questionId: pending.questionId, choiceId: pending.choiceId,
      })
      : await action.run(LEARNING_PATHS.submit(pending.questionId), submissionDecoder, 'POST',
      { choiceId: pending.choiceId, attemptId: pending.attemptId }, submissionKey(pending.attemptId, pending.questionId));
    if (result) {
      // 긴 문제에서도 타격이 보이도록 복귀합니다. 마지막 답 직후 내 정보가 갱신돼도 제출 당시 직업·의상을 유지합니다.
      reading.current = false;
      setScrolled(false);
      scroll.current?.scrollTo({ y: 0, animated: false });
      setFeedback({ ...result, stageId: attempt.data.stageId, growthBefore: pending.growthBefore, fighter });
      setProof(null);
      if (result.status !== 'IN_PROGRESS') profile.reload();
    }
  };
  const advance = () => {
    if (!shownFeedback || canContinueId !== shownFeedback.quizId) return;
    if (shownFeedback.status !== 'IN_PROGRESS') {
      openResult(shownFeedback.attemptId, shownFeedback.growthBefore);
      return;
    }
    setScrolled(false);
    scroll.current?.scrollTo({ y: 0, animated: false });
    attempt.reload();
  };
  // 긴 지문에서도 같은 자리에 현재 문항의 동작 하나만 둡니다.
  const footer = question && (shownFeedback
    ? <LerenButton title={shownFeedback.status === 'IN_PROGRESS' ? '다음 문제' : '저장된 결과 보기'}
        disabled={canContinueId !== question.id} onPress={advance}
        trailingIcon={<ArrowRight size={19} color={COLORS.surface} />} />
    : <LerenButton title={retryProof ? '같은 답안 다시 전송' : '답 제출하기'} disabled={action.busy || (!selected && !retryProof)}
        loading={action.busy} loadingLabel="답안 제출 중" onPress={() => { void submit(); }} />);
  const fighterNow = shownFeedback?.fighter.hero ? shownFeedback.fighter : fighter;
  const combat = stage.data && battleProgress ? {
    boss: isBossStage, ...fighterNow,
    hp: 'hpAfter' in battleProgress ? battleProgress.hpAfter : battleProgress.hp,
    maxHp: combatRules?.initialMonsterHp, feedback: shownFeedback,
  } : null;
  const more = canAbandon && <Pressable accessibilityRole="button" accessibilityLabel="전투 메뉴"
    accessibilityHint="진행 상황을 확인하거나 응시를 포기할 수 있어요." disabled={submitting || abandonment.busy}
    style={s.menu} onPress={() => setMenu('open')}>
    <Ellipsis size={24} color={submitting ? COLORS.muted : COLORS.ink} />
  </Pressable>;
  return <Screen title={isBossStage || boss ? '보스 전투' : '퀴즈 전투'} tabs scroll={false} right={more} footer={footer}
    interceptBack={guardExit} onBack={guardExit ? () => requestPause(back) : undefined}
    onTabPress={guardExit ? (_path, navigate) => requestPause(navigate) : undefined}>
    <View style={s.body}>
      {combat && <BattleStatus {...combat} compact={scrolled || collapsed} />}
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false} onLayout={event => { viewportHeight.current = event.nativeEvent.layout.height; }}
        scrollEventThrottle={32} onScroll={event => {
          const y = event.nativeEvent.contentOffset.y;
          if (y > 4) reading.current = true;
          setScrolled(y >= 110);
        }}>
        {combat && <BattleScene key={attemptId} {...combat} fieldOnly collapsed={collapsed} backdrop={backdrop}
          progress={battleProgress ?? undefined}
          maxAttacks={attempt.data?.maxQuestionCount ?? combatRules?.maxQuestionCount} />}
        <View style={s.content}>
          {!attemptId ? <>
            <ApiStatus resource={stage} label="퀴즈 단계" />
            {stage.data && <>
              {isBossStage && <ApiStatus resource={bossRules} label="보스 전투 정보" />}
              {combatRules && <BattleScene boss={isBossStage} {...fighter} backdrop={backdrop}
                hp={combatRules.initialMonsterHp} maxHp={combatRules.initialMonsterHp} />}
              <LerenCard title={stage.data.title} description={stage.data.description ?? undefined} />
              <>
                {combatRules && <Body>최대 {combatRules.maxQuestionCount}문제</Body>}
                <Body muted>문제마다 한 번씩 답을 제출할 수 있어요.</Body>
                {isBossStage && <Body muted>보스의 HP를 0으로 만들면 남은 문제는 보너스예요. 마지막 답안까지 제출하면 전투가 끝나요.</Body>}
                <LerenButton title={isBossStage ? '보스 전투 시작·이어하기' : isRelearn ? '재학습 퀴즈 시작·이어하기' : '퀴즈 시작·이어하기'} disabled={!stage.data.isUnlocked || action.busy} loading={action.busy} onPress={() => { void start(); }} />
                {!stage.data.isUnlocked && <Notice>이전 단계 또는 선수 주제를 먼저 완료해 주세요.</Notice>}
              </>
            </>}
          </> : <>
            <ApiStatus resource={attempt} label="나의 응시" />
            {attempt.data && <>
              {question && <Text style={s.count}>문제 {attempt.data.submittedCount + 1} / {attempt.data.maxQuestionCount}{!stage.data && ` · HP ${shownFeedback?.hpAfter ?? attempt.data.hp}`}</Text>}
              {attempt.data.status === 'ABANDONED' ? <>
                <Notice>포기한 응시예요. 지도에서 다시 도전할 수 있어요.</Notice>
                <LerenButton title="지도로 돌아가기" onPress={returnToMap} />
              </> : attempt.data.status !== 'IN_PROGRESS'
                ? <LerenButton title="저장된 결과 보기" onPress={() => openResult(attempt.data!.attemptId)} />
                : question && <>
                  {boss && attempt.data.hp === 0 && !shownFeedback && <Notice>보스를 쓰러뜨렸어요! 이번 문항은 보너스 문제예요.</Notice>}
                  <Heading>{question.title}</Heading>
                  {question.choices.map((choice, index) => (allChoices || choice.id === markedId || choice.id === correctId)
                    && <LerenOption key={choice.id} number={index + 1} title={choice.content}
                    state={choice.id === correctId ? 'correct' : choice.id === markedId ? shownFeedback ? 'wrong' : 'selected' : 'default'}
                    disabled={action.busy || !!shownFeedback || !!retryProof}
                    onPress={() => setSelection({ questionId: question.id, choiceId: choice.id })} />)}
                  {shownFeedback ? <>
                    <Pressable accessibilityRole="button" accessibilityState={{ expanded: allChoices }}
                      style={s.toggle} onPress={() => setAllChoicesId(allChoices ? undefined : question.id)}>
                      <Text style={s.count}>{allChoices ? '모든 보기 접기' : '모든 보기 펼치기'}</Text>
                      {allChoices ? <ChevronUp size={18} color={COLORS.primary} /> : <ChevronDown size={18} color={COLORS.primary} />}
                    </Pressable>
                    <AnswerExplanations key={question.id} choices={question.choices} feedback={shownFeedback}
                      reduced={reduced} scroll={scroll} collapsed={collapsed} viewportHeight={viewportHeight} reading={reading} />
                  </> : <>
                    {submitting ? <Notice>답안을 제출하고 있어요. 처리가 끝나면 이동할 수 있어요.</Notice> : !!retryProof && <>
                      <Notice>이 답안의 저장 여부가 아직 확인되지 않았습니다. 같은 답으로 재시도하거나 응시를 다시 조회해 주세요.</Notice>
                      <LerenButton title="진행 상태 다시 확인" variant="secondary" onPress={attempt.reload} />
                    </>}
                  </>}
                </>}
            </>}
          </>}
          {/* 진행 상태가 확인된 뒤에는 이전 제출 요청에서 발생한 오류를 새 문항에 붙이지 않습니다. */}
          {(!attemptId || !!retryProof) && !!action.error && <View accessibilityLiveRegion="polite"
            onLayout={() => scroll.current?.scrollToEnd({ animated: !reduced })}>
            <Notice tone="error">{action.error}</Notice>
          </View>}
          {(!attemptId || !!retryProof) && action.httpStatus === 401 && <Reauthenticate />}
        </View>
      </ScrollView>
    </View>
    <ConfirmDialog visible={guardExit && pause.confirming} title="전투를 잠시 멈출까요?" message={pauseMessage}
      cancelLabel="계속 풀기" confirmLabel="나가기" onCancel={pause.cancel} onConfirm={() => pause.approve()} />
    <ConfirmDialog visible={menu !== 'closed'} title={menu === 'abandon' ? '응시를 포기할까요?' : '전투 메뉴'}
      message={menu === 'abandon' ? '제출한 답안은 저장돼요. 다시 도전하면 새 응시가 시작돼요.' : '문제마다 한 번씩 답을 제출할 수 있어요. 나중에 이어서 풀려면 뒤로가기를 눌러 나가세요.'}
      cancelLabel="계속 풀기" confirmLabel="응시 포기" busy={abandonment.busy} stacked={menu === 'open'}
      onCancel={() => setMenu('closed')} onConfirm={() => { if (menu === 'open') setMenu('abandon'); else void abandon(); }}>
      {menu === 'open' && attempt.data && <Body>{attempt.data.attemptNo}번째 도전 · 제출 {shownFeedback?.submittedCount ?? attempt.data.submittedCount}/{attempt.data.maxQuestionCount}</Body>}
      {menu === 'abandon' && !!abandonment.error && <Notice tone="error">{abandonment.error}</Notice>}
      {menu === 'abandon' && abandonment.httpStatus === 401 && <Reauthenticate />}
    </ConfirmDialog>
  </Screen>;
}

// 무대를 접은 후 해설이 화면 아래에 있을 때만 이동합니다. 사용자가 직접 스크롤했거나 다음 문제로 넘어가면 취소합니다.
function AnswerExplanations({ choices, feedback, scroll, reduced, collapsed, viewportHeight, reading }: {
  choices: Question['choices']; feedback: Submission; scroll: RefObject<QuizScroll | null>; reduced: boolean; collapsed: boolean;
  viewportHeight: RefObject<number>; reading: RefObject<boolean>;
}) {
  const [top, setTop] = useState<number | null>(null);
  const positioned = useRef(false);
  useEffect(() => {
    if (top === null || !collapsed || positioned.current) return;
    const timer = setTimeout(() => {
      positioned.current = true;
      const height = viewportHeight.current;
      if (!height || reading.current || top <= height * 0.56) return;
      scroll.current?.scrollTo({ y: Math.max(0, top - (height < 540 ? 36 : 68)), animated: !reduced });
    }, reduced ? 0 : 220);
    return () => clearTimeout(timer);
  }, [collapsed, reduced, scroll, top, viewportHeight, reading]);
  // 보기는 문항 내 순서가 아닌 서버 ID로 해설과 연결합니다.
  const [expanded, setExpanded] = useState(false);
  const entries = feedback.choiceFeedbacks;
  const selectedReason = entries?.find(entry => entry.choiceId === feedback.choiceId)?.feedbackText;
  const statusColor = feedback.isCorrect ? COLORS.success : COLORS.danger;
  const Icon = feedback.isCorrect ? Check : X;
  return <>
    <LearningEntrance onLayout={event => setTop(event.nativeEvent.layout.y)}
      style={[s.feedback, { backgroundColor: feedback.isCorrect ? COLORS.successBg : COLORS.dangerBg }]}>
      <View style={s.verdict}>
        <View style={[s.badge, { backgroundColor: statusColor }]}><Icon size={16} strokeWidth={3} color={COLORS.surface} /></View>
        <Text accessibilityLiveRegion="polite" style={[s.verdictText, { color: statusColor }]}>
          {feedback.isCorrect ? '정답이에요!' : '아쉬워요! 오답이에요.'}
        </Text>
      </View>
      {!feedback.isCorrect && !!selectedReason && selectedReason !== feedback.explanation && <>
        <Text style={s.detailTitle}>내가 고른 보기가 틀린 이유</Text>
        <Body>{selectedReason}</Body>
      </>}
      {!feedback.isCorrect && <Text style={s.detailTitle}>정답 해설</Text>}
      <Body>{feedback.explanation ?? '등록된 해설이 없습니다.'}</Body>
      <LearningReferences sources={feedback.sources} />
      <ReviewBookmark questionId={feedback.quizId} />
    </LearningEntrance>
    {entries && <>
      <LerenButton title={expanded ? '모든 보기 해설 접기' : '모든 보기 해설'} variant="secondary" onPress={() => setExpanded(!expanded)} />
      {expanded && choices.map((choice, index) => {
        const entry = entries.find(item => item.choiceId === choice.id);
        if (!entry) return null;
        return <LerenCard key={choice.id} title={`${index + 1}번 · ${entry.isCorrect ? '정답' : '오답'} · ${choice.content}`}
          description={entry.feedbackText ?? (entry.isCorrect ? undefined : '등록된 보기 해설이 없습니다.')} />;
      })}
    </>}
  </>;
}

const s = StyleSheet.create({
  body: { flex: 1, marginTop: 6, marginBottom: -18 },
  content: { gap: 12, paddingVertical: 14 },
  menu: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  count: { ...TYPOGRAPHY.label, color: COLORS.primary },
  toggle: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
    borderBottomColor: COLORS.line, borderBottomWidth: StyleSheet.hairlineWidth },
  feedback: { borderRadius: 14, padding: 14, gap: 10 },
  verdict: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  verdictText: { ...TYPOGRAPHY.heading, flex: 1 },
  detailTitle: { ...TYPOGRAPHY.label, color: COLORS.ink },
});
