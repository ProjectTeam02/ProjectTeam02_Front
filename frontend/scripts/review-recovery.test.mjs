/** 채점 응답을 받지 못하고 같은 응시를 다시 읽을 때, 직전 제출의 해설만 복원하는지 확인한다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { recoverReviewAnswer, reviewAttempt } from '../src/services/reviewApi.ts';

const id = n => '12345678-1234-4234-8234-' + String(n).padStart(12, '0');
const pending = { attemptId: id(1), submissionId: id(2), questionId: id(3), choiceId: id(4) };
const slot = { submissionId: id(2), questionId: id(3), sequenceNo: 1, isSubmitted: false,
  choiceId: null, isCorrect: null, explanation: null };
const graded = { ...slot, isSubmitted: true, choiceId: id(4), isCorrect: false, explanation: '첫 번째 답안의 근거',
  questionCode: 'R01-S0101-002', questionVersion: 1,
  sources: [{ documentId: 'SUP_R01_LEREN_OPPORTUNITY_COST', documentVersion: '2026-12-07.1', title: '기회비용' }] };
const next = { ...slot, submissionId: id(5), questionId: id(6), sequenceNo: 2 };
function read(answers, status = 'IN_PROGRESS') {
  return reviewAttempt({ reviewAttemptId: id(1), status, reviewType: 'SINGLE', questionCount: answers.length,
    submittedCount: answers.filter(a => a.isSubmitted).length, correctCount: 0, answers });
}

test('마지막 오답의 채점이 끝나면 완료 상태에서도 같은 답안의 해설과 자료를 복구한다', () => {
  const attempt = read([graded], 'COMPLETED');
  const { feedbackId, retryChoice } = recoverReviewAnswer(attempt, pending);
  const restored = attempt.answers.find(a => a.submissionId === feedbackId);
  assert.equal(restored.explanation, graded.explanation);
  assert.equal(restored.sources[0].questionKey, 'R01-S0101-002@1');
  assert.equal(restored.isCorrect, false);
  assert.equal(retryChoice, null);
  assert.equal(recoverReviewAnswer(attempt, null), null);
});

test('다음 문항이 있어도 직전 제출의 해설을 복원하며 다른 응시·문항·제출 ID는 무시한다', () => {
  const attempt = read([next, graded]);
  assert.deepEqual(recoverReviewAnswer(attempt, pending), { feedbackId: graded.submissionId, retryChoice: null });
  for (const key of ['attemptId', 'questionId', 'submissionId']) {
    assert.equal(recoverReviewAnswer(attempt, { ...pending, [key]: id(7) }), null);
  }
});

test('응시 재조회가 채점보다 빠르면 제출한 보기만 유지하고 채점 전에는 해설을 표시하지 않는다', () => {
  const attempt = read([slot, next]);
  assert.deepEqual(recoverReviewAnswer(attempt, pending), { feedbackId: null, retryChoice: pending.choiceId });
  assert.equal(recoverReviewAnswer(attempt, { ...pending, submissionId: next.submissionId, questionId: next.questionId }), null);
  assert.equal(recoverReviewAnswer(read([{ ...graded, isCorrect: null }]), pending), null);
});
