/** 로그인·가입·재설정 화면의 공통 입력 조건입니다. 전송할 값은 각 화면에서 관리합니다. */
const EMAIL = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

// 가입할 때 허용한 이메일을 로그인과 재설정에서도 같은 기준으로 받습니다.
export function isValidEmail(value: string): boolean {
  const email = value.trim();
  return email.length <= 255 && EMAIL.test(email);
}

// 서버는 원문 길이의 상한을 먼저 검사한 뒤 앞뒤 공백을 제외한 길이를 확인합니다.
// 기존 계정으로 로그인할 때는 새 비밀번호 정책을 적용하지 않습니다.
export function newPasswordError(value: string): string | undefined {
  if (value.length > 128) return '공백을 포함해 128자 이내로 입력해 주세요.';
  if (value && value.trim().length < 8) return '앞뒤 공백을 제외하고 8~128자로 입력해 주세요.';
  return undefined;
}
