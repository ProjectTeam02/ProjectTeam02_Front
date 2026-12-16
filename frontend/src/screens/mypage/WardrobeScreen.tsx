
/** 구매한 코스튬을 보여 주고 장착과 함께 적용되는 직업을 확인받습니다. */
import { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { CostumeArt, CostumeShowcase, CostumeTile, costumeGrid } from '../../components/game/CostumeDisplay';
import { heroImage } from '../../constants/heroImage';
import { useLearningQuery } from '../../hooks/useLearningQuery';
import Screen from '../../components/ui/Screen';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import Reauthenticate from '../../components/ui/Reauthenticate';
import { ApiStatus } from '../../components/ui/ApiStatus';
import { Body, Heading, Empty, LinkRow, Notice } from '../../components/ui/Primitives';
import LerenButton from '../../components/common/LerenButton';
import LerenCard from '../../components/common/LerenCard';
import { useBackendAction } from '../../hooks/useBackend';
import { useBackendProfile } from '../../context/BackendProfileContext';
import { COSTUME_PATHS, costumeClassName, inventoryDecoder, equipDecoder, equipCostumePath, type Costume } from '../../services/costumeApi';
import { JOB_PATHS, jobChangeDecoder } from '../../services/jobApi';

export default function WardrobeScreen() {
  const profile = useBackendProfile();
  const inventory = useLearningQuery(COSTUME_PATHS.inventory, inventoryDecoder);
  const action = useBackendAction();
  const submitting = useRef(false);
  const [accepted, setAccepted] = useState<Costume | { baseClass: string } | null>(null);
  const [restoreJob, setRestoreJob] = useState<string | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [confirmItem, setConfirmItem] = useState<Costume | null>(null);

  const job = profile.data?.characterClass;
  const items = inventory.data?.purchasedItems ?? [];
  // 직업과 보유 목록은 따로 도착합니다. 두 조회가 끝날 때까지 장착을 다시 요청하지 않습니다.
  const ready = !!profile.data && !!inventory.data;
  const queryFailed = profile.status === 'error' || inventory.status === 'error';
  const equippedOutfit = ready ? items.find(item => (!item.classCode || item.classCode === job?.classCode)
    && inventory.data?.equipped.some(row => row.itemId === item.itemId)) : undefined;
  // 기본 의상도 보유품입니다. 구매 의상이 사라진 것만으로 성공을 판단하지 않습니다.
  const restored = accepted && 'baseClass' in accepted && job?.classCode === accepted.baseClass
    && inventory.data?.items.some(item => item.acquireType === 'DEFAULT'
      && inventory.data?.equipped.some(row => row.itemId === item.itemId)
      && profile.data?.equippedCostumes.some(row => row.itemId === item.itemId));
  const synced = !accepted || ('baseClass' in accepted ? !!restored : accepted.itemId === equippedOutfit?.itemId);
  const reload = () => { inventory.reload(); profile.reload(); };
  const canEquip = (item: Costume) => ready && synced && !action.busy
    && item.itemId !== equippedOutfit?.itemId && items.some(row => row.itemId === item.itemId);

  // 직업 변경 화면을 다녀온 뒤에는 이전 장착 성공 안내를 재사용하지 않습니다.
  useFocusEffect(useCallback(() => () => { setAccepted(null); setRestoreJob(null); }, []));

  // 서버는 현재 직업을 다시 지정할 때 그 직업의 기본 한벌옷을 장착합니다.
  // 사용자 확인 뒤 직업이 달라졌거나 요청 중이면 중복 전송하지 않습니다.
  const confirmRestore = async () => {
    if (!restoreJob || restoreJob !== job?.classCode || !equippedOutfit || !synced || submitting.current) return;
    submitting.current = true;
    setAttempted(true);
    try {
      const result = await action.run(JOB_PATHS.change, jobChangeDecoder, 'PATCH', { classCode: restoreJob });
      if (result) {
        setRestoreJob(null);
        setAccepted({ baseClass: restoreJob });
        reload();
      }
    } finally { submitting.current = false; }
  };

  const equip = (item: Costume) => {
    if (submitting.current || !canEquip(item)) return;
    setAttempted(false);
    setConfirmItem(item);
  };

  const confirmEquip = async (item: Costume) => {
    if (submitting.current || !canEquip(item)) return;
    submitting.current = true;
    setAttempted(true);
    try {
      const result = await action.run(equipCostumePath(item.itemId), equipDecoder, 'PUT');
      if (result) { setConfirmItem(null); setAccepted(item); reload(); }
    } finally { submitting.current = false; }
  };

  if (confirmItem) {
    const targetJob = costumeClassName(confirmItem.classCode);
    const changesJob = targetJob && confirmItem.classCode !== job?.classCode;
    // 긴 목록에서 연 경우에도 장착 전후의 캐릭터를 화면 위에서 바로 확인합니다.
    const current = equippedOutfit?.itemId === confirmItem.itemId;
    return <Screen key="equip" title="코스튬 장착" tabs interceptBack onBack={() => { if (!submitting.current) setConfirmItem(null); }}>
      <CostumeArt item={confirmItem} fallback={heroImage(job)} size={150} height={211} />
      <Heading>{confirmItem.name}</Heading>
      {!!confirmItem.description && <Body muted>{confirmItem.description}</Body>}
      <ApiStatus resource={profile} label="직업 조회" />
      <ApiStatus resource={inventory} label="보유 코스튬" />
      {ready && (current ? <Notice>이미 장착 중인 코스튬이에요.</Notice> : <LerenCard title="이 코스튬으로 갈아입을까요?">
        <Body>현재 장착 · {equippedOutfit?.name ?? '기본 모습'}</Body>
        <Body>변경 후 · {confirmItem.name}</Body>
        {targetJob && <Body>{changesJob ? `직업 변경 · ${job?.name ?? '현재 직업'} → ${targetJob}` : `연결 직업 · ${targetJob}`}</Body>}
      </LerenCard>)}
      {attempted && !!action.error && <Notice tone="error">{action.error}</Notice>}
      {action.httpStatus === 401 ? <Reauthenticate /> :
        <LerenButton title={current ? '장착 중' : '장착하기'} loading={action.busy} disabled={!canEquip(confirmItem)} onPress={() => void confirmEquip(confirmItem)} />}
      <LerenButton title="취소" variant="secondary" disabled={action.busy} onPress={() => setConfirmItem(null)} />
    </Screen>;
  }

  return <Screen title="내 옷장" tabs>
    <ApiStatus resource={profile} label="직업 조회" />
    <ApiStatus resource={inventory} label="보유 코스튬" />
    {accepted && <View accessibilityLiveRegion="polite">
      {synced ? <Notice tone="success">{'baseClass' in accepted ? '기본 모습으로 돌아왔어요.' : `${accepted.name} 장착이 완료됐어요.`}</Notice>
        : ready || queryFailed ? <Notice>아직 장착 상태를 확인하지 못했어요.</Notice>
        : <Notice>장착 요청이 처리됐어요. 직업과 의상을 확인하고 있어요.</Notice>}
    </View>}
    {ready && !synced && <LerenButton title="장착 상태 다시 조회" onPress={reload} />}
    {/* 장착이 확인된 뒤에만 미리보기를 표시합니다. 캐릭터 반동과 모션 줄이기는 공통 미리보기에서 처리합니다. */}
    {ready && synced && <>
      <CostumeShowcase key={equippedOutfit?.itemId ?? 'base'} item={equippedOutfit} fallback={heroImage(job)}
        title={equippedOutfit?.name ?? job?.name ?? '기본 모습'} description={equippedOutfit ? job?.name : undefined} status={equippedOutfit ? '현재 장착 중' : '기본 모습'} />
      {equippedOutfit && job && <>
        <LerenButton title="기본 모습으로 돌아가기" variant="secondary" disabled={action.busy}
          onPress={() => { setAttempted(false); setRestoreJob(job.classCode); }} />
        <ConfirmDialog visible={restoreJob === job.classCode} title="기본 모습으로 돌아갈까요?"
          message={`직업은 ${job.name} 그대로예요. ${equippedOutfit.name} 코스튬은 옷장에 남아요.`}
          confirmLabel="기본 모습 적용" busy={action.busy}
          onCancel={() => { if (!submitting.current) setRestoreJob(null); }} onConfirm={() => void confirmRestore()}>
          {attempted && !!action.error && <Notice tone="error">{action.error}</Notice>}
          {action.httpStatus === 401 && <Reauthenticate />}
        </ConfirmDialog>
      </>}
      <LinkRow title="현재 직업" subtitle={(job?.name ?? '직업 선택') + ' · 변경하기'} onPress={() => router.push({ pathname: '/jobs', params: { from: 'wardrobe' } })} />
      <Heading>보유 코스튬 · {items.length}개</Heading>
      {items.length === 0 && <Empty title="보유한 코스튬이 없어요" description="상점에서 구매한 코스튬이 이곳에 표시돼요." />}
      <View style={costumeGrid.row}>{items.map(item => {
        const equipped = equippedOutfit?.itemId === item.itemId;
        return <CostumeTile key={item.itemId} item={item} equipped={equipped} label={equipped ? '장착 중' : '장착하기 ›'} onPress={() => equip(item)} />;
      })}</View>
    </>}
    <LinkRow title="코스튬 상점" subtitle="새로운 코스튬 둘러보기" onPress={() => router.push('/shop')} />
  </Screen>;
}
