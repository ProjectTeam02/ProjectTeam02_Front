/** 근거가 누락되거나 형식이 달라도 채점·답변 본문은 그대로 표시한다. */
export interface LearningSource {
  documentId: string;
  title: string;
  documentVersion?: string;
  paragraphIds?: string[];
  questionKey?: string;
  answer?: string;
  groundedTutor?: boolean;
}

type ResponseFields = Record<string, unknown>;

export function readSources(value: ResponseFields, answer?: string): LearningSource[] {
  if (!Array.isArray(value.sources)) return [];
  const code = value.questionCode;
  const version = value.questionVersion;
  const questionKey = typeof code === 'string' && Number.isSafeInteger(version) ? `${code}@${version}` : undefined;
  const groundedTutor = value.role === 'ASSISTANT' && value.status === 'COMPLETED' && value.groundingStatus === 'GROUNDED';
  const sources: LearningSource[] = [];
  for (const item of value.sources) {
    if (!item || typeof item !== 'object') continue;
    const { documentId, documentVersion, paragraphIds, titleSnapshot, title } = item;
    if (typeof documentId !== 'string' || !documentId.trim()) continue;
    const label = typeof title === 'string' ? title : typeof titleSnapshot === 'string' ? titleSnapshot : '';
    sources.push({
      documentId, title: label.trim() || '출처',
      ...(typeof documentVersion === 'string' && documentVersion && { documentVersion }),
      ...(questionKey && { questionKey }),
      ...(answer && { answer }),
      ...(groundedTutor && { groundedTutor: true }),
      ...(Array.isArray(paragraphIds) && { paragraphIds: paragraphIds.filter((id): id is string => typeof id === 'string') }),
    });
  }
  return sources;
}

// 구버전 채점 응답은 기존 구조를 유지한다.
export function gradedSources(value: ResponseFields): { sources?: LearningSource[] } {
  return Array.isArray(value.sources) ? { sources: readSources(value, typeof value.explanation === 'string' ? value.explanation : undefined) } : {};
}
