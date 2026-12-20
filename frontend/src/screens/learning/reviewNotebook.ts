/** 복습 노트는 고른 탭의 문항으로 개념별 수를 세고, 같은 기준으로 하위 목록을 만듭니다. */
import type { ReviewFilter, ReviewItem } from '../../services/reviewApi.ts';
import type { ConceptStatistic } from '../../services/statisticsApi.ts';
import { isLearningId } from '../../services/learningApi.ts';

/** 응시의 문항과 진입한 상세는 다를 수 있습니다. 추천 복습도 출발한 행과 탭으로 복귀합니다. */
export type NotebookPosition = {
  filter: ReviewFilter;
  page: string;
  conceptId?: string;
  previousFilter?: ReviewFilter;
  previousPage?: string;
  detailId?: string;
  detailTab?: 'original' | 'reserve';
};

// 외부에서 들어온 링크도 허용한 탭과 식별자만 사용합니다. 문제 내용은 다시 받은 내 노트에서 찾습니다.
export function notebookPosition(params: Partial<Record<keyof NotebookPosition, string>>): NotebookPosition {
  const filter = (value?: string): ReviewFilter => value === 'WRONG' || value === 'BOOKMARK' ? value : 'ALL';
  const page = (value?: string) => {
    const number = Number(value);
    return Number.isSafeInteger(number) && number > 0 ? String(number) : '1';
  };
  return {
    filter: filter(params.filter), page: page(params.page),
    ...(isLearningId(params.conceptId) && {
      conceptId: params.conceptId, previousFilter: filter(params.previousFilter), previousPage: page(params.previousPage),
    }),
    ...(isLearningId(params.detailId) && {
      detailId: params.detailId, detailTab: params.detailTab === 'reserve' ? 'reserve' : 'original',
    }),
  };
}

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
