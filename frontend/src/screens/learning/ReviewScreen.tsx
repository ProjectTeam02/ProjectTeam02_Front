/** Figma 22-01, 22-02, 22-08~09, 22-12~14: 복습 노트 및 필터. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Screen from '../../components/ui/Screen';
import { ApiStatus } from '../../components/ui/ApiStatus';
import { Body, Heading, LinkRow, Notice, Progress } from '../../components/ui/Primitives';
import LerenButton from '../../components/common/LerenButton';
import ReviewBookmark from '../../components/game/ReviewBookmark';
import { ReviewHero, ReviewPanel, ReviewPanelBody, ReviewPanelTitle, ReviewRow, ReviewSegments, ReviewTabs } from '../../components/game/ReviewFigmaUI.tsx';
import ReviewMissionScreen from './ReviewMissionScreen';
import ReserveGenerationPanel from './ReserveGenerationPanel';
import { useAuth } from '../../context/AuthContext';
import { useBackend, useBackendAction } from '../../hooks/useBackend';
import { useLearningQuery } from '../../hooks/useLearningQuery';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { conceptDecoder, isLearningId, LEARNING_PATHS } from '../../services/learningApi';
import { STATISTICS_PATHS, conceptsDecoder } from '../../services/statisticsApi';
import { dueMissions, loadNotebookItems, reserveOverview, REVIEW, reviewAttempt, type ReviewFilter, type ReviewItem } from '../../services/reviewApi';

const PAGE_SIZE = 10;
const EMPTY_REVIEW_ITEMS: ReviewItem[] = [];

export default function ReviewScreen() {
  const params = useLocalSearchParams<{ attemptId?: string; filter?: string; reserveFor?: string }>();
  const { session } = useAuth();
  const reserveFor = isLearningId(params.reserveFor) ? params.reserveFor : undefined;
  if (params.attemptId) {
    return isLearningId(params.attemptId)
      ? <ReviewMissionScreen key={params.attemptId} attemptId={params.attemptId} originalId={reserveFor} />
      : <Screen title="복습 임무" tabs><Notice tone="error">복습 응시 번호가 올바르지 않아요.</Notice><LerenButton title="복습 노트 보기" onPress={() => router.replace('/review')} /></Screen>;
  }
  const initialFilter: ReviewFilter = params.filter === 'WRONG' || params.filter === 'BOOKMARK' ? params.filter : 'ALL';
  return <Notebook key={`${session?.user.userId ?? 'guest'}:${initialFilter}:${reserveFor ?? ''}`} initialFilter={initialFilter} reserveFor={reserveFor} />;
}

function ItemPreview({ item, conceptTitle, onBack, onSaved, onStartRecommended, busy, error, startOnReserve = false }: {
  item: ReviewItem;
  conceptTitle: string;
  onBack: () => void;
  onSaved: (bookmarked: boolean) => void;
  onStartRecommended?: () => void;
  busy: boolean;
  error: string;
  startOnReserve?: boolean;
}) {
  const [tab, setTab] = useState<'original' | 'reserve'>(startOnReserve ? 'reserve' : 'original');
  const start = useBackendAction();
  const concept = useBackend(item.conceptId ? LEARNING_PATHS.concept(item.conceptId) : null, conceptDecoder);
  const originalId = item.originalQuestionId;
  const reserve = useBackend(originalId && tab === 'reserve' ? REVIEW.reserve(originalId) : null, reserveOverview);
  const reloadReserve = reserve.reload;
  useFocusEffect(useCallback(() => { if (tab === 'reserve') reloadReserve(); }, [tab, reloadReserve]));
  const description = [item.wrongCount > 0 && `오답 ${item.wrongCount}회`, item.bookmarked && '헷갈림 저장됨'].filter(Boolean).join(' · ');
  const openSelected = async (mode: 'original' | 'reserve') => {
    if (!originalId || start.busy) return;
    const url = mode === 'reserve' ? REVIEW.reserveStart(originalId) : REVIEW.originalStart(originalId);
    const attempt = await start.run(url, reviewAttempt, 'POST');
    if (attempt) router.push({ pathname: '/review', params: { attemptId: attempt.attemptId, reserveFor: mode === 'reserve' ? originalId : undefined } });
    else if (mode === 'reserve') reloadReserve();
  };
  const progress = reserve.data;
  const reserveText = progress?.state === 'EXHAUSTED' ? '준비된 예비 문제를 모두 풀었어요.'
    : progress?.state === 'UNAVAILABLE' ? '지금 풀 수 있는 예비 문제가 없어요.'
      : progress?.state === 'EMPTY' ? '이 개념의 예비 문제를 준비 중이에요.' : '같은 개념의 새로운 상황으로 다시 연습해요.';
  return <Screen title={`${conceptTitle === '복습 문항' ? '문항' : conceptTitle} 복습`} tabs back onBack={onBack}>
    {originalId && <ReviewSegments selected={tab} onChange={setTab} labels={{ original: '기존 문제', reserve: '예비 문제' }} />}
    {tab === 'reserve' ? <>
      <ReviewPanel tone="soft">
        <ReviewPanelTitle>예비 문제</ReviewPanelTitle>
        <ReviewPanelBody>{reserveText}</ReviewPanelBody>
        {progress && progress.prepared > 0 && <>
          <ReviewPanelBody>{progress.completed} / {progress.prepared}문제 완료 · {progress.progress}%</ReviewPanelBody>
          <Progress value={progress.progress / 100} />
        </>}
      </ReviewPanel>
      {reserve.status !== 'success' && <ApiStatus resource={reserve} label="예비 문제 진행률" />}
      {progress?.state === 'AVAILABLE' && progress.nextQuestion &&
        <LerenButton title={progress.attemptId ? '예비 문제 이어 풀기' : '예비 문제 풀기'}
          disabled={start.busy} loading={start.busy} onPress={() => void openSelected('reserve')} />}
      {progress?.state === 'EXHAUSTED' && originalId &&
        <ReserveGenerationPanel key={originalId} originalId={originalId} onReady={reloadReserve} />}
    </> : <>
    <ReviewHero title="복습 문항 미리보기" description="문제와 보기를 읽고 관련 개념을 확인해 보세요." />
    <ReviewPanel>
      <ReviewPanelTitle>{item.title}</ReviewPanelTitle>
      {item.choices.map((choice, i) => <Text key={choice.id} style={s.previewChoice}>{i + 1}  {choice.content}</Text>)}
    </ReviewPanel>
    {!!description && <ReviewPanel tone="muted"><ReviewPanelBody>지난 학습 기록 · {description}</ReviewPanelBody></ReviewPanel>}
    <ReviewBookmark key={item.questionId} questionId={item.questionId} initial={item.bookmarked} onSaved={onSaved} />
    {originalId && <LerenButton title="기존 문제 다시 풀기" disabled={start.busy} loading={start.busy} onPress={() => void openSelected('original')} />}
    {concept.data && <ReviewPanel tone="soft">
      <ReviewPanelTitle>{concept.data.title}</ReviewPanelTitle>
      <ReviewPanelBody>{concept.data.shortDefinition ?? concept.data.summary ?? '학습 개념을 다시 확인해 보세요.'}</ReviewPanelBody>
    </ReviewPanel>}
    {concept.status === 'error' && <ApiStatus resource={concept} label="관련 개념" />}
    {onStartRecommended && <>
      <Body muted>추천 복습에서는 노트의 오답과 헷갈림 문항 중 최대 5문제를 풀어요.</Body>
      <LerenButton title="추천 문제 복습 시작" disabled={busy} loading={busy} onPress={onStartRecommended} />
    </>}
    </>}
    {!!start.error && <Notice tone="error">{start.error}</Notice>}
    {error ? <Notice tone="error">{error}</Notice> : null}
    <LerenButton title="복습 노트로 돌아가기" variant="secondary" onPress={onBack} />
    <LinkRow title="AI 튜터에게 질문" onPress={() => router.push({ pathname: '/tutor', params: { concept: concept.data?.title ?? item.conceptCode, conceptId: item.conceptId ?? undefined, stageId: item.sourceStageId ?? undefined } })} />
  </Screen>;
}

function Notebook({ initialFilter, reserveFor }: { initialFilter: ReviewFilter; reserveFor?: string }) {
  const { session } = useAuth();
  const token = session?.accessToken;
  const [filter, setFilter] = useState<ReviewFilter>(initialFilter);
  const [requestedPage, setPage] = useState(1);
  const [selectedItem, setSelected] = useState<ReviewItem | null>(null);
  const [loadResult, setLoadResult] = useState<{
    token: string;
    reloadCount: number;
    items: ReviewItem[];
    error: string;
  } | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const currentLoad = loadResult &&
    loadResult.token === token &&
    loadResult.reloadCount === reloadCount
    ? loadResult : null;
  const items = currentLoad?.items ?? EMPTY_REVIEW_ITEMS;
  const selected = selectedItem ?? items.find(item => reserveFor && item.originalQuestionId === reserveFor);
  const loading = !!token && !currentLoad;
  const loadError = !token
    ? '로그인 후 복습 노트를 확인해 주세요.'
    : currentLoad?.error ?? '';
  const missions = useLearningQuery(REVIEW.due, dueMissions);
  // 백엔드 통계에는 개념의 실제 title이 들어 있습니다. 코드값을 이름으로 추측하지 않습니다.
  const concepts = useLearningQuery(STATISTICS_PATHS.concepts, conceptsDecoder);
  const start = useBackendAction();

  useFocusEffect(useCallback(() => { setReloadCount(count => count + 1); }, []));
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    loadNotebookItems(token, controller.signal)
      .then(found => {
        if (!controller.signal.aborted) {
          setLoadResult({ token, reloadCount, items: found, error: '' });
        }
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setLoadResult({
            token, reloadCount, items: [],
            error: cause instanceof Error ? cause.message : '복습 노트를 불러오지 못했어요.',
          });
        }
      });
    return () => controller.abort();
  }, [token, reloadCount]);

  const conceptNames = useMemo(() => new Map((concepts.data?.items ?? []).map(c => [c.conceptId, c.title])), [concepts.data]);
  const eligible = useMemo(() => items.filter(item => filter === 'ALL' || (filter === 'WRONG' ? item.wrongCount > 0 : item.bookmarked)), [items, filter]);
  const pages = Math.max(1, Math.ceil(eligible.length / PAGE_SIZE));
  // 마지막 페이지의 북마크를 해제해도 조회가 끝나면 남아 있는 마지막 페이지를 보여 줍니다.
  const page = Math.min(requestedPage, pages);
  const shown = eligible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const wrongCount = items.filter(item => item.wrongCount > 0).length;
  const bookmarkCount = items.filter(item => item.bookmarked).length;
  const bothCount = items.filter(item => item.wrongCount > 0 && item.bookmarked).length;
  const due = missions.data?.filter(m => m.status !== 'COMPLETED') ?? [];
  const label = (item: ReviewItem) => item.conceptId ? conceptNames.get(item.conceptId) ?? '복습 문항' : '복습 문항';
  const description = (item: ReviewItem) => [item.wrongCount > 0 ? `오답 ${item.wrongCount}회` : null, item.bookmarked ? '헷갈림' : null].filter(Boolean).join(' · ');
  const refresh = () => setReloadCount(value => value + 1);

  // 같은 시작 요청으로 유효한 응시를 재개하거나 서버가 복구한 새 응시 ID를 받습니다.
  const openReview = async (missionId?: string) => {
    if (start.busy) return;
    const attempt = await start.run(REVIEW.start(missionId), reviewAttempt, 'POST');
    if (attempt) {
      router.push({ pathname: '/review', params: { attemptId: attempt.attemptId } });
    } else {
      // 복구 중 적격 문항이 사라지거나 다른 기기에서 임무를 완료했을 수 있습니다.
      refresh();
      missions.reload();
    }
  };

  if (selected) return <ItemPreview
    key={selected.questionId} item={selected} conceptTitle={label(selected)} startOnReserve={!!reserveFor}
    onBack={() => { if (reserveFor) router.replace('/review'); else setSelected(null); }}
    onSaved={bookmarked => { setSelected({ ...selected, bookmarked }); refresh(); }}
    onStartRecommended={items.length > 0 ? () => void openReview() : undefined} busy={start.busy} error={start.error}
  />;

  return <Screen title="복습 노트" tabs back>
    <ReviewHero
      title={loading ? '복습 노트를 불러오고 있어요' : loadError ? '복습 정보를 확인해 주세요' : items.length > 0 ? '오답도, 헷갈린 문제도 다시 봐요' : '아직 모아 둔 복습 문항이 없어요'}
      description={items.length > 0
        ? `오답 ${wrongCount}문제 · 헷갈림 ${bookmarkCount}문제${bothCount > 0 ? ` · 겹치는 ${bothCount}문제` : ''}\n합쳐서 총 ${items.length}문제`
        : '퀴즈를 풀고 오답이나 헷갈리는 문제를 표시하면 이곳에 모여요.'}
    />
    {loading ? <View style={s.loading}><ActivityIndicator color={COLORS.primary} /><Body muted>복습 문항을 불러오는 중이에요.</Body></View> : null}
    {!!loadError && <><Notice tone="error">{loadError}</Notice><LerenButton title="복습 문항 다시 불러오기" variant="secondary" onPress={refresh} /></>}
    {!loading && !loadError && items.length === 0 ? <>
      <ReviewPanel tone="muted"><ReviewPanelTitle>새로운 개념을 만나볼까요?</ReviewPanelTitle><ReviewPanelBody>탐험 지도에서 학습을 시작해 보세요.</ReviewPanelBody></ReviewPanel>
      <LerenButton title="탐험 지도 보기" onPress={() => router.push('/explore')} />
      <LinkRow title="완료한 학습 다시 보기" subtitle="학습 달력" onPress={() => router.push('/calendar')} />
    </> : null}
    {!loading && !loadError && items.length > 0 ? <>
      <ReviewTabs selected={filter} onChange={value => { setFilter(value); setPage(1); }} />
      {filter !== 'ALL' && <Body muted>{filter === 'WRONG' ? '틀린 문제들을 다시 정리해요.' : '헷갈림으로 직접 체크한 문제들이에요.'}</Body>}
      {eligible.length ? <View style={s.list}>
        {shown.map((item, index) => <ReviewRow key={item.questionId}
          title={conceptNames.get(item.conceptId ?? '') ?? '복습 문항'}
          description={description(item)}
          detail={item.title}
          last={index === shown.length - 1}
          onPress={() => setSelected(item)} />)}
      </View> : <ReviewPanel tone="muted">
        <ReviewPanelTitle>{filter === 'WRONG' ? '현재 오답 문항이 없어요' : '현재 헷갈림 문항이 없어요'}</ReviewPanelTitle>
        <ReviewPanelBody>다른 필터를 선택하면 저장된 복습 문제를 볼 수 있어요.</ReviewPanelBody>
      </ReviewPanel>}
      {pages > 1 && <View style={s.pagination}>
        <LerenButton title="‹ 이전" variant="secondary" style={s.pageButton} disabled={page <= 1} onPress={() => setPage(page - 1)} />
        <Text style={s.pageCount}>{page} / {pages}</Text>
        <LerenButton title="다음 ›" variant="secondary" style={s.pageButton} disabled={page >= pages} onPress={() => setPage(page + 1)} />
      </View>}
      <LerenButton title="추천 문제 복습 시작" onPress={() => void openReview()} disabled={start.busy} loading={start.busy} />
      <LinkRow title="개념별 학습 통계" subtitle="강점과 취약 개념 보기" onPress={() => router.push({ pathname: '/statistics', params: { tab: 'concepts' } })} />
    </> : null}
    {due.length > 0 && <View style={{ gap: 8 }}>
      <Heading>예정된 복습 임무</Heading>
      {due.map(m => <LerenButton key={m.missionId}
        title={`${m.dueDate} · ${m.count}문제 ${m.status === 'IN_PROGRESS' ? '이어풀기' : '복습하기'}`}
        variant="secondary" disabled={start.busy} onPress={() => void openReview(m.missionId)} />)}
    </View>}
    {missions.status === 'error' && <ApiStatus resource={missions} label="예정된 복습 임무" />}
    {!!start.error && <Notice tone="error">{start.error}</Notice>}
  </Screen>;
}

const s = StyleSheet.create({
  list: { borderWidth: 1, borderColor: COLORS.line, backgroundColor: COLORS.surface, borderRadius: 13, overflow: 'hidden' },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 },
  previewChoice: { ...TYPOGRAPHY.body, fontSize: 15, lineHeight: 23, padding: 10, borderWidth: 1, borderRadius: 9, borderColor: COLORS.line, color: COLORS.ink },
  pagination: { flexDirection: 'row', alignItems: 'center', gap: 12, justifyContent: 'space-between' },
  pageButton: { flex: 1, width: undefined },
  pageCount: { ...TYPOGRAPHY.label, color: COLORS.ink },
});
