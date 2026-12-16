/**
 * 로그인과 인증 갱신의 수명을 구분합니다. 화면에는 한 로그인 동안 고정된 로컬 요청 키만 주고
 * 실제 토큰 쌍은 이 모듈에서 교체합니다. 초안·검수 탭·제출 중인 응시는 갱신으로 초기화되지 않습니다.
 */
import { getAuthenticatedApiBaseUrl } from './apiConfig.ts';
import { endSessionWithRefresh, refreshSession, type LoginResult } from './auth.ts';

/** 기존 화면의 accessToken은 backendRequest에 전달하는 불투명 키입니다. HTTP에는 사용하지 않습니다. */
export type ClientSession = Pick<LoginResult, 'user' | 'accessToken'>;
export type RefreshStore = {
  read: () => Promise<string | null>;
  write: (value: string) => Promise<void>;
  remove: () => Promise<void>;
  onWriteError: () => void;
};
type Active = {
  view: ClientSession;
  credentials: LoginResult;
  store: RefreshStore | null;
  refreshing?: Promise<void>;
  expired: boolean;
  closing: boolean;
};

const prefix = 'leren-session:';
let serial = 0;
let active: Active | null = null;
let restoring: Promise<ClientSession | null> | null = null;

/** 비밀번호, 접근 토큰, 프로필은 저장하지 않습니다. 다른 서버에 이전 토큰을 보내지 않도록 서버도 구분합니다. */
async function remember(store: RefreshStore | null, login: LoginResult) {
  if (!store) return;
  try {
    await store.write(JSON.stringify({
      origin: getAuthenticatedApiBaseUrl(), userId: login.user.userId, refreshToken: login.refreshToken,
    }));
  } catch {
    // 새 토큰은 이미 유효하므로 이번 실행에서는 유지하되, 이전 로그인 정보로 복원하지 않습니다.
    await store.remove().catch(() => undefined);
    store.onWriteError();
  }
}

export async function openSession(login: LoginResult, store: RefreshStore | null): Promise<ClientSession> {
  if (active) throw new Error('이전 계정의 로그아웃을 확인해 주세요.');
  await remember(store, login);
  const view = { user: login.user, accessToken: prefix + ++serial };
  active = { view, credentials: login, store, expired: false, closing: false };
  return view;
}

/** 네트워크·서버 장애는 복원 재시도를 위해 보관합니다. 갱신이 거부된 경우에만 이전 인증을 버립니다. */
async function restore(store: RefreshStore, onDiscard: () => Promise<void>): Promise<ClientSession | null> {
  const raw = await store.read();
  if (!raw) return null;
  let saved;
  try { saved = JSON.parse(raw); } catch { saved = null; }
  if (saved?.origin === getAuthenticatedApiBaseUrl() && typeof saved.userId === 'string' && saved.userId
      && typeof saved.refreshToken === 'string' && saved.refreshToken) {
    const login = await refreshSession(saved.refreshToken, saved.userId);
    if (login) return openSession(login, store);
  }
  await store.remove();
  await onDiscard();
  return null;
}

/** React가 시작 효과를 재실행해도 일회성 갱신 토큰을 중복 사용하지 않습니다. */
export function restoreSession(store: RefreshStore, onDiscard: () => Promise<void>): Promise<ClientSession | null> {
  if (active) return Promise.resolve(active.view);
  restoring ??= restore(store, onDiscard).finally(() => { restoring = null; });
  return restoring;
}

/** 기기 해제 등에서 직접 전달하는 실제 Bearer는 관리 대상이 아닙니다. 폐기한 화면의 키는 전송하지 않습니다. */
export function currentAccessToken(key: string): string | null {
  if (!key) return null;
  if (!key.startsWith(prefix)) return key;
  if (!active || active.view.accessToken !== key || active.closing || active.expired) return null;
  return active.credentials.accessToken;
}

/** 여러 화면과 자동 조회가 동시에 401을 받아도 서버에는 한 번만 요청합니다. */
export async function renewAccessToken(key: string, rejected: string): Promise<string | null> {
  const owner = active;
  if (!owner || owner.view.accessToken !== key || owner.closing || owner.expired) return null;
  if (owner.credentials.accessToken === rejected && !owner.refreshing) {
    owner.refreshing = (async () => {
      const login = await refreshSession(owner.credentials.refreshToken, owner.view.user.userId);
      if (!login) {
        owner.expired = true;
        await owner.store?.remove().catch(() => owner.store?.onWriteError());
        return;
      }
      owner.credentials = login;
      await remember(owner.store, login);
    })().finally(() => { owner.refreshing = undefined; });
  }
  // 이전 토큰으로 보낸 요청이 늦게 도착했다면 이미 교체한 토큰을 재사용합니다.
  await owner.refreshing;
  return currentAccessToken(key);
}

/** 로그아웃·계정 변경은 진행 중인 갱신을 먼저 정리하고 최신 토큰으로만 처리합니다. */
export async function closeSession(
  view: ClientSession,
  deactivate: (token: string) => Promise<boolean>,
  onExpired: () => Promise<void>,
) {
  const owner = active;
  if (!owner || owner.view !== view || owner.closing) throw new Error('로그인 상태가 변경됐어요.');
  owner.closing = true;
  try {
    await owner.refreshing?.catch(() => undefined);
    const confirmed = !owner.expired && await endSessionWithRefresh(owner.credentials, deactivate, async rotated => {
      owner.credentials = rotated;
      await remember(owner.store, rotated);
    });
    if (!confirmed) await onExpired();
    await owner.store?.remove();
    active = null;
  } catch (error) {
    // 해제 실패 시 최신 세션으로 재시도합니다. 종료가 확정되기 전에는 다른 계정을 열지 않습니다.
    owner.closing = false;
    throw error;
  }
}
