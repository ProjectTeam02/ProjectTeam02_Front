/** 계정과 진행도 경계에서 이전 지역 정보가 재사용되지 않는지 확인합니다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readMapData, changesMapData } from '../src/services/mapCache.ts';
import { backendRequest } from '../src/services/backend.ts';

const stagePath = '/api/v1/topics/region/stages';
const decode = x => x;
function fixture() {
  let n = 0;
  const session = {};
  const read = (path = stagePath, owner = session, decoder = decode) =>
    readMapData(owner, path, decoder, new AbortController().signal, async () => ++n);
  return { session, read };
}

test('같은 로그인과 지역만 30초간 재사용하며 진행 중인 학습과 이력은 매번 조회한다', async t => {
  let now = 1;
  t.mock.method(Date, 'now', () => now);
  const { session, read } = fixture();
  assert.equal(await read(), 1);
  assert.equal(await read(stagePath, {}), 2);
  assert.equal(await read(), 1);
  now += 30_000;
  assert.equal(await read(), 3);
  assert.equal(await read(stagePath, session, x => x), 4);
  for (const path of ['/api/v1/learning/history', '/api/v1/learning/progress/active', '/api/v1/topics/x/stages?mode=y']) {
    assert.notEqual(await read(path), await read(path));
  }
});

test('종료된 화면의 응답과 실패한 조회를 재시도에 사용하지 않는다', async () => {
  const { session, read } = fixture();
  const controller = new AbortController();
  const late = readMapData(session, stagePath, decode, controller.signal, async () => 'old');
  controller.abort();
  await late;
  await assert.rejects(readMapData(session, stagePath, decode, new AbortController().signal, async () => { throw Error('503'); }));
  assert.equal(await read(), 1);
  assert.equal(await read(), 1);
});

test('진도 저장·일반 전투·보스 전투·응시 포기는 캐시를 갱신한다', () => {
  for (const path of ['learning/progress/a', 'quizzes/stages/a/attempts', 'quizzes/a/submit',
    'stages/a/relearn', 'stages/a/attempts', 'bosses/a/attempts', 'boss-attempts/a/answers', 'attempts/a/abandon']) {
    assert.equal(changesMapData('/api/v1/' + path, 'POST'), true, path);
    assert.equal(changesMapData('/api/v1/' + path, 'GET'), false, path);
  }
  assert.equal(changesMapData('/api/v1/learning/progress/a', 'PATCH'), true);
  assert.equal(changesMapData('/api/v1/calendar/plans', 'POST'), false);
});

test('채점 도중 읽은 결과와 채점 전에 시작된 느린 요청은 저장 응답이 유실돼도 다시 쓰지 않는다', async t => {
  process.env.EXPO_PUBLIC_API_URL = 'http://localhost:3000';
  const { read, session } = fixture();
  const paused = Promise.withResolvers();
  const arrived = Promise.withResolvers();
  const old = readMapData(session, stagePath, decode, new AbortController().signal, () => paused.promise);
  assert.equal(await read(), 1);
  t.mock.method(globalThis, 'fetch', () => arrived.promise);
  const write = backendRequest('fixture', '/api/v1/boss-attempts/a/answers', decode, { method: 'POST', body: {} });
  assert.equal(await read(), 2);
  arrived.reject(new Error('연결 끊김'));
  await assert.rejects(write, e => e.code === 'NETWORK_ERROR');
  paused.resolve('이전 단계');
  await old;
  assert.equal(await read(), 3);
});
