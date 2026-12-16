/** 재로그인을 직접 선택한 경우에만 이전 회원의 화면과 세션을 정리합니다. */
import { router } from 'expo-router';
import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import LerenButton from '../common/LerenButton';
import { Notice } from './Primitives';

export default function Reauthenticate() {
  const { reauthenticate } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const restart = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await reauthenticate();
      router.replace('/login');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '다시 로그인을 준비하지 못했어요. 잠시 후 다시 시도해 주세요.');
      setBusy(false);
    }
  };
  return <>
    {!!error && <Notice tone="error">{error}</Notice>}
    <LerenButton title="다시 로그인" disabled={busy} loading={busy} onPress={restart} />
  </>;
}
