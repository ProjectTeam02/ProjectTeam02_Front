/** 22-ex 복습 노트 홈·목록·개념별 복습을 기존 진입 경로에서 제공합니다. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Screen from '../../components/ui/Screen';
import { ApiStatus } from '../../components/ui/ApiStatus';
import { Body, Heading, LinkRow, Notice } from '../../components/ui/Primitives';
import LerenButton from '../../components/common/LerenButton';
import { ReviewHero, ReviewPanel, ReviewPanelBody, ReviewPanelTitle, ReviewRow, ReviewTabs } from '../../components/game/ReviewFigmaUI';
import ReviewMissionScreen from './ReviewMissionScreen';
import ReviewItemScreen from './ReviewItemScreen';
import { useAuth } from '../../context/AuthContext';
import { useBackendAction } from '../../hooks/useBackend';
import { useLearningQuery } from '../../hooks/useLearningQuery';
import { BackendError } from '../../services/backend';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { isLearningId } from '../../services/learningApi';
import { STATISTICS_PATHS, conceptsDecoder } from '../../services/statisticsApi';
import { dueMissions, loadNotebookItems, REVIEW, reviewAttempt, type ReviewFilter, type ReviewItem } from '../../services/reviewApi';

const PAGE_SIZE = 10;
const EMPTY: ReviewItem[] = [];
type Section = 'home' | 'list' | 'concepts';

export default function ReviewScreen() {
  const params = useLocalSearchParams<{ attemptId?: string; filter?: string; itemId?: string; lane?: string }>();
  const { session } = useAuth();
  if (params.attemptId) {
    return isLearningId(params.attemptId)
      ? <ReviewMissionScreen key={`${session?.user.userId}:${params.attemptId}`} attemptId={params.attemptId}
          sourceItemId={isLearningId(params.itemId) ? params.itemId : undefined} lane={params.lane === 'reserve' ? 'reserve' : undefined} />
      : <Screen title="복습 문제"><Notice tone="error">복습 응시 번호가 올바르지 않아요.</Notice><LerenButton title="복습 노트 보기" onPress={() => router.replace('/review')} /></Screen>;
  }
  const initialFilter: ReviewFilter = params.filter === 'WRONG' || params.filter === 'BOOKMARK' ? params.filter : 'ALL';
  return <Notebook key={`${session?.user.userId ?? 'guest'}:${initialFilter}:${params.itemId ?? ''}:${params.lane ?? ''}`}
    initialFilter={initialFilter} initialItemId={isLearningId(params.itemId) ? params.itemId : undefined} initialReserve={params.lane === 'reserve'} />;
}

function Notebook({ initialFilter, initialItemId, initialReserve }: {
  initialFilter: ReviewFilter; initialItemId?: string; initialReserve: boolean;
}) {
  const { session } = useAuth();
  const token = session?.accessToken;
  const [section, setSection] = useState<Section>(initialItemId || initialFilter !== 'ALL' ? 'list' : 'home');
  const [filter, setFilter] = useState<ReviewFilter>(initialFilter);
  const [conceptFilter, setConceptFilter] = useState<string>();
  const [requestedPage, setPage] = useState(1);
  const [selected, setSelected] = useState<ReviewItem | null>(null);
  const [openedFromLink, setOpenedFromLink] = useState(!!initialItemId);
  const [loadResult, setLoadResult] = useState<{
    token: string; version: number; items: ReviewItem[]; error?: unknown;
  }>();
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion(value => value + 1), []);
  const current = loadResult?.token === token && loadResult?.version === version ? loadResult : undefined;
  const items = current?.items ?? EMPTY;
  const loading = !!token && !current;
  const loadError = current?.error;
  const missions = useLearningQuery(REVIEW.due, dueMissions);
  const concepts = useLearningQuery(STATISTICS_PATHS.concepts, conceptsDecoder);
  const start = useBackendAction();

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    loadNotebookItems(token, controller.signal).then(
      items => { if (!controller.signal.aborted) setLoadResult({ token, version, items }); },
      error => { if (!controller.signal.aborted) setLoadResult({ token, version, items: [], error }); },
    );
    return () => controller.abort();
  }, [token, version]);

  const conceptNames = useMemo(() => new Map((concepts.data?.items ?? []).map(c => [c.conceptId, c.title])), [concepts.data]);
  const eligible = items.filter(item =>
    (!conceptFilter || conceptFilter === item.conceptId)
    && (filter === 'ALL' || (filter === 'WRONG' ? item.wrongCount > 0 : item.bookmarked)));
  // 북마크 해제 뒤 마지막 페이지가 사라져도 유효한 페이지에 머무릅니다.
  const pages = Math.max(1, Math.ceil(eligible.length / PAGE_SIZE));
  const page = Math.min(requestedPage, pages);
  const due = missions.data?.filter(m => m.status === 'AVAILABLE' || m.status === 'IN_PROGRESS') ?? [];
  const scheduled = missions.data?.filter(m => m.status === 'SCHEDULED') ?? [];
  const nextMission = due.find(m => m.status === 'IN_PROGRESS') ?? due[0];
  const selectedItem = selected ?? (openedFromLink ? items.find(item => item.questionId === initialItemId) : undefined);
  const showList = (next: ReviewFilter, conceptId?: string) => {
    setFilter(next); setConceptFilter(conceptId); setPage(1); setSection('list');
  };

  const openReview = async (missionId?: string) => {
    const attempt = await start.run(REVIEW.start(missionId), reviewAttempt, 'POST');
    if (attempt) router.push({ pathname: '/review', params: { attemptId: attempt.attemptId } });
    else { refresh(); missions.reload(); }
  };

  if (selectedItem) return <ReviewItemScreen key={selectedItem.questionId} item={selectedItem}
    initialReserve={openedFromLink && initialReserve}
    conceptTitle={conceptNames.get(selectedItem.conceptId ?? '')}
    onBack={() => { setSelected(null); setOpenedFromLink(false); }}
    onSaved={bookmarked => { setSelected({ ...selectedItem, bookmarked }); refresh(); }}
    onRecommended={() => void openReview()} recommendedBusy={start.busy} recommendedError={start.error} />;

  if (section === 'concepts') {
    // 실제 학습 기록에서 틀린 적이 있는 개념을 우선 보여줍니다.
    const needsReview = (concepts.data?.items ?? []).filter(row => row.attempts > row.correct)
      .sort((a, b) => a.accuracy - b.accuracy || b.attempts - a.attempts);
    return <Screen title="다시 볼 개념" tabs onBack={() => setSection('home')}>
      <Heading>한 번 더 보면 좋을 개념</Heading>
      {concepts.status !== 'success' && <ApiStatus resource={concepts} label="개념별 학습 기록" />}
      {concepts.status === 'success' && (needsReview.length ? needsReview.map(row =>
        <ReviewRow key={row.conceptId} title={row.title} description={`최근 학습에서 ${row.attempts}문제 중 ${row.correct}문제를 맞혔어요.`}
          icon="BookOpen" onPress={() => showList('WRONG', row.conceptId)} />)
        : <ReviewPanel tone="soft"><ReviewPanelTitle>다시 볼 개념이 아직 없어요</ReviewPanelTitle>
          <ReviewPanelBody>학습을 더 진행하면 다시 볼 개념을 확인할 수 있어요.</ReviewPanelBody></ReviewPanel>)}
      <LinkRow title="개념별 학습 통계" onPress={() => router.push({ pathname: '/statistics', params: { tab: 'concepts' } })} />
    </Screen>;
  }

  const list = section === 'list';
  return <Screen title={list ? '내가 모은 문제' : '복습 노트'} tabs back={list} onBack={list ? () => { setOpenedFromLink(false); setSection('home'); } : undefined}>
    {!token && <>
      <Notice>로그인 후 복습 노트를 확인해 주세요.</Notice>
      <LerenButton title="로그인하기" onPress={() => router.push('/login')} />
    </>}
    {loading && <View accessibilityLiveRegion="polite" style={s.loading}><ActivityIndicator color={COLORS.primary} /><Body muted>복습 기록을 불러오고 있어요.</Body></View>}
    {!!loadError && <>
      <ReviewPanel tone="error"><ReviewPanelTitle>복습 기록을 못 불러왔어요</ReviewPanelTitle>
        <ReviewPanelBody>{loadError instanceof Error ? loadError.message : '잠시 후 다시 시도해 주세요.'}</ReviewPanelBody></ReviewPanel>
      <LerenButton title={loadError instanceof BackendError && loadError.status === 401 ? '로그인하기' : '다시 시도'}
        onPress={() => loadError instanceof BackendError && loadError.status === 401 ? router.push('/login') : refresh()} />
    </>}
    {!!token && !loading && !loadError && (list ? <>
      {openedFromLink && !selectedItem && <Notice>복습 노트에서 이 문항을 찾을 수 없어요.</Notice>}
      {conceptFilter && <LinkRow title={conceptNames.get(conceptFilter) ?? '선택한 개념'} subtitle="모든 개념 보기" onPress={() => showList(filter)} />}
      <ReviewTabs selected={filter} onChange={value => showList(value, conceptFilter)} />
      <Body muted>문제 {eligible.length}개</Body>
      {eligible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(item =>
        <ReviewRow key={item.questionId} title={item.title} description={conceptNames.get(item.conceptId ?? '') ?? '복습 문항'}
          badge={item.wrongCount > 0 ? { text: `오답 ${item.wrongCount}회`, wrong: true } : { text: '저장됨' }}
          onPress={() => { setOpenedFromLink(false); setSelected(item); }} />)}
      {!eligible.length && <ReviewPanel tone="muted"><ReviewPanelTitle>이 목록에 모인 문제가 없어요</ReviewPanelTitle>
        <ReviewPanelBody>다른 필터에서 복습할 문제를 찾아보세요.</ReviewPanelBody></ReviewPanel>}
      {pages > 1 && <View style={s.pagination}>
        <LerenButton title="‹ 이전" variant="secondary" style={s.pageButton} disabled={page <= 1} onPress={() => setPage(page - 1)} />
        <Text style={s.pageCount}>{page} / {pages}</Text>
        <LerenButton title="다음 ›" variant="secondary" style={s.pageButton} disabled={page >= pages} onPress={() => setPage(page + 1)} />
      </View>}
    </> : <>
      {items.length || nextMission ? <>
        <ReviewHero label={nextMission?.status === 'IN_PROGRESS' ? '진행 중' : '오늘의 복습'}
          title={nextMission ? '예정된 복습을 시작해요' : '모아 둔 문제를 복습해요'}
          description={nextMission ? `복습 임무에서 ${nextMission.count}문제를 확인해요.` : '틀렸거나 저장한 문제로 가볍게 시작해요.'}>
          <LerenButton title={nextMission?.status === 'IN_PROGRESS' ? '이어서 풀기' : nextMission ? '오늘 복습 시작' : '추천 복습 시작'}
            loading={start.busy} onPress={() => void openReview(nextMission?.missionId)} />
        </ReviewHero>
        <Heading>내가 모은 문제</Heading>
        <ReviewRow title="오답 모아 보기" description="틀렸던 문제를 한곳에서" icon="BookOpenCheck" onPress={() => showList('WRONG')} />
        <ReviewRow title="저장한 문제 보기" description="다시 보고 싶어 저장한 문항" icon="BookOpen" onPress={() => showList('BOOKMARK')} />
        <LinkRow title="복습하면 좋을 개념 보기" onPress={() => setSection('concepts')} />
      </> : <>
        <ReviewHero label="내가 모은 문제" title="아직 모은 문제가 없어요" description="틀렸거나 저장한 문제가 이곳에 모여요." />
        <LerenButton title="학습하러 가기" onPress={() => router.push('/explore')} />
        <LinkRow title="완료한 학습 다시 보기" onPress={() => router.push('/calendar')} />
      </>}
      {due.length > 1 && <><Heading>다른 복습 임무</Heading>{due.filter(m => m !== nextMission).map(m => <ReviewRow key={m.missionId}
        title={`${m.count}문제 ${m.status === 'IN_PROGRESS' ? '이어 풀기' : '복습하기'}`} description={m.dueDate} icon="Clock"
        onPress={() => void openReview(m.missionId)} />)}</>}
      {scheduled.length > 0 && <ReviewPanel tone="muted"><ReviewPanelTitle>예정된 복습 임무</ReviewPanelTitle>
        {scheduled.map(m => <ReviewPanelBody key={m.missionId}>{m.dueDate} · {m.count}문제</ReviewPanelBody>)}</ReviewPanel>}
      {missions.status === 'error' && <ApiStatus resource={missions} label="예정된 복습 임무" />}
      {!!start.error && <Notice tone="error">{start.error}</Notice>}
    </>)}
  </Screen>;
}

const s = StyleSheet.create({
  loading: { paddingVertical: 22, flexDirection: 'row', alignItems: 'center', gap: 10 },
  pagination: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pageButton: { flex: 1, width: undefined },
  pageCount: { ...TYPOGRAPHY.label, color: COLORS.ink },
});
