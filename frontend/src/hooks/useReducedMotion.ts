/** 웹과 기기의 동작 줄이기 설정을 한 곳에서 구독합니다. */
import { useSyncExternalStore } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

const media = Platform.OS === 'web' && typeof window !== 'undefined'
  ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : undefined;
let reduced = media?.matches ?? Platform.OS !== 'web';
const listeners = new Set<() => void>();
let stopWatching: (() => void) | undefined;

function update(value: boolean) {
  if (reduced === value) return;
  reduced = value;
  listeners.forEach(listener => listener());
}

function watchSettings() {
  if (Platform.OS === 'web') {
    const sync = () => update(media?.matches ?? false);
    sync();
    media?.addEventListener('change', sync);
    return () => media?.removeEventListener('change', sync);
  }
  // 최초 조회보다 변경 이벤트가 먼저 오면 더 최신인 이벤트를 유지합니다.
  let pending = true;
  const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
    pending = false;
    update(value);
  });
  void AccessibilityInfo.isReduceMotionEnabled()
    .then(value => { if (pending) update(value); })
    .catch(() => { if (pending) update(false); });
  return () => { pending = false; subscription.remove(); };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) stopWatching = watchSettings();
  return () => {
    listeners.delete(listener);
    if (!listeners.size) stopWatching?.();
  };
}

export function useReducedMotion() {
  return useSyncExternalStore(subscribe, () => reduced, () => true);
}
