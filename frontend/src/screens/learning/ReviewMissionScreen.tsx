/** 원문·유사·추천 복습이 공유하는 풀이, 서버 피드백과 완료 화면입니다. */
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Screen from '../../components/ui/Screen';
import { ApiStatus } from '../../components/ui/ApiStatus';
import { Body, LinkRow, Notice, Progress } from '../../components/ui/Primitives';
import LerenButton from '../../components/common/LerenButton';
import LerenOption from '../../components/common/LerenOption';
import ReviewBookmark from '../../components/game/ReviewBookmark';
import { ReviewCompletion, ReviewPanel, ReviewPanelBody, ReviewPanelTitle, ReviewPill } from '../../components/game/ReviewFigmaUI';
import ReviewTutorLauncher from '../../components/game/ReviewTutorLauncher';
import { useAuth } from '../../context/AuthContext';
import { useBackend, useBackendAction } from '../../hooks/useBackend';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { conceptDecoder, LEARNING_PATHS } from '../../services/learningApi';
import { loadAttemptItems, REVIEW, reviewAttempt, type ReviewAttempt, type ReviewItem } from '../../services/reviewApi';

type Source = { sourceItemId?: string; lane?: 'reserve' };
export default function ReviewMissionScreen({ attemptId, ...source }: Source & { attemptId: string }) {
  const resource = useBackend(REVIEW.attempt(attemptId), reviewAttempt);
  if (resource.data && resource.data.status !== 'ABANDONED') {
    return <Mission key={resource.data.attemptId} initial={resource.data} reload={resource.reload} {...source} />;
  }
  return <Screen title="복습 문제">
    {resource.data?.status === 'ABANDONED'
      ? <Notice>종료된 복습 응시예요. 복습 노트에서 다시 시작해 주세요.</Notice>
      : <ApiStatus resource={resource} label="복습 응시" />}
    <LerenButton title="복습 노트로 돌아가기" variant="secondary" onPress={() => router.replace('/review')} />
  </Screen>;
}

function Mission({ initial, reload, sourceItemId, lane }: Source & { initial: ReviewAttempt; reload: () => void }) {
  const { session } = useAuth();
  const token = session?.accessToken;
  const [attempt, setAttempt] = useState(initial);
  const [listState, setListState] = useState<{ token: string; items: Record<string, ReviewItem>; error?: string }>();
  const [selected, setSelected] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [feedbackId, setFeedbackId] = useState<string | null>(null);
  const [bookmarks, setBookmarks] = useState<Record<string, boolean>>({});
  const [showConcept, setShowConcept] = useState(false);
  const action = useBackendAction();
  const similar = lane === 'reserve' || initial.reviewType === 'RESERVE';
  const current = listState && listState.token === token ? listState : undefined;

  useEffect(() => {
    if (!token || similar || initial.status === 'COMPLETED') return;
    const controller = new AbortController();
    // 일반 복습에서만 노트의 북마크 상태와 이전 응답의 문항 본문을 보조로 읽습니다.
    loadAttemptItems(token, initial.answers.map(a => a.questionId), controller.signal).then(
      items => { if (!controller.signal.aborted) setListState({ token, items }); },
      error => { if (!controller.signal.aborted) setListState({ token, items: {}, error: error instanceof Error ? error.message : '복습 문항을 불러오지 못했어요.' }); },
    );
    return () => controller.abort();
  }, [token, initial, similar]);

  const feedback = attempt.answers.find(a => a.submissionId === feedbackId);
  const displayed = feedback ?? attempt.answers.find(a => a.choiceId === null);
  const item = displayed ? current?.items[displayed.questionId] : undefined;
  const question = displayed?.question ?? item;
  const conceptId = question?.conceptId ?? null;
  const concept = useBackend(conceptId ? LEARNING_PATHS.concept(conceptId) : null, conceptDecoder);
  const checked = question ? bookmarks[question.questionId] ?? item?.bookmarked : undefined;
  const gradedChoice = feedback && question?.choices.find(choice => choice.id === feedback.choiceId);
  const showRelated = () => {
    if (sourceItemId) router.replace({ pathname: '/review', params: { itemId: sourceItemId, lane: 'reserve' } });
    else router.replace('/review');
  };
  const goBack = () => { if (router.canGoBack()) router.back(); else router.replace('/review'); };
  const submit = async () => {
    if (!displayed || !selected || feedback || action.busy) return;
    // 응답이 유실되면 동일 슬롯과 같은 답안을 전송해 중복 채점을 막습니다.
    setSent(true);
    const updated = await action.run(REVIEW.answers(attempt.attemptId), reviewAttempt, 'POST', {
      submissionId: displayed.submissionId, questionId: displayed.questionId, choiceId: selected,
    });
    if (updated) { setAttempt(updated); setFeedbackId(displayed.submissionId); setShowConcept(false); }
  };
  const next = () => { setFeedbackId(null); setSelected(null); setSent(false); setShowConcept(false); };

  if (!feedback && attempt.status === 'COMPLETED') return <Screen title="복습 결과" onBack={goBack}>
    <ReviewCompletion>{attempt.submitted}문제 완료 · {attempt.correct}문제 정답</ReviewCompletion>
    <LerenButton title="복습 노트로 돌아가기" onPress={() => router.replace('/review')} />
    {sourceItemId && <LerenButton title={similar ? '유사 문항 진행 상황 보기' : '유사 문항 보기'} variant="secondary" onPress={showRelated} />}
    <LinkRow title="개념별 학습 기록 보기" onPress={() => router.push({ pathname: '/statistics', params: { tab: 'concepts' } })} />
  </Screen>;

  const bookmark = question && !similar && <ReviewBookmark compact key={question.questionId} questionId={question.questionId}
    initial={checked} onSaved={value => setBookmarks(state => ({ ...state, [question.questionId]: value }))} />;

  return <Screen title={feedback ? '답과 해설' : '복습 문제'} onBack={goBack}
    footer={question ? <LerenButton title={feedback ? (attempt.status === 'COMPLETED' ? '결과 보기' : '다음 문제') : sent ? '같은 답안 다시 전송' : '정답 확인'}
      disabled={!feedback && !selected} loading={action.busy} onPress={feedback ? next : () => void submit()} /> : undefined}>
    {question && displayed ? feedback ? <>
      <ReviewPanel tone={feedback.isCorrect ? 'success' : 'error'}>
        <ReviewPanelTitle>{feedback.isCorrect ? '맞았어요!' : '다시 확인해 볼까요?'}</ReviewPanelTitle>
        <ReviewPanelBody>{feedback.isCorrect ? '정답의 이유를 확인해요.' : '해설에서 정답의 이유를 봐요.'}</ReviewPanelBody>
      </ReviewPanel>
      <Text style={s.questionTitle}>{question.title}</Text>
      {gradedChoice && <ReviewPanel tone={feedback.isCorrect ? 'success' : 'muted'}>
        <ReviewPanelBody>{feedback.isCorrect ? '정답' : '제출한 답'}</ReviewPanelBody><ReviewPanelTitle>{gradedChoice.content}</ReviewPanelTitle>
      </ReviewPanel>}
      <ReviewPanelTitle>왜 이 답일까요?</ReviewPanelTitle>
      <ReviewPanelBody>{feedback.explanation ?? '서버에서 별도의 문제 해설을 제공하지 않았어요.'}</ReviewPanelBody>
      {bookmark}
      {conceptId && <ReviewTutorLauncher concept={concept.data?.title} conceptId={conceptId} stageId={item?.sourceStageId} />}
    </> : <>
      <View style={s.progressRow}>
        <ReviewPill>{similar ? '유사 문항' : initial.reviewType === 'SINGLE' ? '원문' : `복습 문제 ${displayed.order} / ${attempt.count}`}</ReviewPill>
        {concept.data && <Text style={s.concept}>{concept.data.title}</Text>}
      </View>
      {attempt.count > 1 && <Progress value={displayed.order / attempt.count} />}
      <Text style={s.questionTitle}>{question.title}</Text>
      <Body muted>답을 하나 골라 주세요.</Body>
      <View style={s.options}>
        {question.choices.map((choice, i) => <LerenOption key={choice.id} number={i + 1} title={choice.content}
          state={choice.id === selected ? 'selected' : 'default'} disabled={sent || action.busy} onPress={() => setSelected(choice.id)} />)}
      </View>
      {bookmark}
      {concept.data && <>
        <LinkRow title={showConcept ? '개념 설명 닫기' : '개념 다시 보기'} onPress={() => setShowConcept(value => !value)} />
        {showConcept && <ReviewPanel tone="soft"><ReviewPanelTitle>{concept.data.title}</ReviewPanelTitle>
          <ReviewPanelBody>{concept.data.shortDefinition ?? concept.data.summary ?? '제공된 개념 설명이 없어요.'}</ReviewPanelBody></ReviewPanel>}
      </>}
      <LinkRow title="문제로 돌아가기" onPress={goBack} />
    </> : !similar && !current ? <View style={s.progressRow}><ActivityIndicator color={COLORS.primary} /><Body muted>복습 문제를 불러오는 중이에요.</Body></View> : <>
      <Notice tone="error">{current?.error ?? '배정된 문항을 찾지 못했어요. 다시 불러와 주세요.'}</Notice>
      <LerenButton title="복습 문항 다시 조회" variant="secondary" onPress={reload} />
    </>}
    {!!action.error && <>
      <Notice tone="error">{action.error}</Notice>
      <LerenButton title="서버 저장 상태 다시 확인" variant="secondary" onPress={reload} />
    </>}
  </Screen>;
}

const s = StyleSheet.create({
  progressRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  concept: { ...TYPOGRAPHY.small, color: COLORS.primary, textAlign: 'right', flexShrink: 1 },
  questionTitle: { ...TYPOGRAPHY.title, color: COLORS.ink, marginTop: 8 },
  options: { gap: 10 },
});
