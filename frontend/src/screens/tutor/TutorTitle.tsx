/** 대화방 머리글과 목록에서 같은 편집 창을 열고, 서버가 저장한 제목만 화면에 반영합니다. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import LerenButton from '../../components/common/LerenButton';
import LerenIcon from '../../components/common/LerenIcon';
import LerenInput from '../../components/common/LerenInput';
import Pressable from '../../components/common/MotionPressable';
import BottomSheet from '../../components/ui/BottomSheet';
import { Notice, Row } from '../../components/ui/Primitives';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import { useBackendAction } from '../../hooks/useBackend';
import type { TutorConversation } from '../../services/backend';
import { TITLE_LIMIT, titleUpdate, validateTitle } from './conversationTitle';

export type TitleTarget = { conversationId: string; title: string };

type EditButtonProps = { title: string; disabled: boolean; onEdit: () => void };

/** 긴 제목은 한 줄로 줄이되, 누르면 편집 창에서 전체 제목을 읽을 수 있습니다. */
export function TutorTitleButton({ title, disabled, onEdit }: EditButtonProps) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`대화 제목 수정, ${title}`}
    disabled={disabled} onPress={onEdit} style={s.header}>
    <View style={s.pill}>
      <Text numberOfLines={1} style={s.headerTitle}>{title}</Text>
      <View style={s.pencil}><LerenIcon name="Pencil" size={15} /></View>
    </View>
  </Pressable>;
}

/** 목록에서 편집을 눌러도 해당 대화가 열리거나 기존 초안이 바뀌지 않도록 두 버튼을 분리합니다. */
export function TutorRoomRow({ title, disabled, onEdit, createdAt, selected, onOpen }: EditButtonProps & {
  createdAt: string; selected: boolean; onOpen: () => void;
}) {
  return <View style={[s.card, selected && s.selected]}>
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} disabled={disabled} onPress={onOpen} style={s.open}>
      <Text numberOfLines={2} style={s.title}>{title}</Text>
      <Text style={s.time}>{new Date(createdAt).toLocaleString('ko-KR')}{selected ? ' · 선택됨' : ''}</Text>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={`대화 제목 수정, ${title}`} disabled={disabled} onPress={onEdit} style={s.edit}>
      <LerenIcon name="Pencil" size={18} />
    </Pressable>
  </View>;
}

/** 편집할 때만 마운트해 취소한 제목과 이전 오류를 다른 대화로 가져가지 않습니다. */
export function TutorTitleSheet({ target, onClose, onSaved }: {
  target: TitleTarget; onClose: () => void; onSaved: (room: TutorConversation) => void;
}) {
  const [input, setInput] = useState(target.title);
  const { title, length, error } = validateTitle(input);
  const save = useBackendAction();
  const disabled = Boolean(error) || title === target.title;
  const submit = async () => {
    if (disabled || save.busy) return;
    const request = titleUpdate(target.conversationId, title);
    const room = await save.run(request.path, request.decode, request.method, request.body);
    if (room) onSaved(room);
  };
  return <BottomSheet visible title="대화 제목 수정" onClose={onClose} busy={save.busy}>
    <LerenInput label="대화 제목" hideLabel placeholder="대화 제목을 입력해 주세요" value={input}
      onChangeText={setInput} editable={!save.busy} returnKeyType="done" onSubmitEditing={submit}
      state={error ? 'error' : 'default'} error={error} hint={`${length} / ${TITLE_LIMIT}자`} />
    {!!save.error && <Notice tone="error">{save.error}</Notice>}
    <Row>
      <LerenButton title="취소" variant="secondary" disabled={save.busy} onPress={onClose} style={s.button} />
      <LerenButton title="저장" disabled={disabled} loading={save.busy} onPress={submit} style={s.button} />
    </Row>
  </BottomSheet>;
}

const s = StyleSheet.create({
  header: { flex: 1, minWidth: 0, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  pill: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 12, backgroundColor: COLORS.soft },
  headerTitle: { ...TYPOGRAPHY.small, minWidth: 0, flexShrink: 1, color: COLORS.primary },
  pencil: { width: 15, flexShrink: 0 },
  card: { borderWidth: 1, borderRadius: 12, borderColor: COLORS.line, flexDirection: 'row', alignItems: 'center', paddingRight: 4 },
  selected: { borderColor: COLORS.primary, backgroundColor: COLORS.soft },
  open: { flex: 1, padding: 12, gap: 3 },
  title: { ...TYPOGRAPHY.label, color: COLORS.ink },
  time: { ...TYPOGRAPHY.small, color: COLORS.muted },
  edit: { alignItems: 'center', justifyContent: 'center', width: 44, minHeight: 44 },
  button: { flex: 1, width: undefined },
});
