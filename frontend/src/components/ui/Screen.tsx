/** 공통 화면 틀: 안전 영역, 키보드 회피, 본문 스크롤과 5개 하단 탭을 관리합니다. */
import type { ComponentRef, ReactNode, Ref } from 'react';
import { ChevronLeft } from 'lucide-react-native';
import { Notice } from './Primitives';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ScrollViewProps, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useNavigation, usePathname } from 'expo-router';
import { COLORS, LAYOUT, TYPOGRAPHY } from '../../constants/theme';

interface ScreenProps {
  title: string; children: ReactNode; back?: boolean; tabs?: boolean;
  illustratedStage?: boolean; footer?: ReactNode; scroll?: boolean; right?: ReactNode; onBack?: () => void; preview?: boolean;
  scrollRef?: Ref<ComponentRef<typeof ScrollView>>; onContentSizeChange?: ScrollViewProps['onContentSizeChange']; }
// 홈부터 AI 튜터까지 같은 하단 탭 아이콘과 선택 상태를 사용합니다.
const TABS = [
  { path: '/home', label: '홈', icon: require('../../../assets/figma06/tab-home.png'), selected: require('../../../assets/figma06/tab-home-active.png') },
  { path: '/explore', label: '탐험', icon: require('../../../assets/figma06/tab-map.png'), selected: require('../../../assets/figma06/tab-map-active.png') },
  { path: '/review', label: '복습', icon: require('../../../assets/figma06/tab-review.png'), selected: require('../../../assets/figma06/tab-review-active.png') },
  { path: '/tutor', label: 'AI 질문', icon: require('../../../assets/figma06/tab-ai.png'), selected: require('../../../assets/figma06/tab-ai-active.png') },
  { path: '/mypage', label: '마이', icon: require('../../../assets/figma06/tab-my.png'), selected: require('../../../assets/figma06/tab-my.png') },
] as const;

const AUTH_FLOW = new Set(['index', 'login', 'signup', 'reset-password', 'auth/callback']);
const book = require('../../../assets/figma06/book.png');

// 390 × 844 프레임의 본문 스크롤 영역 안쪽 여백. 상태 표시줄은 기기 안전 영역이 담당합니다.
const bodySpacing: Record<string, ViewStyle> = {
  '/': { paddingTop: 8, paddingBottom: 16, gap: 22 },
  '/home': { paddingTop: 6 },
  '/login': { paddingTop: 6, gap: 0 },
  '/signup': { paddingTop: 6, gap: 0 },
  '/steps': { paddingTop: 8 },
  '/lesson': { paddingTop: 8 },
  '/calendar': { paddingTop: 8 },
  '/reset-password': { paddingTop: 8 },
  '/settings': { paddingTop: 8, gap: 16 },
  '/quiz': { paddingTop: 0, gap: 14 },
  '/result': { paddingTop: 7, paddingBottom: 22 },
  '/review': { paddingTop: 7, paddingBottom: 22 },
  '/shop': { paddingTop: 3 },
  '/tutor': { paddingTop: 16 },
  '/explore': { paddingHorizontal: 12, paddingTop: 0, paddingBottom: 12, gap: 7 },
};

export default function Screen({ title, children, back = true, tabs = false, footer, scroll = true, right, onBack, illustratedStage = false, preview = false, scrollRef, onContentSizeChange }: ScreenProps) {
  const pathname = usePathname();
  const navigation = useNavigation();
  const { width } = useWindowDimensions();
  const illustrated = pathname === '/explore' || illustratedStage;
  const authHeader = ['/login', '/signup', '/jobs'].includes(pathname);
  // 경제 탐험과 지역 지도는 전용 헤더를 사용하고 하단 탭은 다른 화면과 공유합니다.
  const headerSpacing = illustrated ? styles.exploreHeader : authHeader ? styles.authHeader : styles.standardHeader;
  const goBack = () => {
    if (onBack) { onBack(); return; }

    if (tabs) {
      // 하단 탭이 있는 로그인 후 화면은 이전 기록이 인증 흐름일 때 홈으로 돌아갑니다.
      const stack = navigation.getState();
      const previous = stack?.routes[(stack?.index ?? 0) - 1];
      const firstJobSelection = previous?.name === 'jobs'
        && (!previous.params || !('from' in previous.params) || previous.params.from !== 'wardrobe');
      if (!previous || AUTH_FLOW.has(previous.name) || firstJobSelection) {
        router.dismissTo('/home');
        return;
      }
    }

    if (router.canGoBack()) router.back(); else router.replace('/home');
  };
  // 복습과 시안 안내를 요청한 화면에서는 실제 서버 기록에 반영되지 않는다는 안내를 표시합니다.
  const showPreview = preview;
  // 홈은 탭을 오가는 동안 복귀 경로로 남기고, 튜터는 들어온 화면을 그대로 보존합니다.
  const openTab = (path: (typeof TABS)[number]['path']) => {
    if (pathname === path) return;
    if (path === '/home' || pathname === '/tutor') router.dismissTo(path);
    else if (pathname === '/home' || path === '/tutor') router.push(path);
    else router.replace(path);
  };
  const body = <View style={[styles.content, bodySpacing[pathname], illustratedStage && styles.stageContent, !scroll && styles.flex]}>{showPreview ? <Notice>미리보기 · 이 화면의 활동은 회원 기록이나 보상에 반영되지 않아요.</Notice> : null}{children}</View>;
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.phone, width >= LAYOUT.wideViewport && styles.widePhone]}>
          {!!title && <View style={[styles.header, headerSpacing]}>
            {back && (
              <Pressable onPress={goBack} accessibilityRole="button" accessibilityLabel="뒤로가기" hitSlop={8}
                style={[styles.back, illustrated && styles.mapBack, illustrated && styles.exploreBack]}
              >
                {illustrated ? <ChevronLeft size={23} color="#131E46" strokeWidth={2.35} /> : <Text style={styles.chevron}>‹</Text>}
              </Pressable>
            )}
            <Text style={[styles.title, illustrated && styles.exploreTitle]} accessibilityRole="header">{title}</Text>
            {right ?? (['/lesson', '/review'].includes(pathname) ? <Image source={book} style={styles.headerIcon} accessible={false} /> : null)}
          </View>}
          {!!title && tabs && !illustrated && <View style={styles.headerRule} />}
          {scroll ? <ScrollView ref={scrollRef} onContentSizeChange={onContentSizeChange} style={styles.flex} contentContainerStyle={styles.grow} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>{body}</ScrollView> : body}
          {footer && <View style={[styles.footer, illustrated && styles.mapFooter, pathname === '/tutor' && styles.tutorFooter]}>{footer}</View>}
          {tabs && <View style={styles.tabs}>
            {TABS.map(tab => {
              const active = pathname === tab.path || (tab.path === '/mypage' && ['/wardrobe', '/shop', '/settings', '/notifications', '/profile', '/statistics', '/calendar', '/learning-detail', '/jobs'].includes(pathname)) || (tab.path === '/explore' && ['/steps', '/lesson', '/quiz', '/result'].includes(pathname));
              // 하위 학습 화면도 탐험 탭을 강조하지만, 탭을 누르면 탐험 목록으로 돌아가야 합니다.
              return (
                <Pressable key={tab.path} accessibilityRole="tab" accessibilityLabel={tab.label} aria-selected={active} onPress={() => openTab(tab.path)} style={styles.tab}>
                  <View style={[styles.iconSlot, active && styles.selectedTab]}>
                    <Image source={active ? tab.selected : tab.icon} resizeMode="contain"
                      style={[styles.tabIcon, active && tab.path === '/mypage' && { tintColor: COLORS.primary }]} accessible={false} />
                  </View>
                  <Text style={[styles.tabLabel, active && styles.active]}>{tab.label}</Text>
                </Pressable>
              );
            })}
          </View>}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.surface }, flex: { flex: 1 }, grow: { flexGrow: 1 },
  phone: { flex: 1, width: '100%', alignSelf: 'center', backgroundColor: COLORS.surface },
  widePhone: { maxWidth: LAYOUT.contentMaxWidth },
  authHeader: { minHeight: LAYOUT.headerHeight },
  standardHeader: { minHeight: 50, marginBottom: 4 },
  headerRule: { marginHorizontal: 24, height: StyleSheet.hairlineWidth, backgroundColor: COLORS.line },
  headerIcon: { width: 31, height: 31 },
  tabIcon: { width: 21, height: 21 },
  header: { paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8 },
  exploreHeader: { minHeight: 44, paddingHorizontal: 12, gap: 2 },
  back: { width: 22, height: 44, justifyContent: 'center' }, chevron: { fontSize: 28, color: COLORS.ink },
  mapBack: { height: undefined, alignSelf: 'stretch' },
  exploreBack: { width: 44, minHeight: 44, alignItems: 'center' },
  title: { ...TYPOGRAPHY.heading, color: COLORS.ink, flex: 1 },
  exploreTitle: { color: '#131E46', fontSize: 16, lineHeight: 20 },
  //content: { paddingHorizontal: LAYOUT.screenPadding, paddingTop: 4, paddingBottom: LAYOUT.screenPadding, gap: LAYOUT.gap },
  content: {
  paddingHorizontal: LAYOUT.screenPadding,
  paddingTop: 4,
  paddingBottom: LAYOUT.screenPadding,
  gap: LAYOUT.gap,
 },
  stageContent: { paddingHorizontal: 12, paddingTop: 2, paddingBottom: 12, gap: 9 },
  mapFooter: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 15 },
  tutorFooter: { paddingTop: 12, paddingBottom: 16 },
  footer: { paddingHorizontal: LAYOUT.screenPadding, paddingTop: 8, paddingBottom: 12, gap: 8 },
  tabs: { flexDirection: 'row', minHeight: LAYOUT.tabsHeight, paddingTop: 12, paddingBottom: 11, paddingHorizontal: 12, borderTopWidth: 1, borderColor: COLORS.line, backgroundColor: COLORS.surface },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: 44 },
  iconSlot: { width: 48, maxWidth: '100%', minHeight: 26, alignItems: 'center', justifyContent: 'center', borderRadius: 13 },
  selectedTab: { backgroundColor: COLORS.soft },
  tabLabel: { ...TYPOGRAPHY.micro, color: COLORS.muted }, active: { color: COLORS.primary },
});
