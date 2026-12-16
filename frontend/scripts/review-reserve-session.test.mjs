/** 유사 문항의 서버 진행률과 이번에 연속으로 푼 결과가 섞이지 않는지 확인한다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { continueReserve, hasNextReserve, reservePosition, reviewTotals } from '../src/screens/learning/reserveSession.ts';
import { reserveOverview, reviewAttempt } from '../src/services/reviewApi.ts';

const id = n => '12345678-1234-4234-8234-' + String(n).padStart(12, '0');
const question = n => ({ questionId: id(n), conceptId: id(90), question: `문제 ${n}`, choices: [] });
function round(n, correct = null) {
  const submitted = correct !== null;
  return reviewAttempt({
    reviewAttemptId: id(n + 10), reviewType: 'RESERVE', status: submitted ? 'COMPLETED' : 'IN_PROGRESS',
    questionCount: 1, submittedCount: Number(submitted), correctCount: Number(correct),
    answers: [{ submissionId: id(n + 20), questionId: id(n), question: question(n), sequenceNo: 1,
      isSubmitted: submitted, choiceId: submitted ? id(91) : null, isCorrect: correct, explanation: null }],
  });
}
function overview(n, active = false) {
  return reserveOverview({
    state: n < 5 ? 'AVAILABLE' : 'EXHAUSTED', preparedCount: 5, completedCount: n, progressPercent: n * 20,
    conceptId: id(90), isComplete: n === 5, reviewAttemptId: active ? id(n + 11) : null,
    nextQuestion: n < 5 ? question(n + 1) : null,
  });
}

test('다섯 문제 중 두 문제를 이전에 푼 경우 3/5부터 이어 가고 세 문제만 합산한다', () => {
  let previous;
  for (let n = 3; n <= 5; n++) {
    const active = round(n);
    const graded = round(n, n !== 4);
    assert.deepEqual(reservePosition(active, overview(n - 1, true)), { order: n, count: 5 });
    assert.deepEqual(reservePosition(graded, overview(n)), { order: n, count: 5 });
    assert.equal(hasNextReserve(graded, overview(n)), n < 5);
    if (n < 5) {
      const next = continueReserve(graded, round(n + 1), previous);
      assert.equal(next.attempt.attemptId, round(n + 1).attemptId);
      previous = next.previous;
    } else {
      assert.deepEqual(reviewTotals(graded, previous), { submitted: 3, correct: 2 });
      assert.deepEqual(reviewTotals(graded), { submitted: 1, correct: 1 });
    }
  }
});

test('제출 전, 상태 조회 실패, 직전 응시와 중복 또는 마지막이면 다음 문항을 열지 않는다', () => {
  const graded = round(1, true);
  assert.equal(hasNextReserve(round(1), overview(0, true)), false);
  assert.equal(hasNextReserve(graded, null), false);
  assert.equal(hasNextReserve(graded, overview(0, true)), false);
  assert.equal(hasNextReserve(graded, overview(0)), false);
  assert.equal(hasNextReserve(graded, overview(1, true)), true);
  assert.equal(hasNextReserve(round(5, false), overview(5)), false);
  assert.equal(continueReserve(graded, round(1)), null);
  assert.equal(continueReserve(graded, { ...round(1), attemptId: id(86) }), null);
  assert.equal(continueReserve(graded, round(2, true)), null);
});

test('원래 문제와 일반 복습의 결과는 유사 문항에 연결하거나 합산하지 않는다', () => {
  for (const reviewType of ['SINGLE', 'AUTO', 'RECOMMENDED', null]) {
    const other = { ...round(1, false), reviewType };
    assert.equal(hasNextReserve(other, overview(1)), false);
    assert.equal(reservePosition(other, overview(1)), null);
    assert.deepEqual(reviewTotals(other, { submitted: 3, correct: 1 }), { submitted: 1, correct: 0 });
    assert.equal(continueReserve(other, round(2)), null);
    assert.equal(continueReserve(round(1, false), { ...round(2), reviewType }), null);
  }
});
