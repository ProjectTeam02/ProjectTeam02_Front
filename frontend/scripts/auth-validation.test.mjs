/** API 요청 없이 가입·로그인·재설정 폼에서 사용하는 입력 규칙을 확인합니다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { isValidEmail, newPasswordError } from '../src/screens/auth/authValidation.ts';

test('세 화면이 같은 이메일 형식을 허용하고 중복 @와 빈 도메인 구간은 거른다', () => {
  for (const email of [' qa+1@sub.example.test ', 'User.Name@example.org', '가나다@예시.한국']) {
    assert.equal(isValidEmail(email), true, email);
  }
  for (const email of ['', 'a@@example.test', 'name@example@b.test', 'a b@example.test', 'a@b', 'a@.test', 'a@b..test']) {
    assert.equal(isValidEmail(email), false, email);
  }
});

test('이메일은 전송할 주소 기준 255자까지 허용한다', () => {
  const address = 'a'.repeat(249) + '@b.com';
  assert.equal(isValidEmail(' ' + address + ' '), true);
  assert.equal(isValidEmail('a' + address), false);
});

test('새 비밀번호는 입력 전 경고 없이 공백만 있거나 최소 길이가 부족할 때 안내한다', () => {
  assert.equal(newPasswordError(''), undefined);
  for (const value of [' '.repeat(8), 'a'.repeat(7), '  ' + 'a'.repeat(7), 'a'.repeat(7) + ' ']) {
    assert.match(newPasswordError(value), /공백.*8~128/);
  }
});

test('새 비밀번호의 최소 길이는 앞뒤 공백 제외, 최대 길이는 원문 기준으로 판정한다', () => {
  for (const value of ['a'.repeat(8), 'a'.repeat(128), '  ' + 'a'.repeat(8), 'abc defg']) {
    assert.equal(newPasswordError(value), undefined);
  }
  assert.match(newPasswordError('a'.repeat(128) + ' '), /128자 이내/);
});
