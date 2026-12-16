/** Figma 21-01~21-07: 서울 기준 학습 달력과 실제 일정 CRUD. */
import { useEffect, useRef, useState } from 'react';
import { Text, StyleSheet } from 'react-native';
import Pressable from '../../components/common/MotionPressable';
import { router } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import Screen from '../../components/ui/Screen';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import Reauthenticate from '../../components/ui/Reauthenticate';
import { Notice } from '../../components/ui/Primitives';
import { ApiStatus } from '../../components/ui/ApiStatus';
import LerenButton from '../../components/common/LerenButton';
import LerenIcon from '../../components/common/LerenIcon';
import { CalendarStats, MonthlyCalendar, CalendarEmpty, CalendarDayDetail, CalendarPlanForm, CalendarDeleteDialog, DaySummary, Panel, type Draft } from '../../components/calendar/CalendarViews';
import { useBackend, useBackendAction } from '../../hooks/useBackend';
import { useLearningQuery } from '../../hooks/useLearningQuery';
import { useAuth } from '../../context/AuthContext';
import { BackendError, PATHS, monthDecoder, planDecoder, deletedDecoder } from '../../services/backend';
import { calendarDayDecoder, createCalendarPlan, type CalendarPlan, type PlanConfirmation } from '../../services/calendarApi';
import { LEARNING_PATHS, topicsDecoder, stagesDecoder, type Topic } from '../../services/learningApi';
import { selectCalendarStage } from '../../services/calendarTargets';
import { dateLabel, goalValid, previewDates, seoulToday, validDate } from '../../services/calendarUtils';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';

// 중복을 의도한 새 등록과 저장 결과가 모호한 요청의 재시도는 서로 다른 동작이다.
const creationDialogs = {
  existing: { title: '같은 일정이 이미 있어요', message: '같은 날짜에 학습 대상과 목표가 같은 일정이 있어요. 하나 더 추가할까요?', confirmLabel: '하나 더 추가' },
  unconfirmed: { title: '아직 새 일정이 보이지 않아요', message: '목록을 한 번 더 확인하고 일정이 없으면 같은 저장 요청을 다시 보낼게요.', confirmLabel: '저장 다시 시도' },
  conflict: { title: '이전 요청으로 저장할 수 없어요', message: '이전 일정이 삭제됐거나 요청 내용이 달라졌어요. 지금 작성한 내용으로 새 일정을 등록할까요?', confirmLabel: '새 일정으로 등록' },
};

export default function CalendarScreen() {
  const { session } = useAuth();
  const creating = useRef<AbortController | null>(null);
  const [creatingPlan, setCreatingPlan] = useState(false);
  const [createExpired, setCreateExpired] = useState(false);
  const [confirmCreate, setConfirmCreate] = useState<PlanConfirmation | null>(null);
  // 세션 교체 시 루트에서 화면도 교체된다. 조회가 늦게 끝나도 이전 화면이 생성 요청을 보내지 않게 한다.
  useEffect(() => () => { creating.current?.abort(); }, []);
  const [date,setDate]=useState(seoulToday);
  const [month,setMonth]=useState(()=>date.slice(0,7));
  const [detail,setDetail]=useState(false);
  const [draft,setDraft]=useState<Draft|null>(null);
  const [confirmDelete,setConfirmDelete]=useState(false);
  const [notice,setNotice]=useState<{title:string;description?:string}|null>(null);
  const [validation,setValidation]=useState('');
  const [attempted,setAttempted]=useState(false);
  const [original,setOriginal]=useState<Draft|null>(null);
  const [discard,setDiscard]=useState<{navigate?:()=>void}|null>(null);
  const approvedTab=useRef<(()=>void)|undefined>(undefined);
  // 창과 입력 화면을 모두 닫은 뒤 승인한 탭으로 한 번만 이동합니다.
  useEffect(()=>{
    if (draft || !approvedTab.current) return;
    const navigate=approvedTab.current;
    approvedTab.current=undefined;
    navigate();
  },[draft]);
  const monthly=useLearningQuery(`${PATHS.calendar}?month=${month}`,monthDecoder);
  const daily=useLearningQuery(`${PATHS.calendar}/days/${date}`,calendarDayDecoder);
  const [firstPreview,secondPreview]=previewDates(monthly.data?.days??[],date,seoulToday());
  const preview1=useLearningQuery(firstPreview?`${PATHS.calendar}/days/${firstPreview}`:null,calendarDayDecoder);
  const preview2=useLearningQuery(secondPreview?`${PATHS.calendar}/days/${secondPreview}`:null,calendarDayDecoder);
  const topics=useBackend(draft?LEARNING_PATHS.topics:null,topicsDecoder);
  const stages=useBackend(draft?.topicId?LEARNING_PATHS.stages(draft.topicId):null,stagesDecoder);
  const action=useBackendAction();
  const busy=action.busy||creatingPlan;
  const refresh=()=>{monthly.reload();daily.reload();preview1.reload();preview2.reload();};
  const clearErrors=()=>{setValidation('');setAttempted(false);};
  const changeDate=(d:string)=>{setDate(d);setMonth(d.slice(0,7));setNotice(null);clearErrors();};
  const openDetail=(d:string)=>{changeDate(d);setDetail(true);};
  // 편집 중 날짜를 바꾸더라도 삭제 안내와 변경 비교에는 원래 일정을 사용합니다.
  const openForm=(p?:CalendarPlan)=>{
    setNotice(null);clearErrors();setConfirmDelete(false);
    const target=p?.topic&&(p.stageId||p.conceptId)?{topicId:p.topic.topicId,stageId:p.stageId,conceptId:p.conceptId,label:p.stage?.title??p.concept?.title??'기존 학습 대상'}:null;
    const initial:Draft={id:p?.planId??null,date:p?.scheduledDate??date,goal:p?.goal??'',planType:p?.planType==='REVIEW'?'REVIEW':'NEW_LEARNING',topicId:p?.topic?.topicId??null,topicTitle:p?.topic?.title??'',target};
    setOriginal(initial);
    setDraft(initial);
  };
  const updateDraft=(d:Draft)=>{if(!busy){setDraft(d);clearErrors();}};
  // 다른 주제로 바꿀 때만 이전 단계를 해제하고, 같은 주제를 다시 누르면 선택을 유지한다.
  const chooseTopic=({topicId,title}:Topic)=>{if(draft&&draft.topicId!==topicId)updateDraft({...draft,topicId,topicTitle:title,target:null});};
  const chooseStage=(id:string)=>{
    if(!draft?.topicId||busy)return;
    const target=selectCalendarStage(draft.topicId,id,stages.data);
    if(target)updateDraft({...draft,target});
  };
  const cancel=()=>{if(!busy){setDraft(null);setConfirmDelete(false);setCreateExpired(false);clearErrors();}};
  // 입력 전에는 바로 돌아가고 변경 사항이 있을 때만 실수로 사라지지 않게 확인합니다.
  const leaveForm=(navigate?:()=>void)=>{
    if (busy || !draft) return;
    const changed=draft.date!==original?.date || draft.goal!==original?.goal || draft.planType!==original?.planType
      || draft.topicId!==original?.topicId || draft.target?.stageId!==original?.target?.stageId
      || draft.target?.conceptId!==original?.target?.conceptId;
    if (changed) setDiscard({navigate});
    else if (navigate) navigate();
    else cancel();
  };
  const discardDraft=()=>{
    if (busy || !discard) return;
    approvedTab.current=discard.navigate;
    setDiscard(null);
    cancel();
  };
  const save=async(confirmed?:PlanConfirmation)=>{
    if(!draft||busy||creating.current||!session)return;
    clearErrors();
    if(!validDate(draft.date)){setValidation('유효한 학습 날짜를 선택해 주세요.');return;}
    if(!goalValid(draft.goal)){setValidation('나의 목표는 1~30자로 입력해 주세요.');return;}
    const target=draft.target;
    if(!target||target.topicId!==draft.topicId||(!target.stageId&&!target.conceptId)){setValidation('학습 주제와 단계를 선택해 주세요.');return;}
    const body={scheduledDate:draft.date,goal:draft.goal.trim(),planType:draft.planType,topicId:target.topicId,stageId:target.stageId,conceptId:target.conceptId};
    const saved=(scheduledDate:string,recovered=false)=>{
      changeDate(scheduledDate);setDraft(null);setDetail(false);refresh();
      setNotice({title:`${dateLabel(scheduledDate)} ${recovered?'일정이 이미 저장돼 있어요.':'일정을 저장했어요.'}`});
    };
    if(draft.id){
      setAttempted(true);
      const result=await action.run(`${PATHS.plans}/${encodeURIComponent(draft.id)}`,planDecoder,'PATCH',body);
      if(result)saved(result.scheduledDate);
      return;
    }
    // 조회와 등록을 하나의 작업으로 잠가 연속 탭으로 POST가 두 번 실행되지 않게 한다.
    const controller = new AbortController();
    creating.current = controller;
    setCreatingPlan(true);
    setConfirmCreate(null);
    try {
      const result = await createCalendarPlan(session, body, controller.signal, randomUUID, confirmed);
      if (controller.signal.aborted) return;
      if ('confirm' in result) setConfirmCreate(result.confirm);
      else saved(result.plan.scheduledDate,result.recovered);
    } catch (cause) {
      if (controller.signal.aborted) return;
      setCreateExpired(cause instanceof BackendError && cause.status === 401);
      setValidation(cause instanceof Error ? cause.message : '일정을 확인하지 못했어요.');
    } finally {
      if (creating.current === controller) { creating.current = null; setCreatingPlan(false); }
    }
  };
  const remove=async()=>{
    if(!draft?.id||action.busy)return;
    setAttempted(true);setValidation('');
    const result=await action.run(`${PATHS.plans}/${encodeURIComponent(draft.id)}`,deletedDecoder,'DELETE');
    if(result){const deletedDate=draft.date;/* 수정 중 날짜를 바꿔도 삭제 대상은 기존 일정 날짜입니다. */
      changeDate(original?.date??deletedDate);setDraft(null);setConfirmDelete(false);setDetail(false);refresh();setNotice({title:`${dateLabel(original?.date??deletedDate)} 일정을 삭제했어요.`,description:'완료한 학습 기록은 그대로 남아 있어요.'});}
  };
  const error=validation||(attempted?action.error:'');
  // 편집·날짜별 상세는 같은 달력 경로에 있으므로 시스템 뒤로가기도 먼저 월간 목록을 복원합니다.
  if(draft)return <Screen title={draft.id?'학습 일정 수정':'학습 일정 추가'} tabs interceptBack onBack={()=>leaveForm()}
    onTabPress={(_path,navigate)=>leaveForm(navigate)}>
    <ConfirmDialog visible={!!discard} title="일정 작성을 그만할까요?" message="저장하지 않은 변경 사항이 사라져요."
      cancelLabel="계속 작성" confirmLabel="저장하지 않고 나가기" onCancel={()=>setDiscard(null)} onConfirm={discardDraft} />
    <ConfirmDialog visible={!!confirmCreate} busy={busy} stacked
      {...creationDialogs[confirmCreate ?? 'unconfirmed']} cancelLabel="작성 화면으로"
      onCancel={()=>setConfirmCreate(null)} onConfirm={()=>{if(confirmCreate)void save(confirmCreate);}} />
    {createExpired || (attempted && action.httpStatus===401) ? <>
      <Notice tone="error">{error}</Notice>
      <Reauthenticate />
    </> : <>
      <CalendarPlanForm key={draft.id??'new'} draft={draft} topics={topics} stages={stages} busy={busy} error={confirmDelete?'':error} onChange={updateDraft} onTopic={chooseTopic} onStage={chooseStage} onSave={()=>void save()} onCancel={()=>leaveForm()} onDelete={()=>{clearErrors();setConfirmDelete(true);}}/>
      <CalendarDeleteDialog visible={confirmDelete} busy={action.busy} error={error} onConfirm={()=>void remove()} onCancel={()=>{if(!action.busy){setConfirmDelete(false);clearErrors();}}}/>
    </>}
  </Screen>;
  if(detail)return <Screen title={`${dateLabel(date)}의 학습`} tabs interceptBack onBack={()=>setDetail(false)}>
    <ApiStatus resource={daily} label="날짜별 학습 기록"/>
    {daily.data?<CalendarDayDetail day={daily.data} onBack={()=>setDetail(false)}/>:<LerenButton title="달력으로 돌아가기" variant="secondary" onPress={()=>setDetail(false)}/>}
  </Screen>;
  const empty=monthly.status==='success'&&!!monthly.data&&monthly.data.days.every(d=>d.completedCount===0&&d.scheduledCount===0);
  return <Screen title="학습 달력" tabs right={
    <Pressable accessibilityRole="button" accessibilityLabel="학습 알림 설정" hitSlop={6}
      style={s.reminders} onPress={() => router.push('/notifications')}>
      <LerenIcon name="Bell" size={22} />
    </Pressable>
  }>
    <ApiStatus resource={monthly} label="월별 달력"/>
    {monthly.data&&!empty&&<CalendarStats left={`${monthly.data.completedDayCount}일`} leftLabel="이번 달 학습" right={`${monthly.data.streakDays}일`} rightLabel="연속 학습"/>}
    <MonthlyCalendar month={month} date={date} days={monthly.data?.days} onMonth={m=>{if(m!==month)changeDate(`${m}-01`);}} onDate={changeDate}/>
    {notice&&<Panel><Text style={s.title}>{notice.title}</Text>{notice.description&&<Text style={s.body}>{notice.description}</Text>}</Panel>}
    <ApiStatus resource={daily} label="날짜별 기록"/>
    {empty&&daily.status==='success'&&daily.data&&daily.data.learningRecords.length===0&&daily.data.schedules.length===0?<CalendarEmpty onAdd={()=>openForm()}/>:<>
      {daily.data&&<DaySummary day={daily.data} onDetail={()=>openDetail(date)} onEdit={openForm}/>}
      {daily.data&&daily.data.learningRecords.length===0&&daily.data.schedules.length===0&&<Text style={s.body}>{dateLabel(date)}에는 학습 기록이나 예정 일정이 없어요.</Text>}
      {firstPreview&&<><ApiStatus resource={preview1} label={`${dateLabel(firstPreview)} 기록`}/>{preview1.data&&<DaySummary day={preview1.data} onDetail={()=>openDetail(firstPreview)} onEdit={openForm}/>}</>}
      {secondPreview&&<><ApiStatus resource={preview2} label={`${dateLabel(secondPreview)} 기록`}/>{preview2.data&&<DaySummary day={preview2.data} onDetail={()=>openDetail(secondPreview)} onEdit={openForm}/>}</>}
      <LerenButton title="학습 일정 추가" onPress={()=>openForm()}/>
    </>}
  </Screen>;
}
const s=StyleSheet.create({
  title:{...TYPOGRAPHY.label,color:COLORS.ink},
  body:{...TYPOGRAPHY.small,color:COLORS.muted},
  reminders:{width:36,height:36,alignItems:'center',justifyContent:'center'},
});
