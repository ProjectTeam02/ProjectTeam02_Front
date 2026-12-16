/** 복습 노트는 고른 탭의 문항으로 개념별 수를 세고, 같은 기준으로 하위 목록을 만듭니다. */
import type { ReviewFilter, ReviewItem } from '../../services/reviewApi.ts';
import type { ConceptStatistic } from '../../services/statisticsApi.ts';

export function notebookView(
  items: ReviewItem[], concepts: ConceptStatistic[], filter: ReviewFilter, conceptId?: string,
) {
  const filtered = items.filter(item =>
    filter === 'ALL' || (filter === 'WRONG' ? item.wrongCount > 0 : item.bookmarked));
  const counts = new Map<string, number>();
  for (const item of filtered) {
    if (item.conceptId) counts.set(item.conceptId, (counts.get(item.conceptId) ?? 0) + 1);
  }
  // 통계에 제목이 없는 개념도 전체 목록에서는 실제 지문으로 열 수 있게 남깁니다.
  const groups = concepts.filter(row => counts.has(row.conceptId))
    .sort((a, b) => a.accuracy - b.accuracy || b.attempts - a.attempts)
    .map(row => ({ id: row.conceptId, title: row.title, count: counts.get(row.conceptId) ?? 0 }));
  return {
    groups,
    eligible: conceptId ? filtered.filter(item => item.conceptId === conceptId) : filtered,
    hasConcepts: counts.size > 0,
    ungrouped: filtered.length - groups.reduce((sum, group) => sum + group.count, 0),
  };
}
