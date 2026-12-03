/** Figma 13번의 지형과 지역별 랜드마크 원본을 정적 자산으로 번들링합니다. */
import type { ImageSourcePropType } from 'react-native';
import type { RegionNumber } from './mapLayout';

export const mapArtwork: ImageSourcePropType = require('../../assets/stages/map/world/terrain.png');
export const mapLandmarks: Record<RegionNumber, ImageSourcePropType> = {
  1: require('../../assets/stages/map/world/landmark_01.png'),
  2: require('../../assets/stages/map/world/landmark_02.png'),
  3: require('../../assets/stages/map/world/landmark_03.png'),
  4: require('../../assets/stages/map/world/landmark_04.png'),
  5: require('../../assets/stages/map/world/landmark_05.png'),
  6: require('../../assets/stages/map/world/landmark_06.png'),
  7: require('../../assets/stages/map/world/landmark_07.png'),
  8: require('../../assets/stages/map/world/landmark_08.png'),
  9: require('../../assets/stages/map/world/landmark_09.png'),
};
