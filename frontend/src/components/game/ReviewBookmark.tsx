/** 목록에서 확인한 체크 상태 또는 퀴즈에서의 명시적 저장 동작을 서버 북마크와 연결합니다. */
import { Bookmark, BookmarkCheck } from 'lucide-react-native';
import { StyleSheet, Text } from 'react-native';
import Pressable from '../common/MotionPressable';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { useState } from 'react';
import LerenButton from '../common/LerenButton';
import LerenCheck from '../common/LerenCheck';
import { Notice } from '../ui/Primitives';
import Reauthenticate from '../ui/Reauthenticate';
import { useBackendAction } from '../../hooks/useBackend';
import { REVIEW, bookmarkResult } from '../../services/reviewApi';

export default function ReviewBookmark({ questionId, initial, onSaved, compact = false }: {
  questionId: string; initial?: boolean; onSaved?: (value: boolean) => void; compact?: boolean;
}) {
  const [saved, setSaved] = useState<boolean>();
  const action = useBackendAction();
  const checked = saved ?? initial;
  const update = async (next: boolean) => {
    const result = await action.run(REVIEW.bookmark(questionId), bookmarkResult, next ? 'PUT' : 'DELETE');
    if (result) { setSaved(result.bookmarked); onSaved?.(result.bookmarked); }
  };
  // 저장과 해제는 모두 인증이 필요하므로 만료된 세션에서 반복 요청하지 않습니다.
  if (action.httpStatus === 401) return <><Notice tone="error">저장을 변경하려면 다시 로그인해 주세요.</Notice><Reauthenticate /></>;
  if (compact) {
    const Icon = checked ? BookmarkCheck : Bookmark;
    return <>
      <Pressable accessibilityRole="button" accessibilityState={{ selected: !!checked, disabled: action.busy }}
        onPress={() => void update(!checked)} disabled={action.busy} style={styles.compact}>
        <Icon size={19} color={COLORS.primary} /><Text style={styles.label}>{checked ? '저장됨 · 취소' : '헷갈려요 · 저장'}</Text>
      </Pressable>
      {!!action.error && <Notice tone="error">{action.error}</Notice>}
    </>;
  }
  return <>{checked === undefined
    ? <LerenButton title="복습 노트에 저장" leadingIcon={<Bookmark size={18} color={COLORS.primary} />}
        variant="secondary" disabled={action.busy} onPress={() => void update(true)} />
    : <LerenCheck title="복습 노트에 저장" checked={checked} disabled={action.busy} onChange={next => void update(next)} />}
    {!!action.error && <Notice tone="error">{action.error}</Notice>}
  </>;
}

const styles = StyleSheet.create({
  compact: { minHeight: 44, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, paddingRight: 8 },
  label: { ...TYPOGRAPHY.small, color: COLORS.primary, fontWeight: '700' },
});
