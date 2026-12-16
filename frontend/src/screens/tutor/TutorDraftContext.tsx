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
  // 재로그인과 토큰 교체는 이전 요청의 결과가 뒤늦게 도착해도 새 보관함을 건드릴 수 없도록 분리합니다.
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
