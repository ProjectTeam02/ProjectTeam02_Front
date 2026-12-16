/** 나의 성장 상세에서 서버의 레벨·경험치와 최근 보상 지급 기록을 보여줍니다. */
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import Screen from '../../components/ui/Screen';
import { Body, Heading, Row } from '../../components/ui/Primitives';
import { ApiStatus } from '../../components/ui/ApiStatus';
import LerenButton from '../../components/common/LerenButton';
import LerenCharacter from '../../components/common/LerenCharacter';
import LerenIcon from '../../components/common/LerenIcon';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { useBackendProfile } from '../../context/BackendProfileContext';
import { heroImage } from '../../constants/heroImage';
import { getCostumeImage } from '../../constants/costumeImages';
import { useLearningQuery } from '../../hooks/useLearningQuery';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { growthDecoder, LEARNING_PATHS, rewardHistoryDecoder } from '../../services/learningApi';

const growthDate = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium' });

function LevelCard({ title, level, exp }: { title: string; level: number; exp: number }) {
  // 다음 레벨 목표는 응답에 없으므로 누적 경험치 원문만 짧게 강조합니다.
  const reduced = useReducedMotion();
  const [reveal] = useState(() => new Animated.Value(reduced ? 1 : 0));
  useEffect(() => {
    if (reduced) { reveal.setValue(1); return; }
    reveal.setValue(0);
    const motion = Animated.timing(reveal, {
      toValue: 1, duration: 400, easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web', isInteraction: false,
    });
    motion.start();
    return () => motion.stop();
  }, [exp, reduced, reveal]);

  return <View style={{ borderWidth: 1, borderColor: COLORS.line, borderRadius: 12, padding: 14, gap: 10 }}>
    <Row style={{ justifyContent: 'space-between' }}>
      <Text style={{ ...TYPOGRAPHY.label, color: COLORS.ink }}>{title}</Text>
      <Text style={{ ...TYPOGRAPHY.label, color: COLORS.primary }}>Lv.{level}</Text>
    </Row>
    <Animated.View style={!reduced && { opacity: reveal, transform: [
      { translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) },
    ] }}>
      <Body muted>누적 {exp.toLocaleString()} EXP</Body>
    </Animated.View>
  </View>;
}

export default function GrowthScreen() {
  const profile = useBackendProfile();
  // 퀴즈를 마치고 돌아오면 레벨과 최근 지급 내역을 각각 다시 조회합니다.
  const growth = useLearningQuery(LEARNING_PATHS.growth, growthDecoder);
  const rewards = useLearningQuery(LEARNING_PATHS.recentRewards, rewardHistoryDecoder);
  const p = profile.data;
  const outfit = p?.equippedCostumes.find(c => c.name);
  const portrait = getCostumeImage('', outfit?.name ?? undefined) ?? heroImage(p?.characterClass);

  return <Screen title="나의 성장" back tabs>
    {profile.status === 'error' && <ApiStatus resource={profile} label="회원 정보" />}
    {!!p && <>
      <View style={{ backgroundColor: COLORS.soft, borderRadius: 12, padding: 14 }}>
        <Row>
          {!!portrait && <LerenCharacter source={portrait} size={48} />}
          <View style={{ flex: 1, gap: 3 }}>
            <Heading>{p.nickname}의 성장</Heading>
            <Body muted>{[p.characterClass?.name, outfit?.name].filter(Boolean).join(' · ') || '나의 캐릭터'}</Body>
          </View>
        </Row>
      </View>
    </>}
    <Heading>레벨별 경험치</Heading>
    <ApiStatus resource={growth} label="성장 정보" />
    {growth.data && <>
      <LevelCard title="전체 레벨" level={growth.data.totalLevel} exp={growth.data.totalExp} />
      <LevelCard title="경제 레벨" level={growth.data.economyLevel} exp={growth.data.economyExp} />
      {growth.data.lastLevelUpAt && <Body muted>최근 레벨 업 · {growthDate.format(new Date(growth.data.lastLevelUpAt))}</Body>}
    </>}
    <Heading>최근 보상</Heading>
    <ApiStatus resource={rewards} label="보상 기록" />
    {rewards.data?.length === 0 && <Body muted>아직 받은 보상이 없어요.</Body>}
    {rewards.data?.map(entry => <View key={`${entry.type}:${entry.id}`} style={{ borderWidth: 1, borderColor: COLORS.line, borderRadius: 12, padding: 14, gap: 4 }}>
      <Body>{entry.type === 'EXP' ? `전체 +${entry.totalExp.toLocaleString()} EXP · 경제 +${entry.economyExp.toLocaleString()} EXP` : `+${entry.coins.toLocaleString()} 코인`}</Body>
      <Body muted>{growthDate.format(new Date(entry.createdAt))}</Body>
    </View>)}
    {!!p && <>
      <Heading>학습 성과</Heading>
      <View style={{ borderWidth: 1, borderColor: COLORS.line, borderRadius: 12, overflow: 'hidden' }}>
        <Pressable onPress={() => router.push('/statistics')} style={{ flexDirection: 'row', alignItems: 'center', padding: 14, gap: 10 }}>
          <LerenIcon name="ChartNoAxesColumn" size={19} />
          <Text style={{ ...TYPOGRAPHY.label, color: COLORS.ink, flex: 1 }}>학습 통계</Text>
          <Text style={{ ...TYPOGRAPHY.small, color: COLORS.muted }}>학습률 · 정답률</Text>
          <LerenIcon name="ChevronRight" size={16} color={COLORS.muted} />
        </Pressable>
        <View style={{ height: 1, backgroundColor: COLORS.line, marginHorizontal: 12 }} />
        <Pressable onPress={() => router.push({ pathname: '/statistics', params: { tab: 'history' } })} style={{ flexDirection: 'row', alignItems: 'center', padding: 14, gap: 10 }}>
          <LerenIcon name="CheckCircle2" size={19} />
          {/* 통계의 이력 탭에는 미통과 내역도 포함되므로 단계 수와 목록 이름을 구분합니다. */}
          <Text style={{ ...TYPOGRAPHY.label, color: COLORS.ink, flex: 1 }}>학습 이력</Text>
          <Text style={{ ...TYPOGRAPHY.small, color: COLORS.muted }}>완료 {p.completedStageCount}단계</Text>
          <LerenIcon name="ChevronRight" size={16} color={COLORS.muted} />
        </Pressable>
      </View>
    </>}
    <LerenButton title="탐험 이어가기" onPress={() => router.push('/explore')} />
  </Screen>;
}
