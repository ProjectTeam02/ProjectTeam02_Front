/** 세계 지도의 현재 위치, 실제 학습 단계 연결, 작은 화면 스크롤을 기기 없이 확인합니다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { MAP_BASE_HEIGHT, MAP_LAYOUT, MAP_TITLES, REGION_NUMBERS } from '../src/constants/mapLayout.ts';
import { getRegionStatus, getWorldMapPosition, mapScrollOffset } from '../src/screens/game/worldMapLocation.ts';

// 모든 지역이 열린 시연 계정처럼 여러 지역에 다음 발판이 남아 있습니다.
function world() {
  return Object.fromEntries(REGION_NUMBERS.map(n => {
    const topic = { topicNo: n, topicId: 'region-' + n };
    const items = [1, 2, 3, 4, 5].map(stageNo => ({
      topicId: topic.topicId, stageId: n + '-' + stageNo, stageNo,
      stageType: stageNo === 5 ? 'BOSS' : 'NORMAL',
      isUnlocked: true, progressStatus: 'NOT_STARTED',
    }));
    return [n, { data: { topic, items } }];
  }));
}
const empty = { total: 0, items: [] };
const recent = n => ({ total: 1, items: [{ topic: { topicId: 'region-' + n } }] });

test('9개 지역 45개 단계에서 최근 이력보다 진행 중인 단계 ID를 먼저 사용한다', () => {
  const regions = world();
  for (const n of REGION_NUMBERS) {
    // 목록이 뒤섞여 있어도 실제 스테이지 ID에 대응하는 지역이 선택됩니다.
    for (const stage of regions[n].data.items.reverse()) {
      const action = getWorldMapPosition(regions, stage.stageId, recent(n === 1 ? 9 : 1));
      assert.equal(action.number, n);
      assert.equal(action.href.pathname, stage.stageType === 'BOSS' ? '/quiz' : '/lesson');
      assert.equal(action.href.params.stageId, stage.stageId);
      assert.match(action.label, /이어가기$/);
    }
  }
});

test('신규 계정은 첫 지역, 복귀 계정은 최근 지역의 열린 다음 발판, 완료 지역은 발판 목록으로 간다', () => {
  const regions = world();
  assert.equal(getWorldMapPosition(regions, undefined, empty).label, '1-1 시작하기');
  for (const n of REGION_NUMBERS) {
    const list = regions[n].data.items;
    for (let index = 0; index < list.length; index++) {
      const action = getWorldMapPosition(regions, undefined, recent(n));
      // 처음 도전하는 보스는 안내 화면을 거칩니다.
      assert.deepEqual(action.href, { pathname: '/lesson', params: { stageId: list[index].stageId } });
      list[index].progressStatus = 'PASSED';
    }
    assert.equal(getRegionStatus(list), 'complete');
    const finished = getWorldMapPosition(regions, undefined, recent(n));
    assert.equal(finished.label, MAP_TITLES[n] + ' 다시 보기');
    assert.deepEqual(finished.href, { pathname: '/steps', params: { topicId: 'region-' + n } });
  }
});

test('잠금, 조회 지연, 없는 단계, 잘못된 지역은 임의의 다른 단계로 바로가기를 만들지 않는다', () => {
  const regions = world();
  regions[2].data.items[0].isUnlocked = false;
  regions[3].data.items[2].isUnlocked = false;
  regions[4].data = null;
  regions[5].data.items[0].topicId = 'region-8';
  regions[6].data.items.pop();
  assert.equal(getRegionStatus(regions[2].data.items), 'locked');
  assert.equal(getRegionStatus(regions[6].data.items), 'unavailable');
  for (const id of ['2-1', '3-3', '4-2', '5-1', '6-1', 'unknown']) {
    assert.equal(getWorldMapPosition(regions, id, recent(1)), undefined);
  }
  assert.equal(getWorldMapPosition(regions, undefined, null), undefined);
  assert.equal(getWorldMapPosition(regions, undefined, recent(2)), undefined);
  assert.equal(getWorldMapPosition(regions, undefined, { total: 1, items: [{ stage: { stageId: '8-3' } }] }).number, 8);
});

test('작은 화면과 큰 화면 모두 내 위치 이동 후 선택한 지역의 그림부터 배지까지 보인다', () => {
  for (const [scale, height] of [[296 / 366, 280], [1, 588], [1, 812], [1.6, 660]]) {
    for (const n of REGION_NUMBERS) {
      const offset = mapScrollOffset(n, scale, height);
      const top = MAP_LAYOUT[n].y * scale;
      assert.ok(offset >= 0 && offset <= Math.max(0, MAP_BASE_HEIGHT * scale - height));
      assert.ok(offset <= top && top + 126 * scale <= offset + height);
    }
  }
});
