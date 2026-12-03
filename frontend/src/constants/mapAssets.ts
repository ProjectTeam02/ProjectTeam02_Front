/** Figma 13번의 지형과 지역별 랜드마크 원본을 정적 자산으로 번들링합니다. */
import type { ImageSourcePropType } from 'react-native';
import type { RegionNumber } from './mapLayout';

export const mapArtwork: ImageSourcePropType = require('../../assets/stages/map/world/terrain.webp');
export const mapLandmarks: Record<RegionNumber, ImageSourcePropType> = {
  1: require('../../assets/stages/map/world/landmark_01.webp'),
  2: require('../../assets/stages/map/world/landmark_02.webp'),
  3: require('../../assets/stages/map/world/landmark_03.webp'),
  4: require('../../assets/stages/map/world/landmark_04.webp'),
  5: require('../../assets/stages/map/world/landmark_05.webp'),
  6: require('../../assets/stages/map/world/landmark_06.webp'),
  7: require('../../assets/stages/map/world/landmark_07.webp'),
  8: require('../../assets/stages/map/world/landmark_08.webp'),
  9: require('../../assets/stages/map/world/landmark_09.webp'),
};
