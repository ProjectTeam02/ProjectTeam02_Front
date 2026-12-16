/** 전투와 결과 화면에서 같은 지역 배경, 몬스터, 장착 의상을 사용합니다. */
import { Image as ExpoImage } from 'expo-image';
import { StyleSheet, View } from 'react-native';
export { getPlayerAppearance as battleHero } from '../../constants/playerAppearance';

export function battleMonster(boss: boolean) {
  return boss
    ? { name: '지식 골렘', image: require('../../../assets/monsters/knowledge_golem.png') }
    : { name: '선택 슬라임', image: require('../../../assets/monsters/slime.png') };
}

// 배경에만 투명도를 적용해 전투 효과와 결과 텍스트는 선명하게 유지합니다.
export function BattleBackdrop({ source, opacity = 0.58 }: { source?: number; opacity?: number }) {
  if (source === undefined) return null;
  return <View pointerEvents="none" aria-hidden style={StyleSheet.absoluteFill}>
    <ExpoImage source={source} contentFit="cover" style={[StyleSheet.absoluteFill, { opacity }]} />
  </View>;
}
