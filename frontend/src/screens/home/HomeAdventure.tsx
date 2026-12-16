/** 홈의 지역별 학습 카드. 지도와 똑같은 발판에 현재 장착 캐릭터를 세웁니다. */
import { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { Animated, Easing, Image, Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Pressable from '../../components/common/MotionPressable';
import LerenCharacter from '../../components/common/LerenCharacter';
import LerenButton from '../../components/common/LerenButton';
import LerenIcon from '../../components/common/LerenIcon';
import { Progress } from '../../components/ui/Primitives';
import { getPlayerAppearance } from '../../constants/playerAppearance';
import { getStagePages, getStageSlot, stagePage, STAGE_MAP_HEIGHT, STAGE_MAP_WIDTH } from '../../constants/regionStageLayout';
import { getStageTheme } from '../../constants/stageImages';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { useBackendProfile } from '../../context/BackendProfileContext';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import type { Stage } from '../../services/learningApi';


export interface AdventureLocation {
  topicNo?: number;
  items: Stage[];
  playerId?: string;
  complete: number;
}

function StageBanner({ topicNo, items, playerId }: AdventureLocation) {
  const { hero, name } = getPlayerAppearance(useBackendProfile().data);
  const [width, setWidth] = useState(0);
  const [motion] = useState(() => new Animated.Value(0));
  const reduced = useReducedMotion();
  const { height } = useWindowDimensions();
  const theme = topicNo && getStageTheme(topicNo);
  const pages = getStagePages(items);
  const page = pages[stagePage(pages, playerId)] ?? [];
  const index = page.findIndex(item => item.stageId === playerId);
  const slot = topicNo && index >= 0 ? getStageSlot(topicNo, index, page) : undefined;
  // 다른 화면으로 이동할 때 무한 반복이 백그라운드에서 계속 돌지 않게 합니다.
  useFocusEffect(useCallback(() => {
    if (reduced || !hero || !theme) return;
    const move = (toValue: number) => Animated.timing(motion, {
      toValue, duration: 1120, easing: Easing.inOut(Easing.sin), isInteraction: false,
      useNativeDriver: Platform.OS !== 'web',
    });
    const idle = Animated.loop(Animated.sequence([move(-3), move(0)]));
    idle.start();
    return () => { idle.stop(); motion.setValue(0); };
  }, [motion, reduced, hero, theme]));
  if (!theme || !topicNo) return null;
  // 가로 폭에 맞춘 지역 원화에서 발판 주변만 잘라서 사용합니다. 보스 발판은 상단에 고정됩니다.
  const scale = width / STAGE_MAP_WIDTH;
  const bannerHeight = height < 680 ? 114 : 152;
  const [x, y] = slot ?? [STAGE_MAP_WIDTH / 2, STAGE_MAP_HEIGHT / 2];
  const top = Math.max(0, Math.min(y * scale - bannerHeight * .77, STAGE_MAP_HEIGHT * scale - bannerHeight));
  const feet = y * scale - top;
  const size = Math.min(88, width * .25, feet - 4);
  return <View onLayout={e => setWidth(e.nativeEvent.layout.width)} style={[s.scenery, { height: bannerHeight, backgroundColor: theme.surface }]}>
    {width > 0 && <>
      <Image key={topicNo} source={theme.artwork} accessibilityLabel={theme.title + ' 배경'} resizeMode="cover"
        style={{ position: 'absolute', top: -top, width, height: STAGE_MAP_HEIGHT * scale }} />
      {hero && slot && size > 0 && <Pressable accessibilityRole="button" accessibilityLabel={name + ' · 코스튬 변경'} onPress={() => router.push('/wardrobe')}
        style={{ position: 'absolute', top: feet - size, left: x * scale - size / 2 }}>
        <View style={[s.shadow, { width: size * .68, left: size * .16 }]} />
        <Animated.View style={{ transform: [{ translateY: motion }] }}>
          <LerenCharacter source={hero} size={size} accessibilityLabel={name} />
        </Animated.View>
      </Pressable>}
    </>}
  </View>;
}

interface CardProps {
  place: AdventureLocation;
  eyebrow: string;
  title: string;
  description?: string;
  action: string;
  onPress: () => void;
  updating?: boolean;
}

export function FeaturedCard({ place, eyebrow, title, description, action, onPress, updating }: CardProps) {
  const compact = useWindowDimensions().width < 360;
  return <View style={s.card}>
    <StageBanner {...place} />
    <View style={[s.content, { padding: compact ? 12 : 15 }]}>
      <Text style={s.eyebrow}>{eyebrow}</Text>
      <Text style={[compact ? TYPOGRAPHY.heading : TYPOGRAPHY.title, { color: COLORS.ink }]}>{title}</Text>
      {!!description && <Text style={s.detail}>{description}</Text>}
      <LerenButton style={{ marginTop: 7 }} title={action} onPress={onPress} loading={updating} loadingLabel={action}
        trailingIcon={<LerenIcon name="ChevronRight" color={COLORS.surface} size={19} />} />
    </View>
  </View>;
}

// 다음 레벨 기준을 임의로 계산하지 않습니다. 막대는 현재 지역의 실제 완료 단계 비율입니다.
export function GrowthSummary({ place }: { place: AdventureLocation }) {
  const { data } = useBackendProfile();
  const total = place.items.length;
  return <View style={s.stats}>
    {data?.level != null && <Text style={s.level}>Lv. {data.level}</Text>}
    {data?.totalExp != null && <Text style={s.stat}>{data.totalExp.toLocaleString()} EXP</Text>}
    {total > 0 && <View style={s.progress}>
      <Progress value={place.complete / total} />
    </View>}
    {total > 0 && <Text style={s.stat}>지역 {place.complete}/{total}</Text>}
  </View>;
}

const s = StyleSheet.create({
  card: { borderWidth: 1, borderColor: COLORS.line, borderRadius: 17, overflow: 'hidden', backgroundColor: COLORS.surface },
  scenery: { overflow: 'hidden', width: '100%' },
  shadow: { position: 'absolute', bottom: -3, backgroundColor: 'rgba(16,20,46,0.38)', height: 9, borderRadius: 40 },
  content: { gap: 4 },
  eyebrow: { ...TYPOGRAPHY.small, color: COLORS.primary, fontWeight: '700' },
  detail: { ...TYPOGRAPHY.small, color: COLORS.muted },
  stats: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 9, marginTop: 3 },
  progress: { flex: 1, minWidth: 44 },
  level: { ...TYPOGRAPHY.small, color: COLORS.primary, fontWeight: '700', backgroundColor: COLORS.soft, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 20 },
  stat: { ...TYPOGRAPHY.small, color: COLORS.ink, fontVariant: ['tabular-nums'] },
});
