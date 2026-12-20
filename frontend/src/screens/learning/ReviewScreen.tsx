/** Figma 22-01, 22-02, 22-08~09, 22-12~14: 복습 노트 및 필터. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BookOpen, Layers, XCircle } from 'lucide-react-native';
import LoadingSkeleton from '../../components/ui/LoadingSkeleton';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Screen from '../../components/ui/Screen';
import BottomSheet from '../../components/ui/BottomSheet';
import { ApiStatus } from '../../components/ui/ApiStatus';
import Reauthenticate from '../../components/ui/Reauthenticate';
import { Body, Heading, LinkRow, Notice } from '../../components/ui/Primitives';
import LerenButton from '../../components/common/LerenButton';
import ReviewItemScreen from './ReviewItemScreen';
import { ReviewGreeting, ReviewHero, ReviewPanel, ReviewPanelBody, ReviewPanelTitle, ReviewQuestionRow, ReviewRow, ReviewTabs } from '../../components/game/ReviewFigmaUI.tsx';
import { notebookPosition, notebookView, type NotebookPosition } from './reviewNotebook';
import ReviewMissionScreen, { missionNavigation } from './ReviewMissionScreen';
import { useAuth } from '../../context/AuthContext';
import { useBackend, useBackendAction } from '../../hooks/useBackend';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { isLearningId } from '../../services/learningApi';
import { BackendError } from '../../services/backend';
import { STATISTICS_PATHS, conceptsDecoder } from '../../services/statisticsApi';
import { dueMissions, loadNotebookItems, reviewItemKey, REVIEW, reviewAttempt, type ReviewFilter, type ReviewItem } from '../../services/reviewApi';

const PAGE_SIZE = 10;
const EMPTY_REVIEW_ITEMS: ReviewItem[] = [];

export default function ReviewScreen() {
  const params = useLocalSearchParams<Partial<Record<keyof NotebookPosition, string>> & {
    attemptId?: string; reserveFor?: string; itemId?: string; stageId?: string;
  }>();
  const { session } = useAuth();
  const reserveFor = isLearningId(params.reserveFor) ? params.reserveFor : undefined;
  const itemId = isLearningId(params.itemId) ? params.itemId : undefined;
  const stageId = isLearningId(params.stageId) ? params.stageId : undefined;
  const position = notebookPosition(params);
  if (params.attemptId) {
    // 응시 번호를 제거하고 출발한 위치만 복원합니다. 연속 풀이에서 이전 응시가 다시 열리지 않습니다.
    const onBack = () => router.replace({ pathname: '/review', params: position });
    return isLearningId(params.attemptId)
      ? <ReviewMissionScreen key={`${session?.user.userId}:${reserveFor ?? params.attemptId}`}
          attemptId={params.attemptId} originalId={reserveFor} itemId={itemId} stageId={stageId} onBack={onBack} />
      : <Screen title="복습 임무" tabs {...missionNavigation}><Notice tone="error">복습 응시 번호가 올바르지 않아요.</Notice><LerenButton title="복습 노트 보기" onPress={missionNavigation.onBack} /></Screen>;
  }
  return <Notebook key={JSON.stringify([session?.user.userId, position, reserveFor, itemId])}
    position={position} reserveFor={reserveFor} itemId={itemId} />;
}

function Notebook({ position, reserveFor, itemId }: { position: NotebookPosition; reserveFor?: string; itemId?: string }) {
  const { session } = useAuth();
  const token = session?.accessToken;
  const [filter, setFilter] = useState<ReviewFilter>(position.filter);
  const [requestedPage, setPage] = useState(Number(position.page));
  const [selectedKey, setSelected] = useState<string | null>(null);
  // 개념별 문항은 잠시 들어가는 하위 목록입니다. 이전 탭과 페이지를 함께 기억합니다.
  const [conceptView, setConceptView] = useState(() => position.conceptId ? {
    id: position.conceptId, previousFilter: position.previousFilter ?? 'ALL', previousPage: Number(position.previousPage ?? 1),
  } : undefined);
  const conceptFilter = conceptView?.id;
  const [showConcepts, setShowConcepts] = useState(false);
  const [loadResult, setLoadResult] = useState<{
    token: string;
    reloadCount: number;
    items: ReviewItem[];
    error: string;
    expired?: boolean;
  } | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const currentLoad = loadResult &&
    loadResult.token === token &&
    loadResult.reloadCount === reloadCount
    ? loadResult : null;
  // 새 목록이 오면 선택한 행도 함께 갱신한다. 재조회 중에는 같은 세션의 상세와 탭만 유지한다.
  const items = loadResult && loadResult.token === token ? loadResult.items : EMPTY_REVIEW_ITEMS;
  const detailKey = selectedKey ?? position.detailId;
  const selected = detailKey ? items.find(item => reviewItemKey(item) === detailKey)
    : reserveFor ? items.find(item => itemId ? item.reviewItemId === itemId : item.originalQuestionId === reserveFor)
      : undefined;
  const loading = !!token && !currentLoad && items.length === 0;
  const loadError = !token
    ? '로그인 후 복습 노트를 확인해 주세요.'
    : currentLoad?.error ?? '';
  const missions = useBackend(REVIEW.due, dueMissions);
  // 백엔드 통계에는 개념의 실제 title이 들어 있습니다. 코드값을 이름으로 추측하지 않습니다.
  const concepts = useBackend(STATISTICS_PATHS.concepts, conceptsDecoder);
  const start = useBackendAction();

  // 첫 진입은 아래 효과가 조회한다. 상세나 튜터에서 돌아올 때만 목록을 다시 받는다.
  const hasFocused = useRef(false);
  const reloadMissions = missions.reload;
  const reloadConcepts = concepts.reload;
  useFocusEffect(useCallback(() => {
    if (hasFocused.current) {
      setReloadCount(count => count + 1);
      reloadMissions();
      reloadConcepts();
    }
    hasFocused.current = true;
  }, [reloadMissions, reloadConcepts]));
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
            token, reloadCount, items: [], expired: cause instanceof BackendError && cause.status === 401,
            error: cause instanceof Error ? cause.message : '복습 노트를 불러오지 못했어요.',
          });
        }
      });
    return () => controller.abort();
  }, [token, reloadCount]);

  const conceptNames = useMemo(() => new Map((concepts.data?.items ?? []).map(c => [c.conceptId, c.title])), [concepts.data]);
  const { eligible, groups, hasConcepts, ungrouped } = useMemo(
    () => notebookView(items, concepts.data?.items ?? [], filter, conceptFilter),
    [items, concepts.data, filter, conceptFilter]);
  const pages = Math.max(1, Math.ceil(eligible.length / PAGE_SIZE));
  // 마지막 페이지의 북마크를 해제해도 조회가 끝나면 남아 있는 마지막 페이지를 보여 줍니다.
  const page = Math.min(requestedPage, pages);
  const shown = eligible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const wrongCount = items.filter(item => item.wrongCount > 0).length;
  const bookmarkCount = items.filter(item => item.bookmarked).length;
  const bothCount = items.filter(item => item.wrongCount > 0 && item.bookmarked).length;
  const due = missions.data?.filter(m => m.status === 'AVAILABLE' || m.status === 'IN_PROGRESS') ?? [];
  const scheduled = missions.data?.filter(m => m.status === 'SCHEDULED') ?? [];
  const label = (item: ReviewItem) => item.conceptId ? conceptNames.get(item.conceptId) ?? '복습 문항' : '복습 문항';
  const refresh = () => setReloadCount(value => value + 1);

  // 개념별 목록에서 시작했다면 필터 해제 전후의 탭과 페이지를 모두 보존합니다.
  const listPosition = {
    filter, page: String(page),
    ...(conceptView && {
      conceptId: conceptView.id, previousFilter: conceptView.previousFilter, previousPage: String(conceptView.previousPage),
    }),
  };
  // 응시 대상과 복귀할 행을 구분합니다. 추천 복습은 이 행과 무관한 문제도 출제됩니다.
  const openAttempt = (attemptId: string, tab?: 'original' | 'reserve') => {
    router.replace({ pathname: '/review', params: {
      attemptId, ...listPosition,
      ...(selected && { detailId: reviewItemKey(selected), detailTab: tab ?? 'original' }),
      ...(tab && selected?.originalQuestionId && {
        reserveFor: selected.originalQuestionId,
        ...(selected.reviewItemId && { itemId: selected.reviewItemId }),
        ...(selected.sourceStageId && { stageId: selected.sourceStageId }),
      }),
    } });
  };

  // 같은 시작 요청으로 유효한 응시를 재개하거나 서버가 복구한 새 응시 ID를 받습니다.
  const openReview = async (missionId?: string) => {
    if (start.busy) return;
    const attempt = await start.run(REVIEW.start(missionId), reviewAttempt, 'POST');
    if (attempt) {
      openAttempt(attempt.attemptId);
    } else {
      // 복구 중 적격 문항이 사라지거나 다른 기기에서 임무를 완료했을 수 있습니다.
      refresh();
      missions.reload();
    }
  };

  // 만료된 세션에서는 다시 요청을 보내거나 전에 받은 문제를 열지 않습니다.
  if (currentLoad?.expired || start.httpStatus === 401 || missions.httpStatus === 401 || concepts.httpStatus === 401) {
    return <Screen title="복습 노트" tabs>
      <Notice tone="error">복습을 계속하려면 다시 로그인해 주세요.</Notice>
      <Reauthenticate />
    </Screen>;
  }

  const closeDetail = () => {
    if ((position.detailId || reserveFor) && !selectedKey) router.replace({ pathname: '/review', params: listPosition });
    else setSelected(null);
  };
  if (selected) return <ReviewItemScreen
    key={reviewItemKey(selected)} item={selected} conceptTitle={label(selected)}
    startOnReserve={!selectedKey && (position.detailTab === 'reserve' || !!reserveFor)}
    onBack={closeDetail} onStarted={openAttempt}
    onSaved={saved => {
      // 오답 이력이 없는 저장 전용 문제는 해제하는 즉시 목록으로 돌아간다.
      if (!saved && selected.wrongCount === 0) closeDetail();
      refresh();
    }}
    onStartRecommended={() => void openReview()} busy={start.busy} error={start.error}
  />;

  const clearConcept = () => {
    if (!conceptView) return;
    setFilter(conceptView.previousFilter);
    setPage(conceptView.previousPage);
    setConceptView(undefined);
  };
  // 시트는 공통 컴포넌트가 닫습니다. 본문에서는 개념 필터·유사 문항 요청만 해제합니다.
  const closeWithinNotebook = conceptFilter ? clearConcept : reserveFor ? missionNavigation.onBack : undefined;
  const ready = !loading && !loadError;
  // 추천 응시의 문항은 서버가 전체 노트에서 결정합니다. 선택한 개념을 대상으로 약속하지 않습니다.
  const footer = ready && eligible.length > 0 && <>
    {(conceptFilter || filter !== 'ALL') && <Text style={s.recommendation}>전체 복습 노트에서 문제를 추천해요.</Text>}
    <LerenButton title="추천 문제 복습 시작" onPress={() => void openReview()} disabled={start.busy} loading={start.busy} />
  </>;
  return <><Screen title="복습 노트" tabs back footer={footer} onBack={closeWithinNotebook} interceptBack={!!closeWithinNotebook}
    onTabPress={(path, navigate) => path === '/review' && closeWithinNotebook ? closeWithinNotebook() : navigate()}>
    {!loading && !loadError && !selectedKey && (reserveFor || position.detailId) && <Notice>이 문항은 현재 복습 목록에 없어요.</Notice>}
    {loading && <LoadingSkeleton rows={2} label="복습 문항을 불러오는 중이에요." />}
    {!!loadError && <><Notice tone="error">{loadError}</Notice><LerenButton title="복습 문항 다시 불러오기" variant="secondary" onPress={refresh} /></>}
    {ready && <>
      {eligible.length > 0 && <ReviewHero title={`다시 풀 문제 ${items.length}개`}
        description={`오답 ${wrongCount}개  ·  저장 ${bookmarkCount}개${bothCount > 0 ? `  ·  중복 ${bothCount}개` : ''}`} />}
      {conceptFilter ? <View style={s.list}>
        <ReviewRow title={`${conceptNames.get(conceptFilter) ?? '선택한 개념'} · 필터 해제`}
          icon={<XCircle size={20} color={COLORS.primary} />} last onPress={clearConcept} />
      </View> : hasConcepts && <View style={s.list}>
        <ReviewRow title="개념별로 보기" icon={<Layers size={20} color={COLORS.primary} />} last onPress={() => setShowConcepts(true)} />
      </View>}
      <ReviewTabs selected={filter} onChange={value => { setFilter(value); setPage(1); }} />
      {eligible.length ? <View style={s.list}>
        {shown.map((item, index) => <ReviewQuestionRow key={reviewItemKey(item)}
          title={item.title} concept={label(item)} bookmarked={item.bookmarked} wrongCount={item.wrongCount}
          last={index === shown.length - 1}
          onPress={() => setSelected(reviewItemKey(item))} />)}
      </View> : <>
        <ReviewGreeting title={conceptFilter ? '이 조건에 맞는 문제가 없어요'
          : filter === 'WRONG' ? '아직 틀린 문제가 없어요' : filter === 'BOOKMARK' ? '아직 저장한 문제가 없어요' : '아직 복습할 문제가 없어요'}
          description={conceptFilter ? '개념 필터를 해제하거나 다른 탭을 선택해 보세요.'
            : filter === 'BOOKMARK' ? '다시 보고 싶은 문제에 책갈피를 눌러 보세요.' : '퀴즈에서 틀리거나 저장한 문제가 여기에 모여요.'} />
        {conceptFilter ? <LerenButton title="개념 필터 해제" onPress={clearConcept} />
          : <LerenButton title="학습하러 가기" onPress={() => router.push('/explore')} />}
        {!items.length && <LinkRow title="완료한 학습 다시 보기" subtitle="학습 달력" onPress={() => router.push('/calendar')} />}
      </>}
      {pages > 1 && <View style={s.pagination}>
        <LerenButton title="‹ 이전" variant="secondary" style={s.pageButton} disabled={page <= 1} onPress={() => setPage(page - 1)} />
        <Text style={s.pageCount}>{page} / {pages}</Text>
        <LerenButton title="다음 ›" variant="secondary" style={s.pageButton} disabled={page >= pages} onPress={() => setPage(page + 1)} />
      </View>}
      {items.length > 0 && <LinkRow title="개념별 학습 통계" subtitle="강점과 취약 개념 보기" onPress={() => router.push({ pathname: '/statistics', params: { tab: 'concepts' } })} />}
    </>}
    {due.length > 0 && <View style={{ gap: 8 }}>
      <Heading>예정된 복습 임무</Heading>
      {due.map(m => <LerenButton key={m.missionId}
        title={`${m.dueDate} · ${m.count}문제 ${m.status === 'IN_PROGRESS' ? '이어풀기' : '복습하기'}`}
        variant="secondary" disabled={start.busy} onPress={() => void openReview(m.missionId)} />)}
    </View>}
    {scheduled.length > 0 && <ReviewPanel tone="muted">
      <ReviewPanelTitle>다가오는 복습</ReviewPanelTitle>
      {scheduled.map(m => <ReviewPanelBody key={m.missionId}>{m.dueDate} · {m.count}문제</ReviewPanelBody>)}
    </ReviewPanel>}
    {missions.status === 'error' && <ApiStatus resource={missions} label="예정된 복습 임무" />}
    {!!start.error && <Notice tone="error">{start.error}</Notice>}
  </Screen>
    {/* 목록과 같은 탭의 문항만 집계하고, 닫기만 하면 보던 위치를 유지합니다. */}
    <BottomSheet visible={showConcepts} title="개념별로 보기" onClose={() => setShowConcepts(false)}>
      {filter !== 'ALL' && <Body muted>{filter === 'WRONG' ? '틀린 문제만 모았어요.' : '저장한 문제만 모았어요.'}</Body>}
      {concepts.status !== 'success' && <ApiStatus resource={concepts} label="개념별 학습 기록" />}
      {!!groups.length && <View style={s.list}>
        {groups.map((row, index) => <ReviewRow key={row.id} title={row.title} count={row.count}
          icon={<BookOpen color={COLORS.primary} size={18} />} last={index === groups.length - 1}
          onPress={() => {
            setConceptView({ id: row.id, previousFilter: filter, previousPage: page });
            setPage(1); setShowConcepts(false);
          }} />)}
      </View>}
      {ungrouped > 0 && concepts.status === 'success' && <Body muted>개념명이 없는 {ungrouped}문제는 전체 목록에서 볼 수 있어요.</Body>}
      <LerenButton title={`전체 ${items.length}문제 보기`} onPress={() => {
        setFilter('ALL'); setPage(1); setShowConcepts(false);
      }} />
    </BottomSheet>
  </>;
}

const s = StyleSheet.create({
  recommendation: { ...TYPOGRAPHY.micro, color: COLORS.muted, textAlign: 'center' },
  list: { borderWidth: 1, borderColor: COLORS.line, backgroundColor: COLORS.surface, borderRadius: 13, overflow: 'hidden' },
  pagination: { flexDirection: 'row', alignItems: 'center', gap: 12, justifyContent: 'space-between' },
  pageButton: { flex: 1, width: undefined },
  pageCount: { ...TYPOGRAPHY.label, color: COLORS.ink },
});
