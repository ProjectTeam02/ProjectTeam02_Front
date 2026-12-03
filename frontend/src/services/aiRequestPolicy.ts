/** 학습자가 직접 보내는 튜터 질문은 기본 기능이며, 별도 생성 도구에는 기존 설정을 적용합니다. */
export const TUTOR_MESSAGES_PATH = '/api/v1/tutor/messages';
const GENERATION_PATHS = new Set([
  '/api/v1/questions/generate',
  '/internal/v1/tutor/answer',
  '/internal/v1/questions/generate',
]);

export class AiGenerationDisabledError extends Error {
  readonly code = 'AI_GENERATION_DISABLED';
  constructor() {
    super('현재 설정에서 이 생성 도구를 사용할 수 없습니다.');
    this.name = 'AiGenerationDisabledError';
  }
}

/** 누락·대소문자·공백·다른 참값 표현을 활성화로 해석하지 않습니다. */
function isAiGenerationEnabled(): boolean {
  return process.env.EXPO_PUBLIC_AI_REQUESTS_ENABLED === 'true';
}

/** 실제 fetch 직전에 호출합니다. 조회·대화방 생성 등 기존 Node API는 그대로 허용합니다. */
export function assertAiRequestAllowed(path: string, method = 'GET'): void {
  const pathname = new URL(path, 'https://policy.invalid').pathname.replace(/\/+$/, '');
  if (method.toUpperCase() === 'POST' && GENERATION_PATHS.has(pathname) && !isAiGenerationEnabled()) {
    throw new AiGenerationDisabledError();
  }
}
