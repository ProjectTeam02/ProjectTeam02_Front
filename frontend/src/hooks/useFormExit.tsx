/** 알림·프로필 편집 중에는 뒤로가기, 취소, 하단 탭 이동에 같은 저장 확인 창을 사용합니다. */
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import BottomSheet from '../components/ui/BottomSheet';
import LerenButton from '../components/common/LerenButton';
import { Body } from '../components/ui/Primitives';

interface FormExitOptions {
  changed: boolean;
  busy: boolean;
  saveDisabled?: boolean;
  title: string;
  onSave: () => Promise<boolean>;
  onLeave: () => void;
  onDiscard?: () => void;
  error?: string;
}

export function useFormExit({ changed, busy, saveDisabled, title, onSave, onLeave, onDiscard, error }: FormExitOptions) {
  const [phase, setPhase] = useState<'editing' | 'confirm' | 'saving' | 'approved'>('editing');
  const destination = useRef<(() => void) | null>(null);
  const saving = busy || phase === 'saving';

  // 편집 화면으로 다시 돌아오면 이전에 승인한 목적지는 폐기합니다.
  useFocusEffect(useCallback(() => {
    setPhase('editing');
    return () => { destination.current = null; };
  }, []));

  // 확인 창이 사라지고 뒤로가기 차단도 해제된 다음 승인된 이동만 수행합니다.
  useEffect(() => {
    if (phase !== 'approved') return;
    const navigate = destination.current;
    destination.current = null;
    navigate?.();
  }, [phase]);

  const requestExit = (navigate: () => void = onLeave) => {
    if (saving || destination.current || phase !== 'editing') return;
    if (!changed) { navigate(); return; }
    destination.current = navigate;
    setPhase('confirm');
  };
  const cancel = () => {
    if (saving) return;
    destination.current = null;
    setPhase('editing');
  };
  const saveAndExit = async () => {
    const navigate = destination.current;
    if (!navigate || saving || saveDisabled) return;
    setPhase('saving');
    const success = await onSave();
    if (destination.current !== navigate) return;
    if (!success) destination.current = null;
    setPhase(success ? 'approved' : 'editing');
  };
  const discard = () => {
    if (!destination.current || saving) return;
    onDiscard?.();
    setPhase('approved');
  };
  const screenProps = {
    interceptBack: (changed || saving) && phase !== 'approved',
    onBack: () => requestExit(),
    onTabPress: (_path: string, navigate: () => void) => requestExit(navigate),
  };
  const dialog = <BottomSheet visible={phase === 'confirm' || phase === 'saving'} title={title} busy={saving} onClose={cancel}>
    <Body muted>{error || '저장하지 않고 나가면 변경한 내용이 사라져요.'}</Body>
    <LerenButton title="저장하고 나가기" onPress={saveAndExit} loading={saving} disabled={saving || saveDisabled} />
    <LerenButton title="계속 수정하기" variant="secondary" disabled={saving} onPress={cancel} />
    <LerenButton title="저장하지 않고 나가기" variant="secondary" disabled={saving} onPress={discard} />
  </BottomSheet>;
  return { screenProps, dialog, requestExit };
}
