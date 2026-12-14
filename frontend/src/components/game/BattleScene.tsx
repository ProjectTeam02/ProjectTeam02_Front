/** 지역 일러스트를 배경으로 전투를 그리고, 서버의 정오답 수를 양쪽 전진 위치에 반영합니다. */
import { Image as ExpoImage } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Image, Platform, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { COSTUME_BATTLE_EFFECTS } from '../../constants/battleCostumeEffects';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { Body, Progress, Row } from '../ui/Primitives';

interface Props {
  boss: boolean; hero?: ImageSourcePropType; classCode?: string;
  costume?: { code: string; accent: string };
  backdrop?: number; hp: number; maxHp?: number;
  progress?: { submittedCount: number; correctCount: number };
  maxAttacks?: number;
  feedback?: { isCorrect: boolean; quizId: string } | null;
}

const FIELD_PADDING = 10;
const HERO_WIDTH = 72;
const BOSS_WIDTH = 88;
const MIN_FIGHTER_GAP = 16;
const MAX_STEP = 30;
const IMPACT_SIZE = 44;
const ARROW_WIDTH = 34;
const ARROW_HEIGHT = 16;
const ARROW_HIT = 0.58;
const nativeDriver = Platform.OS !== 'web';

const ATTACK_BY_CLASS: Record<string, 'slash' | 'magic' | 'arrow'> = {
  WARRIOR: 'slash',
  MAGE: 'magic',
  ARCHER: 'arrow',
};

// 이미 진행된 응시를 열 때는 저장된 위치에서 시작하고, 새 공격만 전진 애니메이션을 재생합니다.
function useAdvance(steps: number, distance: number, direction: 1 | -1) {
  const [position] = useState(() => new Animated.Value(steps));
  useEffect(() => {
    const move = Animated.timing(position, {
      toValue: steps, duration: 190, easing: Easing.out(Easing.cubic), useNativeDriver: nativeDriver,
    });
    move.start();
    return () => move.stop();
  }, [position, steps]);
  return useMemo(() => Animated.multiply(position, distance * direction), [position, distance, direction]);
}

// 각 직업과 몬스터의 기본 타격은 화면 배율에 맞춰 선명하게 표시합니다.
function AttackImpact({ kind }: { kind: 'slash' | 'magic' | 'arrow' | 'enemy' }) {
  return (
    <Svg width={IMPACT_SIZE} height={IMPACT_SIZE} viewBox="0 0 32 32">
      {kind === 'slash' ? <>
        <Path fill="#FFCD43" stroke="#A96009" strokeWidth="0.8" d="M9 3C22 0 31 7 29 17S17 31 4 29C13 26 21 21 23 14S19 4 9 3Z" />
        <Path fill="#FFF5B2" d="M9 3C23 1 29 8 27 16C25 23 17 27 8 28C18 24 25 17 25 11C25 6 18 3 9 3Z" />
      </> : kind === 'arrow' ? <>
        <Path fill="#FED176" stroke="#8F5C26" strokeWidth="0.8" d="M7 16L14 14L16 8L18 13L25 11L20 16L24 21L18 19L15 25L14 19Z" />
        <Path fill="#FFF7D2" d="M13 16L16 15L17 12L18 15L22 13L19 16L21 19L17 18L15 21L16 18Z" />
      </> : <>
        <Path fill={kind === 'magic' ? '#1678CF' : '#BD2036'} d="M19 3h7v5h-3v5h4v6h-6v4h-4v5h-6v-6H7v-6h5v-4h4V7h3V3ZM7 6h3v3H7V6ZM3 12h4v3H3v-3ZM4 23h4v4H4v-4ZM23 24h3v4h-3v-4ZM26 8h4v3h-4V8Z" />
        <Path fill={kind === 'magic' ? '#2AC8FF' : '#FF3A4F'} d="M20 5h4v2h-3v5h-3v3h7v2h-5v5h-4v4h-3v-6H9v-2h5v-4h4V9h2V5ZM8 7h2v2H8V7ZM4 13h3v2H4v-2ZM5 24h3v3H5v-3ZM24 25h2v3h-2v-3ZM27 9h3v2h-3V9Z" />
        <Path fill={kind === 'magic' ? '#E1FAFF' : '#FFE5E8'} d="M19 11h2v2h-2v-2Zm-2 3h2v2h4v1h-5v4h-2v3h-2v-5h-2v-1h4v-3h1v-1ZM7 11h2v2H7v-2Zm18 13h2v2h-2v-2Z" />
      </>}
    </Svg>
  );
}

export default function BattleScene({ boss, hero, classCode, costume, backdrop, hp, maxHp, progress, maxAttacks, feedback }: Props) {
  const [fieldWidth, setFieldWidth] = useState(0);
  const [flash] = useState(() => new Animated.Value(0));
  const submitted = progress?.submittedCount ?? 0;
  const heroSteps = progress?.correctCount ?? 0;
  const enemySteps = submitted - heroSteps;
  const enemyWidth = boss ? BOSS_WIDTH : HERO_WIDTH;
  const availableTravel = Math.max(0, fieldWidth - FIELD_PADDING * 2 - HERO_WIDTH - enemyWidth - MIN_FIGHTER_GAP);
  const stepDistance = Math.min(MAX_STEP, availableTravel / Math.max(1, maxAttacks ?? 0, submitted));
  const heroX = useAdvance(heroSteps, stepDistance, 1);
  const enemyX = useAdvance(enemySteps, stepDistance, -1);
  const attackId = feedback?.quizId;
  const impact = feedback?.isCorrect ? ATTACK_BY_CLASS[classCode ?? ''] ?? 'magic' : 'enemy';
  const costumeEffect = feedback?.isCorrect && costume ? COSTUME_BATTLE_EFFECTS[costume.code] : undefined;
  const isArrow = impact === 'arrow';
  const heroFront = FIELD_PADDING + HERO_WIDTH + heroSteps * stepDistance;
  const enemyFront = fieldWidth - FIELD_PADDING - enemyWidth - enemySteps * stepDistance;

  useEffect(() => {
    if (!attackId) return;
    flash.setValue(0);
    // 전진, 화살 이동, 타격 표시가 같은 시간축을 사용합니다.
    const impact = Animated.timing(flash, {
      toValue: 1, duration: 560, easing: Easing.linear, useNativeDriver: nativeDriver,
    });
    impact.start();
    return () => impact.stop();
  }, [attackId, flash]);

  const impactX = feedback?.isCorrect ? enemyFront : heroFront;
  const impactStart = isArrow ? ARROW_HIT : 0.27;
  const impactPeak = isArrow ? 0.67 : 0.36;

  return <View style={s.arena}>
    <View style={s.head}>
      <Row style={s.titleRow}>
        <Text style={s.label}>{boss ? '지식 골렘' : '선택 슬라임'}</Text>
        <Text style={s.hp}>HP {hp}{maxHp !== undefined ? ' / ' + maxHp : ''}</Text>
      </Row>
      {!!maxHp && <Progress value={hp / maxHp} />}
    </View>
    <View style={s.field} onLayout={({ nativeEvent }) => setFieldWidth(nativeEvent.layout.width)}>
      {/* 이미지 레이어만 흐리게 해서 캐릭터와 타격 효과의 대비를 유지합니다. */}
      {backdrop !== undefined && <View pointerEvents="none" aria-hidden style={StyleSheet.absoluteFill}>
        <ExpoImage source={backdrop} contentFit="cover" style={[StyleSheet.absoluteFill, s.backdrop]} />
      </View>}
      <Animated.View style={[s.fighter, { transform: [{ translateX: heroX }] }]}>
        {hero ? <Image source={hero} resizeMode="contain" style={s.hero} accessibilityLabel="내 영웅" /> : <Body style={s.fallbackHero}>내 영웅</Body>}
      </Animated.View>
      {submitted === 0 && <View pointerEvents="none" style={s.vsLabel}><Text style={s.vs}>VS</Text></View>}
      <Animated.View style={{ transform: [{ translateX: enemyX }] }}>
        <Image source={boss ? require('../../../assets/monsters/knowledge_golem.png') : require('../../../assets/monsters/slime.png')}
          style={boss ? s.boss : s.hero} resizeMode="contain" accessibilityLabel={boss ? '지식 골렘' : '선택 슬라임'} />
      </Animated.View>
      {feedback && fieldWidth > 0 && isArrow && (
        <Animated.View
          testID="battle-projectile-arrow"
          pointerEvents="none"
          accessible={false}
          style={[s.arrow, {
            left: heroFront - ARROW_WIDTH,
            opacity: flash.interpolate({ inputRange: [0, 0.23, 0.30, ARROW_HIT, 0.63, 1], outputRange: [0, 0, 1, 1, 0, 0] }),
            transform: [{ translateX: flash.interpolate({
              inputRange: [0, 0.23, ARROW_HIT, 1],
              outputRange: [0, 0, Math.max(0, enemyFront - heroFront), Math.max(0, enemyFront - heroFront)],
            }) }],
          }]}
        >
          <Svg width={ARROW_WIDTH} height={ARROW_HEIGHT} viewBox="0 0 34 16">
            {costumeEffect?.arrowTrail && <Path testID="battle-costume-arrow-trail" d={costumeEffect.arrowTrail}
              fill="none" stroke={costume?.accent} strokeWidth="1.2" strokeLinecap="round" opacity="0.85" />}
            <Path d="M4 4L11 6H25V3L34 8L25 13V10H11L4 12L7 8Z" fill="#D68F3D" stroke="#513925" strokeWidth="0.8" />
            <Path d="M11 8H29" stroke="#FFF1BE" strokeWidth="1.5" strokeLinecap="round" />
          </Svg>
        </Animated.View>
      )}
      {feedback && fieldWidth > 0 && (
        <Animated.View
          testID={`battle-impact-${impact}`}
          pointerEvents="none"
          accessible={false}
          style={[s.impact, {
            left: impactX - IMPACT_SIZE / 2,
            opacity: flash.interpolate({ inputRange: [0, impactStart, impactPeak, isArrow ? 0.79 : 0.65, 1], outputRange: [0, 0, 1, 1, 0] }),
            transform: [{ scale: flash.interpolate({ inputRange: [0, impactPeak, 1], outputRange: [0.7, 1.08, 0.94] }) }],
          }]}
        >
          <AttackImpact kind={impact} />
        </Animated.View>
      )}
      {costume && costumeEffect && fieldWidth > 0 && (
        <Animated.View
          testID="battle-costume-impact"
          pointerEvents="none"
          accessible={false}
          style={[s.impact, {
            left: impactX - IMPACT_SIZE / 2,
            // 기본 타격 직후에 잔상이 살짝 밀려나면서 함께 사라집니다.
            opacity: flash.interpolate({
              inputRange: [0, impactStart, impactPeak + 0.04, 0.86, 1], outputRange: [0, 0, 0.96, 0.7, 0],
            }),
            transform: [{ translateX: flash.interpolate({ inputRange: [impactStart, 1], outputRange: [-2, 3], extrapolate: 'clamp' }) }],
          }]}
        >
          <Svg width={IMPACT_SIZE} height={IMPACT_SIZE} viewBox="0 0 32 32">
            <Path testID="battle-costume-echo" d={costumeEffect.echo} fill="none" stroke={costume.accent}
              strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
            <Path testID="battle-costume-accent" d={costumeEffect.marks} fill={costume.accent} stroke="#18264E" strokeWidth="0.4" />
          </Svg>
        </Animated.View>
      )}
    </View>
  </View>;
}
const s = StyleSheet.create({
  arena: { borderRadius: 16, overflow: 'hidden', backgroundColor: '#173264' },
  head: { paddingHorizontal: 14, paddingVertical: 10, gap: 6 },
  titleRow: { justifyContent: 'space-between' },
  label: { ...TYPOGRAPHY.label, color: COLORS.surface, flexShrink: 1 },
  hp: { ...TYPOGRAPHY.label, color: '#FFD777' },
  field: { minHeight: 132, paddingHorizontal: FIELD_PADDING, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#14254D' },
  backdrop: { opacity: 0.58 },
  fighter: { width: HERO_WIDTH, minHeight: 72, alignItems: 'center', justifyContent: 'center' },
  hero: { width: HERO_WIDTH, height: 72 }, boss: { width: BOSS_WIDTH, height: 91 },
  fallbackHero: { color: COLORS.surface },
  vsLabel: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  vs: { ...TYPOGRAPHY.label, color: COLORS.surface },
  arrow: { position: 'absolute', top: '50%', marginTop: -ARROW_HEIGHT / 2 },
  impact: { position: 'absolute', top: '50%', marginTop: -IMPACT_SIZE / 2 },
});
