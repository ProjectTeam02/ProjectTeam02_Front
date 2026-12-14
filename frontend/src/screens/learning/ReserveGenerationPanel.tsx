/** 예비문항 소진 후 요청·검수 상태를 보여 주고 승인된 문항은 기존 복습으로 연결합니다. */
import { useEffect, useRef } from 'react';
import { randomUUID } from 'expo-crypto';
import LerenButton from '../../components/common/LerenButton';
import { ReviewPanel, ReviewPanelBody, ReviewPanelTitle } from '../../components/game/ReviewFigmaUI';
import { ApiStatus } from '../../components/ui/ApiStatus';
import { Notice } from '../../components/ui/Primitives';
import { useBackend, useBackendAction } from '../../hooks/useBackend';
import { reserveGeneration, REVIEW } from '../../services/reviewApi';

const LABELS = {
  ACCEPTED: '추가 문제 요청을 접수했어요.',
  GENERATING: '같은 개념의 새 문제를 만들고 있어요.',
  PENDING_REVIEW: '만든 문제를 검수 중이에요. 승인되면 예비 문제에 추가돼요.',
  READY: '승인된 예비 문제가 추가되었어요.',
  FAILED: '이 요청을 완료하지 못했어요.',
};

export default function ReserveGenerationPanel({ originalId, onReady }: { originalId: string; onReady: () => void }) {
  const path = REVIEW.reserveGeneration(originalId);
  const status = useBackend(path, reserveGeneration);
  const action = useBackendAction();
  const idempotencyKey = useRef<string | null>(null);
  const lastFetched = useRef<string | null>(null);
  const { reload } = status;
  const job = status.data;
  const active = job?.status === 'ACCEPTED' || job?.status === 'GENERATING';

  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(reload, 2500);
    return () => clearTimeout(timer);
  }, [active, reload, status.status]);

  // 예비 조회를 다시 실행해 실제로 풀 수 있는 문제가 생겼는지 서버에 확인합니다.
  useEffect(() => {
    if (status.status !== 'success') return;
    if (job?.status === 'READY' && lastFetched.current && lastFetched.current !== 'READY') onReady();
    lastFetched.current = job?.status ?? null;
  }, [job?.status, onReady, status.status]);

  const request = async () => {
    idempotencyKey.current ??= randomUUID();
    const accepted = await action.run(path, reserveGeneration, 'POST', undefined, idempotencyKey.current);
    if (accepted) idempotencyKey.current = null;
    reload();
  };
  return <ReviewPanel>
    <ReviewPanelTitle>추가 문제</ReviewPanelTitle>
    <ReviewPanelBody>{job?.failureCode === 'REVIEW_REJECTED' ? '검수에서 보완이 필요해 추가 문제가 등록되지 않았어요.'
      : job ? LABELS[job.status] : '이 개념을 더 연습하고 싶으면 새 문제를 요청해요.'}</ReviewPanelBody>
    {status.status === 'loading' || status.status === 'error' ? <ApiStatus resource={status} label="추가 문제 상태" /> : null}
    {status.status === 'success' && (!job || job.status === 'READY') &&
      <LerenButton title="추가 문제 요청" loading={action.busy} disabled={action.busy} onPress={() => void request()} />}
    {job?.status === 'PENDING_REVIEW' && <LerenButton title="검수 상태 확인" variant="secondary" onPress={reload} />}
    {!!action.error && <Notice tone="error">{action.error}</Notice>}
  </ReviewPanel>;
}
