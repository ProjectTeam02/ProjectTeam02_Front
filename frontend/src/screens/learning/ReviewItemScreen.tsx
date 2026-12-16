/** 복습 항목 상세. 원문과 유사 문항은 같은 오답 ID를 쓰고, 목록 복귀에는 버전에 독립적인 행 ID를 쓴다. */
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Screen from '../../components/ui/Screen';
import { ApiStatus } from '../../components/ui/ApiStatus';
import Reauthenticate from '../../components/ui/Reauthenticate';
import { Body, Notice, Progress } from '../../components/ui/Primitives';
import LerenButton from '../../components/common/LerenButton';
import ReviewBookmark from '../../components/game/ReviewBookmark';
import ReviewTutorLauncher from '../../components/game/ReviewTutorLauncher';
import { ReviewPanel, ReviewPanelBody, ReviewPanelTitle, ReviewSegments } from '../../components/game/ReviewFigmaUI';
import { useBackend, useBackendAction } from '../../hooks/useBackend';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { conceptDecoder, LEARNING_PATHS } from '../../services/learningApi';
import { reserveOverview, REVIEW, reviewAttempt, type ReviewItem } from '../../services/reviewApi';
import ReserveGenerationPanel from './ReserveGenerationPanel';

type Tab = 'original' | 'reserve';
type Props = {
  item: ReviewItem;
  conceptTitle: string;
  startOnReserve: boolean;
  onBack: () => void;
  onSaved: (bookmarked: boolean) => void;
  onStartRecommended: () => void;
  busy: boolean;
  error: string;
};

export default function ReviewItemScreen({ item, conceptTitle, startOnReserve, onBack, onSaved, onStartRecommended, busy, error }: Props) {
  const originalId = item.originalQuestionId;
  const [tab, setTab] = useState<Tab>(startOnReserve && originalId ? 'reserve' : 'original');
  const [expanded, setExpanded] = useState(false);
  const start = useBackendAction();
  const concept = useBackend(item.conceptId ? LEARNING_PATHS.concept(item.conceptId) : null, conceptDecoder);
  const title = concept.data?.title ?? conceptTitle;
  // 최신 버전의 보기와 실제로 틀린 원문을 섞지 않는다.
  const exactPreview = !originalId || originalId === item.questionId;
  const reserve = useBackend(tab === 'reserve' && originalId ? REVIEW.reserve(originalId) : null, reserveOverview);
  const progress = reserve.data;
  const reload = reserve.reload;
  const hasFocused = useRef(false);
  useFocusEffect(useCallback(() => {
    if (hasFocused.current) reload();
    hasFocused.current = true;
  }, [reload]));
  const lastReady = useRef<string | null>(null);
  // 승인과 진행률 조회 사이에 상태가 바뀔 수 있다. 이미 푼 작업의 READY에는 재조회를 반복하지 않는다.
  const refreshApproved = useCallback((requestId: string) => {
    if (lastReady.current === requestId) return;
    lastReady.current = requestId;
    reload();
  }, [reload]);

  const openSelected = async () => {
    if (!originalId || start.busy || busy) return;
    const path = tab === 'reserve' ? REVIEW.reserveStart(originalId) : REVIEW.originalStart(originalId);
    const attempt = await start.run(path, reviewAttempt, 'POST');
    if (attempt) {
      // 상세·응시는 같은 복습 탭의 하위 상태입니다. 결과에서 목록을 열 때 이전 상세가 남지 않게 합니다.
      router.replace({ pathname: '/review', params: {
        attemptId: attempt.attemptId, reserveFor: originalId,
        ...(item.reviewItemId && { itemId: item.reviewItemId }),
        ...(item.sourceStageId && { stageId: item.sourceStageId }),
      } });
    } else if (tab === 'reserve') reload();
  };

  const onTabPress = (path: string, navigate: () => void) => path === '/review' ? onBack() : navigate();
  // 원문·예비 문항 응시를 시작할 때 인증이 만료되면 중복 시작 대신 재로그인을 제공합니다.
  if (start.httpStatus === 401 || concept.httpStatus === 401 || reserve.httpStatus === 401) return <Screen title="문제 상세" tabs onBack={onBack} interceptBack onTabPress={onTabPress}>
    <Notice tone="error">복습을 시작하려면 다시 로그인해 주세요.</Notice>
    <Reauthenticate />
  </Screen>;
  return <Screen title="문제 상세" tabs onBack={onBack} interceptBack onTabPress={onTabPress}>
    {originalId && <ReviewSegments selected={tab} labels={{ original: '원래 문제', reserve: '유사 문항' }}
      onChange={value => {
        if (start.busy || busy || value === tab) return;
        if (value === 'reserve') reload();
        setTab(value);
      }} />}
    <Text style={s.concept}>{title}</Text>
    {tab === 'reserve' && originalId ? <>
      {reserve.status !== 'success' && <ApiStatus resource={reserve} label="유사 문항 진행률" />}
      {progress && <>
        {progress.prepared > 0 && <ReviewPanel tone="soft">
          <ReviewPanelTitle>{progress.completed} / {progress.prepared}문제 완료 · {progress.progress}%</ReviewPanelTitle>
          <Progress value={progress.progress / 100} />
        </ReviewPanel>}
        {progress.state === 'AVAILABLE' && (progress.nextQuestion || progress.attemptId) ? <>
          {progress.nextQuestion && <ReviewPanel>
            <ReviewPanelTitle>{progress.attemptId ? '풀고 있던 문제' : '다음에 풀 문제'}</ReviewPanelTitle>
            <ReviewPanelBody>{progress.nextQuestion.title}</ReviewPanelBody>
          </ReviewPanel>}
          <LerenButton title={progress.attemptId ? '유사 문항 이어 풀기' : '유사 문항 풀기'}
            loading={start.busy} onPress={() => void openSelected()} />
        </> : progress.state === 'EXHAUSTED' ?
          <ReserveGenerationPanel key={originalId} originalId={originalId} onReady={refreshApproved} />
          : <ReviewPanel tone="muted">
            <ReviewPanelTitle>{progress.state === 'EMPTY' ? '아직 유사 문항이 없어요' : '지금 풀 수 있는 유사 문항이 없어요'}</ReviewPanelTitle>
            <ReviewPanelBody>{progress.state === 'EMPTY' ? '이 개념의 문제가 준비되면 여기서 풀 수 있어요.' : '잠시 후 다시 확인하거나 원래 문제를 풀어 보세요.'}</ReviewPanelBody>
          </ReviewPanel>}
      </>}
      <LerenButton title="원래 문제 보기" variant="secondary" disabled={start.busy} onPress={() => setTab('original')} />
    </> : <>
      <ReviewPanel>
        <ReviewPanelTitle>{exactPreview ? item.title : '틀렸을 때의 원래 문제'}</ReviewPanelTitle>
        {!exactPreview && <ReviewPanelBody>문항이 수정됐어요. 다시 풀기를 누르면 당시의 문제와 보기가 열려요.</ReviewPanelBody>}
        {item.wrongCount > 0 && <ReviewPanelBody>지난 오답 {item.wrongCount}회</ReviewPanelBody>}
        {exactPreview && item.choices.length > 0 && <>
          <LerenButton title={expanded ? '보기 접기' : '문제 보기 펼치기'} variant="secondary" onPress={() => setExpanded(value => !value)} />
          {expanded && item.choices.map((choice, i) => <Text key={choice.id} style={s.choice}>{i + 1}  {choice.content}</Text>)}
        </>}
        <ReviewBookmark compact key={`${item.questionId}:${item.bookmarked}`} questionId={item.questionId} initial={item.bookmarked} onSaved={onSaved} />
      </ReviewPanel>
      {originalId ? <LerenButton title="원래 문제 다시 풀기" disabled={busy} loading={start.busy} onPress={() => void openSelected()} />
        : item.wrongCount > 0 && <Notice>지금은 이 오답의 원문을 불러올 수 없어요.</Notice>}
      {concept.data && <ReviewPanel tone="soft">
        <ReviewPanelTitle>개념 한 줄</ReviewPanelTitle>
        <ReviewPanelBody>{concept.data.shortDefinition ?? concept.data.summary ?? concept.data.title}</ReviewPanelBody>
      </ReviewPanel>}
      {concept.status === 'error' && <ApiStatus resource={concept} label="관련 개념" />}
      <ReviewTutorLauncher concept={concept.data?.title ?? item.conceptCode} conceptId={item.conceptId} stageId={item.sourceStageId} />
      <Body muted>추천 복습에서는 오답과 저장한 문제를 최대 5개까지 풀어요.</Body>
      <LerenButton title="추천 문제 복습 시작" variant={originalId ? 'secondary' : 'primary'}
        disabled={start.busy} loading={busy} onPress={onStartRecommended} />
    </>}
    {!!(start.error || error) && <Notice tone="error">{start.error || error}</Notice>}
  </Screen>;
}

const s = StyleSheet.create({
  concept: { ...TYPOGRAPHY.label, color: COLORS.primary, fontSize: 15 },
  choice: { ...TYPOGRAPHY.body, fontSize: 15, lineHeight: 23, padding: 10, borderWidth: 1, borderRadius: 9, borderColor: COLORS.line, color: COLORS.ink },
});
