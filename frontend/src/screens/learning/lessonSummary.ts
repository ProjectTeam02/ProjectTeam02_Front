/** 개념 요약이 따로 없으면 현재 개념의 전체 카드에서 생성한 요약을 페이지 순서대로 읽습니다. */
import type { Concept } from '../../services/learningApi';

export function getLessonSummary(concept: Concept): string {
  return concept.summary?.trim() || concept.cards
    .filter(card => card.sectionType === 'SUMMARY' && card.body.trim())
    .map(card => card.body)
    .join('\n\n');
}
