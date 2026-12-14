/** 생성 카드의 요약과 기존 개념 요약이 한 개념 안에서 올바르게 선택되는지 검증합니다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { getLessonSummary } from '../src/screens/learning/lessonSummary.ts';

test('전용 요약을 우선하고, 없으면 생성한 요약 카드만 순서대로 읽는다', () => {
  const cards = [
    { sectionType: 'INTRO', body: '도입 본문' },
    { sectionType: 'SUMMARY', body: '첫 요점' },
    { sectionType: 'SUMMARY', body: '  ' },
    { sectionType: 'SUMMARY', body: '다음 요점' },
  ];
  assert.equal(getLessonSummary({ summary: '별도 요약', cards }), '별도 요약');
  assert.equal(getLessonSummary({ summary: null, cards }), '첫 요점\n\n다음 요점');
  assert.equal(getLessonSummary({ summary: null, cards: cards.slice(0, 1) }), '');
});
