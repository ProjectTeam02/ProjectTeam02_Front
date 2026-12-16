/** Figma 17번 결과·보상. 저장된 응시 상태와 실제 지급 내역에 따라 화면과 다음 동작을 선택합니다. */
import { useCallback, useEffect, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ArrowRight, BookOpen, Check, ChevronRight, Clock3, RotateCw } from 'lucide-react-native';
import { Image, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Screen from '../../components/ui/Screen';
import { returnToTab } from '../../components/ui/NavigationMotion';
import { Empty, LinkRow } from '../../components/ui/Primitives';
import { ApiStatus } from '../../components/ui/ApiStatus';
import LerenButton from '../../components/common/LerenButton';
import LerenCard from '../../components/common/LerenCard';
import Pressable from '../../components/common/MotionPressable';
import BattleOutcome from '../../components/game/BattleOutcome';
import LearningReferences from '../../components/game/LearningReferences';
import { battleHero } from '../../components/game/BattleArt';
import { LearningEntrance } from '../../components/game/LearningEntrance';
import { getStageTheme } from '../../constants/stageImages';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { useBackend } from '../../hooks/useBackend';
import { useLearningQuery } from '../../hooks/useLearningQuery';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useBackendProfile } from '../../context/BackendProfileContext';
import { detailDecoder } from '../../services/backend';
import { learningHistoryDetailPath } from '../../services/learningHistoryPath';
import {
  bossRulesDecoder, isLearningId, LEARNING_PATHS, resultDecoder, resultRewardsDecoder, stageDetailDecoder, topicsDecoder,
} from '../../services/learningApi';

function Summary({ title, detail, checking }: { title: string; detail: string; checking: boolean }) {
  return (
    <View style={[s.summary, checking && s.checking]}>
      <View style={s.summaryText}>
        <Text accessibilityRole="header" style={s.summaryTitle}>{title}</Text>
        <Text style={s.summaryDetail}>{detail}</Text>
      </View>
      {checking && <Clock3 size={22} color="#8A591C" />}
    </View>
  );
}

function InfoCard({ title, detail }: { title: string; detail: string }) {
  return <LerenCard style={s.infoCard}>
    <Text style={s.cardTitle}>{title}</Text>
    <Text style={s.summaryDetail}>{detail}</Text>
  </LerenCard>;
}

type RewardAmount = { label: '전체 EXP' | '경제 EXP' | '코인'; value: number };

// 항목 일부만 조회되는 경우에도 순서와 무관하게 지급 종류에 맞는 그림을 붙입니다.
function RewardIcon({ label }: { label: RewardAmount['label'] }) {
  return <Svg width={30} height={30} viewBox="0 0 24 24" aria-hidden>
    {label === '전체 EXP' ? <>
      <Path fill="#439BFF" stroke="#123779" strokeWidth={1.6} strokeLinejoin="round"
        d="M11 2H13L16 8L23 9V11L18 16L19 22H17L12 19L7 22H5L6 16L1 11V9L8 8Z" />
      <Path fill="#80FBFF" d="M12 3L14 10L21 10L15 14L17 19L12 16L7 19L9 14L3 10L10 10Z" />
      <Path fill="#EEFCFF" d="M12 6V13L6 11H11Z" />
    </> : label === '경제 EXP' ? <>
      <Path fill="#00A987" stroke="#03524F" strokeWidth={1.6} strokeLinejoin="round"
        d="M2 9L6 4H18L22 9V11L12 22L2 11Z" />
      <Path fill="#00E4B9" d="M3 10L7 5H17L21 10Z" />
      <Path fill="#5CFCD2" d="M8 10L10 5H14L16 10L12 20Z" />
      <Path fill="#007872" d="M4 11H8L12 20L16 11H20L12 21Z" />
      <Path fill="#EEFFFF" d="M6 6H9L7 9H4ZM10 5H14L15 9H9Z" />
    </> : <>
      <Path fill="#F89F08" stroke="#8F4605" strokeWidth={1.6} d="M8 2H16L21 7V17L16 22H8L3 17V7Z" />
      <Path fill="#FFD325" d="M8 3H15L19 7V16L15 20H8L4 16V7Z" />
      <Path fill="#FFAB00" stroke="#D1730A" d="M9 6H14L16 9V15L14 17H9L7 15V9Z" />
      <Path fill="#FFF9AA" d="M8 3H15V5H8L6 8H4ZM10 7H13V9H10L9 11H8V9Z" />
    </>}
  </Svg>;
}

function RewardAmounts({ amounts }: { amounts: RewardAmount[] }) {
  const reduced = useReducedMotion();
  const [fraction, setFraction] = useState(reduced ? 1 : 0);
  // 원장에 있는 항목만 한 번에 올립니다. 화면을 닫으면 중지하고 동작 줄이기에서는 최종 지급액을 바로 표시합니다.
  useEffect(() => {
    if (reduced) return;
    let start: number | undefined;
    let frame: number;
    const tick = (time: number) => {
      start ??= time;
      const elapsed = Math.min(1, Math.max(0, time - start) / 720);
      setFraction(1 - (1 - elapsed) ** 3);
      if (elapsed < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [reduced]);
  return (
    <View style={s.rewards}>
      {amounts.map(({ label, value }, index) => <View key={label} style={[s.rewardColumn, index > 0 && s.rewardDivider]}>
        <RewardIcon label={label} />
        <Text style={s.rewardAmount} accessibilityLabel={`+${value.toLocaleString()}`}>
          +{(reduced ? value : Math.round(value * fraction)).toLocaleString()}
        </Text>
        <Text style={s.rewardLabel}>{label}</Text>
      </View>)}
    </View>
  );
}

// 진입 경로에서 전달된 이전 수치는 비어 있거나 유효하지 않으면 레벨 업 판정에 사용하지 않습니다.
function priorNumber(value?: string) {
  if (!value || !/^\d+$/.test(value)) return undefined;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : undefined;
}

// 결과를 닫는 버튼은 하단 탭과 같은 경로로 복귀해 종료한 학습이 뒤로가기 이력에 남지 않게 합니다.
const home = () => returnToTab('/home');
const explore = () => returnToTab('/explore');
const history = () => router.push({ pathname: '/statistics', params: { tab: 'history' } });
const review = () => router.push('/review');

export default function ResultScreen() {
  const { attemptId, kind, levelBefore, expBefore } = useLocalSearchParams<{
    attemptId?: string; kind?: string; levelBefore?: string; expBefore?: string;
  }>();
  const boss = kind === 'boss';
  const validId = isLearningId(attemptId);
  const result = useLearningQuery(validId ? (boss ? LEARNING_PATHS.bossAttempt(attemptId) : LEARNING_PATHS.result(attemptId)) : null, resultDecoder);
  const attempt = result.data;
  const stage = useLearningQuery(attempt ? LEARNING_PATHS.stage(attempt.stageId) : null, stageDetailDecoder);
  const passed = attempt?.status === 'PASSED';
  const rewarded = passed && attempt.rewardGranted;
  const wrongCount = attempt ? attempt.submittedCount - attempt.correctCount : 0;
  const rewards = useLearningQuery(rewarded ? LEARNING_PATHS.resultRewards : null, resultRewardsDecoder);
  // 결과도 전투와 동일한 주제 배경과 보스 전용 체력 규칙을 확인합니다. 부가 정보 조회가 실패해도 판정은 그대로 보여 줍니다.
  const topics = useBackend(validId ? LEARNING_PATHS.topics : null, topicsDecoder);
  const bossRules = useBackend(attempt && boss ? LEARNING_PATHS.bossDetail(attempt.stageId) : null, bossRulesDecoder);
  // 일반 전투를 오답과 함께 통과했을 때만 상세 화면의 마지막 문항 해설을 미리 읽습니다.
  const record = useLearningQuery(validId && passed && !boss && wrongCount > 0
    ? learningHistoryDetailPath({ recordType: 'LEARNING', recordId: attemptId }) : null, detailDecoder);
  const profile = useBackendProfile();
  const reloadProfile = profile.reload;
  useFocusEffect(useCallback(() => { reloadProfile(); }, [reloadProfile]));

  if (!validId) return <Screen title="학습 결과" tabs>
    <Empty title="저장된 응시를 선택해 주세요" action="경제 탐험 보기" onPress={explore} />
  </Screen>;

  // 결과 확인은 저장된 응시만 다시 조회합니다. 이 화면에서는 새 전투를 생성하지 않습니다.
  if (!attempt) {
    const checking = result.status === 'loading';
    return <Screen title="결과 확인" tabs>
      <Summary title={checking ? '결과 저장을 확인하고 있어요' : '저장된 결과를 확인하지 못했어요'}
        detail={checking ? '응시 결과와 보상 지급 여부를 서버에서 조회하고 있어요.' : '학습 이력을 열거나 저장된 결과를 다시 조회할 수 있어요.'}
        checking={checking} />
      {!checking && <ApiStatus resource={result} label="저장된 결과" />}
      <LerenButton title="홈으로 돌아가기" variant="secondary" onPress={home} />
      <LinkRow title="학습 이력 보기" onPress={history} />
    </Screen>;
  }

  const stageInfo = stage.data;
  const topic = topics.data?.items.find(item => item.topicId === stageInfo?.topicId);
  const { hero } = battleHero(profile.data);
  const backdrop = topic && getStageTheme(topic.topicNo)?.artwork;
  const outcome = <BattleOutcome key={attemptId} passed={passed} boss={boss} hero={hero} backdrop={backdrop} />;
  const relearn = passed && !boss && !rewarded;
  const exp = rewards.data?.find(item => item.stageId === attempt.stageId && item.type === 'EXP');
  const coins = rewards.data?.find(item => item.stageId === attempt.stageId && item.type === 'COIN');
  // 지급 원장의 항목이 따로 도착해도 실제로 확인한 금액은 각각 표시합니다.
  const rewardAmounts: RewardAmount[] = [];
  if (exp?.type === 'EXP') rewardAmounts.push({ label: '전체 EXP', value: exp.totalExp }, { label: '경제 EXP', value: exp.economyExp });
  if (coins?.type === 'COIN') rewardAmounts.push({ label: '코인', value: coins.coins });
  const previousLevel = priorNumber(levelBefore);
  const previousExp = priorNumber(expBefore);
  const member = profile.status === 'success' ? profile.data : null;

  // 제출 직전 값과 최신 서버 잔액 차이가 이번 원장 금액과 일치할 때만 레벨 업을 표시합니다.
  const levelUp = rewarded && previousLevel !== undefined && previousExp !== undefined
    && member?.level != null && member.totalExp != null && exp?.type === 'EXP'
    && member.level > previousLevel && member.totalExp - previousExp === exp.totalExp;
  const topicLabel = boss ? '보스 전투' : '일반 전투';
  const maxHp = boss ? bossRules.data?.initialMonsterHp : stageInfo?.initialMonsterHp;
  const hp = maxHp ? `${attempt.hp} / ${maxHp}` : String(attempt.hp);
  const summary = <View style={s.score}>
    <Text accessibilityRole="header" style={s.stageTitle}>{stageInfo?.title ?? topicLabel}</Text>
    <View style={s.stats}>
      {passed && <View style={s.check}><Check size={14} color={COLORS.surface} strokeWidth={3.5} /></View>}
      <Text style={s.scoreValue}>정답 {attempt.correctCount} / {attempt.submittedCount}</Text>
      <Text style={s.hp}>{boss ? '보스' : '적'} HP {hp}</Text>
    </View>
  </View>;
  const lastAnswer = record.data?.submissions.at(-1);

  const openDetails = () => router.push({ pathname: '/learning-detail', params: { recordType: 'LEARNING', recordId: attemptId } });
  const retry = () => router.replace({ pathname: '/quiz', params: { stageId: attempt.stageId, mode: 'retry' } });
  const study = () => router.replace({ pathname: '/lesson', params: { stageId: attempt.stageId } });
  const steps = () => {
    if (stageInfo) router.dismissTo({ pathname: '/steps', params: { topicId: stageInfo.topicId } });
    else explore();
  };
  const continueAdventure = boss ? explore : steps;

  const links = <View style={s.links}>
    {!passed && <Pressable accessibilityRole="button" onPress={review} style={s.link}><Text style={s.linkText}>복습 목록</Text></Pressable>}
    <Pressable accessibilityRole="button" onPress={history} style={s.link}><Text style={s.linkText}>학습 이력</Text></Pressable>
    <Pressable accessibilityRole="button" onPress={home} style={s.link}><Text style={s.linkText}>홈으로</Text></Pressable>
  </View>;

  if (!passed) {
    // 보스는 마지막 문제까지 제출해야 합니다. 일반 전투의 최소 정답 수를 적용하지 않습니다.
    const rule = !boss && stageInfo?.requiredCorrectCount;
    const deficit = rule && rule <= attempt.maxQuestionCount ? rule - attempt.correctCount : 0;
    const hint = deficit === 1 ? '한 문제만 더 맞히면 돼요'
      : deficit > 1 ? `${deficit}문제 더 맞히면 돼요`
      : boss && attempt.hp > 0 ? `보스 HP가 ${attempt.hp} 남았어요` : '해설을 보고 다시 도전해요';
    const ruleText = boss ? '마지막 문제까지 답하고 보스 HP를 0으로 만들면 클리어해요.'
      : '적 HP가 0이면 남은 문제 없이 바로 클리어해요.';
    // 여러 개념이 연결된 단계에서 오답의 원인을 임의로 추측하지 않습니다.
    const concept = stageInfo?.concepts.length === 1 ? stageInfo.concepts[0] : undefined;
    const note = concept?.shortDefinition || concept?.summary;
    return <Screen title="전투 결과" tabs>
      {outcome}
      {summary}
      <View style={s.tip}>
        <Image source={require('../../../assets/figma06/book.png')} resizeMode="contain" style={s.book} accessible={false} />
        <View style={s.tipText}>
          <Text style={s.tipTitle}>{hint}</Text>
          <Text style={s.tipDetail} numberOfLines={note ? 3 : undefined}>{note || ruleText}</Text>
        </View>
      </View>
      <Pressable accessibilityRole="button" onPress={openDetails} style={s.detailRow}>
        <BookOpen size={21} color={COLORS.muted} />
        <Text style={s.detailLabel}>{wrongCount > 0 ? `틀린 문제 ${wrongCount}개 보기` : '문항별 해설 보기'}</Text>
        <ChevronRight size={19} color={COLORS.muted} />
      </Pressable>
      <LerenButton title="다시 도전하기" leadingIcon={<RotateCw color={COLORS.surface} size={21} />} onPress={retry} />
      <LerenButton title="개념 다시 학습" variant="secondary" onPress={study} />
      {stageInfo?.progressStatus === 'PASSED' && <Text style={s.footnote}>기존 클리어 기록은 유지돼요.</Text>}
      {!!note && <Text style={s.footnote}>{ruleText}</Text>}
      {links}
    </Screen>;
  }

  const screenTitle = levelUp ? '레벨 업' : relearn ? '재학습 완료' : boss ? '지역 클리어' : '전투 결과';
  // 마지막 보스와 재학습에서는 새 지역이 열렸다고 안내하지 않습니다.
  const hasNextRegion = topic && topics.data?.items.some(item => item.topicNo > topic.topicNo);
  const next = boss ? (hasNextRegion && rewarded ? '다음 지역 보기' : '전체 탐험 지도 보기')
    : levelUp ? '다음 모험 이어가기' : relearn ? '학습으로 돌아가기' : '다음 단계 보기';
  return <Screen title={screenTitle} tabs>
    {outcome}
    {summary}
    {rewarded && <>
      {rewardAmounts.length > 0 && <RewardAmounts key={attemptId} amounts={rewardAmounts} />}
      {rewards.status === 'success' && rewardAmounts.length === 0 &&
        <InfoCard title="첫 통과 보상을 받았어요" detail="상세 지급 내역은 성장 기록에서 확인할 수 있어요." />}
      {rewards.status !== 'success' && <ApiStatus resource={rewards} label="보상 내역" />}
    </>}
    {!relearn && member?.totalExp != null && (
      <View style={s.growth}>
        <Text style={s.growthLabel}>{levelUp ? `Lv. ${previousLevel} → ${member.level}`
          : member.level != null ? `Lv. ${member.level}` : '전체 성장'}</Text>
        <Text style={s.growthValue}>누적 {member.totalExp.toLocaleString()} EXP</Text>
      </View>
    )}
    {levelUp && <LearningEntrance style={s.level}>
      <Text style={s.cardTitle}>Lv. {member.level}이 되었어요!</Text>
      {member.economyLevel != null && <Text style={s.growthValue}>경제 Lv. {member.economyLevel}</Text>}
    </LearningEntrance>}
    {relearn && <InfoCard title="재학습에는 추가 보상이 없어요" detail="경험치·코인 지급 없이 학습 기록과 정오답만 저장돼요." />}
    {boss && <Text style={s.tipTitle}>{topic ? `${topic.title} 학습을 완료했어요!` : '지역 학습을 완료했어요!'}</Text>}
    <LerenButton title={next} onPress={continueAdventure} trailingIcon={<ArrowRight color={COLORS.surface} size={21} />} />
    <LerenButton title="해설 보기" variant="secondary" onPress={openDetails} />
    {levelUp && <LinkRow title="나의 학습 통계" subtitle="성장 기록 보기" onPress={() => router.push('/statistics')} />}
    {!!lastAnswer?.explanation && <InfoCard title="마지막 문항 해설" detail={lastAnswer.explanation} />}
    <LearningReferences sources={lastAnswer?.sources} />
    {links}
  </Screen>;
}

const s = StyleSheet.create({
  summary: {
    minHeight: 94,
    backgroundColor: '#F3F6FA',
    borderRadius: 16,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  summaryText: { flex: 1, minWidth: 0, gap: 5 },
  summaryTitle: { ...TYPOGRAPHY.heading, fontSize: 18, lineHeight: 25, color: COLORS.ink },
  summaryDetail: { ...TYPOGRAPHY.small, fontSize: 12, lineHeight: 18, color: '#526582' },
  checking: { backgroundColor: '#FDF4E4' },
  score: { paddingHorizontal: 3, gap: 4 },
  stageTitle: { ...TYPOGRAPHY.heading, fontSize: 22, lineHeight: 30, color: COLORS.ink },
  stats: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  check: { width: 19, height: 19, borderRadius: 10, backgroundColor: COLORS.success, alignItems: 'center', justifyContent: 'center' },
  scoreValue: { ...TYPOGRAPHY.label, fontSize: 16, lineHeight: 23, color: COLORS.ink },
  hp: { ...TYPOGRAPHY.small, fontSize: 13, lineHeight: 19, color: '#536583', marginLeft: 'auto' },
  tip: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#E9ECFF', borderRadius: 14, padding: 14, gap: 12 },
  book: { width: '22%', maxWidth: 66, height: 63 },
  tipText: { flex: 1, borderLeftWidth: 1, borderLeftColor: '#B1C1DE', paddingLeft: 12, gap: 5 },
  tipTitle: { ...TYPOGRAPHY.label, fontSize: 16, lineHeight: 22, color: COLORS.ink },
  tipDetail: { ...TYPOGRAPHY.small, fontSize: 14, lineHeight: 21, color: '#354662' },
  detailRow: { minHeight: 48, borderWidth: 1, borderColor: '#D3DFEE', borderRadius: 12, flexDirection: 'row',
    alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 11 },
  detailLabel: { ...TYPOGRAPHY.label, fontSize: 15, lineHeight: 21, color: COLORS.ink, flex: 1 },
  infoCard: { backgroundColor: '#F3F6FA', borderWidth: 0, padding: 14, gap: 4 },
  cardTitle: { ...TYPOGRAPHY.label, fontSize: 15, lineHeight: 22, color: COLORS.ink },
  rewards: { flexDirection: 'row', paddingVertical: 13, borderRadius: 14, backgroundColor: '#E8EFFF' },
  rewardColumn: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 3 },
  rewardDivider: { borderLeftWidth: 1, borderLeftColor: '#C5D3EB' },
  rewardAmount: { ...TYPOGRAPHY.heading, fontSize: 23, lineHeight: 28, color: COLORS.ink, textAlign: 'center', fontVariant: ['tabular-nums'] },
  rewardLabel: { ...TYPOGRAPHY.label, fontSize: 13, lineHeight: 18, color: '#40526C', textAlign: 'center' },
  growth: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, paddingHorizontal: 4 },
  growthLabel: { ...TYPOGRAPHY.label, fontSize: 17, lineHeight: 24, color: COLORS.primary },
  growthValue: { ...TYPOGRAPHY.label, fontSize: 14, lineHeight: 21, color: '#40526C' },
  level: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap',
    padding: 13, gap: 6, backgroundColor: COLORS.goldBg, borderRadius: 13 },
  links: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 9 },
  linkText: { ...TYPOGRAPHY.small, fontSize: 14, lineHeight: 20, color: '#516580' },
  footnote: { ...TYPOGRAPHY.small, color: '#516580' },
});
