/** 튜터를 다른 탭에서 다시 열어도 같은 로그인 세션의 초안만 복원합니다. 기기에는 저장하지 않습니다. */
import { createContext, useContext, useState, type ReactNode } from 'react';
import { useAuth } from '../../context/AuthContext';
import { createTutorDrafts } from './tutorMessages';

const TutorDraftContext = createContext<ReturnType<typeof createTutorDrafts> | null>(null);

export function TutorDraftProvider({ children }: { children: ReactNode }) {
  const { session, sessionRevision } = useAuth();
  const token = session?.accessToken;
  const user = session?.user.userId;
  const [scope, setScope] = useState(() => ({ token, user, sessionRevision, drafts: createTutorDrafts() }));
  // 자동 인증 갱신에서는 같은 키를 사용합니다. 재로그인 시에는 이전 요청이 새 보관함에 접근하지 못하게 분리합니다.
  if (scope.token !== token || scope.user !== user || scope.sessionRevision !== sessionRevision) {
    setScope({ token, user, sessionRevision, drafts: createTutorDrafts() });
    return null;
  }
  return <TutorDraftContext.Provider value={scope.drafts}>{children}</TutorDraftContext.Provider>;
}

export function useTutorDrafts() {
  const drafts = useContext(TutorDraftContext);
  if (!drafts) throw new Error('튜터 초안 저장소가 필요합니다.');
  return drafts;
}
