/** 경제 대륙 지도와 지역 스테이지의 해금 조건, 지도 조회 오류를 안내합니다. */
import { LockKeyhole } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import LerenButton from '../common/LerenButton';
import BottomSheet from '../ui/BottomSheet';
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
  // 제목과 닫기는 공통 시트에서 처리하고 잠금 종류에 따라 배지, 주제색, 확인 문구를 유지합니다.
  const lockedRegion = info.kind === 'locked';

  return (
    <BottomSheet visible title={info.title} onClose={onClose}>
      {info.kind !== 'info' ? (
        <View>
          <View style={styles.lockedBadge}>
            <LockKeyhole size={12} strokeWidth={2.35} color="#423C62" />
            <Text style={styles.lockedBadgeText}>{lockedRegion ? '잠긴 지역' : '잠긴 단계'}</Text>
          </View>
          <Text style={[styles.subject, lockedRegion && { color: subjectColors[info.region] }]}>
            {lockedRegion ? info.subject : info.stepLabel}
          </Text>
          <Text style={styles.unlockCondition}>{info.detail}</Text>
          <LerenButton title={lockedRegion ? '지도로 돌아가기' : '알겠어요'} onPress={onClose} style={styles.returnButton} textStyle={styles.returnText} />
        </View>
      ) : (
        <>
          <Text style={styles.introduction}>{info.introduction}</Text>
          <Text style={styles.detail}>{info.detail}</Text>
          <LerenButton title="알겠어요" onPress={onClose} style={styles.confirm} />
        </>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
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
  subject: { ...TYPOGRAPHY.label, color: COLORS.muted, fontSize: 13, lineHeight: 16, minHeight: 20, marginTop: 10 },
  unlockCondition: {
    ...TYPOGRAPHY.micro, color: '#515475', fontSize: 14, lineHeight: 19,
    minHeight: 43, marginTop: 7, textAlignVertical: 'center', paddingVertical: 12,
  },
  returnButton: { minHeight: 46, marginTop: 17, borderRadius: 14, backgroundColor: '#213B80' },
  returnText: { lineHeight: 20 },
  introduction: { ...TYPOGRAPHY.body, color: COLORS.ink, fontWeight: '700', lineHeight: 23 },
  detail: { ...TYPOGRAPHY.body, color: COLORS.muted, lineHeight: 22 },
  confirm: { width: '100%', marginTop: 6 },
});
