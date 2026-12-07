/** 퀴즈 응시·채점과 명시적 응시 포기를 서버에 반영합니다. */
import { randomUUID } from 'expo-crypto';
import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import ReviewBookmark from '../../components/game/ReviewBookmark';
import BattleScene from '../../components/game/BattleScene';
import { getCostumeImage, getCostumeStyle } from '../../constants/costumeImages';
import { heroImage } from '../../constants/heroImage';
import { getStageTheme } from '../../constants/stageImages';
import Screen from '../../components/ui/Screen';
import { Body, Empty, Heading, Notice } from '../../components/ui/Primitives';
import { ApiStatus } from '../../components/ui/ApiStatus';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import LerenButton from '../../components/common/LerenButton';
import LerenCard from '../../components/common/LerenCard';
import LerenOption from '../../components/common/LerenOption';
import { useBackend, useBackendAction } from '../../hooks/useBackend';
import { useLearningQuery } from '../../hooks/useLearningQuery';
import { useBackendProfile } from '../../context/BackendProfileContext';
import { abandonedAttemptDecoder, attemptDecoder, bossRulesDecoder, isLearningId, LEARNING_PATHS, quizStartRequest, stageDetailDecoder, submissionDecoder, submissionKey, topicsDecoder, type Question, type Submission } from '../../services/learningApi';

type GrowthBefore = { level: number; totalExp: number };

export default function QuizBattleScreen() {
  const { stageId, attemptId, kind, mode } = useLocalSearchParams<{ stageId?: string; attemptId?: string; kind?: string; mode?: string }>();
  const boss = kind === 'boss';
  const attempt = useLearningQuery(isLearningId(attemptId) ? (boss ? LEARNING_PATHS.bossAttempt(attemptId) : LEARNING_PATHS.attempt(attemptId)) : null, attemptDecoder);
  const [feedback, setFeedback] = useState<(Submission & { stageId: string; growthBefore?: GrowthBefore }) | null>(null);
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
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const profile = useBackendProfile();
  const character = profile.data?.characterClass;
  const outfit = profile.data?.equippedCostumes.find(costume => costume.name);
  const outfitImage = getCostumeImage('', outfit?.name ?? undefined);
  const heroArt = outfitImage ?? heroImage(character);
  const costume = getCostumeStyle(outfitImage);
  const [selection, setSelection] = useState<{ questionId: string; choiceId: string } | null>(null);
  const [proof, setProof] = useState<{ submissionId: string; attemptId: string; questionId: string; choiceId: string; growthBefore?: GrowthBefore } | null>(null);
  if ((attemptId !== undefined && !isLearningId(attemptId)) || (!attemptId && !isLearningId(stageId))) {
    return <Screen title="퀴즈" tabs><Empty title="학습할 단계를 선택해 주세요" action="경제 탐험 보기" onPress={() => router.replace('/explore')} /></Screen>;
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
  const markedId = shownFeedback?.choiceId ?? selected;
  const correctId = shownFeedback?.isCorrect ? shownFeedback.choiceId : shownFeedback?.choiceFeedbacks?.find(entry => entry.isCorrect)?.choiceId;
  const retryProof = proof?.attemptId === attempt.data?.attemptId && proof?.questionId === question?.id ? proof : null;
  // 서버 문항이 내려가 응시 조회가 503이어도, 알려진 응시 ID로 포기할 수 있습니다.
  const canAbandon = (attempt.data?.status === 'IN_PROGRESS' || attempt.httpStatus === 503)
    && (!latestFeedback || latestFeedback.status === 'IN_PROGRESS');
  const returnToMap = () => {
    if (stage.data && !isBossStage) router.replace({ pathname: '/steps', params: { topicId: stage.data.topicId } });
    else router.replace('/explore');
  };
  // 화면 이탈은 이어 풀 수 있게 두고, 확인창에서 확정한 경우에만 서버 응시를 종료합니다.
  const abandon = async () => {
    if (!confirmAbandon || !isLearningId(attemptId) || !canAbandon || action.busy || abandonment.busy) return;
    const result = await abandonment.run(LEARNING_PATHS.abandon(attemptId), abandonedAttemptDecoder, 'POST');
    if (result) {
      setConfirmAbandon(false);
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
    const result = boss
      ? await action.run(LEARNING_PATHS.bossAnswer(pending.attemptId), submissionDecoder, 'POST', {
        submissionId: pending.submissionId, questionId: pending.questionId, choiceId: pending.choiceId,
      })
      : await action.run(LEARNING_PATHS.submit(pending.questionId), submissionDecoder, 'POST',
      { choiceId: pending.choiceId, attemptId: pending.attemptId }, submissionKey(pending.attemptId, pending.questionId));
    if (result) {
      setFeedback({ ...result, stageId: attempt.data.stageId, growthBefore: pending.growthBefore }); setProof(null);
      if (result.status !== 'IN_PROGRESS') profile.reload();
    }
  };
  return <Screen title={stage.data?.stageType === 'BOSS' ? '보스 전투' : '퀴즈 전투'} tabs>
    {!attemptId ? <>
      <ApiStatus resource={stage} label="퀴즈 단계" />
      {stage.data && <>
        {isBossStage && <ApiStatus resource={bossRules} label="보스 전투 정보" />}
        {combatRules && <BattleScene boss={isBossStage} hero={heroArt} classCode={character?.classCode} costume={costume} backdrop={backdrop}
          hp={combatRules.initialMonsterHp} maxHp={combatRules.initialMonsterHp} />}
        <LerenCard title={stage.data.title} description={stage.data.description ?? undefined} />
        <>
          {combatRules && <Body>최대 {combatRules.maxQuestionCount}문제</Body>}
          {isBossStage && <Body muted>보스의 HP를 0으로 만들면 남은 문제는 보너스예요. 마지막 답안까지 제출하면 전투가 끝나요.</Body>}
          <LerenButton title={isBossStage ? '보스 전투 시작·이어하기' : isRelearn ? '재학습 퀴즈 시작·이어하기' : '퀴즈 시작·이어하기'} disabled={!stage.data.isUnlocked || action.busy} loading={action.busy} onPress={() => { void start(); }} />
          {!stage.data.isUnlocked && <Notice>이전 단계 또는 선수 주제를 먼저 완료해 주세요.</Notice>}
        </>
      </>}
    </> : <>
      <ApiStatus resource={attempt} label="나의 응시" />
      {stage.data && battleProgress && <BattleScene
        key={attemptId}
        boss={isBossStage}
        hero={heroArt}
        classCode={character?.classCode}
        costume={costume}
        backdrop={backdrop}
        hp={'hpAfter' in battleProgress ? battleProgress.hpAfter : battleProgress.hp}
        maxHp={combatRules?.initialMonsterHp}
        progress={battleProgress}
        maxAttacks={attempt.data?.maxQuestionCount ?? combatRules?.maxQuestionCount}
        feedback={shownFeedback}
      />}
      {attempt.data && <>
        <Body>{attempt.data.attemptNo}번째 도전 · 제출 {shownFeedback?.submittedCount ?? attempt.data.submittedCount}/{attempt.data.maxQuestionCount}{!stage.data && ` · HP ${shownFeedback?.hpAfter ?? attempt.data.hp}`}</Body>
        {attempt.data.status === 'ABANDONED' ? <>
          <Notice>포기한 응시예요. 지도에서 다시 도전할 수 있어요.</Notice>
          <LerenButton title="지도로 돌아가기" onPress={returnToMap} />
        </> : attempt.data.status !== 'IN_PROGRESS'
          ? <LerenButton title="저장된 결과 보기" onPress={() => openResult(attempt.data!.attemptId)} />
          : question && <>
            {boss && attempt.data.hp === 0 && !shownFeedback && <Notice>보스를 쓰러뜨렸어요! 이번 문항은 보너스 문제예요.</Notice>}
            <Heading>{question.title}</Heading>
            {question.choices.map((choice, index) => <LerenOption key={choice.id} number={index + 1} title={choice.content}
              state={choice.id === correctId ? 'correct' : choice.id === markedId ? shownFeedback ? 'wrong' : 'selected' : 'default'}
              disabled={action.busy || !!shownFeedback || !!retryProof}
              onPress={() => setSelection({ questionId: question.id, choiceId: choice.id })} />)}
            {shownFeedback ? <>
              <Notice tone={shownFeedback.isCorrect ? 'success' : 'error'}>{shownFeedback.isCorrect ? '정답입니다.' : '오답입니다.'}</Notice>
              {/* 새 문항에서 북마크와 해설을 초기화하면서 두 구성 요소의 키를 구분합니다. */}
              <ReviewBookmark key={`bookmark:${question.id}`} questionId={question.id} />
              <AnswerExplanations key={`explanations:${question.id}`} choices={question.choices} feedback={shownFeedback} />
              <LerenButton title={shownFeedback.status === 'IN_PROGRESS' ? '다음 문제' : '저장된 결과 보기'} onPress={() => {
                if (shownFeedback.status === 'IN_PROGRESS') attempt.reload(); else openResult(shownFeedback.attemptId, shownFeedback.growthBefore);
              }} />
            </> : <>
              <LerenButton title={retryProof ? '같은 답안 다시 전송' : '답 제출하기'} disabled={action.busy || (!selected && !retryProof)} loading={action.busy} onPress={() => { void submit(); }} />
              {!!retryProof && <Notice>이 답안의 저장 여부가 아직 확인되지 않았습니다. 같은 답으로 재시도하거나 응시를 다시 조회해 주세요.</Notice>}
              {!!retryProof && <LerenButton title="진행 상태 다시 확인" variant="secondary" disabled={action.busy} onPress={attempt.reload} />}
            </>}
          </>}
      </>}
    </>}
    {canAbandon && <LerenButton title="응시 포기" variant="secondary" disabled={action.busy || abandonment.busy} onPress={() => setConfirmAbandon(true)} />}
    <ConfirmDialog visible={confirmAbandon} title="응시를 포기할까요?"
      message="제출한 답안은 저장돼요. 다시 도전하면 새 응시가 시작돼요."
      cancelLabel="계속 풀기" confirmLabel="응시 포기" busy={abandonment.busy}
      onCancel={() => setConfirmAbandon(false)} onConfirm={() => { void abandon(); }}>
      {!!abandonment.error && <Notice tone="error">{abandonment.error}</Notice>}
    </ConfirmDialog>
    {!!action.error && <Notice tone="error">{action.error}</Notice>}
    <Body muted>문제마다 한 번씩 답을 제출할 수 있어요.</Body>
  </Screen>;
}

/** 채점이 끝난 문항의 보기 ID로 해설을 연결합니다. 새 문항의 전체 해설은 다시 접힌 상태로 시작합니다. */
function AnswerExplanations({ choices, feedback }: { choices: Question['choices']; feedback: Submission }) {
  const [expanded, setExpanded] = useState(false);
  const entries = feedback.choiceFeedbacks;
  const selectedReason = entries?.find(entry => entry.choiceId === feedback.choiceId)?.feedbackText;
  return <>
    {!feedback.isCorrect && !!selectedReason && <LerenCard title="내가 고른 보기가 틀린 이유" description={selectedReason} />}
    <LerenCard title="정답 해설" description={feedback.explanation ?? '등록된 해설이 없습니다.'} />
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
