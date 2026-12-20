// Cloudflare Pages advanced mode. The backend verifies Access signatures, audience
// and reviewer permissions on every API call. The website never needs an API key.
const SITE = 'https://leren-admin.pages.dev';
const BACKEND = 'https://lerenapp.com';
const LIST = '/api/v1/admin/reviews';
const ITEM = /^\/api\/v1\/admin\/reviews\/[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}(\/decision)?$/;
const ASSETS = new Set(['/', '/index.html', '/style.css', '/app.js', '/icon.svg', '/subjects.svg', '/leren_mage.png']);
const LIMIT = 16 * 1024;
const HEADERS = {
  'Cache-Control': 'private, no-store, max-age=0, no-transform',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};
const JSON_HEADERS = { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8' };

function fail(status, code, message) {
  return new Response(JSON.stringify({ success: false, code, message }), { status, headers: JSON_HEADERS });
}

function listQueryAllowed(params) {
  const allowed = {
    status: /^(ALL|REVIEW_PENDING|APPROVED|REJECTED)$/,
    limit: /^([1-9]\d?|100)$/,
    offset: /^(0|[1-9]\d{0,8})$/,
  };
  for (const [key, value] of params) {
    if (!Object.hasOwn(allowed, key) || params.getAll(key).length !== 1 || !allowed[key].test(value)) return false;
  }
  return true;
}

function accessToken(headers) {
  // Do not trust the client's Authorization header, email or reviewer ID.
  const token = headers.get('Cf-Access-Jwt-Assertion')
    ?? headers.get('Cookie')?.match(/(?:^|;\s*)CF_Authorization=([^;]+)/)?.[1];
  return token && token.length <= 8192 && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(token) ? token : null;
}

// A missing Content-Length on a chunked POST must not bypass the size limit.
async function readDecision(request) {
  if (!/^application\/json(?:\s*;\s*charset="?utf-8"?)?$/i.test(request.headers.get('Content-Type') || '')) {
    return fail(415, 'CONTENT_TYPE', 'JSON 형식으로 요청해 주세요.');
  }
  const tooLarge = () => fail(413, 'TOO_LARGE', '검수 요청이 너무 큽니다.');
  if (Number(request.headers.get('Content-Length')) > LIMIT) return tooLarge();
  const reader = request.body?.getReader();
  if (!reader) return fail(400, 'INVALID_BODY', '검수 내용이 없습니다.');
  const data = new Uint8Array(LIMIT);
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.byteLength > LIMIT) {
        await reader.cancel();
        return tooLarge();
      }
      data.set(value, size);
      size += value.byteLength;
    }
    const parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data.subarray(0, size)));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    return JSON.stringify(parsed);
  } catch {
    return fail(400, 'INVALID_BODY', '검수 요청 형식을 확인해 주세요.');
  }
}

async function review(request, url) {
  const { method, headers } = request;
  const item = ITEM.exec(url.pathname);
  if (url.pathname !== LIST && !item) return fail(404, 'NOT_FOUND', '요청 경로를 찾을 수 없습니다.');
  if (method !== (item?.[1] ? 'POST' : 'GET')) return fail(405, 'METHOD', '지원하지 않는 요청 방식입니다.');
  if (item ? url.search : !listQueryAllowed(url.searchParams)) {
    return fail(400, 'INVALID_QUERY', '조회 조건을 확인해 주세요.');
  }
  const origin = headers.get('Origin');
  if (headers.get('X-Leren-Review') !== '1'
      || ((method === 'POST' || origin !== null) && origin !== SITE)
      || (headers.has('Sec-Fetch-Site') && headers.get('Sec-Fetch-Site') !== 'same-origin')) {
    return fail(403, 'FORBIDDEN', '관리자 사이트에서 다시 시도해 주세요.');
  }
  const token = accessToken(headers);
  if (!token) return fail(401, 'UNAUTHORIZED', '새로고침 후 다시 로그인해 주세요.');
  const body = method === 'POST' ? await readDecision(request) : undefined;
  if (body instanceof Response) return body;
  const upstreamError = () => fail(502, 'UPSTREAM_ERROR', '서버 응답을 확인하지 못했습니다. 목록을 새로고침해 주세요.');
  try {
    // Construct a fresh request. Never pass through cookies, arbitrary paths or redirects.
    const result = await fetch(BACKEND + url.pathname + url.search, {
      method,
      headers: {
        'Authorization': 'Bearer ' + token,
        'X-Leren-Review': '1',
        'Cache-Control': 'no-store',
        'Accept': 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body,
      redirect: 'manual',
      cf: { cacheTtl: -1, cacheEverything: false },
    });
    if ((result.status >= 300 && result.status < 400)
        || !/^application\/json(?:\s*;|$)/i.test(result.headers.get('Content-Type') || '')) {
      return upstreamError();
    }
    return new Response(result.body, { status: result.status, headers: JSON_HEADERS });
  } catch {
    return upstreamError();
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.origin !== SITE) return fail(403, 'FORBIDDEN', '관리자 사이트를 이용해 주세요.');
    if (url.pathname.startsWith('/api/')) return review(request, url);
    if (!ASSETS.has(url.pathname)) return fail(404, 'NOT_FOUND', '페이지를 찾을 수 없습니다.');
    if (!['GET', 'HEAD'].includes(request.method)) return fail(405, 'METHOD', '지원하지 않는 요청 방식입니다.');
    const path = url.pathname === '/index.html' ? '/' : url.pathname;
    const asset = await env.ASSETS.fetch(new Request(SITE + path, { method: request.method }));
    if (!asset.ok) return fail(404, 'NOT_FOUND', '파일을 찾을 수 없습니다.');
    return new Response(request.method === 'HEAD' ? null : asset.body, {
      status: asset.status,
      headers: { ...HEADERS, 'Content-Type': asset.headers.get('Content-Type') || 'application/octet-stream' },
    });
  },
};
