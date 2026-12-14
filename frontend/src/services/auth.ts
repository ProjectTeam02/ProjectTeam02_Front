/**
 * 이메일과 비밀번호를 백엔드에 보내 로그인합니다.
 * 서버 주소는 프론트 .env에서 읽고 HTTPS/loopback 검증 후 요청합니다. 발급받은 토큰은 호출한 곳에 반환합니다.
 */
import { getAuthenticatedApiBaseUrl } from './apiConfig.ts';
import { parseLoginResponse, type LoginResult } from './authContract.ts';
export type { LoginResult } from './authContract.ts';

interface LoginResponse {
  success: boolean;
  data?: LoginResult;
  message?: string;
}

/** 인증 거부와 연결 실패를 화면에서 서로 다른 문구로 안내합니다. */
export class InvalidCredentialsError extends Error {}

export async function login(
  email: string,
  password: string,
): Promise<LoginResult> {
  // HTTP→HTTPS 리다이렉트 이전의 첫 요청에도 비밀번호가 포함되므로 먼저 주소를 검증합니다.
  const baseUrl = getAuthenticatedApiBaseUrl();

  // 서버가 응답하지 않으면 15초 뒤 요청을 종료합니다.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
      signal: controller.signal,
      // 307·308 응답이 비밀번호 본문을 다른 주소로 재전송하지 못하게 합니다.
      redirect: 'error',
    });

    if (response.status === 401) throw new InvalidCredentialsError('이메일과 비밀번호를 다시 확인해 주세요.');
    const body: LoginResponse = await response.json();

    // 실패 응답은 화면에서 안내할 수 있도록 예외로 전달합니다.
    if (!response.ok || !body.success || !body.data) {
      throw new Error(body.message || '로그인 요청에 실패했습니다.');
    }

    return parseLoginResponse(body);
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('서버 응답 시간이 초과됐어요.');
    }
    if (error instanceof TypeError) {
      throw new Error('서버 연결을 확인해 주세요. Wi-Fi와 백엔드 실행 상태를 확인하세요.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

/** 로그아웃과 그에 필요한 토큰 회전은 같은 origin의 Bearer/JSON 계약으로만 처리합니다. */
async function endSessionRequest(path: string, options: RequestInit): Promise<LoginResponse | null> {
  const baseUrl = getAuthenticatedApiBaseUrl();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${baseUrl}/api/v1/auth/${path}`, {
      ...options,
      method: 'POST',
      credentials: 'omit',
      signal: controller.signal,
      // 세션 폐기 요청도 원래 API 주소에서만 처리합니다.
      redirect: 'error',
    });
    if (response.status === 401) return null;
    const body: LoginResponse = await response.json();
    if (!response.ok || body.success !== true) throw new Error(body.message || '로그아웃하지 못했어요. 다시 시도해 주세요.');
    return body;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw new Error('서버 응답 시간이 초과됐어요. 다시 시도해 주세요.');
    if (error instanceof TypeError) throw new Error('서버 연결을 확인하고 로그아웃을 다시 시도해 주세요.');
    throw error;
  } finally { clearTimeout(timeout); }
}

/** 서버가 세션과 사용자 기기 등록을 함께 비활성화했는지 반환합니다. */
export async function logout(accessToken: string): Promise<boolean> {
  const result = await endSessionRequest('logout', { headers: { Authorization: `Bearer ${accessToken}` } });
  return result !== null;
}

/** 로그아웃·계정 전환의 서버 해제 요청에서 접근 토큰만 만료된 경우 한 번 갱신해 다시 시도합니다. */
export async function endSessionWithRefresh(session: LoginResult, deactivate: (accessToken: string) => Promise<boolean>,
  onRotation: (session: LoginResult) => void): Promise<boolean> {
  if (await deactivate(session.accessToken)) return true;
  const response = await endSessionRequest('refresh', {
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: session.refreshToken }),
  });
  if (!response) return false;
  const rotated = parseLoginResponse(response);
  if (rotated.user.userId !== session.user.userId) throw new Error('로그아웃할 계정의 세션을 확인할 수 없습니다.');
  onRotation(rotated);
  return deactivate(rotated.accessToken);
}
