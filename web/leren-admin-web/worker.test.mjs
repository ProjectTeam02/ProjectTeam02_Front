import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './live/_worker.js';

const origin = 'https://leren-admin.pages.dev';
const api = '/api/v1/admin/reviews';
const detail = api + '/00000000-0000-4000-8000-000000000001';
const decision = detail + '/decision';
const jwt = 'mock.test.signature';
const headers = { 'X-Leren-Review': '1', 'Cf-Access-Jwt-Assertion': jwt };
const post = { ...headers, Origin: origin, 'Content-Type': 'application/json' };
const body = JSON.stringify({ decision: 'APPROVE', reusable: false, comment: '검토 완료', version: '0'.repeat(64) });
const send = (path, options = {}, env = {}) => worker.fetch(new Request(origin + path, { headers, ...options }), env);
const submit = (options = {}) => send(decision, { method: 'POST', headers: post, body, ...options });

function mockBackend(t, handler) {
  // Always intercept fetch locally, including cases expected to fail before the network.
  return t.mock.method(globalThis, 'fetch', handler ?? (() => Response.json({ success: true, data: {} })));
}

function assertPrivate(response) {
  const h = response.headers;
  assert.match(h.get('Cache-Control'), /private, no-store/);
  assert.equal(h.get('X-Frame-Options'), 'DENY');
  assert.equal(h.get('X-Content-Type-Options'), 'nosniff');
  assert.match(h.get('X-Robots-Tag'), /noindex/);
  assert.equal(h.get('Referrer-Policy'), 'no-referrer');
  assert.equal(h.get('Access-Control-Allow-Origin'), null);
  assert.equal(h.get('Set-Cookie'), null);
  assert.match(h.get('Content-Security-Policy'), /connect-src 'self'/);
  assert.doesNotMatch(h.get('Content-Security-Policy'), /unsafe-/);
}

test('production assets are same-origin and do not forward user credentials or expose build files', async t => {
  const backend = mockBackend(t);
  const assets = t.mock.fn(req => {
    assert.equal(req.headers.get('Cookie'), null);
    assert.equal(req.headers.get('Cf-Access-Jwt-Assertion'), null);
    return new Response('html', { headers: { 'Content-Type': 'text/html', 'Access-Control-Allow-Origin': '*' } });
  });
  const env = { ASSETS: { fetch: assets } };
  const page = await send('/index.html', { headers: { ...headers, Cookie: 'other=value' } }, env);
  assert.equal(await page.text(), 'html');
  assert.equal(page.headers.get('Content-Type'), 'text/html');
  assertPrivate(page);
  assert.equal((await send('/style.css', { method: 'HEAD' }, env)).body, null);
  assert.equal((await send('/app.js', { method: 'POST' }, env)).status, 405);
  assert.equal((await send('/_worker.js', {}, env)).status, 404);
  assert.equal(assets.mock.callCount(), 2);
  for (const base of ['http://leren-admin.pages.dev', 'https://abc.leren-admin.pages.dev', 'https://leren-admin.pages.dev.evil.example']) {
    assert.equal((await worker.fetch(new Request(base + api, { headers }), env)).status, 403);
  }
  assert.equal(backend.mock.callCount(), 0);
});

test('only list, detail and JSON decision reach the fixed origin with Access credentials', async t => {
  const backend = mockBackend(t);
  const list = api + '?status=REVIEW_PENDING&limit=30&offset=0';
  const response = await send(list, { headers: {
    ...headers, Authorization: 'Bearer attacker', Cookie: 'other=value; CF_Authorization=spoof.other.jwt',
    'Cf-Access-Authenticated-User-Email': 'spoof@example.invalid', 'X-Forwarded-For': '192.0.2.1',
  } });
  assert.equal(response.status, 200);
  assertPrivate(response);
  assert.equal((await send(detail, { headers: { 'X-Leren-Review': '1', Cookie: 'a=1; CF_Authorization=' + jwt } })).status, 200);
  assert.equal((await submit({ headers: { ...post, 'Content-Type': 'application/json; charset=utf-8' } })).status, 200);
  assert.equal(backend.mock.callCount(), 3);
  for (const [i, path] of [list, detail, decision].entries()) {
    const [url, init] = backend.mock.calls[i].arguments;
    assert.equal(url, 'https://lerenapp.com' + path);
    assert.equal(init.method, i === 2 ? 'POST' : 'GET');
    assert.equal(init.redirect, 'manual');
    assert.equal(init.body, i === 2 ? body : undefined);
    assert.deepEqual(init.headers, {
      'Authorization': 'Bearer ' + jwt, 'X-Leren-Review': '1', 'Accept': 'application/json', 'Cache-Control': 'no-store',
      ...(i === 2 ? { 'Content-Type': 'application/json' } : {}),
    });
  }
});

test('excludes unapproved paths, invalid query keys, methods and cross-origin calls', async t => {
  const backend = mockBackend(t);
  for (const path of ['/api/v1/auth/login', api + '/foo', detail + '/decision/foo', detail + '?user=1',
    api + '?status=ALL&status=APPROVED', api + '?limit=500', api + '?__proto__=1', api + '?redirect=https://example.com',
    api + '?offset=-1', api + '?status=PENDING', api + '%2F' + detail]) {
    assert.ok([400, 404].includes((await send(path)).status), path);
  }
  assert.equal((await send(decision)).status, 405);
  assert.equal((await send(detail, { method: 'POST', headers: post, body })).status, 405);
  assert.equal((await send(api, { method: 'OPTIONS' })).status, 405);
  assert.equal((await send(api, { headers: { ...headers, Origin: 'https://other.example' } })).status, 403);
  assert.equal((await send(api, { headers: { ...headers, 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  assert.equal((await send(api, { headers: { 'X-Leren-Review': '1', Authorization: 'Bearer ' + jwt } })).status, 401);
  assert.equal((await send(api, { headers: { ...headers, 'Cf-Access-Jwt-Assertion': 'bad' } })).status, 401);
  assert.equal((await submit({ headers })).status, 403);
  assert.equal((await submit({ headers: { ...post, 'X-Leren-Review': '0' } })).status, 403);
  assert.equal((await submit({ headers: { ...post, Origin: 'https://other.example' } })).status, 403);
  assert.equal(backend.mock.callCount(), 0);
});

test('rejects invalid content type, malformed JSON and oversized payloads before sending', async t => {
  const backend = mockBackend(t);
  assert.equal((await submit({ headers: { ...post, 'Content-Type': 'text/plain' } })).status, 415);
  for (const invalid of ['{', '[]', 'null', '1', '"x"', null]) {
    assert.equal((await submit({ body: invalid })).status, 400);
  }
  assert.equal((await submit({ headers: { ...post, 'Content-Length': '18000' } })).status, 413);
  const stream = new ReadableStream({ start(controller) {
    controller.enqueue(new Uint8Array(8192));
    controller.enqueue(new Uint8Array(8193));
    controller.close();
  } });
  assert.equal((await submit({ body: stream, duplex: 'half' })).status, 413);
  assert.equal(backend.mock.callCount(), 0);
});

test('preserves conflicts but never follows redirects, copies CORS or leaks transport errors', async t => {
  const conflict = { success: false, code: 'CONFLICT', message: '이미 처리한 요청입니다.' };
  const backend = mockBackend(t, () => Response.json(conflict, {
    status: 409, headers: { 'Set-Cookie': 's=secret', 'Access-Control-Allow-Origin': '*' },
  }));
  const response = await submit();
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), conflict);
  assertPrivate(response);
  for (const handler of [() => Response.redirect('https://example.invalid/'), () => new Response('secret'),
    () => { throw new Error('secret'); }]) {
    backend.mock.mockImplementation(handler);
    const error = await submit();
    assert.equal(error.status, 502);
    assertPrivate(error);
    assert.doesNotMatch(await error.text(), /secret|example.invalid/);
  }
  assert.equal(backend.mock.callCount(), 4);
});
