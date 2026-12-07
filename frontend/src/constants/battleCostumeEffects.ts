/** 직업의 기본 공격에 덧그리는 코스튬별 잔상과 타격 모양입니다. */
interface CostumeBattleEffect {
  // 타격은 32×32, 날아가는 화살의 잔상은 34×16 좌표계를 사용합니다.
  echo: string;
  marks: string;
  arrowTrail?: string;
}

export const COSTUME_BATTLE_EFFECTS: Partial<Record<string, CostumeBattleEffect>> = {
  // 검사: 겹치는 작은 참격, 불씨, 서리 결정.
  GOLDEN_GUARDIAN: {
    echo: 'M7 7Q22 7 19 17Q16 24 4 27M9 9Q18 10 16 17',
    marks: 'M9 3L11 5L9 7L7 5ZM5 20L6.5 21.5L5 23L3.5 21.5Z',
  },
  EMBER_SENTINEL: {
    echo: 'M4 26Q12 24 15 18M9 27Q16 23 18 18',
    marks: 'M6 19Q7 16 9 15Q8 18 10 19Q11 22 8 23Q5 23 6 19ZM16 9L18 10L17 12L15 11ZM4 14L6 13L6 15L4 16Z',
  },
  FROST_VANGUARD: {
    echo: 'M12 12L5 7M8 9L8 5M8 9L4 9M12 12L6 15M6 15L3 14M6 15L5 18',
    marks: 'M10 23L13 19L14 23L11 26ZM23 6L25 2L27 4L26 7ZM4 5L5 3L7 4L6 6Z',
  },
  // 마법사: 새벽빛 고리, 작은 별자리, 황혼의 마름모 문양.
  BLUE_DAWN_ROBE: {
    echo: 'M5 17C6 8 23 4 28 10M4 20C7 24 20 22 24 19',
    marks: 'M4 16L6 18L4 20L2 18ZM27 9H30V11H27Z',
  },
  STARLIGHT_ROBE: {
    echo: 'M5 9L10 5L15 7M22 22L28 25',
    marks: 'M5 6L5.8 8.2L8 9L5.8 9.8L5 12L4.2 9.8L2 9L4.2 8.2ZM10 3L12 5L10 7L8 5ZM28 22L29 24L31 25L29 26L28 28L27 26L25 25L27 24Z',
  },
  TWILIGHT_ORACLE: {
    echo: 'M6 12L15 3L25 9M26 20L17 29L7 23M5 12V17M27 14V19',
    marks: 'M15 1L17 3L15 5L13 3ZM17 27L19 29L17 31L15 29Z',
  },
  // 궁수: 잎맥, 깃털 자국, 달빛 호를 화살의 궤적과 타격에 한 번씩 그립니다.
  JADE_FOREST_TRACKER: {
    echo: 'M3 22Q10 20 15 14M6 20L5 16M9 18L11 21',
    marks: 'M4 16Q3 12 7 10Q8 14 4 16ZM20 24Q21 20 26 21Q24 25 20 24Z',
    arrowTrail: 'M1 10Q8 4 20 6M5 8Q4 5 3 5M9 6Q9 3 12 3',
  },
  CRIMSON_HAWK: {
    echo: 'M4 22L10 17M7 25L13 20M11 27L16 23',
    marks: 'M20 9L24 5L23 9L19 11ZM25 16L30 13L28 16L24 18Z',
    arrowTrail: 'M1 5L5 8L2 11M8 4L12 8L8 12M14 5L17 8L14 11',
  },
  MOONLIT_RANGER: {
    echo: 'M8 7Q2 13 6 20Q9 25 15 25M10 8Q6 14 9 20',
    marks: 'M24 8L26 10L24 12L22 10ZM12 4H14V6H12Z',
    arrowTrail: 'M1 11Q10 2 23 6M4 13Q12 7 18 8',
  },
};
