/** 실제 계약·UUID·오류·재시도 키를 검증합니다. 외부 서버와 모델은 호출하지 않습니다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { backendRequest, memberDecoder } from '../src/services/backend.ts';
import { topicsDecoder, stagesDecoder, stageDetailDecoder, conceptDecoder, questionDecoder, attemptDecoder, resultDecoder, submissionDecoder,
  LEARNING_PATHS, fetchTopics, startAttempt, fetchAttempt, fetchResult, submitLearningAnswer, submissionKey,
  quizStartRequest, growthDecoder, rewardHistoryDecoder, resultRewardsDecoder, abandonedAttemptDecoder } from '../src/services/learningApi.ts';
import { REVIEW, bookmarkResult, loadAttemptItems, reserveGeneration, reserveOverview, reviewAttempt, reviewItemKey, reviewPage } from '../src/services/reviewApi.ts';
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const topic = { topicId: uuid(1), topicCode: 'INFLATION', topicNo: 1, title: '인플레이션', description: null };
const stage = { stageId: uuid(2), topicId: uuid(1), stageCode: '1-1', stageNo: 1, stageType: 'NORMAL', title: '물가', description: null, progressStatus: 'NOT_STARTED', isUnlocked: true };
const question = { id: uuid(3), title: '물가란?', conceptId: null, choices: [4,5,6,7].map(n => ({ id: uuid(n), content: `선택 ${n}` })) };
const attempt = { attemptId: uuid(8), stageId: uuid(2), status: 'IN_PROGRESS', attemptNo: 1, maxQuestionCount: 3, submittedCount: 0, correctCount: 0, hp: 2, rewardGranted: false, currentQuestion: question };
const answer = { attemptId: uuid(8), quizId: uuid(3), choiceId: uuid(4), isCorrect: true, explanation: '서버 해설', hpBefore: 2, hpAfter: 1, submittedCount: 1, correctCount: 1, status: 'IN_PROGRESS', rewardGranted: false };
test.beforeEach(() => { process.env.EXPO_PUBLIC_API_URL = 'https://lerenapp.com'; process.env.EXPO_PUBLIC_AI_REQUESTS_ENABLED = 'false'; });

test('주제·단계의 실제 UUID와 서버 잠금을 유지하고 빈 목록도 성공으로 구분한다', () => {
  assert.deepEqual(topicsDecoder({items:[]}).items, []);
  assert.deepEqual(topicsDecoder({items:[topic]}).items[0], topic);
  const parsed = stagesDecoder({topic,items:[{...stage,isUnlocked:false,stageType:'BOSS'}]});
  assert.equal(parsed.items[0].isUnlocked,false); assert.equal(parsed.items[0].stageType,'BOSS');
  assert.throws(() => stagesDecoder({topic,items:[{...stage,isUnlocked:'true'}]}));
  assert.throws(() => LEARNING_PATHS.stage('1-1'));
  assert.throws(() => LEARNING_PATHS.start('../users'));
});
test('Stage의 공개 개념과 개념 카드의 서버 정렬을 사용한다', () => {
  assert.equal(stageDetailDecoder({...stage,maxQuestionCount:3,initialMonsterHp:2,concepts:[]}).concepts.length,0);
  const cards = [2,1].map(n => ({sectionId:uuid(n+10),pageNo:n,sortOrder:1,title:null,body:'본문',sectionType:'DEFINITION'}));
  const result=conceptDecoder({conceptId:uuid(10),topicId:uuid(1),title:'개념',shortDefinition:null,summary:null,cards});
  assert.deepEqual(result.cards.map(c=>c.pageNo),[1,2]);
});
test('제출 전 문제에 정답·해설을 보관하지 않고 잘못된 선택지와 응시를 거절한다', () => {
  const parsed = questionDecoder({ ...question, answer: 0, explanation: '제출 후 공개', choiceFeedbacks: [],
    choices: question.choices.map(choice => ({ ...choice, isCorrect: true, feedbackText: '제출 후 공개' })) });
  assert.deepEqual(parsed, question);
  assert.throws(()=>questionDecoder({...question,choices:question.choices.slice(0,2)}));
  assert.throws(()=>attemptDecoder({...attempt,currentQuestion:null}));
  assert.throws(()=>resultDecoder(attempt));
  assert.equal(resultDecoder({...attempt,status:'PASSED',currentQuestion:null,submittedCount:2,correctCount:2,hp:0,rewardGranted:true}).rewardGranted,true);
});
test('일반 단계의 보기별 해설을 ID와 함께 보존하고 보스·이전 문항의 공통 해설도 읽는다', () => {
  const choiceFeedbacks = [
    { choiceId: uuid(6), isCorrect: false, feedbackText: null },
    { choiceId: uuid(7), isCorrect: false, feedbackText: '다른 보기를 고른 경우의 설명' },
    { choiceId: uuid(5), isCorrect: false, feedbackText: '선택한 보기가 틀린 이유' },
    { choiceId: uuid(4), isCorrect: true, feedbackText: null },
  ];
  const wrong = { ...answer, isCorrect: false, choiceId: uuid(5), correctCount: 0, hpAfter: 2, choiceFeedbacks };
  assert.deepEqual(submissionDecoder(wrong), wrong);
  const correct = { ...answer, choiceFeedbacks };
  assert.deepEqual(submissionDecoder(correct), correct);
  const missingTexts = { ...wrong, choiceFeedbacks: choiceFeedbacks.map(entry => ({ ...entry, feedbackText: null })) };
  assert.deepEqual(submissionDecoder(missingTexts), missingTexts);
  assert.deepEqual(submissionDecoder(answer), answer);
  assert.throws(() => submissionDecoder({ ...wrong, choiceFeedbacks: [choiceFeedbacks[0], ...choiceFeedbacks.slice(0, 3)] }));
  assert.throws(() => submissionDecoder({ ...wrong, choiceId: uuid(4) }));
});
test('목록 조회·응시 시작·복원·결과 조회는 정확한 EC2 경로를 쓰고 시작 본문을 만들지 않는다', async t => {
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    calls.push({url,options});
    const data=url.endsWith('/topics')?{items:[topic]}:url.endsWith('/result')?{...attempt,status:'FAILED',currentQuestion:null,submittedCount:3,correctCount:1,hp:1}:attempt;
    return Response.json({success:true,data});
  });
  await fetchTopics('test'); await startAttempt('test',stage.stageId); await fetchAttempt('test',attempt.attemptId); await fetchResult('test',attempt.attemptId);
  assert.deepEqual(calls.map(c=>c.url),[
    'https://lerenapp.com/api/v1/topics',`https://lerenapp.com/api/v1/quizzes/stages/${stage.stageId}/attempts`,
    `https://lerenapp.com/api/v1/quizzes/attempts/${attempt.attemptId}`,`https://lerenapp.com/api/v1/quizzes/attempts/${attempt.attemptId}/result`]);
  assert.equal(calls[1].options.method,'POST'); assert.equal(calls[1].options.body,undefined);
});
test('일반 단계 첫 시작·실패 뒤 재도전·통과 뒤 재학습을 서로 다른 API로 요청한다', () => {
  assert.deepEqual(quizStartRequest(stage, false), { path: `/api/v1/quizzes/stages/${stage.stageId}/attempts` });
  assert.deepEqual(quizStartRequest({ ...stage, progressStatus: 'IN_PROGRESS' }, true),
    { path: `/api/v1/stages/${stage.stageId}/attempts`, body: { mode: 'RETRY' } });
  const passed = { ...stage, progressStatus: 'PASSED' };
  const relearnRequest = { path: `/api/v1/stages/${stage.stageId}/relearn` };
  assert.deepEqual(quizStartRequest(passed, false), relearnRequest);
  assert.deepEqual(quizStartRequest(passed, true), relearnRequest);
  assert.deepEqual(quizStartRequest({ ...passed, stageType: 'BOSS' }, false),
    { path: `/api/v1/bosses/${stage.stageId}/attempts`, body: { mode: 'RETRY' } });
  const boss = { ...stage, stageType: 'BOSS' };
  assert.equal(quizStartRequest(boss, false).body.mode, 'START');
  assert.equal(quizStartRequest({ ...boss, progressStatus: 'IN_PROGRESS' }, false).body.mode, 'RETRY');
});
test('응시 포기는 서버 전용 경로로 본문 없이 전송되고 포기 응시는 클리어 결과가 될 수 없다', async t => {
  const abandoned = { attemptId: attempt.attemptId, status: 'ABANDONED', endReason: 'ABANDONED', endedAt: '2026-12-01T00:00:00Z' };
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true, data: abandoned }));
  assert.deepEqual(await backendRequest('test', LEARNING_PATHS.abandon(attempt.attemptId), abandonedAttemptDecoder, { method: 'POST' }), abandoned);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, `https://lerenapp.com/api/v1/attempts/${attempt.attemptId}/abandon`);
  assert.equal(options.method, 'POST');
  assert.equal(options.body, undefined);
  assert.throws(() => abandonedAttemptDecoder({ ...abandoned, status: 'IN_PROGRESS' }));
  const ended = { ...attempt, status: 'ABANDONED', currentQuestion: null };
  assert.equal(attemptDecoder(ended).status, 'ABANDONED');
  assert.throws(() => resultDecoder(ended));
});
// 오답 원문과 최신 미리보기의 버전이 달라질 수 있는 복습 목록 응답을 모의합니다.
const preview = { questionId: question.id, question: question.title, conceptId: null,
  choices: question.choices.map(choice => ({ choiceId: choice.id, content: choice.content })) };
const reviewRow = { question: preview, conceptCode: 'C01', sourceStageId: stage.stageId,
  firstReason: 'WRONG', isBookmarked: true, wrongCount: 2 };
const notebook = row => ({ page: 1, size: 10, total: 1, items: [row] });

test('복습 문항 미리보기는 노트의 본문과 보기, 오답 횟수와 북마크 상태를 보존한다', () => {
  const [item] = reviewPage(notebook(reviewRow)).items;
  assert.equal(reviewItemKey(item), question.id);
  assert.equal(item.title, question.title);
  assert.deepEqual(item.choices, question.choices);
  assert.equal(item.bookmarked, true);
  assert.equal(item.wrongCount, 2);
  assert.equal(REVIEW.bookmark(item.questionId), `/api/v1/questions/${question.id}/bookmark`);
  assert.deepEqual(bookmarkResult({ bookmarked: false }), { bookmarked: false });
});
test('같은 복습 행에서 북마크로 최신 문항이 바뀌어도 복귀 키는 유지하고 실제 오답 버전으로 응시한다', async t => {
  const originalQuestionId = uuid(40);
  const row = { ...reviewRow, reviewItemId: uuid(41), originalQuestionId };
  const [item] = reviewPage(notebook(row)).items;
  const [updated] = reviewPage(notebook({ ...row, question: { ...preview, questionId: originalQuestionId } })).items;
  assert.notEqual(item.questionId, updated.questionId);
  assert.equal(reviewItemKey(item), row.reviewItemId);
  assert.equal(reviewItemKey(updated), reviewItemKey(item));
  assert.equal(reviewItemKey(reviewPage(notebook({ ...reviewRow, originalQuestionId })).items[0]), originalQuestionId);
  assert.throws(() => reviewPage(notebook({ ...row, reviewItemId: 'invalid' })));

  const data = { reviewAttemptId: uuid(42), reviewType: 'SINGLE', status: 'IN_PROGRESS',
    questionCount: 1, submittedCount: 0, correctCount: 0, answers: [] };
  const sent = t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true, data }, { status: 201 }));
  const result = await backendRequest('test', REVIEW.originalStart(item.originalQuestionId), reviewAttempt, { method: 'POST' });
  assert.equal(result.reviewType, 'SINGLE');
  assert.equal(reviewAttempt({ ...data, reviewType: null }).reviewType, null);
  const [url, options] = sent.mock.calls[0].arguments;
  assert.equal(new URL(url).pathname, `/api/v1/reviews/items/${originalQuestionId}/attempts`);
  assert.equal(options.method, 'POST');
  assert.equal(options.body, undefined);
});
test('다른 버전의 원문에는 최신 문항의 북마크만 공유하고 본문과 보기는 대체하지 않는다', async t => {
  const originalId = uuid(40);
  const data = notebook({ ...reviewRow, reviewItemId: uuid(41), originalQuestionId: originalId });
  t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true, data }));
  const { items, bookmarks } = await loadAttemptItems('test', [originalId, question.id], new AbortController().signal);
  assert.equal(bookmarks[originalId], true);
  assert.equal(bookmarks[question.id], true);
  assert.equal(items[originalId], undefined);
  assert.deepEqual(items[question.id].choices, question.choices);
});
test('예비 문항 미보유·철회·소진을 구별하고 서버의 진행 중 응시와 다음 문항을 복원한다', () => {
  const base = { conceptId: uuid(43), preparedCount: 0, completedCount: 0, progressPercent: 0, isComplete: false,
    state: 'EMPTY', reviewAttemptId: null, nextQuestion: null };
  assert.equal(reserveOverview(base).state, 'EMPTY');
  assert.equal(reserveOverview({ ...base, state: 'UNAVAILABLE' }).state, 'UNAVAILABLE');
  const done = reserveOverview({ ...base, preparedCount: 2, completedCount: 2, progressPercent: 100, isComplete: true, state: 'EXHAUSTED' });
  assert.deepEqual([done.state, done.completed, done.prepared, done.progress, done.isComplete], ['EXHAUSTED', 2, 2, 100, true]);
  const resumed = reserveOverview({ ...base, state: 'AVAILABLE', preparedCount: 3, completedCount: 1, progressPercent: 33,
    reviewAttemptId: uuid(44), nextQuestion: { ...preview, conceptId: base.conceptId } });
  assert.equal(resumed.attemptId, uuid(44));
  assert.equal(resumed.conceptId, base.conceptId);
  assert.equal(resumed.progress, 33);
  assert.equal(resumed.nextQuestion.questionId, question.id);
  for (const invalid of [{ preparedCount: -1 }, { completedCount: 1 }, { progressPercent: 101 }, { progressPercent: 0.5 },
    { state: 'UNKNOWN' }, { isComplete: 'false' }, { conceptId: 'invalid' }]) {
    assert.throws(() => reserveOverview({ ...base, ...invalid }));
  }
});
test('추가 문제는 원문별 경로와 중복 방지 키로 요청하고 생성·검수·승인·실패 상태를 확인한다', async t => {
  process.env.EXPO_PUBLIC_AI_REQUESTS_ENABLED = 'true';
  const originalId = uuid(40);
  const job = { requestId: uuid(45), conceptId: uuid(43), status: 'ACCEPTED', questionCount: 0, failureCode: null };
  const sent = t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true, data: { job } }, { status: 202 }));
  const result = await backendRequest('test', REVIEW.reserveGeneration(originalId), reserveGeneration,
    { method: 'POST', idempotencyKey: uuid(46) });
  assert.equal(result.status, 'ACCEPTED');
  assert.equal(result.conceptId, job.conceptId);
  assert.equal(result.count, 0);
  const [url, options] = sent.mock.calls[0].arguments;
  const reservePath = `/api/v1/reviews/items/${originalId}/reserve`;
  assert.equal(REVIEW.reserve(originalId), reservePath);
  assert.equal(REVIEW.reserveStart(originalId), `${reservePath}/attempts`);
  assert.equal(new URL(url).pathname, `${reservePath}/generation`);
  assert.equal(options.headers['Idempotency-Key'], uuid(46));
  assert.equal(options.body, undefined);
  assert.equal(reserveGeneration({ job: null }), null);
  for (const status of ['GENERATING', 'PENDING_REVIEW', 'READY', 'FAILED']) {
    assert.equal(reserveGeneration({ job: { ...job, status } }).status, status);
  }
  for (const invalid of [{ status: 'UNKNOWN' }, { questionCount: -1 }, { questionCount: 1.5 }, { conceptId: null }]) {
    assert.throws(() => reserveGeneration({ job: { ...job, ...invalid } }));
  }
});
test('추천과 예정 임무는 정식 시작 경로를 사용하고 재개·교체 시 서버가 돌려준 응시를 연다', async t => {
  const missionId = uuid(30);
  assert.equal(REVIEW.start(), '/api/v1/reviews/attempts');
  assert.equal(REVIEW.start(missionId), `/api/v1/reviews/missions/${missionId}/attempts`);
  assert.throws(() => REVIEW.start('../all'));
  const slot = { submissionId: uuid(21), questionId: question.id, sequenceNo: 1, choiceId: null, isCorrect: null, explanation: null,
    question: { questionId: question.id, question: question.title, conceptId: null,
      choices: question.choices.map(choice => ({ choiceId: choice.id, content: choice.content })) } };
  const server = { status: 'IN_PROGRESS', questionCount: 1, submittedCount: 0, correctCount: 0, answers: [slot] };
  const expected = [[201, uuid(22)], [200, uuid(22)], [201, uuid(23)]];
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const [status, reviewAttemptId] = expected[calls.length];
    calls.push(new URL(url).pathname);
    assert.equal(options.method, 'POST');
    assert.equal(options.body, undefined);
    return Response.json({ success: true, data: { ...server, reviewAttemptId } }, { status });
  });
  for (const [, expectedId] of expected) {
    const result = await backendRequest('test', REVIEW.start(missionId), reviewAttempt, { method: 'POST' });
    assert.equal(result.attemptId, expectedId);
    assert.deepEqual(result.answers[0].question.choices, question.choices);
  }
  assert.deepEqual(calls, Array(3).fill(REVIEW.start(missionId)));
});
test('성장과 보상 원장에서 초기 계정의 값·빈 목록과 실제 보상 지급 시각을 보존한다', () => {
  const initial = { totalLevel: 1, totalExp: 0, economyLevel: 1, economyExp: 0, lastLevelUpAt: null };
  assert.deepEqual(growthDecoder(initial), initial);
  assert.throws(() => growthDecoder({ ...initial, lastLevelUpAt: '' }));
  assert.deepEqual(rewardHistoryDecoder({ items: [] }), []);
  const entry = { type: 'COIN', refId: stage.stageId, amount: 10, id: uuid(20), createdAt: '2026-12-01T00:00:00Z' };
  const [result] = resultRewardsDecoder({ items: [entry] });
  assert.deepEqual(result, { type: 'COIN', stageId: stage.stageId, coins: 10 });
  assert.deepEqual(rewardHistoryDecoder({ items: [entry] }), [{ ...result, id: entry.id, createdAt: entry.createdAt }]);
  assert.throws(() => rewardHistoryDecoder({ items: [{ ...entry, createdAt: 'invalid' }] }));
});
test('응답 유실 후 재시도는 같은 응시·문항·선택지와 Idempotency-Key를 보내고 AI 잠금과 독립적이다', async t => {
  const sent=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    sent.push({url,body:JSON.parse(options.body),key:options.headers['Idempotency-Key']});
    if(sent.length===1) throw new TypeError('응답 유실');
    return Response.json({success:true,data:answer});
  });
  await assert.rejects(submitLearningAnswer('test',attempt.attemptId,question.id,uuid(4)));
  const result=await submitLearningAnswer('test',attempt.attemptId,question.id,uuid(4));
  assert.deepEqual(sent[0],sent[1]); assert.equal(sent[0].key,submissionKey(attempt.attemptId,question.id));
  assert.equal(result.explanation,'서버 해설'); assert.equal(result.hpAfter,1);
});
test('빈 주제·권한 거부·문항 구성 오류를 구분하며 서버 안내를 유지한다', async t => {
  const mock=t.mock.method(globalThis,'fetch',async()=>Response.json({success:true,data:{items:[]}}));
  assert.deepEqual((await fetchTopics('test')).items,[]);
  mock.mock.mockImplementation(async()=>Response.json({success:false,code:'FORBIDDEN',message:'이전 Stage를 먼저 통과해야 합니다.'},{status:403}));
  await assert.rejects(startAttempt('test',stage.stageId),/이전 Stage/);
  mock.mock.mockImplementation(async()=>Response.json({success:false,code:'SERVICE_UNAVAILABLE',message:'일반 Stage에 공개된 문항 3개가 필요합니다.'},{status:503}));
  await assert.rejects(startAttempt('test',stage.stageId),/공개된 문항 3개/);
});
test('헤더가 깨진 키와 미인증 요청은 서버로 보내지 않는다', async t => {
  const mock=t.mock.method(globalThis,'fetch',()=>{throw new Error('전송 금지');});
  await assert.rejects(backendRequest('test',LEARNING_PATHS.submit(uuid(3)),()=>null,{method:'POST',idempotencyKey:'bad\r\nkey'}));
  await assert.rejects(fetchTopics(''));
  assert.equal(mock.mock.callCount(),0);
});
test('이메일이 없는 정상 소셜 회원도 성장·코인 조회를 실패시키지 않는다', () => {
  const profile=memberDecoder({userId:uuid(50),nickname:'사용자',email:null,level:1,totalExp:0,economyLevel:1,economyExp:0,coinBalance:0,completedStageCount:0,characterClass:null,equippedCostumes:[]});
  assert.equal(profile.email,null); assert.equal(profile.coinBalance,0);
});
