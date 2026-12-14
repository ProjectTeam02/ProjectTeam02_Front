/** Figma 17번 결과·보상. 저장된 응시 상태와 실제 지급 내역에 따라 화면과 다음 동작을 선택합니다. */
import { useCallback } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Clock3 } from 'lucide-react-native';
import { Image, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import Screen from '../../components/ui/Screen';
import { Empty, LinkRow } from '../../components/ui/Primitives';
import { ApiStatus } from '../../components/ui/ApiStatus';
import LerenButton from '../../components/common/LerenButton';
import LerenCard from '../../components/common/LerenCard';
import { heroImage } from '../../constants/heroImage';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { useLearningQuery } from '../../hooks/useLearningQuery';
import { useBackendProfile } from '../../context/BackendProfileContext';
import { detailDecoder, PATHS } from '../../services/backend';
import {
  isLearningId, LEARNING_PATHS, resultDecoder, resultRewardsDecoder, stageDetailDecoder, topicsDecoder,
} from '../../services/learningApi';

function Summary({ title, detail, hero, tone }: {
  title: string; detail: string; hero?: ImageSourcePropType; tone: 'success' | 'failure' | 'checking';
}) {
  return (
    <View style={[s.summary, tone === 'failure' && s.neutral, tone === 'checking' && s.checking]}>
      <View style={s.summaryText}>
        <Text accessibilityRole="header" style={s.summaryTitle}>{title}</Text>
        <Text style={s.summaryDetail}>{detail}</Text>
      </View>
      {(hero || tone === 'checking') && <View style={s.medallion}>
        {hero ? <Image source={hero} resizeMode="contain" style={s.hero} accessible={false} />
          : <Clock3 size={22} color="#8A591C" />}
      </View>}
    </View>
  );
}

function InfoCard({ title, detail }: { title: string; detail: string }) {
  return <LerenCard style={s.infoCard}>
    <Text style={s.cardTitle}>{title}</Text>
    <Text style={s.summaryDetail}>{detail}</Text>
  </LerenCard>;
}

function RewardAmounts({ amounts }: { amounts: { label: string; value: number }[] }) {
  return (
    <View style={s.rewards}>
      {amounts.map(({ label, value }, index) => <View key={label} style={[s.rewardColumn, index > 0 && s.rewardDivider]}>
        <Text style={s.rewardAmount}>+{value.toLocaleString()}</Text>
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

const home = () => router.replace('/home');
const explore = () => router.replace('/explore');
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
  const topics = useLearningQuery(passed && boss ? LEARNING_PATHS.topics : null, topicsDecoder);
  const record = useLearningQuery(validId && passed && !boss && wrongCount > 0
    ? `${PATHS.history}/LEARNING/${attemptId}` : null, detailDecoder);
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
        tone={checking ? 'checking' : 'failure'} />
      {!checking && <ApiStatus resource={result} label="저장된 결과" />}
      <LerenButton title="홈으로 돌아가기" variant="secondary" onPress={home} />
      <LinkRow title="학습 이력 보기" onPress={history} />
    </Screen>;
  }

  const stageInfo = stage.data;
  const topic = topics.data?.items.find(item => item.topicId === stageInfo?.topicId);
  const hero = heroImage(profile.data?.characterClass);
  const relearn = passed && !boss && !rewarded;
  const exp = rewards.data?.find(item => item.stageId === attempt.stageId && item.type === 'EXP');
  const coins = rewards.data?.find(item => item.stageId === attempt.stageId && item.type === 'COIN');
  // 지급 원장의 항목이 따로 도착해도 실제로 확인한 금액은 각각 표시합니다.
  const rewardAmounts: { label: string; value: number }[] = [];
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
  const hp = stageInfo ? `${attempt.hp} / ${stageInfo.initialMonsterHp}` : String(attempt.hp);
  const summaryDetail = [stageInfo?.title ?? topicLabel, `정답 ${attempt.correctCount} / ${attempt.submittedCount}`, `적 HP ${hp}`].join(' · ');
  const detailLabel = wrongCount === 0 ? '모두 정답 · 해설 보기' : `정답 ${attempt.correctCount} · 오답 ${wrongCount} · 해설 보기`;
  const explanation = record.data?.submissions.at(-1)?.explanation;

  const openDetails = () => router.push({ pathname: '/learning-detail', params: { recordType: 'LEARNING', recordId: attemptId } });
  const retry = () => router.replace({ pathname: '/quiz', params: { stageId: attempt.stageId, mode: 'retry' } });
  const study = () => router.push({ pathname: '/lesson', params: { stageId: attempt.stageId } });
  const steps = () => {
    if (stageInfo) router.replace({ pathname: '/steps', params: { topicId: stageInfo.topicId } });
    else explore();
  };
  const continueAdventure = boss ? explore : steps;

  if (!passed) {
    const rule = stageInfo?.requiredCorrectCount;
    const title = boss ? '보스를 클리어하지 못했어요' : '클리어하지 못했어요';
    const hint = rule !== undefined ? `${boss ? '보스' : '일반 몬스터'}는 ${rule}/${attempt.maxQuestionCount} 이상 정답이 필요해요`
      : '해설을 복습하고 다시 도전해요';
    const progress = stageInfo?.progressStatus === 'PASSED' ? '기존 클리어 기록은 유지돼요.'
      : '이 응시에서 새로 완료한 단계는 없어요.';
    return <Screen title="클리어 실패" tabs>
      <Summary title={title} detail={summaryDetail} hero={hero} tone="failure" />
      <InfoCard title={hint} detail={`이번 정답은 ${attempt.correctCount}개예요. 해설을 복습하고 다시 도전해요.\n${progress}`} />
      <LerenButton title="개념 다시 학습" onPress={study} />
      <LerenButton title={boss ? '보스 전투 다시 도전' : '새 전투로 다시 도전'} variant="secondary" style={s.secondary} onPress={retry} />
      <LinkRow title="오답·헷갈림 문항 확인" subtitle="복습 목록 보기" onPress={review} />
      <LinkRow title="문항별 결과" subtitle={detailLabel} onPress={openDetails} />
      <Text style={s.footnote}>{boss ? '마지막 문제까지 답하고 보스 HP를 0으로 만들면 클리어해요.' : '적 HP가 0이면 남은 문제 없이 바로 클리어해요.'}</Text>
      <LerenButton title="학습 이력 보기" variant="secondary" style={s.secondary} onPress={history} />
      <LerenButton title="홈으로 돌아가기" variant="secondary" style={s.secondary} onPress={home} />
    </Screen>;
  }

  const summaryTitle = relearn ? '재학습도 클리어했어요!' : boss
    ? topic ? `${topic.title} 학습을 완료했어요!` : '지역 학습을 완료했어요!' : '몬스터를 물리쳤어요!';
  const screenTitle = levelUp ? '레벨 업' : relearn ? '재학습 완료' : boss ? '지역 클리어' : '학습 완료';
  return <Screen title={screenTitle} tabs>
    <Summary
      title={levelUp ? `Lv.${member.level}이 되었어요!` : summaryTitle}
      detail={levelUp ? '꾸준한 학습으로 영웅이 성장했어요.' : summaryDetail}
      hero={hero} tone="success"
    />
    {levelUp && <View style={s.rewards}>
      <View style={s.rewardColumn}>
        <Text style={s.rewardAmount}>{previousLevel} → {member.level}</Text>
        <Text style={s.rewardLabel}>전체 레벨</Text>
      </View>
      {member.economyLevel != null && <View style={[s.rewardColumn, s.rewardDivider]}>
        <Text style={s.rewardAmount}>Lv.{member.economyLevel}</Text>
        <Text style={s.rewardLabel}>경제 레벨</Text>
      </View>}
    </View>}
    {rewarded && <>
      {rewardAmounts.length > 0 && <RewardAmounts amounts={rewardAmounts} />}
      {rewards.status === 'success' && rewardAmounts.length === 0 &&
        <InfoCard title="첫 통과 보상을 받았어요" detail="상세 지급 내역은 성장 기록에서 확인할 수 있어요." />}
      {rewards.status !== 'success' && <ApiStatus resource={rewards} label="보상 내역" />}
    </>}
    {!relearn && member?.totalExp != null && (
      <View style={s.growth}>
        <Text style={s.growthLabel}>전체 성장</Text>
        <Text style={s.growthValue}>{member.level != null ? `Lv.${member.level} · ` : ''}{member.totalExp.toLocaleString()} EXP</Text>
      </View>
    )}
    {boss && !levelUp && <>
      <InfoCard title="다음 지역에 도전해 보세요" detail="경제 대륙 지도에서 도전 가능한 지역을 확인할 수 있어요." />
      <LerenButton title="새로운 지역 보기" onPress={explore} />
    </>}
    <LinkRow title="문항별 결과" subtitle={detailLabel} onPress={openDetails} />
    {levelUp && <LinkRow title="나의 학습 통계" subtitle="성장 기록 보기" onPress={() => router.push('/statistics')} />}
    {levelUp ? <LerenButton title="다음 모험 이어가기" onPress={continueAdventure} />
      : !boss && <LerenButton title={relearn ? '학습으로 돌아가기' : '다음 단계 보기'} onPress={steps} />}
    <LerenButton title="홈으로 돌아가기" variant="secondary" style={s.secondary} onPress={home} />
    {relearn && <InfoCard title="재학습에는 추가 보상이 없어요" detail={'경험치·코인은 지급되지 않아요.\n학습 기록과 정오답은 저장돼요.'} />}
    {!!explanation && <InfoCard title="마지막 문항 해설" detail={explanation} />}
    <LinkRow title="학습 이력 보기" onPress={history} />
  </Screen>;
}

const s = StyleSheet.create({
  summary: {
    minHeight: 94,
    backgroundColor: COLORS.soft,
    borderRadius: 16,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  summaryText: { flex: 1, minWidth: 0, gap: 5 },
  summaryTitle: { ...TYPOGRAPHY.heading, fontSize: 18, lineHeight: 25, color: COLORS.ink },
  summaryDetail: { ...TYPOGRAPHY.small, fontSize: 12, lineHeight: 18, color: '#526582' },
  neutral: { backgroundColor: '#F3F6FA' },
  checking: { backgroundColor: '#FDF4E4' },
  medallion: {
    width: 56, height: 56, flexShrink: 0, alignItems: 'center', justifyContent: 'center',
    borderRadius: 28, backgroundColor: COLORS.surface,
  },
  hero: { width: 51, height: 52 },
  infoCard: { backgroundColor: '#F3F6FA', borderWidth: 0, padding: 14, gap: 4 },
  cardTitle: { ...TYPOGRAPHY.label, fontSize: 15, lineHeight: 22, color: COLORS.ink },
  rewards: {
    flexDirection: 'row', paddingVertical: 13, borderWidth: 1, borderColor: COLORS.line,
    borderRadius: 12, backgroundColor: COLORS.surface,
  },
  rewardColumn: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 3 },
  rewardDivider: { borderLeftWidth: 1, borderLeftColor: COLORS.line },
  rewardAmount: { ...TYPOGRAPHY.heading, lineHeight: 27, color: COLORS.primary, textAlign: 'center' },
  rewardLabel: { ...TYPOGRAPHY.micro, color: COLORS.muted, textAlign: 'center' },
  growth: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  growthLabel: { ...TYPOGRAPHY.label, fontSize: 13, lineHeight: 19, color: COLORS.ink },
  growthValue: { ...TYPOGRAPHY.label, fontSize: 13, lineHeight: 19, color: COLORS.primary },
  secondary: { borderColor: COLORS.line },
  footnote: { ...TYPOGRAPHY.micro, color: COLORS.muted },
});
