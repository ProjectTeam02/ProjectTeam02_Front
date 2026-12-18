/** 예비문항 소진 후 요청·검수 상태를 보여 주고 승인된 문항은 기존 복습으로 연결합니다. */
import { useCallback, useEffect, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import LerenButton from '../../components/common/LerenButton';
import { ReviewPanel, ReviewPanelBody, ReviewPanelTitle } from '../../components/game/ReviewFigmaUI';
import { ApiStatus } from '../../components/ui/ApiStatus';
import Reauthenticate from '../../components/ui/Reauthenticate';
import { Notice } from '../../components/ui/Primitives';
import { useBackend, useBackendAction } from '../../hooks/useBackend';
import { reserveGeneration, REVIEW } from '../../services/reviewApi';

const LABELS = {
  ACCEPTED: '추가 문제 요청을 접수했어요.',
  GENERATING: '같은 개념의 새 문제를 만들고 있어요.',
  PENDING_REVIEW: '만든 문제를 검수 중이에요. 승인되면 이곳에서 바로 풀 수 있어요.',
  READY: '승인된 유사 문항을 확인하고 있어요.',
  FAILED: '이 요청을 완료하지 못했어요.',
};

export default function ReserveGenerationPanel({ originalId, onReady, checkingProgress }: {
  originalId: string; onReady: (requestId: string) => void; checkingProgress?: boolean;
}) {
  const path = REVIEW.reserveGeneration(originalId);
  const status = useBackend(path, reserveGeneration, true);
  const action = useBackendAction();
  const pending = useRef<{ previousId: string | null; key: string } | null>(null);
  const { reload, refreshing } = status;
  const job = status.data;
  const waiting = job?.status === 'PENDING_REVIEW';
  const creating = job?.status === 'ACCEPTED' || job?.status === 'GENERATING';
  const retry = job?.status === 'FAILED' && job.canRetry;
  const canRequest = status.status === 'success' && !checkingProgress && (!job || job.status === 'READY' || retry);

  // 화면을 떠나면 조회를 멈추고, 검수 대기 중에는 생성 중보다 천천히 갱신한다.
  useFocusEffect(useCallback(() => {
    if (refreshing || (!creating && !waiting)) return;
    const timer = setTimeout(reload, waiting ? 25000 : 2500);
    return () => clearTimeout(timer);
  }, [creating, waiting, refreshing, reload]));

  useEffect(() => {
    if (job?.status === 'READY') onReady(job.requestId);
  }, [job, onReady]);

  const request = async () => {
    if (!canRequest || action.busy || refreshing) return;
    // 응답이 끊긴 같은 요청은 키를 유지한다. 조회에서 새 작업을 확인한 뒤 다시 누르면 새 키로 시작한다.
    const previousId = job?.requestId ?? null;
    if (pending.current?.previousId !== previousId) pending.current = { previousId, key: randomUUID() };
    const accepted = await action.run(path, reserveGeneration, 'POST', undefined, pending.current.key);
    if (accepted) pending.current = null;
    reload();
  };
  // 조회가 성공해도 새 문제 요청에서 인증이 만료됐으면 재전송을 막습니다.
  if (action.httpStatus === 401) return <><Notice tone="error">새 문제를 요청하려면 다시 로그인해 주세요.</Notice><Reauthenticate /></>;
  if (status.status !== 'success') return <ApiStatus resource={status} label="추가 문제 상태" />;
  if (checkingProgress && !job) return <Notice>남은 유사 문항을 확인하고 있어요.</Notice>;
  return <ReviewPanel tone={waiting ? 'pending' : creating ? 'soft' : job?.status === 'FAILED' ? 'error' : 'success'}>
    <ReviewPanelTitle>{retry ? '새 문제를 만들지 못했어요' : canRequest ? '준비된 유사 문항을 모두 풀었어요' : '새 문제 요청 상태'}</ReviewPanelTitle>
    <ReviewPanelBody>{retry ? '같은 개념의 문제를 다시 요청할 수 있어요.'
      : job?.failureCode === 'REVIEW_REJECTED' ? '검수에서 보완이 필요해 추가 문제가 등록되지 않았어요.'
      : canRequest ? '이 개념을 더 연습하려면 새 문제를 요청하세요.' : job && LABELS[job.status]}</ReviewPanelBody>
    {(creating || waiting) && <ReviewPanelBody>다른 화면으로 이동해도 괜찮아요. 나중에 복습 노트의 ‘유사 문항’에서 진행 상황을 확인할 수 있어요.</ReviewPanelBody>}
    {canRequest && <LerenButton title={retry ? '새 문제 다시 요청' : '새 문제 요청'} loading={action.busy || refreshing} onPress={() => void request()} />}
    {waiting && <LerenButton title="검수 상태 확인" variant="secondary" loading={refreshing} onPress={reload} />}
    {job?.status === 'FAILED' && !retry && <LerenButton title="요청 상태 다시 확인" variant="secondary" loading={refreshing} onPress={reload} />}
    {!!action.error && canRequest && <Notice tone="error">{action.error}</Notice>}
  </ReviewPanel>;
}
