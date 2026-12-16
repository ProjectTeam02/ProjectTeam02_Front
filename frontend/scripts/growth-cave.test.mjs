/** 지역별 발판 배치와 서버에서 받은 단계 수·잠금 상태가 함께 작동하는지 검사합니다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/constants/regionStageLayout.ts', import.meta.url), 'utf8');
const result = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }, reportDiagnostics: true });
assert.equal(result.diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0);
const context = { exports: {} };
vm.runInNewContext(result.outputText, context);
const {
  getStageState, canOpenStage, getStageProgress, getStagePages, getStageSlot, stagePage, REGION_STAGE_SLOTS,
  STAGE_MAP_WIDTH, STAGE_MAP_HEIGHT, STAGE_PLATFORM_RADIUS, STAGE_TOUCH_HEIGHT, STAGE_BADGE_WIDTH, BOSS_BADGE_WIDTH, BOSS_BADGE_OFFSET,
} = context.exports;

const list = (n, done = 0) => Array.from({ length: n }, (_, index) => ({
  stageId: 'stage-' + (index + 1), stageNo: index + 1, stageType: index === n - 1 ? 'BOSS' : 'NORMAL',
  title: 'stage ' + (index + 1), progressStatus: index < done ? 'PASSED' : 'NOT_STARTED', isUnlocked: index <= done,
}));
const plain = value => JSON.parse(JSON.stringify(value));

test('지역 지도 배경과 작은 화면의 목록 아이콘을 모두 번들에 포함합니다', () => {
  const themeFile = new URL('../src/constants/stageImages.ts', import.meta.url);
  const source = readFileSync(themeFile, 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
  const map = { exports: {} };
  const mapSource = readFileSync(new URL('../src/constants/mapLayout.ts', import.meta.url), 'utf8');
  vm.runInNewContext(ts.transpileModule(mapSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, map);
  const themeModule = { exports: {}, require: (asset) => asset === './mapLayout' ? map.exports : new URL(asset, themeFile) };
  vm.runInNewContext(outputText, themeModule);

  // 넓은 화면의 지도와 좁은 화면의 목록이 각각 참조하는 정적 파일을 확인합니다.
  for (let topicNo = 1; topicNo <= 9; topicNo++) {
    const { artwork, icon, title } = themeModule.exports.getStageTheme(topicNo);
    assert.equal(title, map.exports.MAP_TITLES[topicNo]);
    for (const asset of [artwork, icon]) {
      const file = statSync(asset);
      assert.ok(file.isFile() && file.size > 0, asset.pathname);
    }
  }
});

test('0/5~5/5 진행 화면은 서버가 허용한 다음 단계와 완료를 표시합니다', () => {
  for (let done = 0; done <= 5; done++) {
    const stages = list(5, done);
    const progress = getStageProgress(stages);
    assert.equal(progress.done, done);
    assert.equal(progress.next?.stageNo, done < 5 ? done + 1 : undefined);
    assert.equal(progress.bossPassed, done === 5);
    assert.equal(progress.player?.stageNo, Math.min(done + 1, 5));
    assert.deepEqual(plain(stages.map(getStageState)), stages.map((_, index) =>
      index < done ? 'passed' : index === done ? 'available' : 'locked'));
  }
});

test('진행 중인 단계는 잠금이 해제된 경우에만 이어서 열 수 있습니다', () => {
  const stage = { progressStatus: 'IN_PROGRESS', isUnlocked: true };
  assert.equal(getStageState(stage), 'inProgress');
  assert.equal(getStageState({ ...stage, isUnlocked: false }), 'locked');
  assert.equal(canOpenStage({ progressStatus: 'PASSED', isUnlocked: false }), false);
  assert.equal(canOpenStage({ progressStatus: 'PASSED', isUnlocked: true }), true);
});

test('보스 통과는 모든 일반 단계 통과를 요구하지 않습니다', () => {
  const stages = list(5);
  stages[4] = { ...stages[4], progressStatus: 'PASSED', isUnlocked: true };
  const progress = getStageProgress(stages);
  assert.equal(progress.bossPassed, true);
  assert.equal(progress.done, 1);
  assert.equal(progress.next?.stageNo, 1);
});

test('단계 수가 다르거나 목록이 역순이어도 모든 서버 ID가 유지됩니다', () => {
  for (let count = 1; count <= 30; count++) {
    const stages = list(count);
    const pages = getStagePages([...stages].reverse());
    assert.deepEqual(plain(pages.flat().map(stage => stage.stageId)), stages.map(stage => stage.stageId));
    assert.ok(pages.every(page => page.length <= 5));
    const final = pages.at(-1);
    assert.equal(getStageSlot(9, final.length - 1, final), REGION_STAGE_SLOTS[9][4]);
    assert.equal(stagePage(pages, stages.at(-1).stageId), pages.length - 1);
  }
  assert.equal(getStagePages([]).length, 0);
  assert.equal(stagePage([]), 0);
  assert.equal(getStageSlot(10, 0, list(5)), undefined);
});

test('9개 테마에서 발판과 오른쪽 배지가 지도 안에 있고 최소 화면 폭에서도 터치 영역이 겹치지 않습니다', () => {
  assert.equal(Object.keys(REGION_STAGE_SLOTS).length, 9);
  const minimumScale = (350 - 32) / STAGE_MAP_WIDTH;
  const touchHalfHeight = STAGE_TOUCH_HEIGHT / minimumScale / 2;
  for (const slots of Object.values(REGION_STAGE_SLOTS)) {
    assert.equal(slots.length, 5);
    slots.forEach(([x, y], index) => {
      const isBoss = index === 4;
      const badgeRight = x + (isBoss ? BOSS_BADGE_OFFSET + BOSS_BADGE_WIDTH : STAGE_PLATFORM_RADIUS + STAGE_BADGE_WIDTH);
      assert.ok(x - STAGE_PLATFORM_RADIUS >= 0 && badgeRight <= STAGE_MAP_WIDTH);
      assert.ok(y - touchHalfHeight >= 0 && y + touchHalfHeight <= STAGE_MAP_HEIGHT);
      if (index > 0) assert.ok(slots[index - 1][1] - y > touchHalfHeight * 2);
    });
  }
});

test('열린 다음 발판이 없으면 캐릭터는 마지막 완료 발판에 표시됩니다', () => {
  const stages = list(5, 2);
  stages[2].isUnlocked = false;
  assert.equal(getStageProgress(stages).player?.stageNo, 2);
  assert.equal(getStageProgress(list(5).map(stage => ({ ...stage, isUnlocked: false }))).player, undefined);
});
