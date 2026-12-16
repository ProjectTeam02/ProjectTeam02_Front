/** Figma 13-2의 캐릭터 없는 테마 배경과 지역별 진행도 색상, 목록용 아이콘을 제공합니다. */
import type { ImageSourcePropType } from 'react-native';
import { MAP_TITLES } from './mapLayout';
export type StageTheme = {
  title: string;
  description: string;
  accent: string;
  surface: string;
  artwork: number; // 지도와 전투에서 재사용하는 Metro 정적 이미지 ID입니다.
  icon: ImageSourcePropType;
  bossTitle?: string;
};
const themes: Partial<Record<number, StageTheme>> = {
  1: {
    title: MAP_TITLES[1],
    description: '동굴을 탐험하며 경제의 기본 개념을 익혀요.',
    accent: '#553CB0',
    surface: '#F0ECFF',
    artwork: require('../../assets/stages/stage_01_background.webp'),
    icon: require('../../assets/stages/stage_01_icon.webp'),
  },
  2: {
    title: MAP_TITLES[2],
    description: '시장 속 가격 변화를 따라 물가의 원리를 살펴봐요.',
    accent: '#9A411F',
    surface: '#FFF0E4',
    artwork: require('../../assets/stages/stage_02_background.webp'),
    icon: require('../../assets/stages/stage_02_icon.webp'),
  },
  3: {
    title: MAP_TITLES[3],
    description: '정원의 길을 따라 금리와 대출의 원리를 익혀요.',
    accent: '#2D6D3E',
    surface: '#E6F5E8',
    artwork: require('../../assets/stages/stage_03_background.webp'),
    icon: require('../../assets/stages/stage_03_icon.webp'),
  },
  4: {
    title: MAP_TITLES[4],
    description: '시간의 탑에서 돈의 가치가 어떻게 달라지는지 배워요.',
    accent: '#6644A2',
    surface: '#F1EAFF',
    artwork: require('../../assets/stages/stage_04_background.webp'),
    icon: require('../../assets/stages/stage_04_icon.webp'),
  },
  5: {
    title: MAP_TITLES[5],
    description: '성소에 남겨진 약속을 통해 채권의 가치를 알아봐요.',
    accent: '#245A9A',
    surface: '#E9F2FF',
    artwork: require('../../assets/stages/stage_05_background.webp'),
    icon: require('../../assets/stages/stage_05_icon.webp'),
  },
  6: {
    title: MAP_TITLES[6],
    description: '저울로 채권의 지급 시점과 가격 민감도를 살펴봐요.',
    accent: '#246470',
    surface: '#E3F2F4',
    artwork: require('../../assets/stages/stage_06_background.webp'),
    icon: require('../../assets/stages/stage_06_icon.webp'),
  },
  7: {
    title: MAP_TITLES[7],
    description: '금고의 문을 열며 은행과 예금의 역할을 익혀요.',
    accent: '#835316',
    surface: '#FFF3D9',
    artwork: require('../../assets/stages/stage_07_background.webp'),
    icon: require('../../assets/stages/stage_07_icon.webp'),
  },
  8: {
    title: MAP_TITLES[8],
    description: '관문을 오가는 거래로 돈이 전달되는 흐름을 배워요.',
    accent: '#235F8D',
    surface: '#E5F4FF',
    artwork: require('../../assets/stages/stage_08_background.webp'),
    icon: require('../../assets/stages/stage_08_icon.webp'),
  },
  9: {
    title: MAP_TITLES[9],
    description: '수로의 흐름을 따라 은행 신용과 유동성을 알아봐요.',
    accent: '#146B76',
    surface: '#E1F7F8',
    artwork: require('../../assets/stages/stage_09_background.webp'),
    icon: require('../../assets/stages/stage_09_icon.webp'),
  },
};

export function getStageTheme(topicNo: number) {
  return themes[topicNo];
}
