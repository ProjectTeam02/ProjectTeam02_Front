/** 기본 질문의 표시 문구·전송 문구·검수된 개념 코드를 한곳에서 관리합니다. */
import type { TutorConversation, messageDecoder } from '../../services/backend';

type Suggestion = { label: string; prompt?: string };
type Starter = Suggestion & { conceptCode: string };

const starters: readonly Starter[] = [
  { label: '기회비용이 뭔가요?', conceptCode: 'C0103' },
  {
    label: '화폐의 세 가지 기능은?',
    prompt: '화폐의 세 가지 기능인 교환의 매개, 가치의 척도, 가치의 저장은 각각 무슨 뜻인가요? 쉽게 설명해 주세요.',
    conceptCode: 'C1001',
  },
];

/** 칩을 누른 뒤 사용자가 내용을 바꿀 수 있으므로 전송 시점의 문장으로만 범위를 결정합니다. */
export function starterScope(room: TutorConversation, question: string) {
  if (room.entryPoint !== 'NAV' || room.contextConceptId || room.contextStageId) return {};
  const match = starters.find(item => (item.prompt ?? item.label) === question);
  if (!match) return {};
  return {
    context: { entryPoint: 'NAV', conceptCode: match.conceptCode },
    knowledgeScope: { conceptCodes: [match.conceptCode] },
  };
}

/** 근거를 확인한 답변에만 그 설명을 바탕으로 하는 후속 질문을 제시합니다. */
export function tutorSuggestions(
  hasMessages: boolean,
  conceptTitle: string | undefined,
  latest?: ReturnType<typeof messageDecoder>,
): readonly Suggestion[] {
  if (!hasMessages) return conceptTitle
    ? [{ label: '쉽게 설명해 줘', prompt: `${conceptTitle} 쉽게 설명해 줘` }, { label: '예시로 설명해 줘!' }]
    : starters;
  if (latest?.role !== 'ASSISTANT' || latest.status !== 'COMPLETED' || !latest.content.trim()
      || latest.groundingStatus !== 'GROUNDED' || !latest.sources.length) return [];
  return [{ label: '더 쉽게 설명해 줘' }, { label: '다른 예시 보기', prompt: '다른 예시로 설명해 줘' }];
}
