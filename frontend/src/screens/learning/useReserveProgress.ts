import { useCallback, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { useBackend } from '../../hooks/useBackend';
import { reserveOverview, REVIEW } from '../../services/reviewApi';

/** 문제 상세와 풀이 결과 모두 복귀 시 서버에서 남은 문항을 확인한다. */
export default function useReserveProgress(originalId?: string | null) {
  const reserve = useBackend(originalId ? REVIEW.reserve(originalId) : null, reserveOverview, true);
  const { reload } = reserve;
  const hasFocused = useRef(false);
  const focused = useRef(false);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    if (hasFocused.current) reload();
    hasFocused.current = true;
    return () => { focused.current = false; };
  }, [reload]));
  const lastReady = useRef<string | null>(null);
  // 이미 풀어 소진된 생성 요청도 READY로 남는다. 같은 승인 건을 반복 조회하지 않는다.
  const refreshApproved = useCallback((requestId: string) => {
    if (lastReady.current === requestId) return;
    lastReady.current = requestId;
    reload();
  }, [reload]);
  return { reserve, refreshApproved, focused };
}
