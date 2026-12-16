/** 초기 화면과 로그인에서 공유하는 픽셀 로고, 배경과 모바일 레이아웃입니다. */
import type { ReactNode } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Ellipse, G, Path, Rect } from 'react-native-svg';
import { COLORS } from '../../constants/theme';
import { ScreenTransition } from '../../components/ui/NavigationMotion';

export const AUTH_BACKGROUND = '#F5F7FE';
const hill = '#E2EBFC';
const orbit = '#A9BFED';
const gold = '#FFD46B';
const grass = '#DCE9C7';
const grassShade = '#BCCFA6';
const mage = require('../../../assets/characters/leren_mage.png');
const warrior = require('../../../assets/characters/leren_warrior.png');
const archer = require('../../../assets/characters/leren_archer.png');
const cave = require('../../../assets/stages/map/world/landmark_01.webp');

type EntryKind = 'welcome' | 'login';

export function AuthEntryLayout({ kind, children }: { kind: EntryKind; children: ReactNode }) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // 상태 표시줄은 OS에 맡기고, 키보드가 올라와도 인증 버튼까지 스크롤할 수 있게 합니다.
  return (
    <ScreenTransition>
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView style={styles.root} contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
          <View style={[styles.canvas, {
            paddingTop: Math.max(36, insets.top),
            paddingBottom: Math.max(64, insets.bottom + 24),
            paddingLeft: insets.left,
            paddingRight: insets.right,
            minHeight: height,
          }]}>
            <View style={styles.landscapeFooter} pointerEvents="none" aria-hidden>
              <Svg width="100%" height={53} viewBox="0 0 390 53" preserveAspectRatio="none">
                {kind === 'welcome' ? <>
                  <Path d="M0 17H9V8H24V16H34V26H48V34H63V42H84V53H0Z" fill={grass} />
                  <Path d="M0 28H18V35H29V42H43V48H54V53H0Z" fill={grassShade} />
                  <Path d="M304 53V44H317V35H331V26H345V17H359V9H372V5H390V53Z" fill={grass} />
                  <Path d="M338 53V45H349V37H364V30H379V25H390V53Z" fill={grassShade} />
                </> : <>
                  <Path d="M0 8C33-5 49 13 57 25C76 18 96 28 104 43C126 35 147 42 156 53H0Z" fill={COLORS.soft} />
                  <Path d="M252 53C267 30 289 24 309 31C325 13 344 7 362 12C372 0 381 0 390 0V53Z" fill={COLORS.soft} />
                </>}
              </Svg>
            </View>
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenTransition>
  );
}

function PixelSpark({ x, y, size }: { x: number; y: number; size: number }) {
  return <G transform={`translate(${x} ${y}) scale(${size / 8})`}>
    <Path fill={gold} d="M3 0H5V2H6V3H8V5H6V6H5V8H3V6H2V5H0V3H2V2H3Z" />
  </G>;
}

export function LerenWordmark({ compact = false }: { compact?: boolean }) {
  // 글자는 Expo에 로드된 Pixelify Sans 그대로 남기고, 궤적과 별은 장식으로만 읽힙니다.
  return <View style={compact ? styles.compactMark : styles.welcomeMark}>
    <View style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden>
      <Svg width="100%" height={compact ? 64 : 102} viewBox={compact ? '0 0 390 64' : '0 0 390 102'}>
        <G transform={compact ? 'translate(134 3) scale(0.56)' : 'translate(70 0)'}>
          <Path d="M145 22C179 5 238-8 227 13M9 72C-26 114 31 99 73 84" fill="none" stroke={orbit}
            strokeWidth={compact ? 2.85 : 2} strokeLinecap="round" opacity={0.9} />
          <PixelSpark x={230} y={0} size={compact ? 20 : 16} />
        </G>
        <G fill="#D4E0FA">
          <Rect x={compact ? 32 : 37} y={compact ? 34 : 31} width={8} height={8} rx={1} />
          <Rect x={compact ? 40 : 45} y={compact ? 26 : 23} width={8} height={8} rx={1} fill={hill} />
          <Rect x={compact ? 48 : 53} y={compact ? 34 : 31} width={6} height={6} rx={1} />
          {!compact && <>
            <Rect x={322} y={78} width={8} height={8} rx={1} />
            <Rect x={330} y={70} width={8} height={8} rx={1} fill={hill} />
            <Rect x={338} y={78} width={6} height={6} rx={1} />
          </>}
        </G>
      </Svg>
    </View>
    <Text allowFontScaling={false} accessibilityLabel="LEREN"
      style={[styles.logo, compact && styles.compactLogo]}>LEREN</Text>
  </View>;
}

function SceneBadge({ x, y, icon }: { x: number; y: number; icon: 'gold' | 'stats' | 'book' }) {
  return <G transform={`translate(${x} ${y})`}>
    <Path d="M10 1H36A9 9 0 0 1 45 10V28A9 9 0 0 1 36 37H31L25 43L19 37H10A9 9 0 0 1 1 28V10A9 9 0 0 1 10 1Z"
      fill={COLORS.surface} stroke={orbit} strokeWidth={1} />
    {icon === 'gold' ? <>
      <Ellipse cx={23} cy={24} rx={9} ry={5} fill="#DB9C28" />
      <Ellipse cx={23} cy={20} rx={9} ry={5} fill="#EAB544" />
      <Ellipse cx={23} cy={15.5} rx={9} ry={5.5} fill={gold} />
      <Ellipse cx={23} cy={14} rx={5} ry={2} fill="#FFE6A2" />
    </> : icon === 'stats' ? <>
      <Rect x={13} y={21} width={5} height={8} rx={1} fill="#B5C8F5" />
      <Rect x={21} y={16} width={5} height={13} rx={1} fill="#7497E6" />
      <Rect x={29} y={11} width={5} height={18} rx={1} fill="#4166B6" />
    </> : <>
      <Path d="M11 12Q18 10 23 14Q28 10 35 12V26Q28 24 23 28Q18 24 11 26Z M23 14V28" fill="#FFF4DA"
        stroke="#637FC4" strokeWidth={1.2} />
      <Path d="M14 17H19M26 17H31" stroke="#D7AF65" strokeLinecap="round" />
    </>}
  </G>;
}

export function WelcomeScene() {
  // 390px 기준으로 그린 원래 월드맵 장면을 화면 너비에 맞춰 같은 비율로 표시합니다.
  return <View style={styles.scene} pointerEvents="none" aria-hidden>
    <Svg width="100%" height="100%" viewBox="0 0 390 298" style={StyleSheet.absoluteFill}>
      <Path d="M0 154L30 137L52 147L86 117L120 139L155 109L208 152L246 114L288 146L329 118L390 148V239H0Z" fill={COLORS.soft} />
      <Path d="M0 184L42 162L69 176L110 150L153 184L195 166L223 189L266 152L313 175L347 158L390 174V246H0Z" fill={hill} />
      <Ellipse cx={195} cy={255.5} rx={170} ry={32.5} fill={grass} />
      <Ellipse cx={195} cy={265} rx={152} ry={15} fill={grass} />
      <Path d="M53 261V258H56V253H59V258H62V255H65V259H63V262H53Z M322 267V263H325V259H328V264H331V261H334V266H331V268Z" fill="#96B795" />
      <G fill={grassShade} opacity={0.75}>
        <Ellipse cx={195} cy={278} rx={39} ry={5} />
        <Ellipse cx={97} cy={265} rx={36} ry={5} />
        <Ellipse cx={296} cy={264.5} rx={34.5} ry={4.5} />
      </G>
      <SceneBadge x={45} y={77} icon="stats" />
      <SceneBadge x={173} y={0} icon="gold" />
      <SceneBadge x={301} y={77} icon="book" />
      <PixelSpark x={26} y={59} size={8} />
      <PixelSpark x={342} y={135} size={10} />
    </Svg>
    <ExpoImage source={cave} style={styles.cave} contentFit="contain" accessible={false} />
    <Image source={mage} style={styles.sceneMage} resizeMode="contain" accessible={false} />
    <Image source={warrior} style={styles.warrior} resizeMode="contain" accessible={false} />
    <Image source={archer} style={styles.archer} resizeMode="contain" accessible={false} />
  </View>;
}

export function LoginMage() {
  return <View style={styles.mageBadge} pointerEvents="none" aria-hidden>
    <Svg style={StyleSheet.absoluteFill} width={105} height={112} viewBox="0 0 105 112">
      <Path d="M3 54H11V40H23V30H38V22H66V32H80V46H91V83H80V98H66V107H27V100H14V87H3Z" fill={COLORS.soft} />
      <Ellipse cx={45} cy={109} rx={29} ry={4} fill={orbit} opacity={0.32} />
      <PixelSpark x={73} y={0} size={14} />
      <PixelSpark x={90} y={21} size={7} />
    </Svg>
    <Image source={mage} resizeMode="contain" style={styles.loginMage} accessible={false} />
  </View>;
}

export function KakaoBubble() {
  return <Svg width={20} height={18} viewBox="0 0 20 18" aria-hidden>
    <Path fill="#302521" d="M10 0C15.5 0 20 3.5 20 7.8C20 12.1 15.5 15.6 10 15.6C9 15.6 8 15.5 7 15.3L2.5 18V13C1 11.7 0 9.9 0 7.8C0 3.5 4.5 0 10 0Z" />
  </Svg>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: AUTH_BACKGROUND },
  scroll: { flexGrow: 1, alignItems: 'center' },
  canvas: { flexGrow: 1, width: '100%', maxWidth: 390, alignItems: 'stretch', overflow: 'hidden' },
  landscapeFooter: { position: 'absolute', bottom: 0, left: 0, right: 0 },
  welcomeMark: { position: 'relative', height: 90, justifyContent: 'center', marginTop: 52 },
  compactMark: { position: 'relative', height: 64, justifyContent: 'center', marginTop: 42 },
  logo: { fontFamily: 'PixelifySans_700Bold', fontSize: 70, lineHeight: 72, includeFontPadding: false, color: COLORS.primary, textAlign: 'center' },
  compactLogo: { fontSize: 42, lineHeight: 47 },
  scene: { width: '100%', aspectRatio: 390 / 298 },
  cave: { position: 'absolute', left: '20.77%', top: '19.13%', width: '58.46%', height: '76.51%' },
  sceneMage: { position: 'absolute', left: '14.62%', top: '62.08%', width: '21.28%', height: '27.85%' },
  warrior: { position: 'absolute', left: '38.46%', top: '64.09%', width: '23.08%', height: '30.20%' },
  archer: { position: 'absolute', left: '64.36%', top: '63.09%', width: '20.77%', height: '27.18%' },
  mageBadge: { width: 105, height: 112 },
  loginMage: { position: 'absolute', left: 0, top: 22, width: 91, height: 91 },
});
