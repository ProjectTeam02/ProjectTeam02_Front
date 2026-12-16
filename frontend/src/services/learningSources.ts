/** 앱에 동봉한 검수본만 읽는다. 자료를 펼쳐도 서버나 AI를 호출하지 않는다. */
import documents from '../data/learning-materials.json';
import bindings from '../data/learning-evidence.json';
import type { LearningSource } from './learningSourceDecoder';

export type { LearningSource } from './learningSourceDecoder';

type Material = {
  documentId: string;
  documentVersion: string;
  title: string;
  paragraphs: { id: string; text: string }[];
  references: { publisher: string; title: string; url: string; locator?: string; attribution?: string; changes?: string }[];
};
const catalog = new Map<string, Material>(documents.map(doc => [doc.documentId, doc]));
const versions: Record<string, string> = bindings.versions;
// 구판도 문항 코드와 버전을 함께 조회한다. 다른 판본이나 같은 개념의 문서를 대신 사용하지 않는다.
const questions: Record<string, { documentId: string; paragraphIds: string[] }[]> = {
  ...bindings.legacyQuestions, ...bindings.questions,
};

// 튜터가 검수 문장을 존댓말로 읽어 준 경우만 허용합니다. 숫자·부정 표현을 포함한 본문은 그대로 비교합니다.
function politeSentence(sentence: string) {
  return sentence.replace(/(아니다|이다|한다|하다|않는다|있다|없다|다)\.$/, ending => {
    switch (ending) {
      case '아니다.': return '아닙니다.';
      case '한다.': case '하다.': return '합니다.';
      case '않는다.': return '않습니다.';
      case '있다.': return '있습니다.';
      case '없다.': return '없습니다.';
      default: return '입니다.';
    }
  });
}

// 버전이 다르면 최신 자료로 임의 교체하지 않는다. 같은 문서의 여러 인용은 한 번만 표시한다.
export function resolveLearningSources(sources: readonly LearningSource[] = []) {
  const selected = new Map<Material, Set<string>>();
  // 한 자료가 여러 번 인용되면 뒤쪽의 명시적 위치도 먼저 확인한다.
  // 문서만 인용한 첫 항목이 어미 비교로 다른 문장까지 강조하는 일을 막는다.
  const tutorPositions = new Map<Material, Set<string>>();
  for (const source of sources) {
    if (!source.groundedTutor || !source.paragraphIds?.length) continue;
    const doc = catalog.get(source.documentId);
    if (!doc || doc.documentVersion !== source.documentVersion) continue;
    const positions = tutorPositions.get(doc) ?? new Set<string>();
    for (const p of doc.paragraphs) if (source.paragraphIds.includes(p.id)) positions.add(p.id);
    if (positions.size) tutorPositions.set(doc, positions);
  }
  for (const source of sources) {
    const doc = catalog.get(source.documentId);
    if (!doc || source.documentVersion !== doc.documentVersion) continue;
    // 동봉된 문항은 연결표의 자료와 버전까지 대조한다. 개인용 추가 문항에는 고정 문장 번호가 없다.
    const bindingsForQuestion = source.questionKey ? questions[source.questionKey] : undefined;
    const mapped = bindingsForQuestion?.find(entry => entry.documentId === doc.documentId);
    if (bindingsForQuestion && (!mapped || versions[doc.documentId] !== doc.documentVersion)) continue;
    const ids = selected.get(doc) ?? new Set<string>();
    selected.set(doc, ids);
    // 문항별로 지정한 위치를 우선하며, 강조가 없는 보조 문서는 그대로 둔다.
    const positions = source.groundedTutor ? tutorPositions.get(doc) : source.paragraphIds;
    for (const id of mapped?.paragraphIds ?? positions ?? []) ids.add(id);
    // 개인 문항은 직접 인용만, 튜터의 존댓말 변환은 완전한 문장이 일치할 때만 표시합니다.
    if (!mapped && source.answer && !ids.size) {
      const answer = source.answer.replace(/\*\*/g, '');
      const text = answer.replace(/\s+/g, ' ');
      const sentences = source.groundedTutor
        ? new Set(answer.replace(/([.!?])\s+/g, '$1\n').split(/\n+/).map(s => s.trim().replace(/\s+/g, ' ')))
        : undefined;
      for (const paragraph of doc.paragraphs) {
        const sentence = paragraph.text.replace(/\s+/g, ' ');
        if (sentence.length >= 12 && (text.includes(sentence) || sentences?.has(politeSentence(sentence)))) ids.add(paragraph.id);
      }
    }
  }
  return Array.from(selected, ([doc, ids]) => ({
    ...doc, paragraphs: doc.paragraphs.map(p => ({ ...p, highlighted: ids.has(p.id) })),
  }));
}
