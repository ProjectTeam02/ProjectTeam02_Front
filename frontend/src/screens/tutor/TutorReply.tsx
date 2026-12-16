/** 튜터 대기 중의 모래시계·스켈레톤과 이미 도착한 새 답변의 표시 효과를 담당합니다. */
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import TutorHourglass from './TutorHourglass';

/** 세 줄의 밝은 부분이 왼쪽에서 오른쪽으로 한 번에 지나갑니다. */
export function TutorReplyPlaceholder({ reduceMotion }: { reduceMotion: boolean }) {
  const [delayed, setDelayed] = useState(false);
  const [shine] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const timer = setTimeout(() => setDelayed(true), 2350);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (reduceMotion) return;
    const sweep = Animated.loop(Animated.timing(shine, {
      toValue: 1, duration: 1500, easing: Easing.linear,
      isInteraction: false, useNativeDriver: Platform.OS !== 'web',
    }));
    sweep.start();
    return () => { sweep.stop(); shine.setValue(0); };
  }, [reduceMotion, shine]);

  // 점과 스켈레톤을 한 시계로 움직이고, 오래 걸릴 때만 모래시계로 전환합니다.
  const translateX = shine.interpolate({ inputRange: [0, 1], outputRange: [-72, 235] });
  return <View style={s.wait}>
    {!delayed && <View style={s.dots} aria-hidden>
      {[0, 1, 2].map(i => <Animated.View key={i} style={[s.dot, !reduceMotion && {
        opacity: shine.interpolate({ inputRange: [0, .12 + i * .15, .28 + i * .15, .44 + i * .15, 1], outputRange: [.35, .35, 1, .35, .35] }),
        transform: [{ translateY: shine.interpolate({ inputRange: [0, .12 + i * .15, .28 + i * .15, .44 + i * .15, 1], outputRange: [0, 0, -3, 0, 0] }) }],
      }]} />)}
    </View>}
    <Text accessibilityLiveRegion="polite" style={s.pendingText}>
      {delayed ? '조금 더 걸리고 있어요. 잠시만 기다려 주세요.' : '답변을 준비하고 있어요'}
    </Text>
    <View style={s.row} aria-hidden>
      {delayed && <TutorHourglass reduceMotion={reduceMotion} />}
      <View style={s.lines}>
        {[s.long, s.medium, s.short].map((size, index) =>
          <View key={index} style={[s.line, size]}>
            {!reduceMotion && <Animated.View style={[s.shine, { transform: [{ translateX }] }]}>
              <View style={s.highlight} />
            </Animated.View>}
          </View>)}
      </View>
    </View>
  </View>;
}

/** 실제 응답 본문만 짧게 나눠 보여 주며, 보조 기술에는 처음부터 전문을 제공합니다. */
export function TutorTypedAnswer({ content, onDone }: { content: string; onDone: () => void }) {
  const [visible, setVisible] = useState('');
  useEffect(() => {
    // 긴 답변도 약 1초 안에 읽을 수 있도록 한 번에 표시할 글자 수를 조절합니다.
    const letters = Array.from(content);
    const step = Math.max(2, Math.ceil(letters.length / 36));
    let count = 0;
    const timer = setInterval(() => {
      count += step;
      if (count >= letters.length) {
        clearInterval(timer);
        onDone();
      } else setVisible(letters.slice(0, count).join(''));
    }, 28);
    return () => clearInterval(timer);
  }, [content, onDone]);
  return <Text accessibilityLabel={content} style={s.answer}>{visible}</Text>;
}

/** 서버가 강조한 구절과 실제 연결된 개념만 굵게 표시합니다. HTML은 실행하지 않습니다. */
export function TutorAnswer({ content, concept }: { content: string; concept?: string }) {
  const term = concept?.trim();
  return <Text selectable style={s.answer}>{content.split(/(\*\*[^*\n]+\*\*)/g).map((part, index) => {
    if (index % 2) return <Text key={index} style={s.strong}>{part.slice(2, -2)}</Text>;
    if (!term || !part.includes(term)) return part;
    return part.split(term).map((piece, i) => <Text key={index + '-' + i}>{i > 0 && <Text style={s.strong}>{term}</Text>}{piece}</Text>);
  })}</Text>;
}

const s = StyleSheet.create({
  answer: { ...TYPOGRAPHY.body, color: COLORS.ink },
  strong: { ...TYPOGRAPHY.label, color: COLORS.ink },
  wait: { gap: 6 },
  dots: { flexDirection: 'row', gap: 6, paddingVertical: 5 },
  dot: { height: 7, width: 7, backgroundColor: COLORS.primary, borderRadius: 4 },
  pendingText: { ...TYPOGRAPHY.small, color: COLORS.ink },
  row: { flexDirection: 'row', minHeight: 48, alignItems: 'center', gap: 13 },
  lines: { flex: 1, gap: 7 },
  line: { height: 8, borderRadius: 4, overflow: 'hidden' },
  long: { width: '100%', backgroundColor: '#BBCDF6' },
  medium: { width: '84%', backgroundColor: '#CBDAFA' },
  short: { width: '58%', backgroundColor: '#D3DFFA' },
  shine: { width: 72, height: 8, alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.22)' },
  highlight: { width: 34, height: 8, backgroundColor: 'rgba(255,255,255,0.45)' },
});
