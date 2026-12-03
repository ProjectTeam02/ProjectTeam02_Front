/** Figma 13-1의 지역별 바닥 좌표에 서버 학습 상태와 화면 구간을 연결합니다. */
import type { Stage } from '../services/learningApi';

export type StageState = 'locked' | 'available' | 'inProgress' | 'passed';
export const STAGE_MAP_WIDTH = 366;
export const STAGE_MAP_HEIGHT = 471;
export const STAGE_MARKER_WIDTH = 42;
export const STAGE_MARKER_HEIGHT = 34;
export const STAGE_MARKER_TOUCH = 44;
export const STAGE_CARD_WIDTH = 138;
export const STAGE_CARD_HEIGHT = 64;

type StageSlot = readonly [markerX: number, markerY: number, cardX: number, cardY: number];

// 366 × 471 지도에서 발판 중심과 카드 좌상단입니다. 네 번째 카드는 발판 왼쪽에 둡니다.
export const REGION_STAGE_SLOTS: Readonly<Partial<Record<number, readonly StageSlot[]>>> = {
  1: [[162, 380, 204, 350], [114, 296, 180, 277], [138, 226, 182, 200], [200, 161, 22, 118], [186, 101, 214, 47]],
  2: [[176, 392, 218, 362], [123, 301, 191, 282], [143, 230, 187, 204], [204, 161, 26, 118], [193, 99, 221, 43]],
  3: [[176, 388, 218, 358], [122, 301, 188, 282], [142, 231, 186, 205], [204, 163, 26, 120], [193, 99, 221, 45]],
  4: [[173, 388, 215, 358], [123, 307, 189, 288], [141, 236, 185, 210], [199, 172, 21, 129], [189, 109, 217, 55]],
  5: [[163, 381, 205, 351], [113, 296, 179, 277], [136, 229, 180, 203], [202, 161, 24, 118], [184, 103, 212, 49]],
  6: [[162, 381, 204, 351], [115, 296, 181, 277], [137, 227, 181, 201], [201, 160, 23, 117], [186, 103, 214, 49]],
  7: [[161, 384, 203, 354], [115, 297, 181, 278], [137, 229, 181, 203], [201, 160, 23, 117], [183, 103, 211, 49]],
  8: [[162, 381, 204, 351], [115, 296, 181, 277], [136, 228, 180, 202], [202, 160, 24, 117], [184, 102, 212, 48]],
  9: [[167, 393, 209, 363], [118, 300, 184, 281], [140, 226, 184, 200], [205, 151, 27, 108], [190, 88, 218, 34]],
};

export function getStageState(stage: Pick<Stage, 'progressStatus' | 'isUnlocked'>): StageState {
  if (stage.progressStatus === 'PASSED') return 'passed';
  if (!stage.isUnlocked) return 'locked';
  return stage.progressStatus === 'IN_PROGRESS' ? 'inProgress' : 'available';
}

export function canOpenStage(stage: Pick<Stage, 'isUnlocked'>): boolean {
  return stage.isUnlocked;
}

// 표시 이름을 바꾸더라도 학습 진입과 진행 판정에는 서버가 내려준 ID와 상태를 사용합니다.
export function stageTitle(stage: Pick<Stage, 'stageType' | 'title'>, bossTitle?: string): string {
  return stage.stageType === 'BOSS' ? bossTitle ?? stage.title : stage.title;
}

// 시안에서 단어 단위 줄바꿈을 지정한 제목에만 적용하고 접근성 문구에는 서버 제목을 그대로 사용합니다.
const illustratedTitleWrap: Partial<Record<string, string>> = {
  '합리적 선택과 한계적 사고': '합리적 선택과\n한계적 사고',
  '물가상승률과 인플레이션': '물가상승률과\n인플레이션',
  '채권의 구조와 현금흐름': '채권의 구조와\n현금흐름',
  '유동성 위험과 지급불능': '유동성 위험과\n지급불능',
};

export function stageCardTitle(title: string) {
  return illustratedTitleWrap[title] ?? title;
}

export function getStageProgress(stages: readonly Stage[]) {
  const ordered = [...stages].sort((a, b) => a.stageNo - b.stageNo);
  return {
    ordered,
    done: ordered.filter(stage => stage.progressStatus === 'PASSED').length,
    next: ordered.find(stage => canOpenStage(stage) && stage.progressStatus !== 'PASSED'),
    bossPassed: ordered.some(stage => stage.stageType === 'BOSS' && stage.progressStatus === 'PASSED'),
  };
}

export function getStagePages(stages: readonly Stage[]): Stage[][] {
  const ordered = [...stages].sort((a, b) => a.stageNo - b.stageNo);
  const pages: Stage[][] = [];
  // 다섯 칸을 초과하는 공개 단계도 모두 표시하면서 마지막 페이지의 보스 자리를 유지합니다.
  while (ordered.length > 5) pages.push(ordered.splice(0, 4));
  if (ordered.length) pages.push(ordered);
  return pages;
}

export function getStageSlot(topicNo: number, index: number, page: readonly Stage[]) {
  const topSlot = index === page.length - 1 && page[index]?.stageType === 'BOSS';
  return REGION_STAGE_SLOTS[topicNo]?.[topSlot ? 4 : index];
}

export function getStageConnector([x, y, cardX, cardY]: StageSlot) {
  const cardOnLeft = cardX < x;
  const markerEdge = STAGE_MARKER_WIDTH / 2 - 4;
  const fromX = x + (cardOnLeft ? -markerEdge : markerEdge);
  const fromY = y + STAGE_MARKER_HEIGHT * 0.22;
  const toX = cardOnLeft ? cardX + STAGE_CARD_WIDTH + 2 : cardX - 2;
  const toY = Math.min(cardY + STAGE_CARD_HEIGHT - 12, Math.max(cardY + 12, fromY));
  return { fromX, fromY, toX, toY };
}

export function stagePage(pages: readonly (readonly Stage[])[], stageId?: string): number {
  const index = pages.findIndex(page => page.some(stage => stage.stageId === stageId));
  return index < 0 ? Math.max(0, pages.length - 1) : index;
}
