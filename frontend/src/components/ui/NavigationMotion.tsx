/** 화면 스택이 교체되어도 하단 탭의 이동과 아이콘 반동을 이어 재생합니다. */
import { router, useFocusEffect, useNavigation, usePathname } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Platform, StyleSheet } from 'react-native';
import { useReducedMotion } from '../../hooks/useReducedMotion';

export const tabRoutes = ['home', 'explore', 'review', 'tutor', 'mypage'] as const;
export type TabPath = `/${typeof tabRoutes[number]}`;

/** 상세 화면에서 다른 탭으로 건너가면 뒤로가기로 끝난 작업을 다시 열지 않습니다. */
export function returnToTab(path: TabPath) {
  router.dismissTo('/home');
  if (path !== '/home') router.push(path);
}

const detailTabs: Record<string, typeof tabRoutes[number]> = {
  steps: 'explore', lesson: 'explore', quiz: 'explore', result: 'explore',
  wardrobe: 'mypage', shop: 'mypage', settings: 'mypage', notifications: 'mypage', profile: 'mypage',
  statistics: 'mypage', calendar: 'mypage', 'learning-detail': 'mypage', jobs: 'mypage',
  growth: 'mypage', 'my-learning': 'mypage',
};

const native = Platform.OS !== 'web';
const ease = Easing.bezier(0.18, 0.73, 0.2, 1);

function createMotion() {
  let depth = 0;
  return {
    position: new Animated.Value(0),
    pop: new Animated.Value(1),
    enter(nextDepth: number) {
      const returning = depth > nextDepth;
      depth = nextDepth;
      return returning;
    },
  };
}
const NavigationContext = createContext<ReturnType<typeof createMotion> | null>(null);

export function activeTab(pathname: string) {
  const route = pathname.slice(1);
  return tabRoutes.findIndex(tab => tab === (detailTabs[route] ?? route));
}

export function NavigationMotionProvider({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const [motion] = useState(createMotion);
  const previous = useRef(-1);
  const index = activeTab(usePathname());
  useEffect(() => {
    const prev = previous.current;
    previous.current = index;
    if (index < 0) return;
    if (prev < 0 || index === prev || reduced) {
      motion.position.setValue(index);
      motion.pop.setValue(1);
      return;
    }
    // 이동 중에 다른 탭을 누르면 표시가 멈춘 위치에서 새 목적지로 출발합니다.
    motion.pop.setValue(0);
    const transition = Animated.parallel([
      Animated.timing(motion.position, { toValue: index, duration: 200, easing: ease, useNativeDriver: native }),
      Animated.timing(motion.pop, { toValue: 1, duration: 280, easing: Easing.linear, useNativeDriver: native }),
    ]);
    transition.start();
    return () => transition.stop();
  }, [index, motion, reduced]);
  return <NavigationContext.Provider value={motion}>{children}</NavigationContext.Provider>;
}

export function useTabMotion() {
  const motion = useContext(NavigationContext);
  if (!motion) throw new Error('하단 탭은 NavigationMotionProvider 안에서 사용해 주세요.');
  return motion;
}

/** 탭과 결과는 짧게 밝아지고 상세 화면은 스택의 진행 방향에 맞춰 나타납니다. */
export function ScreenTransition({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const motion = useTabMotion();
  const navigation = useNavigation();
  const pathname = usePathname();
  const short = tabRoutes.some(tab => '/' + tab === pathname) || pathname === '/result';
  const [progress] = useState(() => new Animated.Value(1));
  const [distance] = useState(() => new Animated.Value(0));

  useFocusEffect(useCallback(() => {
    const depth = navigation.getState()?.index ?? 0;
    const returning = motion.enter(depth);
    // 네이티브 상세 화면의 가로 전환은 스택의 기본 뒤로가기 제스처에 맡깁니다.
    if (reduced || (native && !short)) {
      progress.setValue(1);
      distance.setValue(0);
      return;
    }
    const duration = short ? 145 : 225;
    progress.setValue(0.25);
    distance.setValue(short ? 3 : returning ? -48 : 112);
    const entrance = Animated.parallel([
      Animated.timing(progress, { toValue: 1, duration, easing: ease, useNativeDriver: native }),
      Animated.timing(distance, { toValue: 0, duration, easing: ease, useNativeDriver: native }),
    ]);
    entrance.start();
    return () => {
      entrance.stop();
      progress.setValue(1);
      distance.setValue(0);
    };
  }, [distance, motion, navigation, progress, reduced, short]));

  return <Animated.View style={[s.screen, { opacity: progress,
    transform: short ? [{ translateY: distance }] : [{ translateX: distance }] }]}>
    {children}
  </Animated.View>;
}

const s = StyleSheet.create({ screen: { flex: 1 } });
