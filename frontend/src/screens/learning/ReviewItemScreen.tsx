/** 원문과 유사 문항을 같은 상세에서 전환합니다. 서버에 승인된 문항만 시작합니다. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { router, useFocusEffect } from 'expo-router';
import Screen from '../../components/ui/Screen';
import { ApiStatus } from '../../components/ui/ApiStatus';
import { Body, Notice, Progress } from '../../components/ui/Primitives';
import LerenButton from '../../components/common/LerenButton';
import ReviewBookmark from '../../components/game/ReviewBookmark';
import { ReviewPanel, ReviewPanelBody, ReviewPanelTitle, ReviewPill, ReviewSegments } from '../../components/game/ReviewFigmaUI';
import ReviewTutorLauncher from '../../components/game/ReviewTutorLauncher';
import { useBackend, useBackendAction } from '../../hooks/useBackend';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { conceptDecoder, LEARNING_PATHS } from '../../services/learningApi';
import { generationStatus, reserveOverview, REVIEW, reviewAttempt, type ReviewGeneration, type ReviewItem } from '../../services/reviewApi';

const DETAIL_TABS = { original: '원래 문제', reserve: '유사 문항' } as const;
type Tab = keyof typeof DETAIL_TABS;

export default function ReviewItemScreen({ item, initialReserve, conceptTitle, onBack, onSaved, onRecommended, recommendedBusy, recommendedError }: {
  item: ReviewItem; initialReserve: boolean; conceptTitle?: string; onBack: () => void; onSaved: (saved: boolean) => void;
  onRecommended: () => void; recommendedBusy: boolean; recommendedError: string;
}) {
  const [tab, setTab] = useState<Tab>(initialReserve ? 'reserve' : 'original');
  const [showChoices, setShowChoices] = useState(false);
  const concept = useBackend(item.conceptId ? LEARNING_PATHS.concept(item.conceptId) : null, conceptDecoder);
  const action = useBackendAction();
  const title = concept.data?.title ?? conceptTitle;
  const original = item.originalQuestionId;
  const exactPreview = !original || original === item.questionId;

  const startOriginal = async () => {
    if (!original) return;
    const attempt = await action.run(REVIEW.original(original), reviewAttempt, 'POST');
    if (attempt) router.push({ pathname: '/review', params: { attemptId: attempt.attemptId, itemId: item.questionId } });
  };

  return <Screen title="문제 상세" onBack={onBack}>
    <ReviewSegments selected={tab} options={DETAIL_TABS} onChange={setTab} />
    {title && <ReviewPill>{title}</ReviewPill>}
    {tab === 'original' ? <>
      <Text style={styles.title}>{exactPreview ? item.title : '선택한 오답의 원래 문제'}</Text>
      {item.wrongCount > 0 && <Body muted>지난 오답 {item.wrongCount}회</Body>}
      {!exactPreview && <Body muted>틀렸을 때의 문제와 보기는 다시 풀기에서 확인할 수 있어요.</Body>}
      {exactPreview && item.choices.length > 0 && <>
        <LerenButton title={showChoices ? '보기 접기' : '문제 보기 펼치기'} variant="secondary" onPress={() => setShowChoices(value => !value)} />
        {showChoices && item.choices.map((choice, i) => <Text style={styles.choice} key={choice.id}>{i + 1}  {choice.content}</Text>)}
      </>}
      <ReviewBookmark compact questionId={item.questionId} initial={item.bookmarked} onSaved={onSaved} />
      {original && <LerenButton title="이 문제 다시 풀기" loading={action.busy} onPress={() => void startOriginal()} />}
      {!original && item.wrongCount > 0 && <Notice>현재 서버에서 이 오답의 원문을 제공하지 않아요.</Notice>}
      {!original && <LerenButton title="추천 복습 시작" loading={recommendedBusy} onPress={onRecommended} />}
      {(action.error || recommendedError) ? <Notice tone="error">{action.error || recommendedError}</Notice> : null}
      {concept.data && (
        <ReviewPanel tone="soft"><ReviewPanelTitle>개념 한 줄</ReviewPanelTitle>
          <ReviewPanelBody>{concept.data.shortDefinition ?? concept.data.summary ?? concept.data.title}</ReviewPanelBody></ReviewPanel>
      )}
      {concept.status === 'error' && <ApiStatus resource={concept} label="관련 개념" />}
      {item.conceptId && <ReviewTutorLauncher concept={title} conceptId={item.conceptId} stageId={item.sourceStageId} />}
    </> : original ? <Reserve key={original} questionId={original} sourceItemId={item.questionId} onOriginal={() => setTab('original')} />
      : <><ReviewPanel tone="muted"><ReviewPanelTitle>유사 문항을 확인할 수 없어요</ReviewPanelTitle>
        <ReviewPanelBody>{item.wrongCount > 0 ? '서버에서 이 오답의 원문이 제공되면 유사 문항을 확인할 수 있어요.' : '오답에 연결된 유사 문항만 제공돼요.'}</ReviewPanelBody>
      </ReviewPanel><LerenButton title="원래 문제 보기" variant="secondary" onPress={() => setTab('original')} /></>}
  </Screen>;
}

const JOB_COPY: Record<ReviewGeneration['status'], { title: string; description: string; tone: 'soft' | 'pending' | 'success' | 'error' }> = {
  ACCEPTED: { title: '새 문제를 만들고 있어요', description: '이 화면을 나가도 요청은 계속 진행돼요.', tone: 'soft' },
  GENERATING: { title: '새 문제를 만들고 있어요', description: '이 화면을 나가도 요청은 계속 진행돼요.', tone: 'soft' },
  PENDING_REVIEW: { title: '문제를 확인하고 있어요', description: '확인이 끝난 문제부터 풀 수 있어요.', tone: 'pending' },
  READY: { title: '새 문제가 준비됐어요', description: '확인이 끝난 문제를 바로 풀 수 있어요.', tone: 'success' },
  FAILED: { title: '문제를 준비하지 못했어요', description: '요청 상태를 다시 확인할 수 있어요.', tone: 'error' },
};

function Reserve({ questionId, sourceItemId, onOriginal }: { questionId: string; sourceItemId: string; onOriginal: () => void }) {
  const reserve = useBackend(REVIEW.reserve(questionId), reserveOverview);
  const generation = useBackend(reserve.status === 'success' ? REVIEW.generation(questionId) : null, generationStatus);
  const action = useBackendAction();
  const generationAction = useBackendAction();
  const key = useRef<string | undefined>(undefined);
  const readReady = useRef<string | undefined>(undefined);
  const didFocus = useRef(false);
  const reloadReserve = reserve.reload;
  const reloadGeneration = generation.reload;
  const progress = reserve.data;
  const job = generation.data;
  const copy = job ? JOB_COPY[job.status] : undefined;
  const canStart = progress?.state === 'AVAILABLE' && (!!progress.nextQuestion || !!progress.attemptId);
  const pending = job?.status === 'ACCEPTED' || job?.status === 'GENERATING' || job?.status === 'PENDING_REVIEW';
  const readyId = job?.status === 'READY' ? job.requestId : undefined;
  const canRequest = progress?.state === 'EXHAUSTED' && generation.status === 'success' && (!job || job.status === 'READY');

  // 재진입 시 진행도와 현재 생성 상태를 다시 읽고, 진행 중일 때만 주기적으로 확인합니다.
  useFocusEffect(useCallback(() => {
    if (didFocus.current) { reloadReserve(); reloadGeneration(); }
    didFocus.current = true;
  }, [reloadReserve, reloadGeneration]));
  useFocusEffect(useCallback(() => {
    if (!pending) return;
    const timer = setTimeout(reloadGeneration, job?.status === 'PENDING_REVIEW' ? 25000 : 8000);
    return () => clearTimeout(timer);
  }, [job?.status, pending, reloadGeneration]));

  useEffect(() => {
    if (readyId && readReady.current !== readyId) {
      readReady.current = readyId;
      reloadReserve();
    }
  }, [readyId, reloadReserve]);

  const start = async () => {
    const attempt = await action.run(REVIEW.reserveStart(questionId), reviewAttempt, 'POST');
    if (attempt) router.push({ pathname: '/review', params: { attemptId: attempt.attemptId, itemId: sourceItemId, lane: 'reserve' } });
    else reloadReserve();
  };
  const generate = async () => {
    if (!canRequest) return;
    // 응답이 유실된 요청은 같은 키를 재사용하고, 확인된 뒤에만 다음 명시적 요청에 새 키를 씁니다.
    key.current ??= randomUUID();
    const requested = await generationAction.run(REVIEW.generation(questionId), generationStatus, 'POST', undefined, key.current);
    if (requested) key.current = undefined;
    reloadGeneration();
  };

  if (!progress) return <ApiStatus resource={reserve} label="유사 문항" />;
  return <View style={styles.reserve}>
    <Text style={styles.title}>유사 문항</Text>
    <Body muted>{progress.prepared ? `${progress.completed} / ${progress.prepared}문제 완료` : '준비된 문항 없음'}</Body>
    {progress.prepared > 0 && <Progress value={progress.percent / 100} />}
    {copy && (job?.status !== 'READY' || canStart) && <ReviewPanel tone={copy.tone}>
      <ReviewPanelTitle>{copy.title}</ReviewPanelTitle><ReviewPanelBody>{copy.description}</ReviewPanelBody>
    </ReviewPanel>}
    {canStart && <>
      {!copy && <ReviewPanel tone="soft"><ReviewPanelTitle>같은 개념, 새 예시</ReviewPanelTitle>
        <ReviewPanelBody>같은 개념을 다른 문제로 확인해요.</ReviewPanelBody></ReviewPanel>}
      {progress.nextQuestion && <ReviewPanel tone="muted">
        <ReviewPanelTitle>{progress.attemptId ? '풀고 있던 문제' : '다음에 풀 문제'}</ReviewPanelTitle>
        <ReviewPanelBody>{progress.nextQuestion.title}</ReviewPanelBody>
      </ReviewPanel>}
      <LerenButton title={progress.attemptId ? '이어서 풀기' : job?.status === 'READY' ? '새 문제 풀기' : '유사 문항 풀기'}
        onPress={() => void start()} loading={action.busy} />
    </>}
    {progress.state === 'EMPTY' && <ReviewPanel tone="muted"><ReviewPanelTitle>아직 유사 문항이 없어요</ReviewPanelTitle>
      <ReviewPanelBody>원래 문제로 돌아가 복습할 수 있어요.</ReviewPanelBody></ReviewPanel>}
    {(progress.state === 'UNAVAILABLE' || (progress.state === 'AVAILABLE' && !canStart)) &&
      <ReviewPanel tone="muted"><ReviewPanelTitle>지금 풀 수 있는 유사 문항이 없어요</ReviewPanelTitle>
        <ReviewPanelBody>잠시 후 다시 조회하거나 원래 문제를 복습해 보세요.</ReviewPanelBody></ReviewPanel>}
    {progress.state === 'EXHAUSTED' && !pending && job?.status !== 'FAILED' &&
      <ReviewPanel tone="success"><ReviewPanelTitle>준비된 문항을 모두 풀었어요</ReviewPanelTitle>
        <ReviewPanelBody>같은 개념을 연습할 새 문제를 요청할 수 있어요.</ReviewPanelBody></ReviewPanel>}
    {canRequest && <LerenButton title="새 문제 요청" loading={generationAction.busy} onPress={() => void generate()} />}
    {(pending || job?.status === 'FAILED') && <LerenButton title="요청 상태 다시 확인" variant="secondary" onPress={reloadGeneration} />}
    {progress.state !== 'EMPTY' && generation.status !== 'success' && <ApiStatus resource={generation} label="새 문제 요청 상태" />}
    {(action.error || generationAction.error) ? <Notice tone="error">{action.error || generationAction.error}</Notice> : null}
    <LerenButton title="원래 문제 보기" variant="secondary" onPress={onOriginal} />
  </View>;
}

const styles = StyleSheet.create({
  title: { ...TYPOGRAPHY.title, color: COLORS.ink },
  choice: { ...TYPOGRAPHY.small, borderWidth: 1, borderColor: COLORS.line, borderRadius: 12, padding: 14, color: COLORS.ink },
  reserve: { gap: 12 },
});
