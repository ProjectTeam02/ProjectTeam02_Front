/** 기본 질문의 초안·전송 범위와 보류 응답 후의 추천 질문 동작을 확인합니다. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { starterScope, tutorSuggestions } from '../src/screens/tutor/tutorSuggestions.ts';
import { messageDecoder } from '../src/services/backend.ts';

const room = { conversationId: 'test', entryPoint: 'NAV', contextConceptId: null, contextStageId: null };
const money = '화폐의 세 가지 기능인 교환의 매개, 가치의 척도, 가치의 저장은 각각 무슨 뜻인가요? 쉽게 설명해 주세요.';

test('화폐 추천은 버튼을 짧게 표시하고 세 기능이 명시된 질문을 입력란에만 넣는다', () => {
  const screen = readFileSync(new URL('../src/screens/tutor/TutorScreen.tsx', import.meta.url), 'utf8');
  assert.equal(tutorSuggestions(false).find(item => item.label === '화폐의 세 가지 기능은?')?.prompt, money);
  assert.match(screen, /<Chip\b[^>]*onPress=\{\(\) => updateInput\(prompt \?\? label\)\}/);
  assert.match(screen, /starterScope\(room, question\)/);
});

test('기본 질문 두 개는 서버에 개념 코드와 동일한 검색 범위를 요청한다', () => {
  for (const [question, conceptCode] of [[money, 'C1001'], ['기회비용이 뭔가요?', 'C0103']]) {
    assert.deepEqual(starterScope(room, question), {
      context: { entryPoint: 'NAV', conceptCode }, knowledgeScope: { conceptCodes: [conceptCode] },
    });
  }
});

test('질문을 수정했거나 수업·복습에서 진입하면 기존 개념을 덮어쓰지 않는다', () => {
  assert.deepEqual(starterScope(room, money + ' 금리가 오르면요?'), {});
  assert.deepEqual(starterScope(room, '화폐의 세 가지 기능은?'), {});
  for (const other of [{ entryPoint: 'REVIEW' }, { entryPoint: 'CONCEPT' }, { contextConceptId: 'other' }, { contextStageId: 'other' }]) {
    assert.deepEqual(starterScope({ ...room, ...other }, money), {});
  }
  assert.equal(tutorSuggestions(false, '수요')[0].prompt, '수요 쉽게 설명해 줘');
});

test('저장된 대화와 전송 응답 모두 검증된 답변에만 쉽게 설명·다른 예시를 제공한다', () => {
  const answer = messageDecoder({
    messageId: 'test', role: 'ASSISTANT', status: 'COMPLETED', content: '설명',
    groundingStatus: 'GROUNDED', sources: [{ documentId: 'SUP_R01_FED_MONEY' }],
  });
  assert.deepEqual(tutorSuggestions(true, undefined, answer).map(item => item.label), ['더 쉽게 설명해 줘', '다른 예시 보기']);
  assert.deepEqual(tutorSuggestions(true, undefined), []);
  for (const patch of [{ groundingStatus: 'INSUFFICIENT' }, { status: 'PENDING' }, { role: 'USER' }, { sources: [] }]) {
    assert.deepEqual(tutorSuggestions(true, undefined, { ...answer, ...patch }), []);
  }
});
