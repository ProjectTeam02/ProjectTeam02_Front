/** 튜터 응답의 내부 인용 표식을 화면에서 숨기고 같은 문서의 출처를 한 번만 표시합니다. */
export interface TutorReference {
  documentId: string;
  title: string;
}

// 문장 속 일반 링크나 출처 설명은 유지하고, AI 응답의 문서/청크 ID 표식만 제거합니다.
export function withoutTutorCitationIds(content: string): string {
  return content
    .replace(/[ \t]*\[출처[ \t]*[:：][ \t]*[a-z0-9_.-]+\/[a-z0-9_.:-]+:\d+\]/gi, '')
    .replace(/\n(?:[ \t]*\r?\n){2,}/g, '\n\n')
    .trim();
}

export function uniqueTutorReferences(sources: TutorReference[]): TutorReference[] {
  const documents = new Map<string, TutorReference>();
  for (const source of sources) {
    const previous = documents.get(source.documentId);
    if (!previous || (previous.title === '출처' && source.title.trim() && source.title !== '출처')) {
      documents.set(source.documentId, { ...source, title: source.title.trim() || '출처' });
    }
  }
  return Array.from(documents.values());
}
