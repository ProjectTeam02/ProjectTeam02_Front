/** 직전 전투의 두 캐릭터와 지역 배경 위에 서버의 클리어 판정에 맞는 결과를 표시합니다. */
import { useEffect, useState } from 'react';
import { Animated, Easing, Image, Platform, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { BattleBackdrop, battleMonster } from './BattleArt';

const nativeDriver = Platform.OS !== 'web';
const SPARKS = Array.from({ length: 12 }, (_, index) => ({
  x: Math.round(104 * Math.cos(index * Math.PI / 6)),
  y: Math.round(68 * Math.sin(index * Math.PI / 6)),
  delay: 120 + (index % 4) * 90,
}));

// 시안의 왕관과 보석을 벡터로 그려 화면 배율에 상관없이 외곽선을 유지합니다.
function Emblem({ passed }: { passed: boolean }) {
  return <Svg width={100} height={82} viewBox="0 0 100 82" strokeLinejoin="round">
    {passed ? <>
      <Path stroke="#732F13" strokeWidth={6} fill="#F19912" d="M8 19L31 35L50 8L69 35L92 19L80 68H20Z" />
      <Path fill="#FFDB39" stroke="#FFF097" strokeWidth={3} d="M8 19L31 35L50 8L69 35L92 19L81 55H19Z" />
      <Path fill="#FFB019" d="M8 19L32 39L40 55H23ZM92 19L68 39L60 55H77Z" />
      <Path fill="#FFEF87" d="M50 10L50 51L34 37Z" />
      <Path fill="#FB5856" stroke="#AA482E" strokeWidth={2} d="M50 29L59 41L50 52L41 41Z" />
      <Path fill="#FFB296" d="M50 31L50 42L43 41Z" />
      <Rect x={16} y={56} width={68} height={13} rx={4} fill="#FFC135" stroke="#8A421D" strokeWidth={3} />
      <Path stroke="#FFF58A" strokeWidth={3} d="M19 59H81" />
      {[[8, 18], [50, 8], [92, 18]].map(([x, y]) => <G key={x}>
        <Circle cx={x} cy={y} r={6.5} fill="#FFDA33" stroke="#854011" strokeWidth={2} />
        <Circle cx={x - 2} cy={y - 2} r={2.4} fill="#FFF9BC" />
      </G>)}
    </> : <>
      <G stroke="#382664" strokeWidth={3}>
        <Path d="M7 28L24 8H53L39 30L49 36L33 46L43 71Z" fill="#9160D7" />
        <Path d="M63 12L79 15L93 35L51 73L44 48L60 34L50 29Z" fill="#7648B3" />
      </G>
      <Path fill="#D5BDFF" d="M10 27L25 10L30 28ZM26 10H49L37 28ZM54 28L64 14L76 17Z" />
      <Path fill="#B194FB" d="M10 30L30 31L40 65ZM78 17L90 33L68 31ZM47 49L65 34L52 66Z" />
      <Path fill="#533793" d="M29 31L44 36L31 45L38 61ZM69 35L88 36L55 67Z" />
      <Path fill="#DED3FF" d="M7 46L16 51L11 61ZM80 56L91 53L84 65ZM56 5L63 1L59 9Z" />
    </>}
  </Svg>;
}

// 반짝임과 승자의 두 번의 점프는 타이머를 여러 개 만들지 않고 경과 시간을 공유합니다.
function Sparkles({ time }: { time: Animated.Value }) {
  return SPARKS.map(({ x, y, delay }, index) => {
    const inputRange = [delay, delay + 395, delay + 940];
    const interpolate = (outputRange: number[]) => time.interpolate({ inputRange, outputRange, extrapolate: 'clamp' });
    return <Animated.View key={index} style={[s.spark, {
      opacity: interpolate([0, 1, 0]), transform: [
        { translateX: interpolate([0, x * 0.7, x]) }, { translateY: interpolate([0, y * 0.7, y]) },
        { scale: interpolate([0.2, 1.2, 0.4]) },
      ],
    }]}>
      <Svg width={12} height={12} viewBox="0 0 12 12">
        <Path fill="#FFF2A2" d="M6 0L7.4 4.3L12 6L7.4 7.7L6 12L4.6 7.7L0 6L4.6 4.3Z" />
      </Svg>
    </Animated.View>;
  });
}

interface Props {
  passed: boolean;
  boss: boolean;
  hero?: ImageSourcePropType;
  backdrop?: number;
}

export default function BattleOutcome({ passed, boss, hero, backdrop }: Props) {
  const reduced = useReducedMotion();
  const enemy = battleMonster(boss);
  const [entry] = useState(() => new Animated.Value(reduced ? 1 : 0));
  const [time] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) { entry.setValue(1); time.setValue(1330); return; }
    // 성공한 왕관에는 스프링을, 실패한 보석에는 위에서 내려오며 멈추는 효과를 사용합니다.
    const animation = Animated.parallel([
      passed
        ? Animated.spring(entry, { toValue: 1, stiffness: 180, damping: 13, mass: 1, useNativeDriver: nativeDriver })
        : Animated.timing(entry, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: nativeDriver }),
      Animated.timing(time, { toValue: passed ? 1330 : 680, duration: passed ? 1330 : 680,
        easing: Easing.linear, useNativeDriver: nativeDriver }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [entry, passed, reduced, time]);
  const jump = time.interpolate({
    inputRange: [120, 288, 456, 568, 680], outputRange: [0, -10, 0, -3, 0], extrapolate: 'clamp',
  });
  const winner = { transform: [{ translateY: jump }] };
  const shade = passed ? '#112051' : '#241A4F';
  const glow = passed ? '#FFDE66' : '#CB99FF';
  return <View style={s.panel}>
    <BattleBackdrop source={backdrop} opacity={0.96} />
    <View pointerEvents="none" aria-hidden style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs><LinearGradient id="outcomeShade" x1="0%" x2="0%" y1="0%" y2="100%">
          <Stop offset="0" stopColor={shade} stopOpacity={passed ? 0.12 : 0.26} />
          <Stop offset="0.48" stopColor={shade} stopOpacity={passed ? 0.2 : 0.38} />
          <Stop offset="1" stopColor={passed ? '#091740' : '#22183C'} stopOpacity={0.76} />
        </LinearGradient>
        <RadialGradient id="outcomeGlow" cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0.1" stopColor="#FFFFFF" stopOpacity={0.96} />
          <Stop offset="0.5" stopColor={glow} stopOpacity={0.48} />
          <Stop offset="1" stopColor={glow} stopOpacity={0} />
        </RadialGradient></Defs>
        <Rect width="100%" height="100%" fill="url(#outcomeShade)" />
        <Circle cx="50%" cy="39%" r={81} fill="url(#outcomeGlow)" />
      </Svg>
    </View>
    <View pointerEvents="none" aria-hidden style={s.stage}>
      {hero && <Animated.View style={[s.hero, passed ? winner : {
        transform: [
          { translateY: entry.interpolate({ inputRange: [0, 1], outputRange: [0, 8] }) },
          { rotate: entry.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '9deg'] }) },
        ],
      }]}>
        <Image source={hero} resizeMode="contain" style={s.actor} />
        <View style={s.emotion}>
          <Svg width={26} height={21} viewBox="0 0 26 21">
            {passed ? <Path fill="#FFF3A1" stroke="#BA5A08" strokeWidth={1.6}
              d="M4 2H9L8 12H6ZM15 3L19 6L12 14L10 13ZM22 10L24 15L15 18L14 16Z" />
              : <Path stroke="#F0F0FF" strokeWidth={2.6} strokeLinecap="round" d="M7 3V12M13 2V17M19 5V13" />}
          </Svg>
        </View>
      </Animated.View>}
      <Animated.View style={[s.monster, passed ? s.defeated : winner]}>
        <Image source={enemy.image} resizeMode="contain" style={s.actor} />
      </Animated.View>
      <Animated.View style={{
        opacity: entry.interpolate({ inputRange: [0, 0.82], outputRange: [0, 1], extrapolate: 'clamp' }),
        transform: [
          { translateY: entry.interpolate({ inputRange: [0, 1], outputRange: [passed ? 21 : -16, 0] }) },
          { scale: entry.interpolate({ inputRange: [0, 1], outputRange: [passed ? 0.46 : 0.88, 1] }) },
          { rotate: entry.interpolate({ inputRange: [0, 1], outputRange: [passed ? '-10deg' : '0deg', '0deg'] }) },
        ],
      }}>
        <Emblem passed={passed} />
      </Animated.View>
      {passed && !reduced && <Sparkles time={time} />}
    </View>
    <Text accessibilityRole="header" accessibilityLabel={`${enemy.name} 전투 ${passed ? '클리어!' : '클리어 실패'}`}
      style={s.title}>{passed ? '클리어!' : '클리어 실패'}</Text>
  </View>;
}

const s = StyleSheet.create({
  panel: { minHeight: 174, borderRadius: 16, overflow: 'hidden', paddingHorizontal: 15, paddingTop: 25, paddingBottom: 12, gap: 4,
    backgroundColor: '#14254D', justifyContent: 'center', alignItems: 'center' },
  stage: { width: '100%', height: 88, alignItems: 'center', justifyContent: 'center' },
  hero: { position: 'absolute', left: '1%', bottom: 0, width: '26%', height: 80 },
  emotion: { position: 'absolute', left: '54%', top: -9 },
  monster: { position: 'absolute', right: '1%', bottom: 0, width: '25%', height: 78 },
  actor: { width: '100%', height: '100%' },
  defeated: { opacity: 0.94, transformOrigin: 'center bottom', transform: [{ scaleY: 0.75 }, { rotate: '7deg' }] },
  spark: { position: 'absolute', left: '50%', top: '50%', marginLeft: -6, marginTop: -6 },
  title: { ...TYPOGRAPHY.title, fontSize: 34, lineHeight: 43, letterSpacing: -1, color: COLORS.surface, textAlign: 'center',
    textShadowColor: '#09133D', textShadowOffset: { width: 0, height: 3 }, textShadowRadius: 4 },
});
