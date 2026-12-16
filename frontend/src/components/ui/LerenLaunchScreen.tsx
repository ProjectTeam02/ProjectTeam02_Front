/** 기기 시작 로고에서 같은 색의 Leren 화면으로 이어지고, 앱 준비가 끝나면 한 번만 사라진다. */
import { useEffect, useState } from 'react';
import { Animated, Image, Platform, StyleSheet, useWindowDimensions } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useReducedMotion } from '../../hooks/useReducedMotion';

const native = Platform.OS !== 'web';
// 로고가 표시되기 전에 운영체제의 시작 화면이 먼저 닫혀 흰 화면이 보이지 않도록 한다.
if (native) void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function LerenLaunchScreen({ ready }: { ready: boolean }) {
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [opacity] = useState(() => new Animated.Value(1));
  const [painted, setPainted] = useState(false);
  const [elapsed, setElapsed] = useState(false);
  const [done, setDone] = useState(false);
  // 웹 인증 복귀와 별도 미리보기 안에서는 이미 시작 화면을 거쳤으므로 기다리지 않는다.
  const [skip] = useState(() => !native && typeof window !== 'undefined' &&
    (window.self !== window.top || window.location.pathname !== '/'));

  useEffect(() => {
    if (painted || skip) return;
    // 이미지 로딩 콜백이 누락돼도 시작 화면에 갇히지 않는다.
    const fallback = setTimeout(() => setPainted(true), 1800);
    return () => clearTimeout(fallback);
  }, [painted, skip]);

  useEffect(() => {
    if (!painted || skip) return;
    if (native) SplashScreen.hide();
    const timer = setTimeout(() => setElapsed(true), 1250);
    return () => clearTimeout(timer);
  }, [painted, skip]);

  useEffect(() => {
    if (!ready || !elapsed || done) return;
    const fade = Animated.timing(opacity, {
      toValue: 0, duration: reduced ? 0 : 210, useNativeDriver: native,
    });
    fade.start(({ finished }) => { if (finished) setDone(true); });
    return () => fade.stop();
  }, [done, elapsed, opacity, ready, reduced]);

  if (done || skip) return null;
  const size = Math.min(width * 0.56, height * 0.46, 244);
  return <Animated.View style={[styles.screen, { opacity }]} accessibilityViewIsModal>
    <StatusBar style="light" />
    <Image source={require('../../../assets/brand/launch.png')} accessibilityLabel="Leren"
      style={{ width: size, height: size }} resizeMode="contain" fadeDuration={0}
      onLoadEnd={() => setPainted(true)} />
    <Image source={require('../../../assets/brand/hills.png')} accessible={false} fadeDuration={0}
      style={[styles.hills, { height: Math.min(width * 140 / 584, height * 0.16) }]} resizeMode="stretch" />
  </Animated.View>;
}

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, backgroundColor: '#143482', alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  hills: { width: '100%', position: 'absolute', left: 0, bottom: 0 },
});
