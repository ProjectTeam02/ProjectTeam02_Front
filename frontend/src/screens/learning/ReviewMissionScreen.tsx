/** Figma 22-03~07, 22-10~11, 22-15~18: 복습 응시·채점·해설·결과. */
import { useEffect, useLayoutEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View, type ScrollView } from 'react-native';
import LoadingSkeleton from '../../components/ui/LoadingSkeleton';
import LearningReferences from '../../components/game/LearningReferences';
import { router } from 'expo-router';
import Screen from '../../components/ui/Screen';
import { returnToTab } from '../../components/ui/NavigationMotion';
import { ApiStatus } from '../../components/ui/ApiStatus';
import Reauthenticate from '../../components/ui/Reauthenticate';
import { Notice, Progress } from '../../components/ui/Primitives';
import LerenButton from '../../components/common/LerenButton';
import LerenOption from '../../components/common/LerenOption';
import ReviewBookmark from '../../components/game/ReviewBookmark';
import ReviewTutorLauncher from '../../components/game/ReviewTutorLauncher';
import { ChartNoAxesColumn, CheckCircle2 } from 'lucide-react-native';
import { ReviewGreeting, ReviewHero, ReviewPanel, ReviewPanelBody, ReviewPanelTitle, ReviewRow } from '../../components/game/ReviewFigmaUI.tsx';
import ReviewStats from '../../components/game/ReviewStats';
import { useAuth } from '../../context/AuthContext';
import { useBackend, useBackendAction } from '../../hooks/useBackend';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { COLORS, LAYOUT, TYPOGRAPHY } from '../../constants/theme';
import { conceptDecoder, LEARNING_PATHS } from '../../services/learningApi';
import { BackendError } from '../../services/backend';
import { loadAttemptItems, recoverReviewAnswer, REVIEW, reviewAttempt, type PendingReviewAnswer, type ReviewAttempt, type ReviewItem } from '../../services/reviewApi';
import ReserveGenerationPanel from './ReserveGenerationPanel';
import useReserveProgress from './useReserveProgress';
import { continueReserve, hasNextReserve, reservePosition, reviewTotals, type Continuation, type ReviewTotals } from './reserveSession';

// 응시 ID와 원문 ID는 별개다. 목록에 돌아올 때는 북마크로 바뀌지 않는 복습 항목 ID를 우선한다.
type ReviewSource = { originalId?: string; itemId?: string; stageId?: string; onBack: () => void };

/** 하단 복습 탭은 목록으로, 상단·기기 뒤로가기는 응시를 시작한 화면으로 돌아갑니다. */
const returnToNotebook = () => router.replace('/review');
export const missionNavigation = {
  interceptBack: true,
  onBack: returnToNotebook,
  onTabPress(path: string, navigate: () => void) {
    if (path === '/review') returnToNotebook();
    else navigate();
  },
};

/** 문제·채점·결과가 바뀔 때만 처음으로 이동합니다. 북마크와 개념 펼치기는 읽던 위치를 유지합니다. */
function ReviewStep({ title, step, children, footer, onBack }: {
  title: string; step: string; children: ReactNode; footer?: ReactNode; onBack: () => void;
}) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const reduced = useReducedMotion();
  const [entrance] = useState(() => new Animated.Value(1));
  useLayoutEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [step]);
  useLayoutEffect(() => {
    if (reduced) { entrance.setValue(1); return; }
    entrance.setValue(0);
    const animation = Animated.timing(entrance, {
      toValue: 1, duration: 180, easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web', isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [step, reduced, entrance]);
  return <Screen title={title} back tabs scrollRef={scroll} footer={footer} {...missionNavigation} onBack={onBack}>
    <Animated.View style={{ gap: LAYOUT.gap, opacity: entrance.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }),
      transform: [{ translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }}>
      {children}
    </Animated.View>
  </Screen>;
}

export default function ReviewMissionScreen({ attemptId, ...source }: ReviewSource & { attemptId: string }) {
  // 유사 문항은 한 문제마다 별도 응시다. 같은 화면에서 이어갈 때만 시작 응답과 이전 점수를 넘긴다.
  const [series, setSeries] = useState<Continuation | null>(null);
  const carried = series?.attempt.attemptId === attemptId ? series : null;
  const advance = (next: Continuation) => {
    setSeries(next);
    router.setParams({ attemptId: next.attempt.attemptId });
  };
  return <ReviewRound key={attemptId} attemptId={attemptId} carried={carried} advance={advance} {...source} />;
}

function ReviewRound({ attemptId, carried, advance, ...source }: ReviewSource & {
  attemptId: string; carried: Continuation | null; advance: (next: Continuation) => void;
}) {
  // 경로가 갱신되기 전에 다음 응시가 도착해도 기존 해설을 다시 조회하거나 지우지 않는다.
  const [started, setStarted] = useState(carried?.attempt);
  const [previous] = useState(carried?.previous);
  const resource = useBackend(started ? null : REVIEW.attempt(attemptId), reviewAttempt);
  const initial = started ?? resource.data;
  // 재조회 동안 Mission이 내려가도 직전 제출 ID는 해당 응시 화면에 남긴다.
  const [pending, setPending] = useState<PendingReviewAnswer | null>(null);
  if (initial && initial.status !== 'ABANDONED') {
    return <Mission key={initial.attemptId} initial={initial} reload={() => { setStarted(undefined); resource.reload(); }}
      advance={advance} previous={previous}
      pending={pending} setPending={setPending} {...source} />;
  }
  return <Screen title="복습 문제" back tabs {...missionNavigation} onBack={source.onBack}>
    {resource.data?.status === 'ABANDONED'
      ? <Notice>종료된 복습 응시예요. 복습 노트에서 다시 시작해 주세요.</Notice>
      : <ApiStatus resource={resource} label="복습 응시" />}
    <LerenButton title="복습 노트로 돌아가기" variant="secondary" onPress={returnToNotebook} />
  </Screen>;
}

function Mission({ initial, reload, pending, setPending, originalId, itemId, stageId, previous, advance, onBack }: ReviewSource & {
  initial: ReviewAttempt; reload: () => void;
  previous?: ReviewTotals; advance: (next: Continuation) => void;
  pending: PendingReviewAnswer | null; setPending: (value: PendingReviewAnswer | null) => void;
}) {
  const { session } = useAuth();
  const token = session?.accessToken;
  const isReserve = initial.reviewType === 'RESERVE';
  const [attempt, setAttempt] = useState(initial);
  const [loadResult, setLoadResult] = useState<{
    token: string;
    initial: ReviewAttempt;
    retry: number;
    items: Record<string, ReviewItem> | null;
    bookmarks?: Record<string, boolean>;
    error: string;
    expired?: boolean;
  } | null>(null);
  const [recovery] = useState(() => recoverReviewAnswer(initial, pending));
  const [selected, setSelected] = useState<string | null>(recovery?.retryChoice ?? null);
  const [sent, setSent] = useState(!!recovery?.retryChoice);
  const [feedbackId, setFeedbackId] = useState<string | null>(recovery?.feedbackId ?? null);
  const [bookmarks, setBookmarks] = useState<Record<string, boolean>>({});
  const [showConcept, setShowConcept] = useState(false);
  const [showSaved, setShowSaved] = useState(false);
  // 마지막 제출이 완료된 직후에만 알립니다. 과거 결과를 다시 열면 안내를 반복하지 않습니다.
  useEffect(() => {
    if (!showSaved) return;
    const timer = setTimeout(() => setShowSaved(false), 2600);
    return () => clearTimeout(timer);
  }, [showSaved]);
  const [retry, setRetry] = useState(0);
  const currentLoad = loadResult &&
    loadResult.token === token &&
    loadResult.initial === initial &&
    loadResult.retry === retry
    ? loadResult : null;
  const items = currentLoad?.items ?? null;
  const loadError = currentLoad?.error ?? '';
  const action = useBackendAction();
  const startNext = useBackendAction();
  const { reserve, refreshApproved, focused } = useReserveProgress(isReserve ? originalId : null);
  const position = reservePosition(attempt, reserve.data);
  const totals = reviewTotals(attempt, previous);
  const [nextError, setNextError] = useState('');

  // 복습 노트에서 오답·북마크 상태를 읽고, 이전 응답에 문항 본문이 없는 경우에도 사용합니다.
  useEffect(() => {
    if (!token || isReserve || (initial.status === 'COMPLETED' && !recovery?.feedbackId)) return;
    const controller = new AbortController();
    loadAttemptItems(token, initial.answers.map(a => a.questionId), controller.signal)
      .then(({ items, bookmarks }) => {
        if (!controller.signal.aborted) {
          setLoadResult({ token, initial, retry, items, bookmarks, error: '' });
        }
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setLoadResult({
            token, initial, retry, items: null, expired: cause instanceof BackendError && cause.status === 401,
            error: cause instanceof Error ? cause.message : '복습 문항을 불러오지 못했어요.',
          });
        }
      });
    return () => controller.abort();
  }, [token, initial, isReserve, retry, recovery]);

  const feedback = attempt.answers.find(a => a.submissionId === feedbackId);
  const answer = feedback ?? attempt.answers.find(a => a.choiceId === null);
  const item = answer && items?.[answer.questionId];
  // 채점에 사용되는 보기 순서는 응시 응답에 저장된 순서를 우선합니다.
  const question = answer?.question ?? item;
  const concept = useBackend(question?.conceptId ? LEARNING_PATHS.concept(question.conceptId) : null, conceptDecoder);
  const conceptTitle = concept.data?.title ?? '복습';
  const checked = question ? bookmarks[question.questionId] ?? currentLoad?.bookmarks?.[question.questionId] : undefined;
  const submittedChoice = feedback && question?.choices.find(choice => choice.id === feedback.choiceId);
  const lastSubmitted = attempt.answers.filter(a => a.choiceId !== null).at(-1);
  const returnToReserve = () => {
    if (originalId) router.replace({ pathname: '/review', params: { reserveFor: originalId, ...(itemId && { itemId }) } });
    else returnToNotebook();
  };

  const submit = async () => {
    if (!answer || !selected || feedback || action.busy) return;
    // 응답이 유실되었을 때도 submissionId, choiceId를 그대로 재전송해 중복 채점을 방지합니다.
    setSent(true);
    const updated = await action.run(REVIEW.answers(attempt.attemptId), reviewAttempt, 'POST', {
      submissionId: answer.submissionId,
      questionId: answer.questionId,
      choiceId: selected,
    });
    if (updated) {
      setAttempt(updated);
      setFeedbackId(answer.submissionId);
      setShowConcept(false);
      if (isReserve && originalId) reserve.reload();
    }
  };

  const openNextReserve = async () => {
    if (!originalId || !hasNextReserve(attempt, reserve.data) || reserve.refreshing || startNext.busy) return;
    setNextError('');
    const started = await startNext.run(REVIEW.reserveStart(originalId), reviewAttempt, 'POST');
    if (!focused.current) return;
    const continuation = started && continueReserve(attempt, started, previous);
    if (continuation) {
      advance(continuation);
      return;
    }
    if (started) setNextError('다음 유사 문항을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.');
    reserve.reload();
  };

  const recheck = () => {
    if (!answer || !selected || action.busy) return;
    setPending({ attemptId: attempt.attemptId, submissionId: answer.submissionId, questionId: answer.questionId, choiceId: selected });
    reload();
  };

  const next = () => {
    setPending(null);
    setShowSaved(attempt.status === 'COMPLETED');
    setFeedbackId(null);
    setSelected(null);
    setSent(false);
    setShowConcept(false);
  };

  // 서버에서 인증 만료를 알렸다면 답안 재전송보다 세션 복구를 먼저 안내합니다.
  if (action.httpStatus === 401 || startNext.httpStatus === 401 || currentLoad?.expired || concept.httpStatus === 401) {
    return <Screen title="복습 문제" tabs {...missionNavigation} onBack={onBack}>
      <Notice tone="error">복습을 계속하려면 다시 로그인해 주세요.</Notice>
      <Reauthenticate />
    </Screen>;
  }

  // 마지막 문제의 해설을 읽고 '복습 결과 확인'을 눌러야 결과 화면으로 넘어갑니다.
  if (!feedback && attempt.status === 'COMPLETED') return <ReviewStep title="복습 결과" step="result" onBack={onBack} footer={showSaved &&
    <View pointerEvents="none" style={s.toast}>
      <CheckCircle2 color="#8FE6C2" size={20} />
      <Text accessibilityLiveRegion="polite" style={s.toastText}>복습 결과를 저장했어요</Text>
    </View>}>
    <ReviewGreeting title={isReserve ? '유사 문항 복습을 마쳤어요!' : '복습을 마쳤어요!'} complete />
    {isReserve && <Text style={s.progressLabel}>이번에 푼 유사 문항</Text>}
    <ReviewStats count={totals.submitted} correct={totals.correct} />
    {isReserve && originalId && (reserve.data?.state === 'EXHAUSTED'
      ? <ReserveGenerationPanel originalId={originalId} onReady={refreshApproved} checkingProgress={reserve.refreshing} />
      : reserve.status !== 'success' && <ApiStatus resource={reserve} label="유사 문항 진행률" />)}
    <View style={s.statLink}>
      <ReviewRow title="나의 학습 통계" icon={<ChartNoAxesColumn size={19} color={COLORS.primary} />}
        last onPress={() => router.push('/statistics')} />
    </View>
    {originalId && <LerenButton title="유사 문항 보기" variant={reserve.data?.state === 'EXHAUSTED' ? 'secondary' : 'primary'} onPress={returnToReserve} />}
    <LerenButton title="복습 노트로 돌아가기" variant={originalId ? 'secondary' : 'primary'} onPress={returnToNotebook} />
    <LerenButton title="홈으로 돌아가기" variant="secondary" onPress={() => returnToTab('/home')} />
  </ReviewStep>;

  // 긴 지문과 해설에서도 제출/다음 버튼은 하단 탭 위에 고정합니다.
  const checking = isReserve && originalId && (reserve.status === 'loading' || reserve.refreshing);
  const footer = question && (!feedback
    ? <LerenButton title={sent ? '같은 답안 다시 전송' : '답안 제출'} disabled={!selected || action.busy}
      loading={action.busy} onPress={() => void submit()} />
    : checking ? <LerenButton title="남은 문항 확인 중" loading />
    : hasNextReserve(attempt, reserve.data)
      ? <LerenButton title="다음 유사 문항 풀기" loading={startNext.busy} onPress={() => void openNextReserve()} />
      : <LerenButton title={attempt.status === 'COMPLETED' ? '복습 결과 확인' : '다음 복습 문제'} onPress={next} />);
  return <ReviewStep title={isReserve ? '유사 문항' : concept.data?.title ? `${conceptTitle} 복습` : '복습 문제'} footer={footer} onBack={onBack}
    step={feedback ? `feedback:${feedback.submissionId}` : `question:${answer?.submissionId}`}>
    {answer && (isReserve ? !!position : !feedback) && <View style={s.progressBox}>
      <View style={s.progressRow}>
        <Text style={s.progressLabel}>{isReserve ? '유사 문항' : '복습 문제'}</Text>
        <Text style={s.progressCount}>{position?.order ?? answer.order} / {position?.count ?? attempt.count}</Text>
      </View>
      <Progress value={(position?.order ?? answer.order) / Math.max(1, position?.count ?? attempt.count)} />
    </View>}

    {question ? <>
      {!feedback && <>
        <Text style={s.questionTitle}>{question.title}</Text>
        <View style={s.options} accessibilityRole="radiogroup">
          {question.choices.map((choice, i) => <LerenOption key={choice.id} number={i + 1} title={choice.content}
            state={choice.id === selected ? 'selected' : 'default'}
            disabled={sent || action.busy} singleChoice
            onPress={() => setSelected(choice.id)} />)}
        </View>
        {!isReserve && <View style={s.bookmarkArea}>
          <ReviewBookmark compact key={question.questionId} questionId={question.questionId} initial={checked}
            onSaved={value => setBookmarks(state => ({ ...state, [question.questionId]: value }))} />
        </View>}
        <Text style={s.help}>정답을 고른 뒤 제출해 주세요.</Text>
        <LerenButton title={showConcept ? '개념 설명 닫기' : '개념 다시 보기'} variant="secondary" onPress={() => setShowConcept(v => !v)} />
        {showConcept && <ReviewPanel tone="soft">
          <ReviewPanelTitle>{concept.data?.title ?? '관련 학습 개념'}</ReviewPanelTitle>
          <ReviewPanelBody>{concept.data?.shortDefinition ?? concept.data?.summary ?? '개념 설명을 불러오는 중이거나 제공되지 않았어요.'}</ReviewPanelBody>
        </ReviewPanel>}
        {item && <ReviewPanel tone="muted">
          <ReviewPanelTitle>이전 학습 기록 · 오답 / 헷갈림 체크</ReviewPanelTitle>
          <ReviewPanelBody>
            {item.wrongCount > 0 ? `과거 오답 ${item.wrongCount}회` : '저장된 오답 횟수 없음'} · {checked ? '헷갈림 체크됨' : '헷갈림 미체크'}
          </ReviewPanelBody>
        </ReviewPanel>}
      </>}

      {feedback && <>
        <ReviewHero title={feedback.isCorrect ? '정답이에요!' : '다시 기억해 봐요'}
          description={feedback.isCorrect ? `${conceptTitle} 개념을 잘 확인했어요.` : '문제의 해설을 읽고 관련 개념을 다시 확인해요.'}
          character={false} correct={feedback.isCorrect === true} />
        <ReviewPanel>
          <ReviewPanelTitle>{question.title}</ReviewPanelTitle>
          {submittedChoice && <ReviewPanelBody>내가 고른 답 · {submittedChoice.content}</ReviewPanelBody>}
        </ReviewPanel>
        <ReviewPanel tone="soft">
          <ReviewPanelTitle>문제 해설</ReviewPanelTitle>
          <ReviewPanelBody>{feedback.explanation ?? '서버에서 별도의 문제 해설을 제공하지 않았어요.'}</ReviewPanelBody>
          <LearningReferences sources={feedback.sources} />
        </ReviewPanel>
        <ReviewPanel tone="muted">
          <ReviewPanelTitle>다시 기억해요</ReviewPanelTitle>
          <ReviewPanelBody>{concept.data?.summary ?? concept.data?.shortDefinition ?? '관련 경제 개념을 확인하고 다음 복습 문제로 넘어가 보세요.'}</ReviewPanelBody>
        </ReviewPanel>
        <ReviewTutorLauncher concept={concept.data?.title ?? item?.conceptCode}
          conceptId={question.conceptId} stageId={item?.sourceStageId ?? stageId} />
        {reserve.status === 'error' && <ApiStatus resource={reserve} label="남은 유사 문항" />}
        {!!(startNext.error || nextError) && <Notice tone="error">{startNext.error || nextError}</Notice>}
        {!isReserve && <>
          <View style={s.bookmarkArea}>
            <ReviewBookmark compact key={question.questionId} questionId={question.questionId} initial={checked}
              onSaved={value => setBookmarks(state => ({ ...state, [question.questionId]: value }))} />
          </View>
          <Text style={s.help}>체크한 문항은 재풀이 정답만으로 자동 해제되지 않아요.</Text>
        </>}
      </>}
    </> : !isReserve && !loadError && !items ? <LoadingSkeleton label="복습 문제를 불러오는 중이에요." rows={2} />
      : <>
        <Notice tone="error">{loadError || '배정된 문항을 찾지 못했어요. 다시 불러와 주세요.'}</Notice>
        <LerenButton title="복습 문항 다시 조회" variant="secondary" onPress={() => { setRetry(v => v + 1); reload(); }} />
      </>}

    {sent && !feedback && !action.busy && <>
      <Notice tone="error">{action.error || '아직 답안 저장을 확인하지 못했어요. 잠시 후 다시 확인하거나 같은 답안을 보내 주세요.'}</Notice>
      <LerenButton title="서버 저장 상태 다시 확인" variant="secondary" onPress={recheck} />
    </>}
    {lastSubmitted && !feedback && attempt.submitted > 0 && <Text style={s.help}>현재 복습에서 앞서 답변한 {attempt.submitted}개 문항이 저장되어 있어요.</Text>}
  </ReviewStep>;
}

const s = StyleSheet.create({
  toast: { alignSelf: 'center', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 10, paddingHorizontal: 15, borderRadius: 15, backgroundColor: '#24334F' },
  toastText: { ...TYPOGRAPHY.small, color: COLORS.surface, flexShrink: 1 },
  statLink: { borderWidth: 1, borderColor: COLORS.line, borderRadius: 13 },
  progressBox: { gap: 9, marginBottom: 2 },
  progressRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  progressLabel: { ...TYPOGRAPHY.label, fontSize: 16, lineHeight: 23, color: COLORS.ink },
  progressCount: { ...TYPOGRAPHY.label, fontSize: 14, lineHeight: 23, color: COLORS.primary },
  questionTitle: { ...TYPOGRAPHY.heading, fontSize: 20, lineHeight: 29, color: COLORS.ink },
  options: { gap: 8 },
  bookmarkArea: { backgroundColor: '#E9EFFF', borderRadius: 13, padding: 4 },
  help: { ...TYPOGRAPHY.small, fontSize: 12, lineHeight: 19, color: COLORS.muted },
});

