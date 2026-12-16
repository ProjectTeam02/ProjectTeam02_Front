/** 같은 문항의 오답·저장 여부와 개념별 선택창의 실제 표시 개수를 함께 검증합니다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { notebookView } from '../src/screens/learning/reviewNotebook.ts';

const items = [
  { title: '오답이면서 저장한 문제', conceptId: 'A', wrongCount: 3, bookmarked: true },
  { title: '저장만 한 문제', conceptId: 'B', wrongCount: 0, bookmarked: true },
  { title: '오답만 있는 문제', conceptId: 'A', wrongCount: 1, bookmarked: false },
  { title: '개념 정보 없음', conceptId: null, wrongCount: 1, bookmarked: false },
];
const concepts = [
  { conceptId: 'A', title: '선택과 기회비용', accuracy: 0.6, attempts: 5 },
  { conceptId: 'B', title: '수요와 공급', accuracy: 0.3, attempts: 10 },
  { conceptId: 'C', title: '이미 복습한 개념', accuracy: 0.2, attempts: 10 },
];

test('개념별 보기는 선택한 탭의 해당 지문 수를 세고 오답 횟수와 북마크가 겹쳐도 한 번만 센다', () => {
  for (const [filter, expected] of [
    ['ALL', [['B', 1], ['A', 2]]],
    ['WRONG', [['A', 2]]],
    ['BOOKMARK', [['B', 1], ['A', 1]]],
  ]) {
    const { groups } = notebookView(items, concepts, filter);
    assert.deepEqual(groups.map(group => [group.id, group.count]), expected);
    for (const group of groups) {
      const scoped = notebookView(items, concepts, filter, group.id).eligible;
      assert.equal(scoped.length, group.count);
      assert.ok(scoped.every(item => item.conceptId === group.id));
    }
  }
});

test('통계가 없거나 개념명이 늦게 와도 실제 지문을 누락하거나 다른 개념에 배정하지 않는다', () => {
  const waiting = notebookView(items, [], 'ALL');
  assert.equal(waiting.ungrouped, items.length);
  assert.deepEqual(waiting.groups, []);
  assert.deepEqual(waiting.eligible, items);
  const loaded = notebookView(items, concepts, 'WRONG');
  assert.equal(loaded.ungrouped, 1);
  assert.deepEqual(loaded.eligible, [items[0], items[2], items[3]]);
});

test('저장한 마지막 문항 해제 뒤에도 다른 개념이 선택 목록에 대신 나타나지 않는다', () => {
  assert.deepEqual(notebookView(items, concepts, 'BOOKMARK', 'B').eligible, [items[1]]);
  const remaining = items.filter(item => item !== items[1]);
  assert.deepEqual(notebookView(remaining, concepts, 'BOOKMARK', 'B').eligible, []);
  assert.deepEqual(notebookView(remaining, concepts, 'BOOKMARK').eligible, [items[0]]);
});
