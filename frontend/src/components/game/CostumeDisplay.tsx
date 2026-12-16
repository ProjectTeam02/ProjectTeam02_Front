
/** 상점과 옷장의 발판은 고정하고 캐릭터 이미지에만 등장·누름 효과를 적용합니다. */
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { getCostumeImage, getCostumeStyle } from '../../constants/costumeImages';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import type { Costume } from '../../services/costumeApi';
import LerenCharacter from '../common/LerenCharacter';

function swatch(source?: ImageSourcePropType) {
  return getCostumeStyle(source) ?? { base: COLORS.soft, shade: '#D3DFF9' };
}

const nativeDriver = Platform.OS !== 'web';
const ease = Easing.bezier(0.18, 0.73, 0.2, 1);

/** 스크롤로 터치가 취소된 경우에도 원래 위치로 돌아옵니다. */
function useCostumeLift() {
  const reduced = useReducedMotion();
  const [lift] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) lift.setValue(0);
    return () => lift.stopAnimation();
  }, [lift, reduced]);
  const move = (toValue: number) => {
    if (reduced) return;
    Animated.timing(lift, { toValue, duration: 180, easing: ease, useNativeDriver: nativeDriver, isInteraction: false }).start();
  };
  return { lift, onPressIn: () => move(-5), onPressOut: () => move(0) };
}

/** 큰 미리보기만 한 번 튀어 오릅니다. 목록의 모든 타일에 동시에 효과를 재생하지 않습니다. */
function CostumeEntrance({ source, size, label }: { source: ImageSourcePropType; size: number; label: string }) {
  const reduced = useReducedMotion();
  const [phase] = useState(() => new Animated.Value(reduced ? 1 : 0));
  useEffect(() => {
    if (reduced) { phase.setValue(1); return; }
    phase.setValue(0);
    const part = (toValue: number, duration: number) => Animated.timing(phase, {
      toValue, duration, easing: ease, useNativeDriver: nativeDriver, isInteraction: false,
    });
    const entrance = Animated.sequence([part(0.5, 275), part(0.8, 165), part(1, 110)]);
    entrance.start();
    return () => entrance.stop();
  }, [phase, reduced]);
  const inputRange = [0, 0.5, 0.8, 1];
  return <Animated.View style={!reduced && {
    opacity: phase.interpolate({ inputRange: [0, 0.5], outputRange: [0, 1], extrapolate: 'clamp' }),
    transform: [
      { translateY: phase.interpolate({ inputRange, outputRange: [14, -7, 2, 0] }) },
      { scale: phase.interpolate({ inputRange, outputRange: [0.82, 1.06, 0.99, 1] }) },
    ],
  }}>
    <LerenCharacter source={source} size={size} accessibilityLabel={label} />
  </Animated.View>;
}

export function CostumeArt({ item, fallback, size, height, animate = true, lift }: {
  item?: Costume; fallback?: ImageSourcePropType; size: number; height: number; animate?: boolean; lift?: Animated.Value;
}) {
  const source = (item && getCostumeImage(item.costumeCode, item.name)) ?? fallback;
  const colors = swatch(source);
  const label = item?.name ?? '현재 직업';
  return <View style={[s.art, { height, backgroundColor: colors.base }]}>
    {source ? <>
      <View style={[s.platform,{width:size*0.85,height:size*0.16,top:(height+size*0.58)/2+5,backgroundColor:colors.shade,transform:[{translateX:-6},{scaleY:0.55}]}]}/>
      <Animated.View style={lift && { transform: [{ translateY: lift }] }}>
        {animate ? <CostumeEntrance key={item?.itemId ?? label} source={source} size={size} label={label} />
          : <LerenCharacter source={source} size={size} accessibilityLabel={label} />}
      </Animated.View>
    </> : <Text style={s.caption}>이미지 준비 중</Text>}
  </View>;
}

interface ShowcaseProps {
  item?: Costume; fallback?: ImageSourcePropType; title: string; description?: string; status: string;
  onPress?: () => void;
}

export function CostumeShowcase({ item, fallback, title, description, status, onPress }: ShowcaseProps) {
  const source = (item && getCostumeImage(item.costumeCode, item.name)) ?? fallback;
  const { lift, ...press } = useCostumeLift();
  const content = <>
    <View style={s.copy}><Text style={s.status}>{status}</Text><Text style={s.heroTitle}>{title}</Text>
      {!!description && <Text style={s.caption}>{description}</Text>}</View>
    <View style={s.heroArt}><CostumeArt item={item} fallback={fallback} size={onPress ? 132 : 125} height={160} lift={lift} /></View>
  </>;
  const style = [s.hero, { backgroundColor: swatch(source).base }];
  return onPress ? <Pressable style={style} accessibilityRole="button" onPress={onPress} {...press}>{content}</Pressable> : <View style={style}>{content}</View>;
}

export function CostumeTile({ item, label, onPress, equipped = false, shop = false }: {
  item: Costume; label: string; onPress: () => void; equipped?: boolean; shop?: boolean;
}) {
  const { lift, ...press } = useCostumeLift();
  return <Pressable style={[s.tile, equipped && s.equipped]} accessibilityRole="button" accessibilityLabel={item.name + ' · ' + label}
    accessibilityState={{ disabled: equipped, selected: equipped }} disabled={equipped} onPress={onPress} {...press}>
    <CostumeArt item={item} height={shop ? 125 : 101} size={shop ? 95 : 83} animate={false} lift={lift} />
    <View style={s.tileCopy}><Text style={s.tileTitle}>{item.name}</Text><Text style={s.status}>{label}</Text></View>
  </Pressable>;
}

export const costumeGrid = StyleSheet.create({ row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 } });
const s = StyleSheet.create({
  hero: { minHeight: 171, borderRadius: 16, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  copy: { flex: 1, paddingLeft: 16, paddingVertical: 16, gap: 7 },
  heroTitle: { ...TYPOGRAPHY.title, color: COLORS.ink }, heroArt: { width: '43%' },
  art: { borderRadius: 14, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  platform: { position: 'absolute', borderRadius: 100 }, status: { ...TYPOGRAPHY.label, color: COLORS.primary },
  caption: { ...TYPOGRAPHY.small, color: COLORS.muted },
  tile: { width: '48.3%', borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: COLORS.line, backgroundColor: COLORS.surface },
  equipped: { borderColor: COLORS.primary, backgroundColor: COLORS.soft },
  tileCopy: { padding: 12, gap: 8 }, tileTitle: { ...TYPOGRAPHY.label, fontSize: 16, color: COLORS.ink },
});
