/** 학습 시작 시간을 오전·오후, 시, 분으로 골라 확인합니다. 취소할 때는 원래 설정을 유지합니다. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Pressable from '../../components/common/MotionPressable';
import BottomSheet from '../../components/ui/BottomSheet';
import LerenButton from '../../components/common/LerenButton';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';

const padded = (value: number) => String(value).padStart(2, '0');

/** 한국 시간 자정부터 지난 분을 화면과 스크린 리더에 같은 형식으로 표시합니다. */
export function displayReminderTime(time: number) {
  return `${time < 720 ? '오전' : '오후'} ${Math.floor(time / 60) % 12 || 12}:${padded(time % 60)}`;
}

export default function ReminderTimePicker({ initialTime, onCancel, onConfirm }: {
  initialTime: number;
  onCancel: () => void;
  onConfirm: (time: number) => void;
}) {
  const [time, setTime] = useState(initialTime);
  const [selectMinutes, setSelectMinutes] = useState(false);
  const period = Math.floor(time / 720);
  const hour = Math.floor(time / 60) % 12 || 12;
  const minute = time % 60;

  // 시를 고른 뒤 바로 분 선택으로 넘어갑니다. 기존 분은 직접 바꾸기 전까지 그대로 둡니다.
  const choose = (value: number) => {
    if (selectMinutes) { setTime(time - minute + value); return; }
    setTime(period * 720 + (value % 12) * 60 + minute);
    setSelectMinutes(true);
  };

  // 닫기·뒤로가기 모두 확인 전 임시 선택을 버립니다.
  return <BottomSheet visible title="학습 시작 시간" onClose={onCancel}>
    <View style={s.row}>
      <View style={s.period}>
        {['오전', '오후'].map((label, index) => (
          <Pressable key={label} accessibilityRole="button" accessibilityLabel={label}
            accessibilityState={{ selected: period === index }} style={[s.cell, period === index && s.selected]}
            onPress={() => setTime(index * 720 + time % 720)}>
            <Text style={[s.value, period === index && s.on]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="시 선택" accessibilityValue={{ text: `${hour}시` }}
        accessibilityState={{ selected: !selectMinutes }} onPress={() => setSelectMinutes(false)}
        style={[s.part, !selectMinutes && s.highlight]}>
        <Text style={s.digits}>{padded(hour)}</Text>
      </Pressable>
      <Text style={s.digits}>:</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="분 선택" accessibilityValue={{ text: `${minute}분` }}
        accessibilityState={{ selected: selectMinutes }} onPress={() => setSelectMinutes(true)}
        style={[s.part, selectMinutes && s.highlight]}>
        <Text style={s.digits}>{padded(minute)}</Text>
      </Pressable>
    </View>
    <Text style={s.hint} accessibilityLiveRegion="polite">{selectMinutes ? '분을 선택해 주세요.' : '시를 선택해 주세요.'}</Text>
    <View style={s.grid}>
      {Array.from({ length: 12 }, (_, i) => {
        const value = selectMinutes ? i * 5 : i + 1;
        const selected = value === (selectMinutes ? minute : hour);
        return <Pressable key={i} accessibilityRole="button" accessibilityState={{ selected }}
          accessibilityLabel={`${value}${selectMinutes ? '분' : '시'}`} onPress={() => choose(value)} style={s.slot}>
          <View style={[s.cell, selected && s.selected]}>
            <Text style={[s.value, selected && s.on]}>{selectMinutes ? padded(value) : value}</Text>
          </View>
        </Pressable>;
      })}
    </View>
    {/* 빠른 선택 사이의 분도 설정할 수 있게 자정 경계를 포함해 1분씩 조정합니다. */}
    <View style={s.row}>
      {[-1, 1].map(step => <Pressable key={step} accessibilityRole="button" style={[s.cell, s.flex]}
        accessibilityLabel={step < 0 ? '1분 앞당기기' : '1분 늦추기'}
        onPress={() => { setSelectMinutes(true); setTime(value => (value + step + 1440) % 1440); }}>
        <Text style={s.value}>{step < 0 ? '− 1분' : '+ 1분'}</Text>
      </Pressable>)}
    </View>
    <View style={s.row}>
      <LerenButton title="취소" variant="secondary" style={s.flex} onPress={onCancel} />
      <LerenButton title="시간 적용" style={s.flex} onPress={() => onConfirm(time)} />
    </View>
  </BottomSheet>;
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1, width: undefined },
  period: { flex: 1, gap: 4 },
  part: { flex: 1, justifyContent: 'center', alignItems: 'center', minHeight: 72, borderRadius: 12, backgroundColor: '#F4F6FA' },
  highlight: { backgroundColor: COLORS.soft, borderWidth: 1, borderColor: COLORS.primary },
  digits: { ...TYPOGRAPHY.title, color: COLORS.primary, fontSize: 30, lineHeight: 42, fontVariant: ['tabular-nums'] },
  hint: { ...TYPOGRAPHY.small, color: COLORS.muted },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  slot: { width: '25%', padding: 2 },
  cell: { minHeight: 44, borderRadius: 10, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F4F6FA' },
  selected: { backgroundColor: COLORS.primary },
  value: { ...TYPOGRAPHY.label, color: COLORS.primary },
  on: { color: COLORS.surface },
});
