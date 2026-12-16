/** 검사·마법사·궁수 선택 화면입니다. 실제 직업 ID 조회와 변경 API를 연결합니다. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Animated, Easing, Platform, Pressable, Text, View, StyleSheet, useWindowDimensions } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import Screen from '../../components/ui/Screen';
import { returnToTab } from '../../components/ui/NavigationMotion';
import Reauthenticate from '../../components/ui/Reauthenticate';
import LerenCharacter from '../../components/common/LerenCharacter';
import LerenButton from '../../components/common/LerenButton';
import LerenCard from '../../components/common/LerenCard';
import { ApiStatus } from '../../components/ui/ApiStatus';
import { COLORS, LAYOUT, TYPOGRAPHY } from '../../constants/theme';
import { useBackend, useBackendAction } from '../../hooks/useBackend';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useBackendProfile } from '../../context/BackendProfileContext';
import { JOB_PATHS, jobsDecoder, jobChangeDecoder, initialJobDecoder, type CharacterJob } from '../../services/jobApi';
import { useAuth } from '../../context/AuthContext';

export type JobId = 'warrior' | 'mage' | 'archer';
export interface SaveJobResult { success: boolean }
// 저장이 승인되면 직업을 다시 보내지 않고 공유 프로필의 직업 코드만 대조합니다.
interface SavedJob { job: JobId; classCode: string; initial: boolean; signal: AbortSignal }
export interface JobSelectionScreenProps {
  onBack?: () => void;
  onSaveJob?: (job: JobId) => SaveJobResult | Promise<SaveJobResult>;
  onComplete?: (job: JobId) => void;
}

const JOBS: { id: JobId; name: string; description: string; image: ImageSourcePropType }[] = [
  { id: 'warrior', name: '검사', description: '검과 용기로 지식을 탐험하는 영웅', image: require('../../../assets/characters/leren_warrior.png') },
  { id: 'mage', name: '마법사', description: '지팡이와 지식으로 모험하는 영웅', image: require('../../../assets/characters/leren_mage.png') },
  { id: 'archer', name: '궁수', description: '집중과 통찰로 길을 찾는 영웅', image: require('../../../assets/characters/leren_archer.png') },
];
const findJob = (items: CharacterJob[], job: JobId) => items.find(item => {
  const code = item.classCode.toLowerCase();
  return code === job || (job === 'warrior' && item.name === '검사') ||
    (job === 'mage' && item.name === '마법사') || (job === 'archer' && item.name === '궁수');
});

/** 선택한 아이콘만 살짝 커졌다가 돌아옵니다. 저장이나 직업 목록 갱신에는 재생하지 않습니다. */
function JobIcon({ job, size, selected }: { job: typeof JOBS[number]; size: number; selected: boolean }) {
  const reduced = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (!selected || reduced) { scale.setValue(1); return; }
    scale.setValue(0.85);
    const step = (toValue: number, duration: number) => Animated.timing(scale, {
      toValue, duration, easing: Easing.bezier(0.18, 0.73, 0.2, 1),
      useNativeDriver: Platform.OS !== 'web', isInteraction: false,
    });
    const motion = Animated.sequence([step(1.06, 195), step(1, 105)]);
    motion.start();
    return () => motion.stop();
  }, [reduced, scale, selected]);

  return <Animated.View style={{ transform: [{ scale }] }}>
    <LerenCharacter source={job.image} size={size} accessibilityLabel={job.name} />
  </Animated.View>;
}

export default function JobSelectionScreen({ onBack, onSaveJob, onComplete }: JobSelectionScreenProps = {}) {
  const { preview, from } = useLocalSearchParams<{ preview?: string; from?: string }>();
  const { width } = useWindowDimensions();
  const imageSize = Math.max(40, Math.min(88, ((width >= LAYOUT.wideViewport ? LAYOUT.contentMaxWidth : width) - 2 * LAYOUT.screenPadding - 2 * LAYOUT.gap) / 3 - 10));
  const [selection, setSelection] = useState<JobId | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState<'initial' | 'change' | null>(null);
  const [saved, setSaved] = useState<SavedJob | null>(null);
  const submitting = useRef(false);
  const completed = useRef(false);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const jobs = useBackend(JOB_PATHS.list, jobsDecoder);
  const action = useBackendAction();
  const profile = useBackendProfile();
  // 저장 직후 프로필을 재조회하는 동안에도 최초 선택 화면을 변경 화면으로 바꾸지 않습니다.
  const initialSelection = saved?.initial ?? (saving === 'initial' || (profile.status === 'success' && profile.data?.characterClass === null));
  const previewOnly = preview === '1' && !initialSelection;
  const selected = JOBS.find(job => job.id === selection);
  const serverJob = selection ? findJob(jobs.data?.items ?? [], selection) : null;
  const currentCode = profile.data?.characterClass?.classCode;
  const unchanged = !onSaveJob && !!serverJob && serverJob.classCode === currentCode;
  const confirmed = !!saved && profile.status === 'success' && currentCode === saved.classCode;
  const checking = !!saved && (profile.status === 'loading' || profile.status === 'idle' || confirmed);
  const busy = saving !== null || checking || action.busy;
  const locked = busy || !!saved || signingOut;
  const { signOut } = useAuth();
  const focused = useRef<AbortController | null>(null);

  // 다른 탭으로 이동했다가 돌아온 경우에도 이전 요청은 새 화면의 이동을 결정할 수 없습니다.
  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    focused.current = controller;
    return () => {
      controller.abort();
      focused.current = null;
      setSaved(null);
    };
  }, []));

  const complete = useCallback((job: JobId, initial: boolean) => {
    if (onComplete) onComplete(job);
    else if (initial) router.replace('/home');
    else if (from === 'wardrobe' && router.canGoBack()) router.back();
    else returnToTab('/mypage');
  }, [from, onComplete]);

  // 검증은 다른 화면이 사용하는 같은 조회 결과를 기다립니다. 포커스를 잃은 화면에서는 이동하지 않습니다.
  useEffect(() => {
    if (!saved || !confirmed || saved.signal.aborted || completed.current) return;
    completed.current = true;
    complete(saved.job, saved.initial);
  }, [saved, confirmed, complete]);

  // 최초 선택을 마칠 수 없어도 로그인 세션을 종료하고 다른 계정으로 돌아갈 수 있습니다.
  const leaveOnboarding = async () => {
    if (busy || action.busy || signingOut) return;
    setSigningOut(true);
    setLogoutError('');
    try { await signOut(); router.replace('/login'); }
    catch (cause) { setLogoutError(cause instanceof Error ? cause.message : '로그아웃하지 못했어요. 다시 시도해 주세요.'); }
    finally { setSigningOut(false); }
  };

  const submit = async () => {
    const signal = focused.current?.signal;
    // 현재 직업을 다시 보내면 서버에서 착용 중인 의상까지 기본값으로 바뀔 수 있습니다.
    if (!signal || signal.aborted || !selection || submitting.current || locked || unchanged || previewOnly) return;
    submitting.current = true;
    completed.current = false;
    setSaving(initialSelection ? 'initial' : 'change');
    setError('');
    try {
      if (onSaveJob) {
        const result = await onSaveJob(selection);
        if (signal.aborted) return;
        if (!result.success) { setError('직업을 저장하지 못했습니다.'); return; }
        complete(selection, initialSelection);
      } else {
        if (!serverJob) { setError('서버에서 선택한 직업 정보를 찾을 수 없습니다.'); return; }
        if (profile.status !== 'success') { setError('회원 정보를 확인한 뒤 다시 시도해 주세요.'); return; }
        const result = initialSelection
          ? await action.run(JOB_PATHS.initial, initialJobDecoder, 'PATCH', { classCode: serverJob.classCode })
          : await action.run(JOB_PATHS.change, jobChangeDecoder, 'PATCH', { classCode: serverJob.classCode });
        // 저장된 직업은 공유 프로필에 반영하되 이탈한 화면에서 추가 검증과 이동은 하지 않습니다.
        if (result) profile.reload();
        if (signal.aborted) return;
        if (!result) { setError('직업 저장 요청에 실패했습니다.'); return; }
        setSaved({ job: selection, classCode: serverJob.classCode, initial: initialSelection, signal });
      }
    } catch {
      if (!signal.aborted) setError('직업을 저장하지 못했습니다. 다시 시도해 주세요.');
    } finally { submitting.current = false; setSaving(null); }
  };

  return <Screen title={previewOnly ? '직업 미리보기' : initialSelection ? '직업 선택' : '직업 변경'} back={!initialSelection} onBack={onBack} tabs={from === 'wardrobe' && !initialSelection} preview={previewOnly}>
    {!selected && <LerenCard title="어떤 영웅과 함께할까요?" description="마음에 드는 직업을 선택해 주세요." variant="info" />}
    {!previewOnly && <ApiStatus resource={jobs} label="직업 목록" empty={jobs.data?.items.length === 0} />}
    {!previewOnly && !saved && profile.status === 'error' && <ApiStatus resource={profile} label="회원 정보" />}
    <View style={styles.jobs}>
      {JOBS.map(job => <Pressable key={job.id} accessibilityRole="button" accessibilityLabel={`${job.name} 선택`}
        accessibilityState={{ selected: selection === job.id, disabled: locked }}
        disabled={locked} onPress={() => { setSelection(job.id); setError(''); }}
        style={[styles.job, selection === job.id && styles.selected]}>
        <JobIcon job={job} size={imageSize} selected={selection === job.id} />
        <Text style={styles.jobName}>{job.name}</Text>
      </Pressable>)}
    </View>
    {selected && !error && <LerenCard variant="info">
      <LerenCharacter source={selected.image} size={64} accessibilityLabel={`선택한 캐릭터: ${selected.name}`} />
      <Text style={styles.previewTitle}>{selected.name}</Text>
      <Text style={styles.hint}>{selected.description}</Text>
      {from === 'wardrobe' && profile.data?.characterClass && <Text style={styles.hint}>현재 직업 · {profile.data.characterClass.name}</Text>}
    </LerenCard>}
    {!previewOnly && <>
      {!!error && <LerenCard title="선택을 저장하지 못했어요"
        description={`${error}\n선택한 ${selected?.name ?? '직업'}는 그대로 유지했어요.`} variant="error" />}
      {!!action.error && <Text style={styles.hint}>{action.error}</Text>}
      {saved ? <>
        <LerenCard title="직업을 저장했어요" variant="info"
          description={checking ? '저장한 직업을 확인하고 있어요.' : profile.httpStatus === 401
            ? '새 직업을 확인하려면 다시 로그인해 주세요.' : '회원 정보에서 새 직업을 확인하지 못했어요. 다시 조회해 주세요.'} />
        {profile.httpStatus === 401 ? <Reauthenticate /> :
          <LerenButton title="직업 다시 조회" disabled={checking || signingOut} loading={checking} onPress={profile.reload} />}
      </> : action.httpStatus === 401 && profile.httpStatus !== 401 ? <Reauthenticate /> :
      <LerenButton title={unchanged ? '현재 직업이에요' : error ? '다시 저장하기' : selected ? `${selected.name}${initialSelection ? '로 모험 시작' : '로 변경하기'}` : '직업을 선택해 주세요'}
        disabled={!selection || locked || unchanged || jobs.status !== 'success' || (!onSaveJob && (!serverJob || profile.status !== 'success'))}
        loading={busy} onPress={() => { void submit(); }} />}
      {!!error && <LerenButton title="직업 다시 고르기" variant="secondary"
        onPress={() => { setSelection(null); setError(''); }} />}
      <Text style={styles.hint}>{selected ? '직업을 골라도 학습 경로와 완료 조건은 같아요.' : '직업은 나중에 마이페이지에서 바꿀 수 있어요.'}</Text>
      {initialSelection && <>
        {!!logoutError && <LerenCard title="로그아웃하지 못했어요" description={logoutError} variant="error" />}
        <LerenButton title="로그아웃" variant="secondary" disabled={busy || action.busy || signingOut} loading={signingOut} onPress={() => { void leaveOnboarding(); }} />
      </>}
    </>}
  </Screen>;
}

const styles = StyleSheet.create({
  jobs: { flexDirection: 'row', gap: LAYOUT.gap, alignItems: 'stretch' },
  job: { flex: 1, minWidth: 0, paddingHorizontal: 4, paddingVertical: 8, minHeight: 134, alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: COLORS.line, borderRadius: 16, backgroundColor: COLORS.surface },
  selected: { borderColor: COLORS.primary, backgroundColor: COLORS.soft },
  jobName: { ...TYPOGRAPHY.label, color: COLORS.ink, textAlign: 'center' },
  previewTitle: { ...TYPOGRAPHY.heading, color: COLORS.ink },
  hint: { ...TYPOGRAPHY.small, color: COLORS.muted },
});
