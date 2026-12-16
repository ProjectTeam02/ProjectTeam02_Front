/** 대륙 지도에 표시할 실제 학습 위치와 하단 버튼의 목적지를 같은 응답에서 결정합니다. */
import { MAP_BASE_HEIGHT, MAP_LAYOUT, MAP_TITLES, REGION_NUMBERS, type RegionNumber } from '../../constants/mapLayout.ts';
import { canOpenStage, getStageProgress } from '../../constants/regionStageLayout.ts';
import type { HistoryRecord } from '../../services/backend';
import type { Stage, Topic } from '../../services/learningApi';

type RegionLists = Record<RegionNumber, { data: { topic: Topic; items: Stage[] } | null }>;
type RecentHistory = { items: Pick<HistoryRecord, 'topic' | 'stage'>[]; total: number };

export function getRegionStatus(steps: readonly Stage[]) {
  const { ordered, done, bossPassed } = getStageProgress(steps);
  if (!ordered.length || !ordered.some(stage => stage.stageType === 'BOSS')) return 'unavailable';
  if (bossPassed) return 'complete';
  if (!canOpenStage(ordered[0])) return 'locked';
  if (done || ordered.some(stage => stage.progressStatus === 'IN_PROGRESS')) return 'in_progress';
  return 'available';
}

export function getWorldMapPosition(regions: RegionLists, activeId: string | undefined, history: RecentHistory | null) {
  // 여러 지역이 동시에 열려 있어도 최근 진행 중인 단계가 최우선입니다.
  // 아직 해당 지역을 읽지 못했다면 첫 지역이나 다른 해금 지역으로 잘못 안내하지 않습니다.
  const recent = history?.items[0];
  const number = REGION_NUMBERS.find(n => {
    const list = regions[n].data;
    if (!list || list.topic.topicNo !== n) return false;
    if (activeId) return list.items.some(stage => stage.stageId === activeId);
    if (recent?.topic?.topicId) return list.topic.topicId === recent.topic.topicId;
    if (recent?.stage?.stageId) return list.items.some(stage => stage.stageId === recent.stage?.stageId);
    return history?.total === 0 && n === 1;
  });
  if (!number) return;
  const list = regions[number].data;
  if (!list) return;
  const status = getRegionStatus(list.items);
  if (status === 'locked' || status === 'unavailable') return;

  const resumed = list.items.find(stage => stage.stageId === activeId);
  const stage = resumed ?? getStageProgress(list.items).player;
  if (!stage || !canOpenStage(stage) || stage.topicId !== list.topic.topicId) return;
  // 완료 지역은 보스전을 자동으로 재개하지 않고 지역 발판을 엽니다.
  if (stage.progressStatus === 'PASSED') {
    return { number, label: MAP_TITLES[number] + ' 다시 보기',
      href: { pathname: '/steps' as const, params: { topicId: stage.topicId } } };
  }
  const continuing = !!resumed || stage.progressStatus === 'IN_PROGRESS';
  const boss = stage.stageType === 'BOSS';
  const target = boss ? `${number}지역 보스` : `${number}-${stage.stageNo}`;
  const label = `${target} ${continuing ? '이어가기' : boss ? '도전하기' : '시작하기'}`;
  const pathname = continuing && boss ? '/quiz' as const : '/lesson' as const;
  return { number, label, href: { pathname, params: { stageId: stage.stageId } } };
}

// 맨 위와 아래의 지역도 이름표와 배지가 함께 보이도록 스크롤 범위 안으로 보정합니다.
export function mapScrollOffset(number: RegionNumber, scale: number, height: number) {
  const target = (MAP_LAYOUT[number].y + 63) * scale - height / 2;
  return Math.max(0, Math.min(target, MAP_BASE_HEIGHT * scale - height));
}
