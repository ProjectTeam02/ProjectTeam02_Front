/** 서버 학습 카드를 읽고 핵심 정리를 확인한 뒤 퀴즈 전투를 시작합니다. */
import { Fragment, useCallback, useEffect, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { BookOpen, ChevronLeft, ChevronRight, TriangleAlert } from 'lucide-react-native';
import Screen from '../../components/ui/Screen';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { Body, Chip, Empty, LinkRow, Notice, Progress, Row } from '../../components/ui/Primitives';
import { ApiStatus } from '../../components/ui/ApiStatus';
import LerenCard from '../../components/common/LerenCard';
import LerenButton from '../../components/common/LerenButton';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { useBackend, useBackendAction } from '../../hooks/useBackend';
import { useAuth } from '../../context/AuthContext';
import { backendRequest, object } from '../../services/backend';
import {
  activeProgressDecoder, attemptDecoder, conceptDecoder, isLearningId, LEARNING_PATHS, quizStartRequest, stageDetailDecoder, topicsDecoder,
  type Concept, type StageDetail,
} from '../../services/learningApi';
import { getLessonSummary } from './lessonSummary';

export default function MicroLearningScreen() {
  const { stageId } = useLocalSearchParams<{ stageId?: string }>();
  const stage = useBackend(isLearningId(stageId) ? LEARNING_PATHS.stage(stageId) : null, stageDetailDecoder);
  const returnToList = () => router.canGoBack() ? router.back() : router.replace('/explore');

  if (!isLearningId(stageId)) return <Screen title="마이크로러닝" tabs>
    <Empty title="학습 단계를 선택해 주세요" action="경제 탐험 보기" onPress={returnToList} />
  </Screen>;
  if (stage.data?.isUnlocked) return <Lesson key={stageId} stage={stage.data} />;
  return <Screen title="마이크로러닝" tabs onBack={returnToList}>
    {stage.status === 'error'
      ? <LessonError message={stage.error} onRetry={stage.reload} onList={returnToList} />
      : <ApiStatus resource={stage} label="학습 내용" />}
    {stage.data && <Notice>이전 단계 또는 선수 주제를 먼저 완료해 주세요.</Notice>}
  </Screen>;
}

type ExitTarget = 'back' | 'steps';
type LessonCardTone = 'intro' | 'plain' | 'subtle' | 'warning';
type CardIcon = typeof BookOpen;

function Lesson({ stage }: { stage: StageDetail }) {
  const { session } = useAuth();
  const token = session?.accessToken;
  const isBoss = stage.stageType === 'BOSS';
  const progress = useBackend(!isBoss ? LEARNING_PATHS.active : null, activeProgressDecoder);
  const topics = useBackend(!isBoss ? LEARNING_PATHS.topics : null, topicsDecoder);
  const topic = topics.data?.items.find(item => item.topicId === stage.topicId);
  const save = useBackendAction();
  const [concepts, setConcepts] = useState<Concept[] | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [summary, setSummary] = useState(false);
  const [exitTarget, setExitTarget] = useState<ExitTarget | null>(null);

  // 단계의 공개 개념과 본문은 기존 API에서 가져오고, 화면을 닫으면 조회를 취소합니다.
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    Promise.all(stage.concepts.map(concept => backendRequest(token, LEARNING_PATHS.concept(concept.conceptId), conceptDecoder, { signal: controller.signal })))
      .then(data => { if (!controller.signal.aborted) setConcepts(data); })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : '잠시 후 다시 시도해 주세요.');
      });
    return () => controller.abort();
  }, [stage.concepts, token, retry]);

  const pages = (concepts ?? []).flatMap(concept => {
    const pageNos = [...new Set(concept.cards.map(card => card.pageNo))];
    return (pageNos.length ? pageNos : [0]).map(no => ({ concept, cards: concept.cards.filter(card => card.pageNo === no) }));
  });
  const saved = progress.data?.find(item => item.stageId === stage.stageId)?.position ?? 1;
  const position = Math.max(1, Math.min(picked ?? saved, pages.length));
  const lastPage = position === pages.length;
  const page = progress.status === 'loading' ? undefined : pages[position - 1];
  const canSave = !!page && !isBoss && stage.progressStatus !== 'PASSED';
  const openQuiz = () => router.push({ pathname: '/quiz', params: { stageId: stage.stageId } });
  const toSteps = useCallback(() => router.dismissTo({ pathname: '/steps', params: { topicId: stage.topicId } }), [stage.topicId]);
  const back = useCallback(() => router.canGoBack() ? router.back() : toSteps(), [toSteps]);

  // 핵심 정리에서 확정하면 기존 퀴즈 시작 규칙으로 응시를 받아 첫 문제를 엽니다.
  const startBattle = async () => {
    const { path, body } = quizStartRequest(stage, false);
    const attempt = await save.run(path, attemptDecoder, 'POST', body);
    if (attempt) router.push({ pathname: '/quiz', params: { stageId: attempt.stageId, attemptId: attempt.attemptId, kind: isBoss ? 'boss' : 'normal' } });
  };

  const requestBack = useCallback(() => {
    if (summary) {
      if (!save.busy) setSummary(false);
      return;
    }
    if (canSave) { setExitTarget('back'); return; }
    back();
  }, [back, canSave, save.busy, summary]);

  // 안드로이드의 시스템 뒤로가기도 헤더와 동일한 저장 확인을 거칩니다.
  useFocusEffect(useCallback(() => {
    if (!summary && !canSave) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      requestBack();
      return true;
    });
    return () => listener.remove();
  }, [canSave, requestBack, summary]));

  const checkpoint = (pageNo: number) => save.run(LEARNING_PATHS.progress(stage.stageId), object, 'PUT', { contentPosition: pageNo });
  const go = async (next: number) => {
    if (save.busy || next === position || next < 1 || next > pages.length) return;
    setPicked(next);
    if (canSave) await checkpoint(next);
  };
  const requestSteps = () => canSave ? setExitTarget('steps') : toSteps();
  const saveAndExit = async () => {
    if (!exitTarget || !await checkpoint(position)) return;
    setExitTarget(null);
    if (exitTarget === 'steps') toSteps();
    else back();
  };

  if (error) return <Screen title="마이크로러닝" tabs onBack={requestBack}>
    <LessonError message={error} onList={toSteps} onRetry={() => { setError(''); setRetry(value => value + 1); }} />
  </Screen>;

  const title = summary ? '핵심 정리' : stage.title;
  const subject = topic ? (topic.topicNo === 1 ? `${topic.title} · ${topic.topicNo}-${stage.stageNo}` : `STAGE ${topic.topicNo} · ${topic.title}`)
    : isBoss ? stage.stageCode + ' · 보스 전투' : stage.stageCode;
  const regionalLesson = topic?.topicNo === 2 || topic?.topicNo === 7;
  const quickQuiz = isBoss || (topic?.topicNo === 1 && stage.stageNo === 2);
  const battleLabel = isBoss ? '보스 전투 시작' : '전투 시작';
  const summaryLabel = lastPage || quickQuiz ? battleLabel : '핵심 정리 보기';
  // 마지막 카드에서는 전투에 쓰이는 단계의 개념을 순서대로 정리합니다.
  const summaryConcepts = lastPage && concepts ? concepts : page ? [page.concept] : [];
  // 보고 있는 카드의 개념 ID로 튜터가 승인된 원문을 찾을 수 있습니다.
  const tutorButton = page && <LinkRow title={quickQuiz ? `${page.concept.title}이 더 궁금해요` : '헷갈리는 개념이 있나요?'} subtitle="AI 튜터에게 질문"
    onPress={() => router.push({ pathname: '/tutor', params: { concept: page.concept.title, conceptId: page.concept.conceptId, stageId: stage.stageId } })} />;

  return <Screen key={summary ? 'summary' : 'reading'} title={title} tabs onBack={requestBack}>
    <ConfirmDialog visible={exitTarget !== null} stacked title="학습을 잠시 멈출까요?"
      message={save.error || '지금까지 읽은 위치를 저장해요.\n홈에서 이어서 학습할 수 있어요.'}
      cancelLabel="계속 학습" confirmLabel="저장하고 나가기" busy={save.busy}
      onCancel={() => setExitTarget(null)} onConfirm={saveAndExit} />
    {!concepts && <Body muted>학습 내용을 불러오고 있어요.</Body>}
    {progress.status === 'error' && <ApiStatus resource={progress} label="저장한 페이지" />}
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
        <Progress value={position / pages.length} />
      </View>
      {summary ? <>
        {summaryConcepts.map(concept => {
          const recap = getLessonSummary(concept);
          return <Fragment key={concept.conceptId}>
            <LessonCard title={concept.title} body={concept.shortDefinition || (!recap ? concept.cards[0]?.body : undefined)} tone="intro" icon={BookOpen} />
            {!!recap && <LessonCard title="기억해요" body={recap} tone="intro" />}
          </Fragment>;
        })}
        <LessonCard title="이제 퀴즈로 확인해요"
          body={`${isBoss ? '보스 몬스터' : '일반 몬스터'} · 최대 ${stage.maxQuestionCount}문제\n${isBoss ? '보스 HP가 0이 되면 남은 보너스 문제까지 풀어요.' : '적 HP가 0이면 남은 문제 없이 바로 클리어해요.'}`} />
        <LerenButton title={battleLabel} loading={save.busy} onPress={() => void startBattle()} />
        <LerenButton title="학습 내용 다시 보기" variant="secondary" style={styles.secondaryButton} disabled={save.busy} onPress={() => setSummary(false)} />
      </> : <>
        <ReadingCards page={page} description={stage.description} />
        {concepts && concepts.length > 1 && <Row style={styles.conceptList}>
          {concepts.map(concept => <Chip key={concept.conceptId} label={concept.title} active={concept === page.concept}
            onPress={() => void go(pages.findIndex(item => item.concept === concept) + 1)} />)}
        </Row>}
        <LerenButton title={summaryLabel} disabled={save.busy} onPress={() => setSummary(true)} />
        {tutorButton}
        {(quickQuiz || regionalLesson) && <LerenButton title={regionalLesson ? '지역 단계로 돌아가기' : '단계 목록으로 돌아가기'}
          variant="secondary" style={styles.secondaryButton} onPress={requestSteps} />}
      </>}
    </>}
    {concepts?.length === 0 && <>
      {!isBoss && <Notice>이 단계에 공개된 학습 개념이 없습니다.</Notice>}
      {!!stage.description && <LessonCard title={stage.title} body={stage.description} tone="intro" />}
      <LerenButton title={isBoss ? '보스 전투로' : '퀴즈 전투 시작'} disabled={save.busy} onPress={openQuiz} />
      <LerenButton title="단계 목록으로 돌아가기" variant="secondary" style={styles.secondaryButton} onPress={toSteps} />
    </>}
    {!!save.error && !exitTarget && <Notice tone="error">{save.error}</Notice>}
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
