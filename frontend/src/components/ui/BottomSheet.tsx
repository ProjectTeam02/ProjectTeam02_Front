/** 선택지와 확인 창은 원래 높이로, 미리보기를 받은 읽기 창은 두 단계 높이로 엽니다. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated, Easing, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView,
  StyleSheet, Text, useWindowDimensions, View,
} from 'react-native';
import { Maximize2, Minimize2, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, LAYOUT, TYPOGRAPHY } from '../../constants/theme';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useScreenBack } from '../../hooks/useScreenBack';
import LerenButton from '../common/LerenButton';

interface SheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  busy?: boolean;
  /** 미리보기가 있으면 확대했을 때 children으로 전체 내용을 보여 줍니다. */
  preview?: ReactNode;
  children: ReactNode;
}

export default function BottomSheet({ visible, ...props }: SheetProps) {
  return visible ? <OpenSheet {...props} /> : null;
}

function OpenSheet({ title, busy = false, onClose, children, preview }: Omit<SheetProps, 'visible'>) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [open] = useState(() => new Animated.Value(reduced ? 1 : 0));
  const [measuredHeight, setMeasuredHeight] = useState(0);
  const expandable = preview != null;
  const [expanded, setExpanded] = useState(false);
  const [expansion] = useState(() => new Animated.Value(0));
  const panelHeight = expandable ? Math.round(height * (height < 680 ? 0.75 : 0.65)) : measuredHeight;
  // 읽기 창은 높이까지 바뀌므로 JS로 보간하고, 기존 선택 창은 네이티브 이동을 유지합니다.
  const useNativeDriver = Platform.OS !== 'web' && !expandable;
  const close = () => { if (!busy) onClose(); };
  useScreenBack(true, close, true);

  const resize = (full: boolean) => {
    if (!expandable || busy) return;
    setExpanded(full);
    const toValue = full ? 1 : 0;
    if (reduced) expansion.setValue(toValue);
    else Animated.timing(expansion, {
      toValue, duration: 210, easing: Easing.out(Easing.cubic), useNativeDriver: false,
    }).start();
  };

  // 손잡이에서 시작한 동작만 시트를 움직입니다. 본문 스크롤과 시간 선택기는 그대로 동작합니다.
  const [drag] = useState(() => new Animated.Value(0));
  const start = useRef({ y: 0, time: 0 });
  const dismiss = useRef(onClose);
  useLayoutEffect(() => {
    dismiss.current = onClose;
    // 저장을 시작하면 진행 중인 닫기 애니메이션과 콜백도 취소합니다.
    if (busy) drag.setValue(0);
  }, [onClose, busy, drag]);
  useLayoutEffect(() => () => {
    drag.stopAnimation();
    expansion.stopAnimation();
  }, [drag, expansion]);
  const settle = (closing: boolean) => {
    if (reduced || busy) {
      drag.setValue(0);
      if (closing) close();
      return;
    }
    Animated.timing(drag, {
      toValue: closing ? panelHeight : 0, duration: closing ? 140 : 175,
      easing: Easing.out(Easing.cubic), useNativeDriver,
    }).start(({ finished }) => {
      if (finished && closing) dismiss.current();
    });
  };

  useEffect(() => {
    if (reduced) { open.setValue(1); return; }
    if (!panelHeight) return;
    const animation = Animated.timing(open, {
      toValue: 1, duration: 245, easing: Easing.bezier(0.18, 0.73, 0.2, 1),
      useNativeDriver,
    });
    animation.start();
    return () => animation.stop();
  }, [open, panelHeight, reduced, useNativeDriver]);

  // 전체 화면에서도 기기 상단과 홈 영역을 침범하지 않고, 회전 시에는 새 높이를 적용합니다.
  const size = expandable ? {
    height: expansion.interpolate({ inputRange: [0, 1], outputRange: [panelHeight, height] }),
    paddingTop: expansion.interpolate({ inputRange: [0, 1], outputRange: [0, insets.top] }),
    ...(expanded && { borderTopLeftRadius: 0, borderTopRightRadius: 0 }),
  } : { maxHeight: Math.min(height * 0.91, height - insets.top - 8) };

  return <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={close}>
    <KeyboardAvoidingView style={s.layer} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* 배경 탭은 닫기 버튼과 별개로 처리해 키보드 초점이 먼저 닫기 버튼에 가게 합니다. */}
      <Animated.View style={[StyleSheet.absoluteFill, s.scrim, { opacity: open }]}
        accessible={false} onStartShouldSetResponder={() => !busy} onResponderRelease={close} />
      {/* 제목과 닫기 버튼은 고정하고 긴 목록만 안에서 스크롤합니다. */}
      <Animated.View accessibilityViewIsModal accessibilityLabel={title}
        onLayout={expandable ? undefined : event => setMeasuredHeight(event.nativeEvent.layout.height)}
        style={[s.sheet, width >= LAYOUT.wideViewport && s.wide, size, {
          paddingBottom: Math.max(insets.bottom, 18), opacity: open,
          transform: [{ translateY: Animated.add(drag, open.interpolate({ inputRange: [0, 1], outputRange: [panelHeight, 0] })) }],
        }]}>
        <View accessible={false} pointerEvents={busy ? 'none' : 'auto'} style={s.handleArea}
          onStartShouldSetResponder={() => !busy}
          onResponderGrant={({ nativeEvent }) => {
            drag.stopAnimation();
            expansion.stopAnimation();
            start.current = { y: nativeEvent.pageY, time: Date.now() };
          }}
          onResponderMove={({ nativeEvent }) => {
            if (busy) return;
            const dy = nativeEvent.pageY - start.current.y;
            if (expandable) {
              const fraction = (expanded ? 1 : 0) - dy / Math.max(1, height - panelHeight);
              expansion.setValue(Math.max(0, Math.min(1, fraction)));
            }
            if (!expanded) drag.setValue(Math.max(0, dy));
          }}
          onResponderRelease={({ nativeEvent }) => {
            const dy = nativeEvent.pageY - start.current.y;
            const speed = dy / Math.max(1, Date.now() - start.current.time);
            const threshold = Math.min(92, Math.max(48, panelHeight / 4));
            const down = dy >= threshold || (dy >= 24 && speed > 0.8);
            const up = dy <= -threshold || (dy <= -24 && speed < -0.8);
            // 전체 화면을 한 번 내리면 미리보기, 미리보기에서 다시 내리면 닫습니다.
            resize(expanded ? !down : up);
            settle(!expanded && down);
          }}
          onResponderTerminate={() => { resize(expanded); settle(false); }}>
          <View style={[s.handle, busy && { opacity: 0.35 }]} />
        </View>
        <View style={[s.header, expandable && s.readHeader]}>
          <Text accessibilityRole="header" style={s.title}>{title}</Text>
          {expandable && <Pressable accessibilityRole="button" accessibilityLabel={expanded ? '미리보기로 접기' : '자료 확대'}
            accessibilityState={{ expanded }} disabled={busy} onPress={() => resize(!expanded)} style={s.close}>
            {expanded ? <Minimize2 color={COLORS.ink} size={19} /> : <Maximize2 color={COLORS.ink} size={19} />}
          </Pressable>}
          <Pressable accessibilityRole="button" accessibilityLabel="닫기" disabled={busy}
            accessibilityState={{ disabled: busy }} onPress={close} style={s.close}>
            <X color={busy ? COLORS.muted : COLORS.ink} size={22} />
          </Pressable>
        </View>
        <ScrollView key={expanded ? 'full' : 'initial'} style={expandable ? s.reader : s.scroll}
          contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          {expandable && !expanded ? preview : children}
        </ScrollView>
        {expandable && !expanded && <View style={s.expandAction}>
          <LerenButton title="전체 화면으로 보기" onPress={() => resize(true)}
            leadingIcon={<Maximize2 size={18} color={COLORS.surface} />} />
        </View>}
      </Animated.View>
    </KeyboardAvoidingView>
  </Modal>;
}

const s = StyleSheet.create({
  layer: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  scrim: { backgroundColor: 'rgba(16,32,66,0.35)' },
  sheet: { width: '100%', borderTopLeftRadius: 22, borderTopRightRadius: 22, backgroundColor: COLORS.surface, overflow: 'hidden' },
  wide: { maxWidth: LAYOUT.contentMaxWidth },
  handleArea: { alignSelf: 'center', width: '52%', height: 26, alignItems: 'center', justifyContent: 'center',
    ...(Platform.OS === 'web' && { touchAction: 'none', cursor: 'pointer' as const }) },
  handle: { width: 46, height: 5, borderRadius: 3, backgroundColor: '#AEB9CC' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 22, paddingRight: 14, paddingBottom: 4 },
  readHeader: { borderColor: COLORS.line, borderBottomWidth: 1, marginBottom: 12, gap: 2 },
  expandAction: { paddingHorizontal: 22, paddingTop: 12 },
  reader: { flex: 1 },
  title: { ...TYPOGRAPHY.heading, flex: 1, color: COLORS.ink },
  close: { alignItems: 'center', justifyContent: 'center', width: 44, height: 44 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { paddingHorizontal: 22, paddingTop: 6, paddingBottom: 5, gap: 12 },
});
