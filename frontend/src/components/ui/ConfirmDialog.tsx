/** 웹과 네이티브에서 동일하게 동작하는 확인창입니다. */
import { StyleSheet, Text, View } from 'react-native';
import BottomSheet from './BottomSheet';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import LerenButton from '../common/LerenButton';

type Props = {
  visible: boolean;
  title: string;
  message: string;
  children?: React.ReactNode;
  cancelLabel?: string;
  confirmLabel: string;
  busy?: boolean;
  stacked?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export default function ConfirmDialog({ visible, title, message, confirmLabel, cancelLabel = '취소', children, busy = false, stacked = false, onCancel, onConfirm }: Props) {
  const cancel = <LerenButton title={cancelLabel} variant="secondary" style={stacked ? styles.outline : styles.button}
    disabled={busy} onPress={onCancel} />;
  const confirm = <LerenButton title={confirmLabel} style={stacked ? undefined : styles.button}
    disabled={busy} loading={busy} onPress={onConfirm} />;
  return <BottomSheet visible={visible} title={title} onClose={onCancel} busy={busy}>
    <Text style={[styles.message, stacked && styles.stackedMessage]}>{message}</Text>
    {children}
    {/* 학습 저장 확인창은 기본 액션을 먼저 두는 세로 버튼 배치를 사용합니다. */}
    <View style={stacked ? styles.stackedActions : styles.actions}>
      {stacked ? <>{confirm}{cancel}</> : <>{cancel}{confirm}</>}
    </View>
  </BottomSheet>;
}
const styles = StyleSheet.create({
  message: { ...TYPOGRAPHY.body, color: COLORS.muted },
  actions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  button: { flexGrow: 1, flexBasis: 100, width: undefined },
  stackedMessage: { fontSize: 14, lineHeight: 20, color: '#53657E' },
  stackedActions: { gap: 10 },
  outline: { borderColor: COLORS.line },
});
