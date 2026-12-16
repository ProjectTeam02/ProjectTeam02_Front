/** 실제 튜터 화면에서 추천 칩과 운영에서 검증한 초안 문구의 연결을 확인합니다. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('화폐 추천은 버튼을 짧게 표시하고 세 기능이 명시된 질문을 입력란에만 넣는다', () => {
  const screen = readFileSync(new URL('../src/screens/tutor/TutorScreen.tsx', import.meta.url), 'utf8');
  const prompt = screen.match(/label:\s*'화폐의 세 가지 기능은\?',\s*prompt:\s*'([^']+)'/)?.[1];
  assert.equal(prompt, '화폐의 세 가지 기능인 교환의 매개, 가치의 척도, 가치의 저장은 각각 무슨 뜻인가요? 쉽게 설명해 주세요.');
  assert.match(screen, /<Chip\b[^>]*onPress=\{\(\) => updateInput\(prompt \?\? label\)\}/);
});
