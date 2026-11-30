/** Metro가 경제 대륙 지도와 상태 배지 이미지를 정적 자산으로 번들링합니다. */
import type { ImageSourcePropType } from 'react-native';

export const mapArtwork: number = require('../../assets/stages/map/map_art_3x.webp');
export const mapBadges: Record<'locked' | 'available' | 'complete', ImageSourcePropType> = {
  locked: require('../../assets/stages/map/status_locked.png'),
  available: require('../../assets/stages/map/status_available.png'),
  complete: require('../../assets/stages/map/status_complete.png'),
};
