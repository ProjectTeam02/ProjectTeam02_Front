/** 지역별 발판 배치와 서버에서 받은 단계 수·잠금 상태가 함께 작동하는지 검사합니다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/constants/regionStageLayout.ts', import.meta.url), 'utf8');
const result = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }, reportDiagnostics: true });
assert.equal(result.diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0);
const context = { exports: {} };
vm.runInNewContext(result.outputText, context);
const {
  getStageState, canOpenStage, getStageProgress, getStagePages, getStageSlot, stageCardTitle, stagePage, getStageConnector, REGION_STAGE_SLOTS,
  STAGE_MAP_WIDTH, STAGE_MAP_HEIGHT, STAGE_MARKER_HEIGHT, STAGE_MARKER_TOUCH, STAGE_CARD_WIDTH, STAGE_CARD_HEIGHT, STAGE_MARKER_WIDTH,
} = context.exports;

const list = (n, done = 0) => Array.from({ length: n }, (_, index) => ({
  stageId: 'stage-' + (index + 1), stageNo: index + 1, stageType: index === n - 1 ? 'BOSS' : 'NORMAL',
  title: 'stage ' + (index + 1), progressStatus: index < done ? 'PASSED' : 'NOT_STARTED', isUnlocked: index <= done,
}));
const plain = value => JSON.parse(JSON.stringify(value));

test('0/5~5/5 진행 화면은 서버가 허용한 다음 단계와 완료를 표시합니다', () => {
  for (let done = 0; done <= 5; done++) {
    const stages = list(5, done);
    const progress = getStageProgress(stages);
    assert.equal(progress.done, done);
    assert.equal(progress.next?.stageNo, done < 5 ? done + 1 : undefined);
    assert.equal(progress.bossPassed, done === 5);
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

test('9개 지도에서 4단계 카드는 왼쪽이며 최소 화면 폭에서도 발판을 가리지 않습니다', () => {
  assert.equal(Object.keys(REGION_STAGE_SLOTS).length, 9);
  const minimumScale = (350 - 24) / STAGE_MAP_WIDTH;
  const radius = STAGE_MARKER_TOUCH / minimumScale / 2;
  const intersects = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  for (const slots of Object.values(REGION_STAGE_SLOTS)) {
    assert.equal(slots.length, 5);
    const cards = slots.map(([, , x, y]) => ({ x, y, w: STAGE_CARD_WIDTH, h: STAGE_CARD_HEIGHT }));
    slots.forEach((slot, index) => {
      const [x, y] = slot;
      const card = cards[index];
      const marker = { x: x - STAGE_MARKER_TOUCH / 2, y: y - radius, w: radius * 2, h: radius * 2 };
      assert.ok(cards.every(other => !intersects(marker, other)));
      assert.ok(cards.every((other, position) => position === index || !intersects(card, other)));
      assert.ok(card.x >= 0 && card.x + card.w <= STAGE_MAP_WIDTH && card.y >= 0 && card.y + card.h <= STAGE_MAP_HEIGHT);
      assert.ok(x - radius > 0 && x + radius < STAGE_MAP_WIDTH && y - radius > 0 && y + radius < STAGE_MAP_HEIGHT);
      assert.ok(index === 3 ? card.x + card.w < x - STAGE_MARKER_WIDTH / 2 : card.x > x + STAGE_MARKER_WIDTH / 2);
      const { fromX, fromY, toX, toY } = getStageConnector(slot);
      assert.ok(index === 3 ? toX < fromX : toX > fromX);
      assert.ok(fromY > y && fromY < y + STAGE_MARKER_HEIGHT / 2 && toY >= card.y && toY <= card.y + card.h);
    });
  }
  assert.deepEqual(plain(REGION_STAGE_SLOTS[2][3]), [204, 161, 26, 118]);
});

test('시안에서 지정한 제목은 단어를 나누지 않고 새 서버 제목은 그대로 사용합니다', () => {
  assert.equal(stageCardTitle('물가상승률과 인플레이션'), '물가상승률과\n인플레이션');
  assert.equal(stageCardTitle('새로운 서버 학습 제목'), '새로운 서버 학습 제목');
});
