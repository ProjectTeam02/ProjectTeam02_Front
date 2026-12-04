/** Figma 13-1의 지역별 바닥 좌표에 서버 학습 상태와 화면 구간을 연결합니다. */
import type { Stage } from '../services/learningApi';

export type StageState = 'locked' | 'available' | 'inProgress' | 'passed';
export const STAGE_MAP_WIDTH = 358;
export const STAGE_MAP_HEIGHT = 460;
export const STAGE_TOUCH_HEIGHT = 44;
export const STAGE_PLATFORM_RADIUS = 39;
export const STAGE_BADGE_WIDTH = 54;
export const BOSS_BADGE_WIDTH = 78;
export const BOSS_BADGE_OFFSET = 56;

type StageSlot = readonly [platformX: number, platformY: number];

// Figma 13-2의 358 × 460 배경에서 발판 윗면 중심을 아래에서 위로 기록합니다.
export const REGION_STAGE_SLOTS: Readonly<Partial<Record<number, readonly StageSlot[]>>> = {
  1: [[153, 397], [110, 311], [137, 241], [199, 174], [178, 115]],
  2: [[143, 387], [112, 304], [133, 237], [195, 175], [179, 117]],
  3: [[150, 400], [105, 316], [137, 250], [198, 178], [179, 119]],
  4: [[145, 406], [118, 320], [131, 252], [197, 186], [178, 126]],
  5: [[150, 394], [103, 314], [137, 244], [198, 173], [178, 111]],
  6: [[154, 396], [111, 312], [136, 242], [198, 178], [175, 114]],
  7: [[146, 397], [106, 314], [141, 243], [197, 181], [181, 124]],
  8: [[150, 397], [114, 313], [138, 240], [199, 176], [177, 115]],
  9: [[148, 396], [110, 314], [139, 242], [200, 179], [178, 114]],
};

// 발판 배지와 상단 진행도 표시에 동일한 상태 색상을 적용합니다.
export function stageStatusColor(state: StageState, accent: string) {
  if (state === 'passed') return '#185D42';
  if (state === 'locked') return '#475362';
  return accent;
}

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

export function getStageProgress(stages: readonly Stage[]) {
  const ordered = [...stages].sort((a, b) => a.stageNo - b.stageNo);
  const cleared = ordered.filter(stage => stage.progressStatus === 'PASSED');
  const next = ordered.find(stage => canOpenStage(stage) && stage.progressStatus !== 'PASSED');
  const clearedBoss = cleared.find(stage => stage.stageType === 'BOSS');
  return {
    ordered,
    done: cleared.length,
    next,
    bossPassed: !!clearedBoss,
    // 진행할 발판을 우선하고, 더 열릴 단계가 없으면 보스 또는 마지막 완료 발판에 섭니다.
    player: next ?? clearedBoss ?? cleared[cleared.length - 1],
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

export function stagePage(pages: readonly (readonly Stage[])[], stageId?: string): number {
  const index = pages.findIndex(page => page.some(stage => stage.stageId === stageId));
  return index < 0 ? Math.max(0, pages.length - 1) : index;
}
