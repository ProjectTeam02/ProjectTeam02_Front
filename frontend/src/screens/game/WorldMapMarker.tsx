/** 현재 지역에만 장착 캐릭터와 위치 핀을 표시합니다. 장식은 지역 터치를 가로채지 않습니다. */
import { useEffect, useState } from 'react';
import { Animated, Platform, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import { MapPin } from 'lucide-react-native';
import LerenCharacter from '../../components/common/LerenCharacter';
import { useReducedMotion } from '../../hooks/useReducedMotion';

export default function WorldMapMarker({ scale, hero }: { scale: number; hero?: ImageSourcePropType }) {
  const reduced = useReducedMotion();
  const [entry] = useState(() => new Animated.Value(1));

  // 화면이 뒤에 가려진 뒤에도 계속 재생되는 모션은 두지 않습니다.
  useEffect(() => {
    if (reduced) { entry.setValue(1); return; }
    entry.setValue(0);
    const animation = Animated.spring(entry, {
      toValue: 1, damping: 10, stiffness: 160, mass: 0.65,
      isInteraction: false, useNativeDriver: Platform.OS !== 'web',
    });
    animation.start();
    return () => animation.stop();
  }, [entry, reduced]);

  const rise = entry.interpolate({ inputRange: [0, 1], outputRange: [-8 * scale, 0] });
  return <View pointerEvents="none" aria-hidden style={StyleSheet.absoluteFill}>
    <Animated.View style={[styles.pin, { top: 2 * scale, right: 4 * scale, transform: [{ translateY: rise }] }]}>
      <MapPin size={26 * scale} fill="#1D53C3" color="#FFFFFF" strokeWidth={1.8} />
    </Animated.View>
    {hero && <View style={[styles.hero, { top: 22 * scale, left: -6 * scale, width: 52 * scale, height: 58 * scale }]}>
      <View style={[styles.halo, { width: 52 * scale, height: 16 * scale }]} />
      <View style={[styles.ring, { bottom: 3 * scale, width: 42 * scale, height: 10 * scale }]} />
      <Animated.View style={{ marginBottom: 5 * scale, transform: [{ translateY: rise }] }}>
        <LerenCharacter source={hero} size={52 * scale} />
      </Animated.View>
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  pin: { position: 'absolute' },
  hero: { position: 'absolute', justifyContent: 'flex-end', alignItems: 'center' },
  halo: { position: 'absolute', bottom: 0, borderRadius: 40, backgroundColor: 'rgba(255,205,33,0.66)' },
  ring: { position: 'absolute', borderRadius: 40, borderWidth: 1.5, borderColor: '#FFFDEE', backgroundColor: '#FFE377' },
});
