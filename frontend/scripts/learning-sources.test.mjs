/** 서버 응답의 문항·문서 버전과 앱의 정리 자료가 일치할 때만 연결하는지 확인한다. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { detailDecoder, messageDecoder } from '../src/services/backend.ts';
import { readSources } from '../src/services/learningSourceDecoder.ts';
import { submissionDecoder } from '../src/services/learningApi.ts';
import { reviewAttempt } from '../src/services/reviewApi.ts';
import { legacyQuestionIndex } from './legacy-learning-evidence.mjs';

// Metro처럼 JSON을 불러오고, 네트워크가 없는 환경에서 실제 자료 해석 코드를 실행한다.
const path = new URL('../src/services/learningSources.ts', import.meta.url);
const requireData = createRequire(path);
const materials = requireData('../data/learning-materials.json');
const bindings = requireData('../data/learning-evidence.json');
const target = {};
const code = ts.transpileModule(readFileSync(path, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
vm.runInNewContext(code, { exports: target, require: requireData });
const resolve = target.resolveLearningSources;
const marks = doc => Array.from(doc.paragraphs.filter(p => p.highlighted), p => p.id);
const id = '13fa125d-9821-4ab5-abcb-0df6e83109ea';
const source = { documentId: 'SUP_R01_LEREN_OPPORTUNITY_COST', documentVersion: '2026-12-07.1', title: '기회비용' };
const grounded = { questionCode: 'R01-S0101-003', questionVersion: 2, sources: [source] };
const submission = { attemptId: id, quizId: id, choiceId: id, isCorrect: true, explanation: '해설',
  hpBefore: 1, hpAfter: 0, submittedCount: 1, correctCount: 1, status: 'PASSED', rewardGranted: false };

test('채점, 복습, 학습 이력에서 같은 문항을 열면 동일한 근거 문장을 강조한다', () => {
  const graded = submissionDecoder({ ...submission, ...grounded });
  const review = reviewAttempt({ reviewAttemptId: id, status: 'IN_PROGRESS', questionCount: 2,
    submittedCount: 1, correctCount: 1, answers: [
      { ...submission, ...grounded, submissionId: id, questionId: id, sequenceNo: 1, isSubmitted: true },
      { ...grounded, submissionId: id, questionId: id, sequenceNo: 2, choiceId: null, isCorrect: null,
        explanation: null, isSubmitted: false },
    ] });
  const history = detailDecoder({ recordId: id, recordType: 'QUIZ', status: 'PASSED',
    learningDate: null, stage: null, topic: null, submittedCount: 1, correctCount: 1, accuracyPercentage: 100,
    submissions: [{ ...submission, ...grounded, submissionId: id, question: null, selectedAnswer: { choiceText: '답' } }] });
  for (const row of [graded, review.answers[0], history.submissions[0]]) {
    assert.deepEqual(marks(resolve(row.sources)[0]), ['p3', 'p10', 'p11']);
  }
  assert.equal(review.answers[1].sources, undefined);
  assert.equal(submissionDecoder(submission).sources, undefined);
});

test('문서 버전이 다르거나 문항과 무관한 자료는 열지 않고 미등록 문항에는 고정 위치를 쓰지 않는다', () => {
  const other = materials.find(d => d.documentId !== source.documentId);
  for (const invalid of [other, { ...source, documentVersion: 'old' }, { ...source, documentVersion: null },
    { ...source, documentId: 'unknown' }, null, {}]) {
    assert.equal(resolve(readSources({ ...grounded, sources: [invalid] })).length, 0);
  }
  for (const questionVersion of [undefined, '1', 99]) {
    const unknown = readSources({ ...grounded, questionVersion });
    assert.deepEqual(marks(resolve(unknown)[0]), []);
  }
  assert.equal(readSources({ sources: [{ documentId: 'a', titleSnapshot: '이전 제목' }] })[0].title, '이전 제목');
});

test('구판 연결표 생성 시 신판과의 충돌, 다른 문서나 버전, 없는 문장과 중복을 차단한다', () => {
  const key = 'R01-S0101-003@1';
  const row = { documentId: source.documentId, paragraphIds: ['p3'] };
  const make = (rows, k = key, versions = bindings.versions) =>
    legacyQuestionIndex({ questions: { [k]: rows }, versions }, bindings, materials);
  assert.deepEqual(make([row])[key], [row]);
  for (const unknown of ['R01-S0101-003@2', 'R01-S0101-003@3', 'R01-S0101-003@0', 'R99-BOSS-999@1',
    'S0101-SN-C0103-02@1']) assert.throws(() => make([row], unknown), /구판 코드/);
  assert.throws(() => make([row], key, { [source.documentId]: 'old' }), /버전 불일치/);
  assert.throws(() => make([{ ...row, documentId: 'SUP_R01_FED_MONEY' }]), /구판 출처/);
  assert.throws(() => make([row, row]), /구판 출처/);
  assert.throws(() => make([]), /출처 누락/);
  for (const paragraphIds of [['p0'], ['p9', 'p9']]) {
    assert.throws(() => make([{ ...row, paragraphIds }]), /강조 문장/);
  }
});

test('등록된 구판도 서버에서 해당 문서를 보낸 경우에만 지정된 위치를 강조한다', () => {
  const old = { ...grounded, questionVersion: 1 };
  assert.equal(resolve(readSources({ ...old, sources: [] })).length, 0);
  const unrelated = materials.find(d => d.documentId === 'SUP_R01_FED_MONEY');
  const stale = { ...source, documentVersion: 'old' };
  assert.equal(resolve(readSources({ ...old, sources: [unrelated, stale] })).length, 0);
  const result = submissionDecoder({ ...submission, ...old, sources: [{ ...source, paragraphIds: ['p1'] }] });
  assert.deepEqual(marks(resolve(result.sources)[0]), ['p3', 'p10', 'p11']);
});

test('같은 문서라도 해설이 바뀐 보스 문항은 구판과 신판의 근거 위치를 구분한다', () => {
  const questionCode = 'R05-BOSS-008';
  const documentId = 'SUP_R05_LEREN_ANNUAL_COUPON_PRICE_TABLE';
  const primary = { documentId, documentVersion: bindings.versions[documentId] };
  const secondary = materials.find(d => d.documentId === 'SUP_R05_SEC_BOND_YTM');
  // 보조 문서는 직접 인용된 구절이 있더라도 이 문항에서 검토한 강조 없음 설정을 지킨다.
  const answer = secondary.paragraphs[0].text;
  const docs = questionVersion => resolve(readSources({ questionCode, questionVersion, sources: [primary, secondary] }, answer));
  const old = docs(1);
  assert.deepEqual(marks(old[0]), ['p1']);
  assert.deepEqual(marks(old[1]), []);
  assert.deepEqual(marks(docs(2)[0]), ['p1', 'p4']);
});

test('모든 구판은 검토한 문서와 버전에만 연결되고 응답에 없는 보조 문서를 추가하지 않는다', () => {
  const legacy = requireData('../../scripts/build-learning-materials.legacy.json');
  const rowsByKey = bindings.legacyQuestions;
  assert.deepEqual(rowsByKey, legacy.questions);
  // 동일 키를 쓰는 34개는 현행 표에만 남기고, 실제로 판본이 달라진 164개만 구분한다.
  assert.equal(Object.keys(rowsByKey).length, 164);
  for (const [key, rows] of Object.entries(rowsByKey)) {
    assert.ok(!bindings.questions[key], key);
    assert.ok(rows.some(row => row.paragraphIds.length), key);
    const [questionCode, version] = key.split('@');
    for (const { documentId, paragraphIds } of rows) {
      const sources = [{ documentId, documentVersion: legacy.versions[documentId] }];
      const docs = resolve(readSources({ questionCode, questionVersion: Number(version), sources }));
      assert.equal(docs.length, 1, key);
      assert.equal(docs[0].documentId, documentId, key);
      assert.deepEqual(marks(docs[0]).sort(), [...paragraphIds].sort(), key);
    }
  }
});

test('튜터의 같은 문서는 한 번만 열고 실제 인용문만 표시한다', () => {
  const quote = materials.find(d => d.documentId === source.documentId).paragraphs[2].text;
  const message = { messageId: id, role: 'ASSISTANT', status: 'COMPLETED', groundingStatus: 'GROUNDED',
    content: '**' + quote + '**', sources: [source, source] };
  const docs = resolve(messageDecoder(message).sources);
  assert.equal(docs.length, 1);
  assert.deepEqual(marks(docs[0]), ['p3']);
  assert.deepEqual(marks(resolve(messageDecoder({ ...message, content: '기회비용을 생각해 봐요.' }).sources)[0]), []);
});

const definition = '**기회비용**은 선택하지 않은 것 중 실제로 가능했던 최선의 대안에서 얻을 수 있었던 가치입니다.';
function tutorMarks(content, ref = source) {
  return marks(resolve(messageDecoder({
    messageId: id, role: 'ASSISTANT', status: 'COMPLETED', groundingStatus: 'GROUNDED', sources: [ref], content,
  }).sources)[0]);
}

test('튜터가 검수 문장을 존댓말로 설명하면 문단 번호 없이도 같은 정의를 찾는다', () => {
  assert.deepEqual(tutorMarks('함께 살펴봐요. ' + definition + ' 쉽게 말하면 다음과 같아요.'), ['p3']);
  assert.deepEqual(tutorMarks('동시에 두 가지를 할 수 없었다면 두 대안의 가치를 더하지 않습니다.'), ['p4']);
  assert.deepEqual(tutorMarks('이때 기회비용은 7점입니다.'), ['p9']);
});

test('튜터의 숫자·부정·문맥이 다르거나 직접 지정된 문단이 있으면 말끝 변환으로 다른 근거를 붙이지 않는다', () => {
  assert.deepEqual(tutorMarks('이때 기회비용은 3점입니다.'), []);
  assert.deepEqual(tutorMarks(definition.replace('선택하지 않은', '선택한')), []);
  assert.deepEqual(tutorMarks('틀린 예시는 ' + definition), []);
  assert.deepEqual(tutorMarks(definition, { ...source, paragraphIds: ['p4'] }), ['p4']);
  assert.deepEqual(marks(resolve(readSources({ sources: [source] }, definition))[0]), []);
});

test('튜터가 같은 문서를 나눠 인용하면 전송·재조회 순서에 무관하게 해당 버전의 지정 문장만 표시한다', () => {
  const refs = [source, { ...source, paragraphIds: ['p4', 'p999'] }, { ...source, paragraphIds: ['p2', 'p4'] },
    { ...source, documentVersion: 'old', paragraphIds: ['p1'] }];
  for (const sources of [refs, [...refs].reverse()]) {
    const docs = resolve(messageDecoder({ messageId: id, role: 'ASSISTANT', status: 'COMPLETED',
      groundingStatus: 'GROUNDED', content: definition, sources }).sources);
    assert.equal(docs.length, 1);
    assert.deepEqual(marks(docs[0]), ['p2', 'p4']);
  }
  assert.deepEqual(tutorMarks('교재와 다른 표현의 답변입니다.', { ...source, paragraphIds: ['p3'] }), ['p3']);
});

test('모든 문항은 적어도 한 곳에 강조가 있고, 보조 자료를 포함한 각 문장 번호가 실재한다', () => {
  assert.equal(materials.length, 43);
  assert.equal(Object.keys(bindings.questions).length, 336);
  for (const [questionKey, rows] of Object.entries(bindings.questions)) {
    const docs = resolve(rows.map(({ documentId }) => ({
      documentId, documentVersion: bindings.versions[documentId], questionKey,
    })));
    assert.equal(docs.length, rows.length, questionKey);
    assert.ok(docs.some(doc => marks(doc).length), questionKey);
    for (const [i, row] of rows.entries()) {
      assert.equal(docs[i].documentId, row.documentId);
      assert.deepEqual(marks(docs[i]).sort(), [...row.paragraphIds].sort(), questionKey);
    }
  }
});

test('출처 링크는 동봉된 기관 자료만 사용하고 출제자용 메모는 보여주지 않는다', () => {
  const hosts = new Set(['www.federalreserve.gov', 'www.rba.gov.au', 'www.ecfr.gov', 'www.sec.gov', 'www.data.go.kr']);
  for (const doc of materials) {
    assert.ok(!doc.paragraphs.some(p => p.text.includes('문항의 정답으로 재계산')));
    for (const ref of doc.references) {
      const url = new URL(ref.url);
      assert.ok(hosts.has(url.hostname) && url.protocol === 'https:' && !url.username && !url.password && !url.port);
      assert.ok(ref.attribution && ref.publisher && ref.locator && ref.changes);
    }
  }
});
