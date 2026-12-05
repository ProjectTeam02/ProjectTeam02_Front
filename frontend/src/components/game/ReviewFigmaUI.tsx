/** 22-ex 복습 화면의 안내 카드·필터·결과 표시를 공유합니다. */
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import LerenCharacter from '../common/LerenCharacter';
import LerenIcon from '../common/LerenIcon';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import type { ReviewFilter } from '../../services/reviewApi';

const mage = require('../../../assets/characters/leren_mage.png');

export function ReviewHero({ label, title, description, children }: {
  label: string; title: string; description: string; children?: ReactNode;
}) {
  return <View style={styles.hero}>
    <View style={styles.heroLine}>
      <View style={styles.heroCopy}>
        <ReviewPill>{label}</ReviewPill>
        <Text style={styles.heroTitle}>{title}</Text>
      </View>
      <View style={styles.avatar}><LerenCharacter source={mage} size={66} /></View>
    </View>
    <Text style={styles.panelBody}>{description}</Text>
    {children}
  </View>;
}

export function ReviewPill({ children }: { children: ReactNode }) {
  return <Text style={styles.pill}>{children}</Text>;
}

const labels: Record<ReviewFilter, string> = { ALL: '전체', WRONG: '오답', BOOKMARK: '저장한 문제' };
export function ReviewTabs({ selected, onChange }: { selected: ReviewFilter; onChange: (filter: ReviewFilter) => void }) {
  return <ReviewSegments selected={selected} options={labels} onChange={onChange} />;
}

export function ReviewSegments<T extends string>({ selected, options, onChange }: {
  selected: T; options: Record<T, string>; onChange: (value: T) => void;
}) {
  return <View style={styles.tabs} accessibilityRole="tablist">
    {(Object.keys(options) as T[]).map(key => <Pressable
      key={key} accessibilityRole="tab" accessibilityState={{ selected: selected === key }}
      onPress={() => onChange(key)} style={[styles.tab, selected === key && styles.selectedTab]}>
      <Text style={[styles.tabText, selected === key && styles.selectedTabText]}>{options[key]}</Text>
    </Pressable>)}
  </View>;
}

export function ReviewRow({ title, description, onPress, icon, badge }: {
  title: string; description?: string; onPress: () => void; icon?: ComponentProps<typeof LerenIcon>['name'];
  badge?: { text: string; wrong?: boolean };
}) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={styles.row}>
    {icon && <View style={styles.icon}><LerenIcon name={icon} size={22} color={COLORS.primary} /></View>}
    <View style={styles.rowCopy}>
      {description && badge && <Text style={styles.rowDescription}>{description}</Text>}
      <Text style={styles.rowTitle}>{title}</Text>
      {description && !badge && <Text style={styles.rowDescription}>{description}</Text>}
    </View>
    {badge && <Text style={[styles.pill, badge.wrong && styles.wrongPill]}>{badge.text}</Text>}
    <Text accessible={false} style={styles.arrow}>›</Text>
  </Pressable>;
}

export function ReviewPanel({ children, tone = 'default' }: {
  children: ReactNode; tone?: 'default' | 'soft' | 'muted' | 'success' | 'error' | 'pending';
}) {
  return <View style={[styles.panel, tone === 'soft' && styles.panelSoft, tone === 'muted' && styles.panelMuted,
    tone === 'success' && styles.panelSuccess, tone === 'error' && styles.panelError, tone === 'pending' && styles.panelPending]}>
    {children}
  </View>;
}
export function ReviewPanelTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.panelTitle}>{children}</Text>;
}
export function ReviewPanelBody({ children }: { children: ReactNode }) {
  return <Text style={styles.panelBody}>{children}</Text>;
}

export function ReviewCompletion({ children }: { children: ReactNode }) {
  return <View style={styles.completion}>
    <View style={styles.completionAvatar}><LerenCharacter source={mage} size={74} /></View>
    <Text style={styles.heroTitle}>복습을 마쳤어요!</Text>
    <Text style={styles.panelBody}>{children}</Text>
  </View>;
}

const styles = StyleSheet.create({
  hero: { minHeight: 164, padding: 18, gap: 12, borderRadius: 18, backgroundColor: COLORS.soft },
  heroLine: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  heroCopy: { flex: 1, gap: 8 },
  heroTitle: { ...TYPOGRAPHY.title, fontSize: 23, lineHeight: 32, color: COLORS.ink },
  avatar: { width: 72, height: 72, borderRadius: 24, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center' },
  pill: { ...TYPOGRAPHY.micro, alignSelf: 'flex-start', overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, color: COLORS.primary, backgroundColor: '#E2EAFF' },
  wrongPill: { backgroundColor: COLORS.dangerBg, color: COLORS.danger },
  tabs: { flexDirection: 'row', borderWidth: 1, borderColor: COLORS.line, borderRadius: 12, backgroundColor: '#F5F8FC', padding: 3, gap: 3 },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  selectedTab: { backgroundColor: COLORS.soft },
  tabText: { ...TYPOGRAPHY.small, color: COLORS.muted, textAlign: 'center' },
  selectedTabText: { ...TYPOGRAPHY.small, fontWeight: '700', color: COLORS.primary },
  row: { minHeight: 72, paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 10,
    borderWidth: 1, borderColor: COLORS.line, borderRadius: 16, backgroundColor: COLORS.surface },
  rowCopy: { flex: 1, gap: 4 },
  rowTitle: { ...TYPOGRAPHY.label, color: COLORS.ink },
  rowDescription: { ...TYPOGRAPHY.small, fontSize: 13, lineHeight: 19, color: COLORS.muted },
  icon: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.soft, borderRadius: 12 },
  arrow: { fontSize: 22, color: COLORS.muted },
  panel: { borderWidth: 1, borderColor: COLORS.line, borderRadius: 16, padding: 16, gap: 7, backgroundColor: COLORS.surface },
  panelSoft: { borderWidth: 0, backgroundColor: COLORS.soft },
  panelMuted: { borderWidth: 0, backgroundColor: '#F5F8FC' },
  panelSuccess: { borderWidth: 0, backgroundColor: COLORS.successBg },
  panelError: { borderWidth: 0, backgroundColor: COLORS.dangerBg },
  panelPending: { borderWidth: 0, backgroundColor: COLORS.goldBg },
  panelTitle: { ...TYPOGRAPHY.label, fontSize: 18, lineHeight: 26, color: COLORS.ink },
  panelBody: { ...TYPOGRAPHY.small, lineHeight: 22, color: '#52647F' },
  completion: { alignItems: 'center', borderRadius: 18, padding: 20, gap: 12, backgroundColor: COLORS.successBg },
  completionAvatar: { width: 82, height: 82, borderRadius: 24, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center' },
});
