/** 서버 학습 카드를 읽고 핵심 정리를 확인한 뒤 퀴즈 전투를 시작합니다. */
import { Fragment, useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Animated, StyleSheet, Text, View, type ScrollView } from 'react-native';
import Pressable from '../../components/common/MotionPressable';
import { BookOpen, ChevronLeft, ChevronRight, TriangleAlert } from 'lucide-react-native';
import Screen from '../../components/ui/Screen';
import { returnToTab } from '../../components/ui/NavigationMotion';
import LoadingSkeleton from '../../components/ui/LoadingSkeleton';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { Chip, Empty, LinkRow, Notice, Row } from '../../components/ui/Primitives';
import { LearningEntrance, useEntrance } from '../../components/game/LearningEntrance';
import { ApiStatus } from '../../components/ui/ApiStatus';
import Reauthenticate from '../../components/ui/Reauthenticate';
import LerenCard from '../../components/common/LerenCard';
import LerenButton from '../../components/common/LerenButton';
import { COLORS, LAYOUT, TYPOGRAPHY } from '../../constants/theme';
import { useBackend, useBackendAction } from '../../hooks/useBackend';
import { useAuth } from '../../context/AuthContext';
import { BackendError, backendRequest, object } from '../../services/backend';
import {
  activeProgressDecoder, attemptDecoder, conceptDecoder, isLearningId, LEARNING_PATHS, quizStartRequest, stageDetailDecoder, topicsDecoder,
  type Concept, type StageDetail,
} from '../../services/learningApi';
import { getLessonSummary } from './lessonSummary';

export default function MicroLearningScreen() {
  const { stageId, conceptId } = useLocalSearchParams<{ stageId?: string; conceptId?: string }>();
  const stage = useBackend(isLearningId(stageId) ? LEARNING_PATHS.stage(stageId) : null, stageDetailDecoder);
  const returnToList = () => router.canGoBack() ? router.back() : returnToTab('/explore');

  if (!isLearningId(stageId)) return <Screen title="마이크로러닝" tabs>
    <Empty title="학습 단계를 선택해 주세요" action="경제 탐험 보기" onPress={() => returnToTab('/explore')} />
  </Screen>;
  if (stage.data?.isUnlocked) return <Lesson key={stageId} stage={stage.data} linkedConcept={isLearningId(conceptId) ? conceptId : undefined} />;
  return <Screen title="마이크로러닝" tabs onBack={returnToList}>
    {stage.status === 'error' && stage.httpStatus !== 401
      ? <LessonError message={stage.error} onRetry={stage.reload} onList={returnToList} />
      : <ApiStatus resource={stage} label="학습 내용" />}
    {stage.data && <Notice>이전 단계 또는 선수 주제를 먼저 완료해 주세요.</Notice>}
  </Screen>;
}

type ExitState = 'reading' | 'confirm' | 'failed' | 'approved';
type LessonCardTone = 'intro' | 'plain' | 'subtle' | 'warning';
type CardIcon = typeof BookOpen;

function Lesson({ stage, linkedConcept }: { stage: StageDetail; linkedConcept?: string }) {
  const { session } = useAuth();
  const token = session?.accessToken;
  const isBoss = stage.stageType === 'BOSS';
  const progress = useBackend(!isBoss ? LEARNING_PATHS.active : null, activeProgressDecoder);
  const topics = useBackend(!isBoss ? LEARNING_PATHS.topics : null, topicsDecoder);
  const topic = topics.data?.items.find(item => item.topicId === stage.topicId);
  const save = useBackendAction();
  const [concepts, setConcepts] = useState<Concept[] | null>(null);
  const [error, setError] = useState('');
  const [expired, setExpired] = useState(false);
  const [retry, setRetry] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [summary, setSummary] = useState(false);
  const [exitState, setExitState] = useState<ExitState>('reading');
  const pendingExit = useRef<(() => void) | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  // 단계의 공개 개념과 본문은 기존 API에서 가져오고, 화면을 닫으면 조회를 취소합니다.
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    Promise.all(stage.concepts.map(concept => backendRequest(token, LEARNING_PATHS.concept(concept.conceptId), conceptDecoder, { signal: controller.signal })))
      .then(data => { if (!controller.signal.aborted) setConcepts(data); })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setExpired(reason instanceof BackendError && reason.status === 401);
          setError(reason instanceof Error ? reason.message : '잠시 후 다시 시도해 주세요.');
        }
      });
    return () => controller.abort();
  }, [stage.concepts, token, retry]);

  const pages = (concepts ?? []).flatMap(concept => {
    const pageNos = [...new Set(concept.cards.map(card => card.pageNo))];
    return (pageNos.length ? pageNos : [0]).map(no => ({ concept, cards: concept.cards.filter(card => card.pageNo === no) }));
  });
  const saved = progress.data?.find(item => item.stageId === stage.stageId)?.position ?? 1;
  // 튜터에서 새로 연 수업은 연결된 개념을 찾습니다. 그 개념을 읽던 중이면 저장된 쪽을 우선합니다.
  const linkedPage = linkedConcept && pages[saved - 1]?.concept.conceptId !== linkedConcept
    ? pages.findIndex(item => item.concept.conceptId === linkedConcept) + 1 : 0;
  const position = Math.max(1, Math.min(picked ?? (linkedPage || saved), pages.length));
  const lastPage = position === pages.length;
  const page = progress.status === 'loading' ? undefined : pages[position - 1];
  // 조회에 성공한 빈 목록은 첫 학습입니다. 조회 실패 시 표시한 임시 위치는 서버에 쓰지 않습니다.
  const trackPosition = !!page && !isBoss && stage.progressStatus !== 'PASSED';
  const canSave = trackPosition && progress.status === 'success' && Array.isArray(progress.data);
  const unknownPosition = trackPosition && !canSave;
  // 전투가 시작되면 현재 수업을 교체해 결과나 포기 화면에서 이미 마친 수업으로 되돌아가지 않게 합니다.
  const openQuiz = () => router.replace({ pathname: '/quiz', params: { stageId: stage.stageId } });
  const toSteps = useCallback(() => router.dismissTo({ pathname: '/steps', params: { topicId: stage.topicId } }), [stage.topicId]);
  const back = useCallback(() => router.canGoBack() ? router.back() : toSteps(), [toSteps]);

  // 핵심 정리에서 확정하면 기존 퀴즈 시작 규칙으로 응시를 받아 첫 문제를 엽니다.
  const startBattle = async () => {
    const { path, body } = quizStartRequest(stage, false);
    const attempt = await save.run(path, attemptDecoder, 'POST', body);
    if (attempt) router.replace({ pathname: '/quiz', params: { stageId: attempt.stageId, attemptId: attempt.attemptId, kind: isBoss ? 'boss' : 'normal' } });
  };

  // 취소하거나 다른 화면에서 학습으로 복귀하면 이전에 선택했던 목적지와 이동 승인을 모두 지웁니다.
  const cancelExit = useCallback(() => {
    pendingExit.current = null;
    setExitState('reading');
  }, []);
  useFocusEffect(cancelExit);

  // 탭·단계 목록·뒤로가기가 실제로 요청한 동작을 보관합니다. 재학습과 보스 단계는 저장할 위치가 없습니다.
  const requestExit = useCallback((navigate: () => void) => {
    if (pendingExit.current || exitState === 'approved' || (summary && save.busy)) return;
    if (!trackPosition && !summary) { navigate(); return; }
    pendingExit.current = navigate;
    setExitState(trackPosition ? 'confirm' : 'approved');
  }, [trackPosition, exitState, save.busy, summary]);

  // 공통 화면이 뒤로가기 가로채기를 해제한 다음, 승인한 이동을 한 번만 실행합니다.
  useEffect(() => {
    if (exitState !== 'approved') return;
    const navigate = pendingExit.current;
    pendingExit.current = null;
    navigate?.();
  }, [exitState]);

  const requestBack = useCallback(() => {
    if (exitState === 'confirm' || exitState === 'failed') {
      if (!save.busy) cancelExit();
      return;
    }
    if (summary) {
      if (!save.busy) setSummary(false);
      return;
    }
    requestExit(back);
  }, [back, cancelExit, exitState, requestExit, save.busy, summary]);

  // 장애 중 넘겨 본 쪽이 재조회한 실제 위치보다 우선하지 않도록 임시 선택을 비웁니다.
  const reloadPosition = () => {
    setPicked(null);
    setSummary(false);
    progress.reload();
  };
  const checkpoint = (pageNo: number) => canSave
    ? save.run(LEARNING_PATHS.progress(stage.stageId), object, 'PUT', { contentPosition: pageNo }) : null;
  const go = async (next: number) => {
    if (save.busy || next === position || next < 1 || next > pages.length) return;
    // 아래쪽 개념 탭으로 이동해도 새 페이지 제목부터 읽을 수 있게 합니다.
    scroll.current?.scrollTo({ y: 0, animated: false });
    setPicked(next);
    await checkpoint(next);
  };
  const leaveWithoutSaving = () => {
    if (!save.busy && pendingExit.current) setExitState('approved');
  };
  const saveAndExit = async () => {
    const navigate = pendingExit.current;
    if (!navigate || !canSave || save.busy) return;
    const saved = await checkpoint(position);
    if (pendingExit.current === navigate) setExitState(saved ? 'approved' : 'failed');
  };

  if (error) return <Screen title="마이크로러닝" tabs onBack={requestBack}>
    <LessonError message={error} onList={toSteps} onRetry={() => { setError(''); setRetry(value => value + 1); }} />
    {expired && <Reauthenticate />}
  </Screen>;

  const title = summary ? '핵심 정리' : stage.title;
  const subject = topic ? `${topic.title} · ${topic.topicNo}-${stage.stageNo}`
    : isBoss ? stage.stageCode + ' · 보스 전투' : stage.stageCode;
  const regionalLesson = topic?.topicNo === 2 || topic?.topicNo === 7;
  const quickQuiz = isBoss || (topic?.topicNo === 1 && stage.stageNo === 2);
  const battleLabel = isBoss ? '보스 전투 시작' : '전투 시작';
  // 마지막 카드에서는 전투에 쓰이는 단계의 개념을 순서대로 정리합니다.
  const summaryConcepts = lastPage && concepts ? concepts : page ? [page.concept] : [];
  // 보고 있는 카드의 개념 ID로 튜터가 승인된 원문을 찾을 수 있습니다.
  const tutorButton = page && <LinkRow title={quickQuiz ? `${page.concept.title}이 더 궁금해요` : '헷갈리는 개념이 있나요?'} subtitle="AI 튜터에게 질문"
    onPress={() => router.push({ pathname: '/tutor', params: { concept: page.concept.title, conceptId: page.concept.conceptId, stageId: stage.stageId } })} />;

  return <Screen key={summary ? 'summary' : 'reading'} title={title} tabs onBack={requestBack} scrollRef={scroll}
    interceptBack={(summary || trackPosition) && exitState !== 'approved'}
    onTabPress={(_path, navigate) => requestExit(navigate)}>
    {unknownPosition ? <ConfirmDialog visible={exitState === 'confirm'} stacked
      title="읽던 위치를 확인하지 못했어요"
      message="지금 나가면 이번에 읽은 위치는 저장되지 않아요. 이전에 저장한 위치는 그대로 유지돼요."
      cancelLabel="계속 학습" confirmLabel="저장하지 않고 나가기" onCancel={cancelExit} onConfirm={leaveWithoutSaving} />
    : <ConfirmDialog visible={exitState === 'confirm' || exitState === 'failed'} stacked
      title={exitState === 'failed' ? '읽은 위치를 저장하지 못했어요' : '학습을 잠시 멈출까요?'}
      message={exitState === 'failed' ? '지금 나가면 다음에 이전 위치에서 시작할 수 있어요.' : '지금까지 읽은 위치를 저장해요.\n홈에서 이어서 학습할 수 있어요.'}
      cancelLabel="계속 학습" confirmLabel={exitState === 'failed' ? '다시 저장하고 나가기' : '저장하고 나가기'} busy={save.busy}
      onCancel={cancelExit} onConfirm={saveAndExit}>
      {/* 장애가 계속되어도 사용자가 직접 선택하면 저장하지 않고 나갈 수 있습니다. */}
      {exitState === 'failed' && <>
        {!!save.error && <Notice tone="error">{save.error}</Notice>}
        {save.httpStatus === 401 && <Reauthenticate />}
        <LerenButton title="저장하지 않고 나가기" variant="secondary" disabled={save.busy} onPress={leaveWithoutSaving} />
      </>}
    </ConfirmDialog>}
    {(!concepts || progress.status === 'loading') && <LoadingSkeleton rows={2} label="학습 내용을 불러오고 있어요." />}
    {unknownPosition ? <>
      <Notice tone="error">읽던 위치를 불러오지 못했어요. 이전 기록을 보호하기 위해 위치 저장을 잠시 멈췄어요.</Notice>
      {progress.httpStatus === 401 ? <Reauthenticate />
        : <LerenButton title="읽던 위치 다시 불러오기" variant="secondary" onPress={reloadPosition} />}
    </> : progress.status === 'error' && <ApiStatus resource={progress} label="저장한 페이지" />}
    {page && <>
      <View style={styles.progress}>
        <Row style={styles.progressRow}>
          <Text style={styles.subject}>{subject}</Text>
          <Row style={styles.pageControls}>
            {!summary && pages.length > 1 && <PageArrow previous disabled={save.busy || position === 1} onPress={() => void go(position - 1)} />}
            <Text style={styles.progressLabel}>
              {position} / {pages.length}{summary ? (lastPage ? ' · 읽기 완료' : '') : ` · 약 ${pages.length}분`}
            </Text>
            {!summary && pages.length > 1 && <PageArrow disabled={save.busy || position === pages.length} onPress={() => void go(position + 1)} />}
          </Row>
        </Row>
        {/* 본문과 예시가 한 쪽에 묶인 경우를 포함해 서버에 저장하는 쪽 번호와 동일하게 나눕니다. */}
        <View style={styles.segments}>
          {pages.map((_, index) => {
            const number = index + 1;
            const current = number === position;
            const bar = <View style={styles.track}>
              {current ? <ActiveSegment /> : number < position && <View style={styles.fill} />}
            </View>;
            return summary || pages.length === 1
              ? <View key={number} style={styles.segment}>{bar}</View>
              : <Pressable key={number} accessibilityRole="button" accessibilityLabel={`${number}쪽 보기`}
                accessibilityState={{ selected: current, disabled: save.busy }} disabled={save.busy}
                style={styles.segment} onPress={() => void go(number)}>{bar}</Pressable>;
          })}
        </View>
      </View>
      {summary ? <>
        <LearningEntrance style={styles.cards}>
          {summaryConcepts.map(concept => {
            const recap = getLessonSummary(concept);
            return <Fragment key={concept.conceptId}>
              <LessonCard title={concept.title} body={concept.shortDefinition || (!recap ? concept.cards[0]?.body : undefined)} tone="intro" icon={BookOpen} />
              {!!recap && <LessonCard title="기억해요" body={recap} tone="intro" />}
            </Fragment>;
          })}
          <LessonCard title="이제 퀴즈로 확인해요"
            body={`${isBoss ? '보스 몬스터' : '일반 몬스터'} · 최대 ${stage.maxQuestionCount}문제\n${isBoss ? '보스 HP가 0이 되면 남은 보너스 문제까지 풀어요.' : '적 HP가 0이면 남은 문제 없이 바로 클리어해요.'}`} />
        </LearningEntrance>
        <LerenButton title={battleLabel} loading={save.busy} onPress={() => void startBattle()} />
        <LerenButton title="학습 내용 다시 보기" variant="secondary" style={styles.secondaryButton} disabled={save.busy} onPress={() => setSummary(false)} />
      </> : <>
        <LearningEntrance key={position} style={styles.cards}>
          <ReadingCards page={page} description={stage.description} />
        </LearningEntrance>
        {concepts && concepts.length > 1 && <Row style={styles.conceptList}>
          {concepts.map(concept => <Chip key={concept.conceptId} label={concept.title} active={concept === page.concept}
            onPress={() => void go(pages.findIndex(item => item.concept === concept) + 1)} />)}
        </Row>}
        <LerenButton title="핵심 정리 보기" disabled={save.busy} onPress={() => setSummary(true)} />
        {tutorButton}
        {(quickQuiz || regionalLesson) && <LerenButton title={regionalLesson ? '지역 단계로 돌아가기' : '단계 목록으로 돌아가기'}
          variant="secondary" style={styles.secondaryButton} onPress={() => requestExit(toSteps)} />}
      </>}
    </>}
    {concepts?.length === 0 && <>
      {!isBoss && <Notice>이 단계에 공개된 학습 개념이 없습니다.</Notice>}
      {!!stage.description && <LessonCard title={stage.title} body={stage.description} tone="intro" />}
      <LerenButton title={isBoss ? '보스 전투로' : '퀴즈 전투 시작'} disabled={save.busy} onPress={openQuiz} />
      <LerenButton title="단계 목록으로 돌아가기" variant="secondary" style={styles.secondaryButton} onPress={toSteps} />
    </>}
    {!!save.error && exitState === 'reading' && <Notice tone="error">{save.error}</Notice>}
    {save.httpStatus === 401 && exitState === 'reading' && <Reauthenticate />}
  </Screen>;
}

/** 첫 콘텐츠는 강조하고, 예시와 핵심 포인트는 원래 제목과 순서로 읽을 수 있게 표시합니다. */
function ReadingCards({ page, description }: { page: { concept: Concept; cards: Concept['cards'] }; description: string | null }) {
  const [first, ...rest] = page.cards;
  const definition = page.concept.shortDefinition;
  const firstBody = first?.body || definition || description || undefined;
  const extraDefinition = definition && !page.cards.some(card => card.body === definition) && definition !== firstBody ? definition : undefined;
  return <>
    <LessonCard title={first?.title || page.concept.title} body={firstBody} tone="intro" />
    {extraDefinition && <LessonCard title="개념" body={extraDefinition} />}
    {rest.map(card => {
      const isExample = /EXAMPLE|SUMMARY|TAKEAWAY/i.test(card.sectionType) || /예시|기억해요/.test(card.title ?? '');
      return <LessonCard key={card.sectionId} title={card.title ?? undefined} body={card.body} tone={isExample ? 'subtle' : 'plain'} />;
    })}
  </>;
}

function ActiveSegment() {
  const scaleX = useEntrance(280);
  return <Animated.View style={[styles.fill, { transform: [{ scaleX }] }]} />;
}

function PageArrow({ previous = false, disabled, onPress }: { previous?: boolean; disabled: boolean; onPress: () => void }) {
  const Icon = previous ? ChevronLeft : ChevronRight;
  return <Pressable accessibilityRole="button" accessibilityLabel={previous ? '이전 쪽' : '다음 쪽'} accessibilityState={{ disabled }}
    disabled={disabled} hitSlop={8} onPress={onPress} style={styles.pageArrow}>
    <Icon size={16} color={disabled ? COLORS.muted : COLORS.primary} />
  </Pressable>;
}

function LessonError({ message, onRetry, onList }: { message: string; onRetry: () => void; onList: () => void }) {
  return <>
    <LessonCard title="학습 내용을 불러오지 못했어요" body={message || '잠시 후 다시 시도해 주세요.'} tone="warning" icon={TriangleAlert} />
    <LerenButton title="다시 불러오기" onPress={onRetry} />
    <LerenButton title="단계 목록으로 돌아가기" variant="secondary" style={styles.secondaryButton} onPress={onList} />
  </>;
}

function LessonCard({ title, body, tone = 'plain', icon: Icon }: { title?: string; body?: string; tone?: LessonCardTone; icon?: CardIcon }) {
  return <LerenCard style={[styles.card, tone === 'intro' && styles.introCard, tone === 'subtle' && styles.subtleCard, tone === 'warning' && styles.warningCard]}>
    <Row style={styles.cardRow}>
      <View style={styles.cardText}>
        {!!title && <Text accessibilityRole="header" style={[styles.cardTitle, (tone === 'intro' || tone === 'subtle') && styles.colorTitle,
          (tone === 'intro' || tone === 'warning') && styles.largeCardTitle, Icon && styles.iconTitle]}>{title}</Text>}
        {!!body && <Text style={[styles.cardBody, Icon && styles.iconBody]}>{body}</Text>}
      </View>
      {Icon && <View style={styles.iconCircle} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Icon color={tone === 'warning' ? '#865915' : COLORS.primary} size={21} />
      </View>}
    </Row>
  </LerenCard>;
}

const styles = StyleSheet.create({
  progress: { gap: 6 },
  segments: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  segment: { flex: 1, minWidth: 24, minHeight: 24, justifyContent: 'center' },
  track: { height: 5, backgroundColor: '#E3E9F5', borderRadius: 5, overflow: 'hidden' },
  fill: { flex: 1, backgroundColor: COLORS.primary, transformOrigin: 'left center' },
  cards: { gap: LAYOUT.gap },
  progressRow: { justifyContent: 'space-between', gap: 8, minHeight: 21 },
  subject: { ...TYPOGRAPHY.label, fontSize: 14, lineHeight: 21, color: COLORS.ink, flex: 1 },
  pageControls: { flexShrink: 0, gap: 1 },
  progressLabel: { ...TYPOGRAPHY.label, fontSize: 13, lineHeight: 21, color: COLORS.primary },
  pageArrow: { width: 23, minHeight: 23, alignItems: 'center', justifyContent: 'center' },
  conceptList: { flexWrap: 'wrap' },
  secondaryButton: { borderColor: COLORS.line },
  card: { padding: 16, borderRadius: 14 },
  introCard: { backgroundColor: COLORS.soft, borderWidth: 0 },
  subtleCard: { backgroundColor: '#F5F7FB', borderWidth: 0 },
  warningCard: { backgroundColor: '#FFF6E6', borderWidth: 0, borderRadius: 16, minHeight: 88, justifyContent: 'center' },
  cardRow: { gap: 12 },
  cardText: { flex: 1, gap: 6, minWidth: 0 },
  cardTitle: { ...TYPOGRAPHY.label, fontSize: 16, lineHeight: 23, color: COLORS.ink },
  largeCardTitle: { fontSize: 19, lineHeight: 25 },
  colorTitle: { color: COLORS.primary },
  iconTitle: { color: COLORS.ink },
  cardBody: { ...TYPOGRAPHY.body, fontSize: 15, lineHeight: 23, color: COLORS.ink },
  iconBody: { fontSize: 13, lineHeight: 20, color: '#53657E' },
  iconCircle: { width: 42, height: 42, borderRadius: 21, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center' },
});
