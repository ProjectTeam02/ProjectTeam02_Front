/** 지역 일러스트를 배경으로 전투를 그리고, 서버의 정오답 수를 양쪽 전진 위치에 반영합니다. */
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Animated, Easing, Image, Platform, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { COSTUME_BATTLE_EFFECTS } from '../../constants/battleCostumeEffects';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import type { Submission } from '../../services/learningApi';
import { Body, Row } from '../ui/Primitives';
import { BattleBackdrop, battleMonster } from './BattleArt';

interface Props {
  boss: boolean; hero?: ImageSourcePropType; classCode?: string;
  costume?: { code: string; accent: string };
  backdrop?: number; hp: number; maxHp?: number;
  progress?: { submittedCount: number; correctCount: number };
  maxAttacks?: number;
  feedback?: Pick<Submission, 'isCorrect' | 'quizId' | 'hpBefore' | 'hpAfter'> | null;
  // 풀이 화면에서는 체력을 스크롤 영역 외부에 따로 고정합니다.
  fieldOnly?: boolean;
  collapsed?: boolean;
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
const ATTACK_MS = 560;
const FIELD_HEIGHT = 126;
const nativeDriver = Platform.OS !== 'web';

const ATTACK_BY_CLASS: Record<string, 'slash' | 'magic' | 'arrow'> = {
  WARRIOR: 'slash',
  MAGE: 'magic',
  ARCHER: 'arrow',
};

// 타격과 체력 바가 같은 순간에 반응하도록 직업별 효과에 맞춰 시간을 계산합니다.
function attackDelay(classCode: string | undefined, correct: boolean | undefined) {
  return Math.round(ATTACK_MS * (correct && ATTACK_BY_CLASS[classCode ?? ''] === 'arrow' ? ARROW_HIT : 0.27));
}

export function BattleStatus({ boss, hp, maxHp, classCode, feedback, compact }: Pick<Props,
  'boss' | 'hp' | 'maxHp' | 'classCode' | 'feedback'> & { compact?: boolean }) {
  const enemy = battleMonster(boss);
  const reduced = useReducedMotion();
  return <View style={[s.head, compact && s.compact]}>
    {compact && <Image source={enemy.image} resizeMode="contain" style={s.portrait} accessible={false} />}
    <View style={s.health}>
      <Row style={s.titleRow}>
        <Text style={s.label}>{enemy.name}</Text>
        <Text style={s.hp}>HP {hp}{maxHp !== undefined ? ' / ' + maxHp : ''}</Text>
      </Row>
      {!!maxHp && <EnemyHealth hp={hp} max={maxHp} before={feedback?.hpBefore}
        delay={attackDelay(classCode, feedback?.isCorrect)} reduced={reduced} />}
    </View>
  </View>;
}

// 이미 진행된 응시를 열 때는 저장된 위치에서 시작하고, 새 공격만 전진 애니메이션을 재생합니다.
function useAdvance(steps: number, distance: number, direction: 1 | -1, reduced: boolean) {
  const [position] = useState(() => new Animated.Value(steps));
  useEffect(() => {
    if (reduced) { position.setValue(steps); return; }
    const move = Animated.timing(position, {
      toValue: steps, duration: 190, easing: Easing.out(Easing.cubic), useNativeDriver: nativeDriver,
    });
    move.start();
    return () => move.stop();
  }, [position, steps, reduced]);
  return useMemo(() => Animated.multiply(position, distance * direction), [position, distance, direction]);
}

// 복구한 응시는 현재 체력을 즉시 표시하고, 새 채점에서 실제로 감소한 양만 타격 시점부터 줄입니다.
function EnemyHealth({ hp, max, before, delay, reduced }: {
  hp: number; max: number; before?: number; delay: number; reduced: boolean;
}) {
  const ratio = Math.min(1, hp / max);
  const [fill] = useState(() => new Animated.Value(ratio));
  useLayoutEffect(() => {
    if (reduced || before === undefined || before <= hp) { fill.setValue(ratio); return; }
    fill.setValue(Math.min(1, before / max));
    const decrease = Animated.timing(fill, {
      toValue: ratio, delay, duration: 500, easing: Easing.out(Easing.cubic), useNativeDriver: nativeDriver,
    });
    decrease.start();
    return () => decrease.stop();
  }, [before, delay, fill, hp, max, ratio, reduced]);
  return <View accessibilityRole="progressbar" accessibilityLabel="적 HP"
    accessibilityValue={{ min: 0, max, now: Math.min(max, hp) }} style={s.track}>
    <Animated.View style={[s.fill, { transform: [{ scaleX: fill }] }]}>
      <Svg width="100%" height="100%">
        <Defs><LinearGradient id="enemyHP" x1="0%" x2="100%" y1="0%" y2="0%">
          <Stop offset="0" stopColor="#FF8E50" /><Stop offset="1" stopColor="#FFDC75" />
        </LinearGradient></Defs>
        <Rect width="100%" height="100%" fill="url(#enemyHP)" />
      </Svg>
    </Animated.View>
  </View>;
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

export default function BattleScene({ boss, hero, classCode, costume, backdrop, hp, maxHp, progress, maxAttacks, feedback, fieldOnly, collapsed }: Props) {
  const reduced = useReducedMotion();
  const [fieldWidth, setFieldWidth] = useState(0);
  const [flash] = useState(() => new Animated.Value(0));
  const [reaction] = useState(() => new Animated.Value(1));
  const [height] = useState(() => new Animated.Value(collapsed ? 0 : FIELD_HEIGHT));
  // 타격이 끝나면 무대만 접습니다. 문제 전환 시에는 새 보기 위에서 즉시 원래 높이로 복귀합니다.
  useLayoutEffect(() => {
    if (!collapsed || reduced) { height.setValue(collapsed ? 0 : FIELD_HEIGHT); return; }
    const close = Animated.timing(height, { toValue: 0, duration: 190, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    close.start();
    return () => close.stop();
  }, [collapsed, height, reduced]);
  const enemy = battleMonster(boss);
  const submitted = progress?.submittedCount ?? 0;
  const heroSteps = progress?.correctCount ?? 0;
  const enemySteps = submitted - heroSteps;
  const enemyWidth = boss ? BOSS_WIDTH : HERO_WIDTH;
  const availableTravel = Math.max(0, fieldWidth - FIELD_PADDING * 2 - HERO_WIDTH - enemyWidth - MIN_FIGHTER_GAP);
  const stepDistance = Math.min(MAX_STEP, availableTravel / Math.max(1, maxAttacks ?? 0, submitted));
  const heroX = useAdvance(heroSteps, stepDistance, 1, reduced);
  const enemyX = useAdvance(enemySteps, stepDistance, -1, reduced);
  const attackId = feedback?.quizId;
  const impact = feedback?.isCorrect ? ATTACK_BY_CLASS[classCode ?? ''] ?? 'magic' : 'enemy';
  const costumeEffect = feedback?.isCorrect && costume ? COSTUME_BATTLE_EFFECTS[costume.code] : undefined;
  const isArrow = impact === 'arrow';
  const heroFront = FIELD_PADDING + HERO_WIDTH + heroSteps * stepDistance;
  const enemyFront = fieldWidth - FIELD_PADDING - enemyWidth - enemySteps * stepDistance;

  const impactX = feedback?.isCorrect ? enemyFront : heroFront;
  const impactStart = isArrow ? ARROW_HIT : 0.27;
  const impactPeak = isArrow ? 0.67 : 0.36;
  const hitDelay = attackDelay(classCode, feedback?.isCorrect);

  useLayoutEffect(() => {
    if (!attackId || reduced) { flash.setValue(1); reaction.setValue(1); return; }
    flash.setValue(0);
    reaction.setValue(0);
    // 화살은 도착할 때까지 반동과 HP 감소를 늦춥니다. 기존 직업별 타격과 의상 잔상은 같은 속도로 재생합니다.
    const attack = Animated.parallel([
      Animated.timing(flash, { toValue: 1, duration: ATTACK_MS, easing: Easing.linear, useNativeDriver: nativeDriver }),
      Animated.timing(reaction, { toValue: 1, delay: hitDelay, duration: 720, easing: Easing.linear, useNativeDriver: nativeDriver }),
    ]);
    attack.start();
    return () => attack.stop();
  }, [attackId, flash, hitDelay, reaction, reduced]);

  const damage = feedback ? feedback.hpBefore - feedback.hpAfter : 0;
  const recoil = reaction.interpolate({
    inputRange: [0, 0.12, 0.26, 0.51, 1], outputRange: feedback?.isCorrect ? [0, 7, -4, 0, 0] : [0, -7, 4, 0, 0],
  });
  const heroPosition = feedback && !feedback.isCorrect ? Animated.add(heroX, recoil) : heroX;
  const enemyPosition = damage > 0 ? Animated.add(enemyX, recoil) : enemyX;
  // 쓰러진 보스는 보너스 문제가 이어져도 일어나거나 다시 쓰러지지 않습니다.
  const falling = !reduced && hp === 0 && damage > 0;
  const fall = (end: number, start: number) => falling
    ? reaction.interpolate({ inputRange: [0, 0.27, 0.5, 0.9, 1], outputRange: [start, start, start + (end - start) * 0.18, end, end] })
    : hp === 0 ? end : start;

  return <Animated.View aria-hidden={collapsed} style={[s.arena, fieldOnly && { height }]}>
    {!fieldOnly && <BattleStatus boss={boss} hp={hp} maxHp={maxHp} classCode={classCode} feedback={feedback} />}
    <View style={s.field} onLayout={({ nativeEvent }) => setFieldWidth(nativeEvent.layout.width)}>
      <BattleBackdrop source={backdrop} />
      <Animated.View style={[s.fighter, { transform: [{ translateX: heroPosition }] }]}>
        {hero ? <Image source={hero} resizeMode="contain" style={s.hero} accessibilityLabel="내 영웅" /> : <Body style={s.fallbackHero}>내 영웅</Body>}
      </Animated.View>
      {submitted === 0 && <View pointerEvents="none" style={s.vsLabel}><Text style={s.vs}>VS</Text></View>}
      <Animated.View style={{ opacity: fall(0.25, 1), transform: [
        { translateX: enemyPosition }, { translateY: fall(20, 0) }, { scaleY: fall(0.26, 1) },
      ] }}>
        <Image source={enemy.image} style={boss ? s.boss : s.hero} resizeMode="contain" accessibilityLabel={enemy.name} />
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
      {feedback && !reduced && fieldWidth > 0 && (
        <Animated.Text accessible={false} pointerEvents="none" style={[s.damage, {
          left: impactX + (feedback.isCorrect ? enemyWidth / 2 : -HERO_WIDTH / 2) - 44,
          opacity: reaction.interpolate({ inputRange: [0, 0.24, 0.65, 1], outputRange: [0, 1, 1, 0] }),
          transform: [{ translateY: reaction.interpolate({ inputRange: [0, 0.4, 1], outputRange: [10, -4, -12] }) }],
        }]}>
          {feedback.isCorrect ? damage > 0 ? `−${damage} HP` : '정답' : '오답'}
        </Animated.Text>
      )}
    </View>
  </Animated.View>;
}
const s = StyleSheet.create({
  arena: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16, overflow: 'hidden' },
  head: { borderTopLeftRadius: 16, borderTopRightRadius: 16, backgroundColor: '#173264', flexDirection: 'row',
    alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  health: { flex: 1, gap: 6 },
  compact: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
  portrait: { width: 38, height: 36 },
  titleRow: { justifyContent: 'space-between' },
  label: { ...TYPOGRAPHY.label, color: COLORS.surface, flexShrink: 1 },
  hp: { ...TYPOGRAPHY.label, color: '#FFD777' },
  field: { height: FIELD_HEIGHT, paddingHorizontal: FIELD_PADDING, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#14254D' },
  track: { height: 7, borderRadius: 8, overflow: 'hidden', backgroundColor: '#FFFFFF38' },
  fill: { flex: 1, transformOrigin: 'left center' },
  damage: { ...TYPOGRAPHY.label, position: 'absolute', top: 13, width: 88, textAlign: 'center', color: '#FFF7BE',
    textShadowColor: '#09143F', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 4 },
  fighter: { width: HERO_WIDTH, minHeight: 72, alignItems: 'center', justifyContent: 'center' },
  hero: { width: HERO_WIDTH, height: 72 }, boss: { width: BOSS_WIDTH, height: 91 },
  fallbackHero: { color: COLORS.surface },
  vsLabel: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  vs: { ...TYPOGRAPHY.label, color: COLORS.surface },
  arrow: { position: 'absolute', top: '50%', marginTop: -ARROW_HEIGHT / 2 },
  impact: { position: 'absolute', top: '50%', marginTop: -IMPACT_SIZE / 2 },
});
