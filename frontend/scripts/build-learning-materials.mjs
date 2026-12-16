/**
 * 운영 승인 기록과 일치하는 Leren 정리본만 프론트의 오프라인 열람용 JSON으로 만든다.
 * 프론트 루트에서 node scripts/build-learning-materials.mjs [근거산출물폴더] [--check]
 * 원본 폴더는 앱에 넣지 않는다. 배포 전에는 앱 배포용 출처와 이용 조건을 다시 확인한다.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { legacyQuestionIndex } from './legacy-learning-evidence.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const check = process.argv.includes('--check');
const args = process.argv.slice(2).filter(value => value !== '--check');
assert(args.length <= 1 && !args[0]?.startsWith('-'), '근거 산출물 폴더 하나와 --check 옵션만 지원합니다.');
const root = args.length ? resolve(args[0]) : resolve(here, '../../../outputs/leren-grounding-replacement');
const input = join(root, '로컬_검수와_예비문항', '검수본');
const output = resolve(here, '../src/data');
const read = path => readFileSync(path, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
const json = path => JSON.parse(read(path));

// 정리 문서는 대부분 본문 해시를 버전으로 쓴다. 날짜형 버전도 본문이 바뀌면 새 검수가 필요하다.
const datedHashes = new Map([
  ['SUP_R01_LEREN_OPPORTUNITY_COST@2026-12-07.1', 'a0b3a7ee707592f9c011fe87af8cec8d186d46c359a10faa4df7387d4438cad7'],
]);
const publicHosts = new Set([
  'www.federalreserve.gov', 'www.rba.gov.au', 'www.ecfr.gov', 'www.sec.gov', 'www.data.go.kr',
]);

// 검토 전용 자료나 내부 GitHub 주소 대신 공개 기관 자료의 표시 의무와 재서술 내역만 전달한다.
function publicReference({ publisher, title, url, locator, license }) {
  const link = new URL(url);
  assert(link.protocol === 'https:' && publicHosts.has(link.hostname) && !link.username && !link.password && !link.port,
    '기관 링크 확인 필요: ' + title);
  assert([publisher, title, locator, license?.attribution, license?.changes, license?.id].every(value => value?.trim()),
    '출처 표기 누락: ' + title);
  const notice = [license.attribution];
  if (license.id === 'CC BY 4.0' || license.id === 'CC-BY-4.0') {
    notice.push('CC BY 4.0 · https://creativecommons.org/licenses/by/4.0/');
  } else if (license.id === 'KOGL-TYPE-1') {
    notice.push('공공누리 제1유형 · https://www.kogl.or.kr/info/licenseType1.do');
  }
  return { publisher, title, url, locator, attribution: notice.join('\n'), changes: license.changes };
}

// 같은 문서를 여러 카드에서 재사용해도 ID, 버전, 출처가 모두 같아야 한 번만 수록한다.
function collectSources() {
  const { decisions } = json(join(root, '운영_개념검수_2026-12-07.json'));
  const approvals = new Map(decisions.filter(d => d.decision === 'APPROVED').map(d => [d.conceptRef, d.documentVersions]));
  const sources = new Map();
  const cardIndex = new Map();
  const cards = join(input, 'content_results');
  for (const name of readdirSync(cards, { recursive: true }).filter(name => /_cards_v\d+\.json$/.test(name))) {
    const batch = json(join(cards, name));
    const used = new Set();
    for (const card of batch.cards) {
      const approved = approvals.get(card.assessmentConceptRef);
      assert(approved, '미승인 학습 개념: ' + card.assessmentConceptRef);
      const cardKey = card.authoringCardId + '@' + card.authoringVersion;
      assert(!cardIndex.has(cardKey), '카드 중복: ' + cardKey);
      cardIndex.set(cardKey, card);
      for (const id of card.sourceDocumentIds) {
        const source = batch.sources.find(s => s.documentId === id);
        assert(source && source.documentVersion && approved[id] === source.documentVersion, '문서 버전 불일치: ' + id);
        used.add(id);
      }
    }
    for (const source of batch.sources) {
      const id = source.documentId;
      if (!used.has(id)) continue;
      if (sources.has(id)) assert.deepEqual(sources.get(id), source, '카드 간 출처 불일치: ' + id);
      sources.set(id, source);
    }
  }
  return { sources, cardIndex };
}

function material(doc, source) {
  const { document_id: documentId, document_version: documentVersion, title } = doc;
  assert(doc.review_status === 'approved' && source?.documentVersion === documentVersion &&
    source.title === title && title?.trim(), '승인 기록과 다른 자료: ' + documentId);
  assert(/^[A-Z0-9_]+$/.test(documentId) && doc.path === 'rag-documents/' + documentId + '.txt');
  const body = read(join(input, doc.path)).trim();
  const hash = createHash('sha256').update(body).digest('hex');
  const expected = documentVersion.startsWith('sha256:') ? documentVersion.slice(7)
    : datedHashes.get(documentId + '@' + documentVersion);
  assert(body && hash === expected, '본문 해시 불일치: ' + documentId);

  // p1부터 시작하는 문장 번호는 해당 문서 버전에만 유효하다. 소수점이나 숫자 구분 기호는 유지한다.
  const paragraphs = body.split(/(?<=[.?!])\s+|\n+/u)
    .map((text, index) => ({ id: 'p' + (index + 1), text: text.trim() }));
  const references = source.references.filter(ref => ref.purpose === 'EVIDENCE_CANDIDATE').map(publicReference);
  return { documentId, documentVersion, title, paragraphs, references };
}

// 인용 구절이 문장 중간에서 시작할 수 있어, 정확히 한 번 나타나는 인용 구간과 겹친 문장만 고른다.
function citedSentences(doc, quotes) {
  const body = doc.paragraphs.map(p => p.text).join(' ');
  const ranges = [];
  for (const { sourceId, quote } of quotes) {
    if (sourceId !== doc.documentId) continue;
    const text = quote.replace(/\s+/g, ' ').trim();
    const start = body.indexOf(text);
    if (text && start >= 0 && start === body.lastIndexOf(text)) ranges.push([start, start + text.length]);
  }
  let start = 0;
  const ids = [];
  for (const paragraph of doc.paragraphs) {
    const end = start + paragraph.text.length;
    if (ranges.some(([from, to]) => start < to && end > from)) ids.push(paragraph.id);
    start = end + 1;
  }
  return ids;
}

// 작성 코드와 문항 버전을 동시에 확인한다. 일반·보스 문항의 지문·보기·정답은 앱 자료에 복사하지 않는다.
function questionIndex() {
  const rows = new Map();
  const directory = join(input, 'content_results');
  for (const file of readdirSync(directory, { recursive: true }).filter(path => path.endsWith('_questions_with_feedback.json'))) {
    for (const q of json(join(directory, file))) {
      const key = q.authoringQuestionId + '@' + q.authoringVersion;
      assert(!rows.has(key), '중복 작성 코드와 버전: ' + key);
      rows.set(key, { concept: q.assessmentConceptRef, sources: q.sourceDocumentIds });
    }
  }
  return rows;
}

// 일반·보스는 이전 출제 설계의 evidenceCardIds를 쓰지 않는다. 검수본 연결표에 적힌 작성 코드와
// 버전에 한해 해설과 정리 문서를 대조한 문장 번호를 적용한다. 문서가 바뀌면 재검토 전까지 강조하지 않는다.
// passages.json의 문장 번호는 화면 검토용 초안이며 운영 콘텐츠의 승인 상태와 별개다.
function evidence(materials, cardIndex) {
  const docs = new Map(materials.map(d => [d.documentId, d]));
  const versions = Object.fromEntries(materials.map(d => [d.documentId, d.documentVersion]));
  const questions = Object.create(null);
  const passages = json(join(here, 'build-learning-materials.passages.json'));
  const add = (key, card, ids, choose) => {
    assert(!questions[key] && card && ids.length && new Set(ids).size === ids.length, '연결 오류: ' + key);
    questions[key] = ids.map(documentId => {
      const doc = docs.get(documentId);
      assert(doc && card.sourceDocumentIds.includes(documentId), '해당 카드에 없는 문서: ' + key);
      const paragraphIds = choose(doc);
      assert(paragraphIds.every(id => doc.paragraphs.some(p => p.id === id)), '강조 문장 누락: ' + key);
      return { documentId, paragraphIds };
    });
  };
  const originals = questionIndex();
  for (const b of json(join(input, 'question-card-bindings.json'))) {
    const key = b.questionId + '@' + b.questionVersion;
    const card = cardIndex.get(b.cardId + '@' + b.cardVersion);
    const original = originals.get(key);
    assert(original && original.concept === card?.assessmentConceptRef, '원본 문항의 개념 불일치: ' + key);
    assert.deepEqual(new Set(original.sources), new Set(b.sourceDocumentIds), '원본 문항의 문서 불일치: ' + key);
    add(key, card, b.sourceDocumentIds, doc => {
      if (passages.versions[doc.documentId] !== doc.documentVersion) return [];
      const positions = passages.questions[key]?.[doc.documentId] ?? [];
      return positions.map(n => 'p' + n);
    });
    originals.delete(key);
  }
  assert(originals.size === 0, '연결표에서 빠진 일반·보스 문항이 있습니다.');
  // 공용 예비문항의 evidencePage는 카드 쪽수이다. 해당 쪽에 없는 두 번째 자료는 강조 없이 연결한다.
  const reserve = json(join(input, '../소넷_배치/예비문항_Sonnet_로컬검수완료.json'));
  for (const q of reserve.questions) {
    const key = q.authoringQuestionId + '@' + q.authoringVersion;
    assert(q.evidenceCardIds.length === 1 && q.isReviewReserve, '공용 예비문항 확인 필요: ' + key);
    const card = cardIndex.get(q.evidenceCardIds[0] + '@' + q.evidenceCardVersion);
    const section = card?.sections.find(s => s.pageNo === q.evidencePage);
    assert(section && card.assessmentConceptRef === q.assessmentConceptRef, '카드 쪽수 불일치: ' + key);
    add(key, card, q.sourceDocumentIds, doc => {
      assert(q.sourceDocumentVersions[doc.documentId] === doc.documentVersion, '예비문항 버전 불일치: ' + key);
      return citedSentences(doc, section.evidence);
    });
  }
  return { versions, questions };
}

const { sources, cardIndex } = collectSources();
const { documents } = json(join(input, 'rag-manifest-local-test.json'));
const materials = documents.map(doc => material(doc, sources.get(doc.document_id)));
assert(materials.length > 0 && new Set(materials.map(d => d.documentId)).size === sources.size &&
  materials.length === sources.size, '자료 목록 누락 또는 중복');
const bindings = evidence(materials, cardIndex);
// 인용 구간을 원문에서 먼저 대조하고, 이 버전의 출제자용 메모만 앱에서 제외한다.
// 기존 문장 번호는 바꾸지 않아 다른 학습 문장의 강조 위치를 보존한다.
const bond = materials.find(d => d.documentId === 'SUP_R05_SEC_BOND_YTM');
if (bond?.documentVersion === 'sha256:42ec2076fbffe9d7c1801a088253c101523df923f7b62adb7be74dea31e99960') {
  const note = bond.paragraphs.find(p => p.id === 'p5');
  assert(note?.text.startsWith('이 숫자를 새 수익률 계산 문항의 정답으로 재계산하지 않고'));
  bond.paragraphs = bond.paragraphs.filter(p => p !== note);
  for (const row of Object.values(bindings.questions).flat()) {
    if (row.documentId === bond.documentId) row.paragraphIds = row.paragraphIds.filter(id => id !== note.id);
  }
}
// 구판의 문항 코드·버전별 위치만 추가한다. 기본 문제은행과 예비문항 수에는 합산하지 않는다.
const legacy = json(join(here, 'build-learning-materials.legacy.json'));
bindings.legacyQuestions = legacyQuestionIndex(legacy, bindings, materials);
for (const [name, value] of [['learning-materials.json', materials], ['learning-evidence.json', bindings]]) {
  const result = JSON.stringify(value, null, 2) + '\n';
  const path = join(output, name);
  if (check) {
    assert(read(path) === result, '앱 자료와 검수본 불일치: ' + name);
  } else {
    mkdirSync(output, { recursive: true });
    writeFileSync(path, result, 'utf8');
  }
}
console.log(check ? '검수본 일치' : '앱 자료 생성', {
  documents: materials.length,
  paragraphs: materials.flatMap(d => d.paragraphs).length,
  references: materials.flatMap(d => d.references).length,
  questions: Object.keys(bindings.questions).length,
  highlighted: Object.values(bindings.questions).filter(rows => rows.some(row => row.paragraphIds.length)).length,
  legacyQuestions: Object.keys(bindings.legacyQuestions).length,
});
