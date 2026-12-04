/** Figma 13번의 스크롤 가능한 지도 좌표입니다. 화면 너비에 맞춰 지형과 지역을 같은 비율로 그립니다. */
export const MAP_BASE_WIDTH = 366;
export const MAP_BASE_HEIGHT = 732;
export const REGION_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
export type RegionNumber = (typeof REGION_NUMBERS)[number];

/** 세 갈래 길의 각 지역 프레임 왼쪽 위 좌표입니다. */
export const MAP_LAYOUT: Record<RegionNumber, { x: number; y: number }> = {
  1: { x: 128, y: 599 },
  2: { x: 128, y: 418 },
  3: { x: 8, y: 427 },
  4: { x: 41, y: 281 },
  5: { x: 8, y: 134 },
  6: { x: 46, y: 1 },
  7: { x: 247, y: 427 },
  8: { x: 220, y: 246 },
  9: { x: 244, y: 63 },
};

/** Figma 라벨 텍스트. API의 topic.title과 다를 수 있으며, 학습 화면은 서버 title을 따른다. */
export const MAP_TITLES: Record<RegionNumber, string> = {
  1: '성장의 동굴',
  2: '활기찬 시장',
  3: '자금의 정원',
  4: '시간의 탑',
  5: '약속의 성소',
  6: '가치의 저울',
  7: '황금의 금고',
  8: '교환의 관문',
  9: '유동성의 수로',
};

/** 섬의 테마명(MAP_TITLES)과 구별되는 실제 학습 주제명. */
export const MAP_SUBJECTS: Record<RegionNumber, string> = {
  1: '경제 기초',
  2: '물가와 인플레이션',
  3: '금리와 대출',
  4: '복리와 시간가치',
  5: '채권과 채권가격',
  6: '듀레이션',
  7: '은행과 예금',
  8: '지급결제',
  9: '신용창출과 유동성',
};

/** 지도상의 연결 구조(시각화용). 실제 해금은 API isUnlocked 응답이 결정한다. */
export const MAP_PREREQUISITES: Record<RegionNumber, readonly RegionNumber[]> = {
  1: [], 2: [1], 3: [1], 4: [3], 5: [4], 6: [5], 7: [1], 8: [7], 9: [8],
};
