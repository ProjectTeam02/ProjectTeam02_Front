/** 채점·복습·튜터에서 같은 정리 자료를 앱 안에서 읽고, 원할 때만 외부 출처를 엽니다. */
import { useState } from 'react';
import { Keyboard, Linking, StyleSheet, Text, View } from 'react-native';
import { BookOpen, ChevronRight, ExternalLink } from 'lucide-react-native';
import Pressable from '../common/MotionPressable';
import BottomSheet from '../ui/BottomSheet';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { resolveLearningSources, type LearningSource } from '../../services/learningSources';

type Document = ReturnType<typeof resolveLearningSources>[number];
type Citation = Document['references'][number];

// 외부 링크는 사용자가 선택한 자료에 동봉된 기관의 HTTPS 주소만 엽니다.
function externalUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch { /* 잘못된 주소에서는 링크만 숨기고 출처 표기는 유지합니다. */ }
}

function Publication({ citation }: { citation: Citation }) {
  const [failed, setFailed] = useState(false);
  const address = externalUrl(citation.url);
  const open = async () => {
    if (!address) return;
    setFailed(false);
    try { await Linking.openURL(address); }
    catch { setFailed(true); }
  };
  return <View style={s.publication}>
    <Text style={s.publisher}>{citation.publisher}</Text>
    <Text style={s.credit}>{citation.title}</Text>
    {!!citation.locator && <Text style={s.credit}>{citation.locator}</Text>}
    {!!citation.attribution && <Text selectable style={s.credit}>{citation.attribution}</Text>}
    {!!citation.changes && <Text style={s.credit}>{citation.changes}</Text>}
    {address && <Pressable accessibilityRole="link" accessibilityLabel={`${citation.title} 원본 자료 확인`}
      style={s.original} onPress={open}>
      <Text style={s.originalLabel}>원본 자료 확인</Text>
      <ExternalLink color={COLORS.primary} size={15} />
    </Pressable>}
    {failed && <Text accessibilityLiveRegion="polite" style={s.error}>원본을 열지 못했어요. 잠시 후 다시 시도해 주세요.</Text>}
  </View>;
}

function Reading({ document, preview = false }: { document: Document; preview?: boolean }) {
  const { title, paragraphs, references } = document;
  // 미리보기는 확인된 첫 근거의 앞뒤 문맥을 보여 줍니다. 문단 정보가 없으면 강조 없이 처음부터 읽습니다.
  const first = paragraphs.findIndex(p => p.highlighted);
  const start = Math.max(0, Math.min(first - 1, paragraphs.length - 3));
  const shown = preview ? paragraphs.slice(start, start + 3) : paragraphs;
  return <>
    <View style={s.source}>
      <BookOpen color={COLORS.primary} size={17} />
      <Text style={s.origin}>{references.length ? 'Leren 정리 자료' : 'Leren 자체 학습 자료'}</Text>
    </View>
    <Text accessibilityRole="header" style={s.heading}>{title}</Text>
    {shown.map(p => <Text key={p.id} selectable style={s.paragraph}>
      {p.highlighted ? <Text style={s.highlight}>{p.text}</Text> : p.text}
    </Text>)}
    {!preview && references.length > 0 && <View style={s.credits}>
      <Text accessibilityRole="header" style={s.caption}>출처</Text>
      {references.map((ref, i) => <Publication key={ref.url + i} citation={ref} />)}
    </View>}
  </>;
}

// 자료 선택은 이 응답에서만 유지합니다. 화면을 이동하거나 따로 질문을 보내지 않습니다.
export default function LearningReferences({ sources, compact = false }: {
  sources?: readonly LearningSource[];
  compact?: boolean;
}) {
  const items = resolveLearningSources(sources);
  const [documentId, setDocumentId] = useState<string | null>(null);
  const selected = items.find(item => item.documentId === documentId);
  // 이전 대화의 자료가 앱에 없거나 버전이 다르면 원래 제목만 유지하고 다른 본문을 연결하지 않습니다.
  const titles = new Map<string, string>();
  for (const source of sources ?? []) {
    const title = source.title?.trim();
    if (!title || title === '출처' || title === source.documentId || titles.has(source.documentId)
      || items.some(item => item.documentId === source.documentId)) continue;
    titles.set(source.documentId, title);
  }
  if (!items.length && !titles.size) return null;

  return <View style={[s.group, compact && s.inBubble]}>
    <Text style={s.caption}>참고 자료</Text>
    {items.map(item => <Pressable key={item.documentId} accessibilityRole="button" accessibilityLabel={item.title}
      style={s.row} onPress={() => { Keyboard.dismiss(); setDocumentId(item.documentId); }}>
      <View style={s.icon} aria-hidden><BookOpen color={COLORS.primary} size={16} /></View>
      <Text style={[s.label, compact && s.tight]}>{item.title}</Text>
      <ChevronRight color={COLORS.primary} size={17} />
    </Pressable>)}
    {Array.from(titles, ([id, title]) => <View key={id} style={s.titleOnly}>
      <BookOpen color={COLORS.muted} size={15} />
      <Text style={s.unavailable}>{title} · 자료명만 제공</Text>
    </View>)}
    {selected && <BottomSheet visible title="참고 자료" onClose={() => setDocumentId(null)}
      preview={<Reading document={selected} preview />}>
      <Reading document={selected} />
    </BottomSheet>}
  </View>;
}

const s = StyleSheet.create({
  group: { gap: 6 },
  inBubble: { borderTopWidth: 1, borderColor: COLORS.line, marginTop: 10, paddingTop: 10 },
  caption: { ...TYPOGRAPHY.label, fontSize: 14, lineHeight: 21, color: COLORS.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, borderRadius: 9,
    backgroundColor: '#F5F8FF', paddingHorizontal: 8, paddingVertical: 7 },
  icon: { alignItems: 'center', justifyContent: 'center', width: 25, height: 25, borderRadius: 6, backgroundColor: COLORS.soft },
  label: { ...TYPOGRAPHY.small, flex: 1, color: COLORS.primary },
  titleOnly: { flexDirection: 'row', alignItems: 'center', padding: 6, gap: 8 },
  unavailable: { ...TYPOGRAPHY.small, flex: 1, color: '#53657F' },
  tight: { fontSize: 13, lineHeight: 20 },
  source: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  origin: { ...TYPOGRAPHY.small, fontWeight: '600', color: COLORS.primary, flex: 1 },
  heading: { ...TYPOGRAPHY.title, color: COLORS.ink, marginBottom: 4 },
  paragraph: { ...TYPOGRAPHY.body, color: COLORS.ink, lineHeight: 27 },
  highlight: { fontFamily: 'NotoSansKR_500Medium', fontWeight: '500', backgroundColor: '#FFF19E' },
  credits: { borderTopWidth: 1, borderColor: COLORS.line, marginTop: 10, paddingTop: 16, gap: 8 },
  publication: { gap: 4 },
  publisher: { ...TYPOGRAPHY.small, color: COLORS.ink },
  credit: { ...TYPOGRAPHY.micro, color: '#53657F' },
  original: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: 44, gap: 6 },
  originalLabel: { ...TYPOGRAPHY.small, color: COLORS.primary },
  error: { ...TYPOGRAPHY.small, color: COLORS.danger },
});
