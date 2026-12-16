/** 학습 화면에 다시 돌아올 때 서버의 최신 잠금·진행도를 조회합니다. */
import { useCallback, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { useBackend } from './useBackend';
import type { Decoder } from '../services/backend';

export function useLearningQuery<T>(path: string | null, decode: Decoder<T>, keepPrevious = false) {
  const resource = useBackend(path, decode, keepPrevious);
  const reload = resource.reload;
  const visited = useRef(false);
  // 최초 조회는 useBackend에서 수행하므로 화면에 다시 돌아왔을 때만 갱신합니다.
  useFocusEffect(useCallback(() => {
    if (visited.current) reload();
    visited.current = true;
  }, [reload]));
  return resource;
}
