/** 계정·조회 조건이 바뀌면 지난 데이터를 숨기고 이전 요청을 취소합니다. 인증 갱신은 backendRequest가 처리합니다. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { BackendError, backendRequest, type Decoder } from '../services/backend';
import { readMapData } from '../services/mapCache';
export type ApiResource<T> = { status: 'idle' | 'loading' | 'success' | 'error'; data: T | null; error: string; errorCode?: string; httpStatus?: number; refreshing?: boolean; reload: () => void };
export function useBackend<T>(path: string | null, decode: Decoder<T>, keepPrevious = false): ApiResource<T> {
  const { session } = useAuth();
  const token = session?.accessToken;
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ path: string; version: number; token: string; data: T | null; error: string; errorCode?: string; httpStatus?: number } | null>(null);
  useEffect(() => {
    if (!path || !token || !session) return;
    const controller = new AbortController();
    readMapData(session, path, decode, controller.signal,
      () => backendRequest(token, path, decode, { signal: controller.signal })).then(data => {
      if (!controller.signal.aborted) setResult({ path, version, token, data, error: '' });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setResult({ path, version, token, data: null, error: error instanceof Error ? error.message : '요청에 실패했습니다.', errorCode: error instanceof BackendError ? error.code : undefined, httpStatus: error instanceof BackendError ? error.status : undefined });
    });
    return () => controller.abort();
  }, [path, decode, version, token, session]);
  const reload = useCallback(() => setVersion(v => v + 1), []);
  if (!path || !token) return { status: 'idle', data: null, error: '', reload };
  // 홈과 알림에서 같은 계정·같은 조회 조건을 갱신하는 동안에만 직전 성공 결과를 유지합니다.
  if (!result || result.path !== path || result.token !== token) return { status: 'loading', data: null, error: '', reload };
  if (result.version !== version) {
    if (keepPrevious && result.data !== null && !result.error) {
      return { status: 'success', data: result.data, error: '', refreshing: true, reload };
    }
    return { status: 'loading', data: null, error: '', reload };
  }
  return { status: result.error ? 'error' : 'success', data: result.data, error: result.error, errorCode: result.errorCode, httpStatus: result.httpStatus, reload };
}

/** 연속 클릭을 즉시 막고 화면 이탈 이후에는 저장 결과를 반영하지 않습니다. */
export function useBackendAction() {
  const { session } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [httpStatus, setHttpStatus] = useState<number>();
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => { pending.current?.abort(); }, [session]);
  const run = async <T,>(path: string, decode: Decoder<T>, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', body?: unknown, idempotencyKey?: string): Promise<T | null> => {
    if (pending.current || !session) return null;
    const controller = new AbortController(); pending.current = controller; setBusy(true); setError('');
    setHttpStatus(undefined);
    try { const data = await backendRequest(session.accessToken, path, decode, { method, body, signal: controller.signal, idempotencyKey }); return controller.signal.aborted ? null : data; }
    catch (cause) {
      if (!controller.signal.aborted) {
        // 저장 중 인증이 만료되면 조회 실패와 같은 복구 동작을 제공합니다.
        setHttpStatus(cause instanceof BackendError ? cause.status : undefined);
        setError(cause instanceof Error ? cause.message : '저장 요청에 실패했습니다.');
      }
      return null;
    }
    finally { pending.current = null; if (!controller.signal.aborted) setBusy(false); }
  };
  return { busy, error, httpStatus, run };
}
