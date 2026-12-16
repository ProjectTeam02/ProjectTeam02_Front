/** 같은 로그인에서 홈·대륙 지도·단계 목록이 짧은 시간 동안 공유하는 조회 결과입니다. */
type Entry = { decoder: unknown; data: unknown; savedAt: number };
let bySession = new WeakMap<object, Map<string, Entry>>();
const lifetime = 30_000;

// 진행 중 학습과 이력은 매번 서버에서 확인하고, 지역 메타데이터와 단계 목록만 재사용합니다.
const catalog = /^\/api\/v1\/topics(?:\/[^/?]+\/stages)?$/;

export async function readMapData<T>(session: object, path: string, decoder: (raw: unknown) => T,
  signal: AbortSignal, fetchData: () => Promise<T>): Promise<T> {
  if (!catalog.test(path)) return fetchData();
  let cache = bySession.get(session);
  if (!cache) {
    cache = new Map();
    bySession.set(session, cache);
  }
  const hit = cache.get(path);
  if (hit && hit.decoder === decoder && Date.now() - hit.savedAt < lifetime) return hit.data as T;
  cache.delete(path);
  const data = await fetchData();
  if (!signal.aborted) cache.set(path, { data, decoder, savedAt: Date.now() });
  return data;
}

// 요청 시작과 종료 때 모두 교체합니다. 쓰기 요청 도중 돌아온 이전 GET은 폐기된 맵에만 남습니다.
export function invalidateMapData() {
  bySession = new WeakMap();
}

export function changesMapData(path: string, method = 'GET') {
  return method !== 'GET' && /^\/api\/v1\/(?:learning\/progress|quizzes|stages|bosses|boss-attempts|attempts)(?:\/|$)/.test(path);
}
