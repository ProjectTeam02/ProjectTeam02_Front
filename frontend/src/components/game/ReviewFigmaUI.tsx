/** Figma 22번 복습 화면에서 사용하는 전용 UI. 기존 공통 스타일/다른 탭에는 영향을 주지 않습니다. */
import type { ReactNode } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Bookmark, ChevronRight, Sparkles } from 'lucide-react-native';
import Pressable from '../common/MotionPressable';
import SegmentedTabs from '../ui/SegmentedTabs';
import LerenCharacter from '../common/LerenCharacter';
import { Image } from 'expo-image';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { getPlayerAppearance } from '../../constants/playerAppearance';
import { useBackendProfile } from '../../context/BackendProfileContext';
import type { ReviewFilter } from '../../services/reviewApi';

const book = require('../../../assets/figma06/book.png');
const correctIcon = require('../../../assets/figma06/review-correct.svg');

// 전투와 같은 장착 모습을 표시합니다. 회원 조회 전에는 임의의 직업을 보여 주지 않습니다.
function ReviewPlayer({ size, withBook = false }: { size: number; withBook?: boolean }) {
  const { hero, name } = getPlayerAppearance(useBackendProfile().data);
  if (!hero) return <Image source={book} style={{ width: size * 0.7, height: size * 0.7 }} contentFit="contain" />;
  return <>
    <LerenCharacter source={hero} size={size} accessibilityLabel={name} />
    {withBook && <Image source={book} style={styles.book} contentFit="contain" />}
  </>;
}

/** 비어 있는 목록과 완료 화면은 같은 장착 캐릭터에 책과 반짝임을 조합합니다. */
export function ReviewGreeting({ title, description, complete }: {
  title: string; description?: string; complete?: boolean;
}) {
  const compact = useWindowDimensions().height < 680;
  return <View style={[styles.greeting, compact && styles.shortGreeting]}>
    <View style={styles.player}>
      <Sparkles color="#EAA32C" size={17} style={styles.leftSpark} />
      <ReviewPlayer size={compact ? 56 : 86} withBook={!complete} />
      {complete && <Sparkles color="#EAA32C" size={23} style={styles.rightSpark} />}
    </View>
    <Text accessibilityRole="header" style={[styles.greetingTitle, compact && styles.heroTitle]}>{title}</Text>
    {!!description && <Text style={styles.greetingDetails}>{description}</Text>}
  </View>;
}

export function ReviewHero({ title, description, character = true, correct = false }: {
  title: string; description?: string; character?: boolean; correct?: boolean;
}) {
  return <View style={styles.hero}>
    <View style={styles.heroCopy}>
      <Text style={styles.heroTitle}>{title}</Text>
      {!!description && <Text style={styles.heroDescription}>{description}</Text>}
    </View>
    {character && <View style={styles.avatar}><ReviewPlayer size={52} /></View>}
    {correct && <View style={styles.correctBadge}><Image source={correctIcon} style={styles.correctIcon} contentFit="contain" /></View>}
  </View>;
}

const labels: Record<ReviewFilter, string> = { ALL: '전체', WRONG: '오답', BOOKMARK: '저장' };
export function ReviewTabs({ selected, onChange }: {
  selected: ReviewFilter; onChange: (filter: ReviewFilter) => void;
}) {
  return <SegmentedTabs selected={selected} onChange={onChange} labels={labels} />;
}

export { SegmentedTabs as ReviewSegments };

export function ReviewRow({ title, icon, count, onPress, last = false }: {
  title: string; icon?: ReactNode; count?: number; onPress: () => void; last?: boolean;
}) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={[styles.row, !last && styles.rowDivider]}>
    {icon}
    <Text style={[styles.rowTitle, styles.flex]}>{title}</Text>
    {count !== undefined && <Text style={styles.count}>{count}문제</Text>}
    <ChevronRight size={18} color={COLORS.muted} />
  </Pressable>;
}

/** 같은 개념에 속해도 지문으로 구분하고, 오답과 저장 상태가 동시에 있으면 두 가지를 모두 표시합니다. */
export function ReviewQuestionRow({ concept, title, bookmarked, wrongCount, onPress, last }: {
  concept: string; title: string; bookmarked: boolean; wrongCount: number; last: boolean; onPress: () => void;
}) {
  const attempts = wrongCount > 0 ? `오답 ${wrongCount}회` : '';
  const label = [concept, title, attempts, bookmarked && '저장됨'].filter(Boolean).join(', ');
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={[styles.row, !last && styles.rowDivider]}>
    <View style={[styles.flex, { gap: 3 }]}>
      <View style={styles.metadata}>
        <Text style={styles.eyebrow} numberOfLines={1}>{concept}</Text>
        {bookmarked && !!attempts && <Bookmark size={15} color={COLORS.primary} fill={COLORS.primary} />}
        {!!attempts && <Text style={[styles.badge, styles.wrongBadge]}>{attempts}</Text>}
        {bookmarked && !attempts && <Text style={styles.badge}>저장</Text>}
      </View>
      <Text style={styles.rowTitle} numberOfLines={2}>{title}</Text>
    </View>
    <ChevronRight size={18} color={COLORS.muted} />
  </Pressable>;
}

export function ReviewPanel({ children, tone = 'default' }: {
  children: ReactNode; tone?: 'default' | 'soft' | 'muted' | 'pending' | 'error' | 'success';
}) {
  return <View style={[styles.panel, tone === 'soft' && styles.panelSoft, tone === 'muted' && styles.panelMuted,
    tone === 'pending' && styles.panelPending, tone === 'error' && styles.panelError, tone === 'success' && styles.panelSuccess]}>{children}</View>;
}
export function ReviewPanelTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.panelTitle}>{children}</Text>;
}
export function ReviewPanelBody({ children }: { children: ReactNode }) {
  return <Text style={styles.panelBody}>{children}</Text>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  greeting: { alignItems: 'center', gap: 8, paddingTop: 20, paddingBottom: 12 },
  shortGreeting: { paddingTop: 0, paddingBottom: 0, gap: 3 },
  greetingTitle: { ...TYPOGRAPHY.title, color: COLORS.ink, textAlign: 'center' },
  greetingDetails: { ...TYPOGRAPHY.small, color: COLORS.muted, textAlign: 'center' },
  player: { alignItems: 'center', justifyContent: 'center' },
  leftSpark: { position: 'absolute', left: -22, top: '35%' },
  rightSpark: { position: 'absolute', right: -22, top: 6 },
  book: { width: 38, height: 38, position: 'absolute', right: -25, bottom: 0 },
  hero: { flexDirection: 'row', alignItems: 'center', minHeight: 94, padding: 16, gap: 10, borderRadius: 16, backgroundColor: COLORS.soft },
  heroCopy: { flex: 1, gap: 6 },
  heroTitle: { ...TYPOGRAPHY.heading, fontSize: 19, lineHeight: 27, color: COLORS.ink },
  heroDescription: { ...TYPOGRAPHY.small, fontSize: 13, lineHeight: 19, color: COLORS.muted },
  avatar: { width: 61, height: 61, borderRadius: 31, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center' },
  correctBadge: { width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center' },
  correctIcon: { width: 22, height: 22 },
  row: { minHeight: 54, paddingHorizontal: 13, paddingVertical: 11, flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: COLORS.line },
  rowTitle: { ...TYPOGRAPHY.label, fontSize: 16, lineHeight: 24, color: COLORS.ink },
  count: { ...TYPOGRAPHY.small, color: COLORS.muted },
  metadata: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  eyebrow: { ...TYPOGRAPHY.micro, color: COLORS.primary, flex: 1, fontWeight: '700' },
  badge: { ...TYPOGRAPHY.micro, color: COLORS.primary, backgroundColor: COLORS.soft, paddingVertical: 2, paddingHorizontal: 8, borderRadius: 12, overflow: 'hidden' },
  wrongBadge: { color: COLORS.danger, backgroundColor: COLORS.dangerBg },
  panelPending: { borderWidth: 0, backgroundColor: COLORS.goldBg },
  panelError: { borderWidth: 0, backgroundColor: COLORS.dangerBg },
  panelSuccess: { borderWidth: 0, backgroundColor: COLORS.successBg },
  panel: { borderWidth: 1, borderColor: COLORS.line, borderRadius: 13, padding: 15, gap: 7, backgroundColor: COLORS.surface },
  panelSoft: { borderWidth: 0, backgroundColor: COLORS.soft },
  panelMuted: { borderWidth: 0, backgroundColor: '#F5F7FB' },
  panelTitle: { ...TYPOGRAPHY.label, fontSize: 16, lineHeight: 24, color: COLORS.ink },
  panelBody: { ...TYPOGRAPHY.body, fontSize: 14, lineHeight: 22, color: COLORS.muted },
});
