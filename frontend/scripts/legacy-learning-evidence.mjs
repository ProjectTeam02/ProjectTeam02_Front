/** 일반·보스 문항의 구판별 근거표를 검사한다. 등록되지 않은 판본에 신판 문장 번호를 복사하지 않는다. */
import assert from 'node:assert/strict';

const authoredKey = /^(R\d{2}-(?:S\d{4}|BOSS)-\d{3})@([1-9]\d*)$/;

export function legacyQuestionIndex(legacy, current, materials) {
  const published = new Map();
  for (const [key, rows] of Object.entries(current.questions)) {
    const match = authoredKey.exec(key);
    if (match) published.set(match[1], { version: Number(match[2]), rows });
  }
  const docs = new Map(materials.map(d => [d.documentId, d]));
  const result = Object.create(null);
  for (const [key, rows] of Object.entries(legacy.questions)) {
    const match = authoredKey.exec(key);
    const latest = match && published.get(match[1]);
    assert(latest && Number(match[2]) < latest.version && !Object.hasOwn(current.questions, key),
      '일반·보스 구판 코드 또는 버전 오류: ' + key);
    assert(Array.isArray(rows) && rows.length > 0, '구판 출처 누락: ' + key);
    const seen = new Set();
    result[key] = rows.map(({ documentId, paragraphIds }) => {
      // 기존 검수본이 허용한 문서만 연결하고, 출제자용 메모를 뺀 앱의 최종 문장 목록과 대조한다.
      const doc = docs.get(documentId);
      assert(doc && latest.rows.some(row => row.documentId === documentId) && !seen.has(documentId),
        '구판 출처가 해당 문항의 검수 목록에 없거나 중복됨: ' + key);
      seen.add(documentId);
      assert(legacy.versions[documentId] === doc.documentVersion && current.versions[documentId] === doc.documentVersion,
        '구판 문서 버전 불일치: ' + key);
      assert(Array.isArray(paragraphIds) && new Set(paragraphIds).size === paragraphIds.length &&
        paragraphIds.every(id => doc.paragraphs.some(p => p.id === id)), '구판 강조 문장 오류: ' + key);
      return { documentId, paragraphIds };
    });
  }
  return result;
}
