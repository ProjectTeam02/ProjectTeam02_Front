/** 경제 대륙 지도와 지역 스테이지의 해금 조건, 지도 조회 오류를 안내합니다. */
import { LockKeyhole } from 'lucide-react-native';
import { Modal, StyleSheet, Text, View } from 'react-native';
import LerenButton from '../common/LerenButton';
import { type RegionNumber } from '../../constants/mapLayout';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';

export type RegionDialogInfo = {
  title: string;
  detail: string;
} & (
  | { kind: 'locked'; region: RegionNumber; subject: string }
  | { kind: 'lockedStage'; stepLabel: string }
  | { kind: 'info'; introduction: string }
);

type Props = {
  info: RegionDialogInfo | null;
  onClose: () => void;
};

// 잠금 안내의 학습 주제에만 지역별 테마색을 사용합니다.
const subjectColors: Record<RegionNumber, string> = {
  1: '#553CB0',
  2: '#9A411F',
  3: '#2D6D3E',
  4: '#6644A2',
  5: '#245A9A',
  6: '#424989',
  7: '#835316',
  8: '#235F8D',
  9: '#146B76',
};

export default function RegionInfoDialog({ info, onClose }: Props) {
  if (!info) return null;
  // 지역 안내의 디자인을 단계에도 사용하고, 단계에서는 확인 버튼으로 팝업을 닫습니다.
  const lockedRegion = info.kind === 'locked';

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose}>
      <View style={[styles.overlay, lockedRegion && styles.lockedOverlay]}>
        {info.kind !== 'info' ? (
          <View accessibilityViewIsModal style={styles.lockedPanel}>
            <View style={styles.lockedBadge}>
              <LockKeyhole size={12} strokeWidth={2.35} color="#423C62" />
              <Text style={styles.lockedBadgeText}>{lockedRegion ? '잠긴 지역' : '잠긴 단계'}</Text>
            </View>
            <Text accessibilityRole="header" style={styles.lockedTitle}>{info.title}</Text>
            <Text style={[styles.subject, lockedRegion && { color: subjectColors[info.region] }]}>
              {lockedRegion ? info.subject : info.stepLabel}
            </Text>
            <Text style={styles.unlockCondition}>{info.detail}</Text>
            <LerenButton title={lockedRegion ? '지도로 돌아가기' : '알겠어요'} onPress={onClose} style={styles.returnButton} textStyle={styles.returnText} />
          </View>
        ) : (
          <View accessibilityViewIsModal style={styles.panel}>
            <Text accessibilityRole="header" style={styles.title}>{info.title}</Text>
            <Text style={styles.introduction}>{info.introduction}</Text>
            <Text style={styles.detail}>{info.detail}</Text>
            <LerenButton title="알겠어요" onPress={onClose} style={styles.confirm} />
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  // 잠긴 지역 안내도 공통 배경색을 사용하고 가로 여백만 다르게 둡니다.
  lockedOverlay: { paddingHorizontal: 20 },
  lockedPanel: {
    width: '100%',
    maxWidth: 322,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.surface,
    boxShadow: '0px 8px 26px rgba(21, 32, 64, 0.26)',
    paddingHorizontal: 16,
    paddingTop: 19,
    paddingBottom: 16,
  },
  lockedBadge: {
    alignSelf: 'flex-start',
    minWidth: 88,
    minHeight: 22,
    paddingHorizontal: 6,
    borderRadius: 11,
    backgroundColor: '#F0EDFB',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  lockedBadgeText: { ...TYPOGRAPHY.label, color: '#423C62', fontSize: 11, lineHeight: 14 },
  lockedTitle: {
    ...TYPOGRAPHY.title, color: '#131E46', lineHeight: 29,
    minHeight: 31, marginTop: 10, paddingVertical: 1,
  },
  subject: { ...TYPOGRAPHY.label, color: COLORS.muted, fontSize: 13, lineHeight: 16, minHeight: 20, marginTop: 3 },
  unlockCondition: {
    ...TYPOGRAPHY.micro, color: '#515475', fontSize: 14, lineHeight: 19,
    minHeight: 43, marginTop: 7, textAlignVertical: 'center', paddingVertical: 12,
  },
  returnButton: { minHeight: 46, marginTop: 17, borderRadius: 14, backgroundColor: '#213B80' },
  returnText: { lineHeight: 20 },
  panel: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 16,
    backgroundColor: COLORS.surface,
    padding: 22,
    gap: 12,
  },
  title: { ...TYPOGRAPHY.heading, color: COLORS.ink },
  introduction: { ...TYPOGRAPHY.body, color: COLORS.ink, fontWeight: '700', lineHeight: 23 },
  detail: { ...TYPOGRAPHY.body, color: COLORS.muted, lineHeight: 22 },
  confirm: { width: '100%', marginTop: 6 },
});
