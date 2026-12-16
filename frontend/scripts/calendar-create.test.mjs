/** 일정 조회와 등록을 모의 서버에 보내 응답 유실 뒤 POST 횟수와 기존 일정 보존을 검사한다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createCalendarPlan } from '../src/services/calendarApi.ts';

const input = {
  scheduledDate: '2026-12-17', planType: 'NEW_LEARNING', goal: '기회비용 알아보기',
  topicId: 'economics', stageId: '1-1', conceptId: null,
};
const saved = (planId, body = input) => ({
  ...body, planId, topic: { topicId: body.topicId, title: '경제 기초' },
});

function fixture(t) {
  process.env.EXPO_PUBLIC_API_URL = 'https://calendar.test';
  const state = { schedules: [], requests: [], keys: [], session: { accessToken: 'test' }, controller: new AbortController() };
  state.save = (confirmation, body = input) => createCalendarPlan(state.session, body, state.controller.signal, randomUUID, confirmation);
  const created = new Map();
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    state.requests.push(options.method);
    if (options.method === 'GET') {
      assert.equal(options.headers['Idempotency-Key'], undefined);
      const date = new URL(url).pathname.split('/').at(-1);
      assert.equal(url, 'https://calendar.test/api/v1/calendar/days/' + date);
      if (state.offline) throw new Error('연결 끊김');
      if (state.abort) state.controller.abort();
      return Response.json({ success: true, data: {
        date: state.wrongDate ?? date, learningRecords: [], schedules: state.stale ? [] : state.schedules.filter(row => row.scheduledDate === date),
      } });
    }
    assert.equal(url, 'https://calendar.test/api/v1/calendar/plans');
    const key = options.headers['Idempotency-Key'];
    state.keys.push(key);
    assert.match(key, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    if (state.rejected) return Response.json({ success: false }, { status: 422 });
    if (state.conflict) return Response.json({ success: false, code: 'CONFLICT' }, { status: 409 });
    const row = created.get(key) ?? saved('new-' + state.requests.length, JSON.parse(options.body));
    if (!state.delay && !created.has(key)) {
      state.schedules.push(row);
      created.set(key, row);
    }
    if (state.abortPost) {
      state.controller.abort();
      throw new Error('화면 닫힘');
    }
    if (state.lost) throw new Error('응답 누락');
    return Response.json({ success: true, data: row }, { status: 201 });
  });
  return state;
}

test('일정 생성 응답만 사라지면 같은 날짜 재조회로 끝내고 POST를 반복하지 않는다', async t => {
  const s = fixture(t);
  s.lost = true;
  await assert.rejects(s.save(), /저장 응답/);
  s.offline = true;
  await assert.rejects(s.save());
  s.offline = false;
  const result = await s.save();
  assert.equal(result.recovered, true);
  assert.equal(result.plan.planId, s.schedules[0].planId);
  assert.deepEqual(s.requests, ['GET', 'POST', 'GET', 'GET']);
  assert.deepEqual(await s.save(), { confirm: 'existing' });
});

test('처음부터 있던 같은 일정은 명시적인 추가만 허용하고, 그 ID를 신규 저장 성공으로 오인하지 않는다', async t => {
  const s = fixture(t);
  s.schedules.push(saved('old'));
  assert.deepEqual(await s.save(), { confirm: 'existing' });
  assert.deepEqual(s.requests, ['GET']);
  s.lost = s.delay = true;
  await assert.rejects(s.save('existing'), /저장 응답/);
  assert.deepEqual(await s.save(), { confirm: 'unconfirmed' });
  s.schedules.push(saved('late'));
  const result = await s.save('unconfirmed');
  assert.equal(result.recovered, true);
  assert.equal(result.plan.planId, 'late');
  assert.deepEqual(s.requests, ['GET', 'GET', 'POST', 'GET', 'GET']);
});

test('조회에 보이지 않아도 자동 재등록하지 않고 사용자가 재시도하면 같은 키를 사용한다', async t => {
  const s = fixture(t);
  s.lost = s.delay = true;
  await assert.rejects(s.save());
  for (let i = 0; i < 2; i++) assert.deepEqual(await s.save(), { confirm: 'unconfirmed' });
  s.lost = s.delay = false;
  assert.equal((await s.save('unconfirmed')).recovered, false);
  assert.equal(s.schedules.length, 1);
  assert.deepEqual(s.keys, [s.keys[0], s.keys[0]]);
  assert.deepEqual(s.requests, ['GET', 'POST', 'GET', 'GET', 'GET', 'POST']);
});

test('대상·유형·목표·날짜가 다른 일정은 서로 구분하고, 입력을 되돌리면 기존 요청을 다시 찾는다', async t => {
  const s = fixture(t);
  s.lost = true;
  await assert.rejects(s.save());
  s.lost = false;
  for (const change of [{ conceptId: 'c' }, { planType: 'REVIEW' }, { stageId: '1-2' }, { topicId: 'other' },
    { goal: '다른 목표' }, { scheduledDate: '2026-12-18' }]) {
    assert.equal((await s.save(undefined, { ...input, ...change })).recovered, false);
  }
  assert.equal((await s.save()).plan.planId, s.schedules[0].planId);
  assert.equal(s.schedules.length, 7);
  assert.equal(new Set(s.keys).size, 7);
});

test('잘못된 날짜의 응답·화면 이탈은 저장을 중단하고 확정된 입력 거절은 재시도 확인 대상으로 남기지 않는다', async t => {
  const s = fixture(t);
  s.wrongDate = '2026-12-25';
  await assert.rejects(s.save(), /날짜/);
  s.wrongDate = null;
  s.rejected = true;
  await assert.rejects(s.save(), { status: 422 });
  s.rejected = false;
  s.abort = true;
  await assert.rejects(s.save());
  assert.deepEqual(s.requests, ['GET', 'GET', 'POST', 'GET']);
  s.abort = false;
  s.controller = new AbortController();
  assert.ok((await s.save()).plan);
  assert.notEqual(s.keys[0], s.keys[1]);
});

test('응답과 최신 조회를 모두 잃어도 같은 등록만 복구하고, 의도한 추가는 별도 키로 만든다', async t => {
  const s = fixture(t);
  s.lost = s.stale = true;
  await assert.rejects(s.save());
  const body = { ...input, goal: ' ' + input.goal + ' ' };
  assert.deepEqual(await s.save(undefined, body), { confirm: 'unconfirmed' });
  s.lost = false;
  const result = await s.save('unconfirmed', body);
  assert.equal(result.plan.planId, s.schedules[0].planId);
  assert.equal(s.schedules.length, 1);
  assert.equal(s.keys[0], s.keys[1]);
  s.stale = false;
  assert.deepEqual(await s.save(), { confirm: 'existing' });
  assert.ok((await s.save('existing')).plan);
  assert.notEqual(s.keys[1], s.keys[2]);
  assert.equal(s.schedules.length, 2);
});

test('저장 중 화면이 닫혀도 같은 로그인에서는 키를 복구하며 다른 로그인으로 공유하지 않는다', async t => {
  const s = fixture(t);
  const session = s.session;
  s.abortPost = s.stale = true;
  await assert.rejects(s.save());
  s.abortPost = false;
  s.controller = new AbortController();
  s.session = { accessToken: 'other-session' };
  assert.ok((await s.save()).plan);
  assert.notEqual(s.keys[0], s.keys[1]);
  s.session = session;
  assert.deepEqual(await s.save(), { confirm: 'unconfirmed' });
  assert.equal((await s.save('unconfirmed')).plan.planId, s.schedules[0].planId);
  assert.equal(s.keys[0], s.keys[2]);
});

test('이전 저장이 불명확하면 재시도 중 거절이 있어도 최초 키를 버리지 않는다', async t => {
  const s = fixture(t);
  s.lost = s.stale = true;
  await assert.rejects(s.save());
  s.lost = false;
  s.rejected = true;
  await assert.rejects(s.save('unconfirmed'), { status: 422 });
  s.rejected = false;
  assert.deepEqual(await s.save(), { confirm: 'unconfirmed' });
  assert.ok((await s.save('unconfirmed')).plan);
  assert.equal(new Set(s.keys).size, 1);
  assert.equal(s.schedules.length, 1);
});

test('삭제 등으로 409를 받으면 기존 시도를 멈추고 새 등록을 확인할 때만 키를 교체한다', async t => {
  const s = fixture(t);
  s.lost = true;
  await assert.rejects(s.save());
  s.schedules.length = 0;
  s.lost = false;
  s.conflict = true;
  assert.deepEqual(await s.save('unconfirmed'), { confirm: 'conflict' });
  s.conflict = false;
  assert.deepEqual(await s.save(), { confirm: 'conflict' });
  assert.deepEqual(s.keys, [s.keys[0], s.keys[0]]);
  assert.ok((await s.save('conflict')).plan);
  assert.notEqual(s.keys[0], s.keys[2]);
  assert.equal(s.schedules.length, 1);
});
