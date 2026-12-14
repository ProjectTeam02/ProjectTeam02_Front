/** 실제 대화·메시지·한도를 조회하고 AI가 준비된 경우에만 전송합니다. 예시 답변으로 대체하지 않습니다. */
import { useRef, useState, type ComponentRef } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View, type ScrollView } from 'react-native';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import Screen from '../../components/ui/Screen';
import { Body, Chip, Heading, LinkRow, Notice, Row } from '../../components/ui/Primitives';
import { ApiStatus } from '../../components/ui/ApiStatus';
import LerenButton from '../../components/common/LerenButton';
import LerenInput from '../../components/common/LerenInput';
import LerenCard from '../../components/common/LerenCard';
import LerenIcon from '../../components/common/LerenIcon';
import TutorHourglass from './TutorHourglass';
import { uniqueTutorReferences, withoutTutorCitationIds, type TutorReference } from './tutorReferences';
import { useBackend, useBackendAction } from '../../hooks/useBackend';
import { conceptDecoder, isLearningId, LEARNING_PATHS } from '../../services/learningApi';
import { TUTOR_MESSAGES_PATH } from '../../services/aiRequestPolicy';
import { PATHS, conversationsDecoder, conversationDecoder, messagesDecoder, answerDecoder, usageDecoder, dependenciesDecoder, type TutorConversation } from '../../services/backend';

export default function TutorScreen() {
  const params = useLocalSearchParams<{ question?: string; concept?: string; conceptId?: string; stageId?: string }>();
  const question = typeof params.question === 'string' ? params.question : '';
  const concept = typeof params.concept === 'string' ? params.concept : undefined;
  const conceptId = isLearningId(params.conceptId) ? params.conceptId : undefined;
  const stageId = isLearningId(params.stageId) ? params.stageId : undefined;
  // 카드나 자유 질문 탭을 다시 열면 새 진입 경로에 맞춰 초안과 대화 선택을 초기화합니다.
  return <TutorChat key={JSON.stringify([conceptId, stageId, concept, question])} {...{ question, concept, conceptId, stageId }} />;
}

function TutorChat({ question: initialQuestion, concept, conceptId, stageId }: {
  question: string; concept?: string; conceptId?: string; stageId?: string;
}) {
  const [showHistory, setShowHistory] = useState(false);
  const [openedFromHistory, setOpenedFromHistory] = useState(false);
  const [input, setInput] = useState(initialQuestion);
  const [selectedConversation, setSelectedConversation] = useState<TutorConversation | null>(null);
  const [conversationPage, setConversationPage] = useState(1);
  const [messagePage, setMessagePage] = useState(1);
  const [notice, setNotice] = useState('');
  const [sendingQuestion, setSendingQuestion] = useState('');
  const sending = useRef(false);
  const messageScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const revealLatest = useRef(false);
  const request = useRef<{ conversation: string; question: string; id: string } | null>(null);
  const beforeHistory = useRef<{
    conversation: TutorConversation | null;
    input: string;
    messagePage: number;
    notice: string;
    request: typeof request.current;
  } | null>(null);
  const conversation = selectedConversation?.conversationId;
  const activeConceptId = selectedConversation ? selectedConversation.contextConceptId : conceptId;
  const activeStageId = selectedConversation ? selectedConversation.contextStageId : stageId;
  const fromSameConcept = (activeConceptId ?? undefined) === conceptId;
  const storedConcept = useBackend(!fromSameConcept && isLearningId(activeConceptId) ? LEARNING_PATHS.concept(activeConceptId) : null, conceptDecoder);
  const activeConceptTitle = (fromSameConcept ? concept : undefined) ?? storedConcept.data?.title;
  const conversations = useBackend(`${PATHS.conversations}?page=${conversationPage}&pageSize=10`, conversationsDecoder);
  const messages = useBackend(conversation ? `${PATHS.conversations}/${conversation}/messages?page=${messagePage}&pageSize=20` : null, messagesDecoder);
  const usage = useBackend(PATHS.usage, usageDecoder);
  const health = useBackend('/api/v1/health/dependencies', dependenciesDecoder);
  const action = useBackendAction();
  const openHistory = () => {
    beforeHistory.current ??= {
      conversation: selectedConversation, input, messagePage, notice, request: request.current,
    };
    setShowHistory(true);
  };
  const closeHistory = () => {
    const previous = beforeHistory.current;
    // 저장된 채팅을 열었다가 목록을 닫으면 목록을 열기 직전 채팅과 작성 중인 질문을 복원합니다.
    if (previous && openedFromHistory) {
      setSelectedConversation(previous.conversation);
      setInput(previous.input);
      setMessagePage(previous.messagePage);
      setNotice(previous.notice);
      request.current = previous.request;
    }
    beforeHistory.current = null;
    setOpenedFromHistory(false);
    setShowHistory(false);
  };
  const select = (room: TutorConversation, fromHistory = false) => {
    if (action.busy) return;
    if (!sending.current) revealLatest.current = false;
    setOpenedFromHistory(fromHistory);
    setSelectedConversation(room); setMessagePage(1); setShowHistory(false); setNotice(''); request.current = null;
  };
  const create = async () => {
    const result = await action.run(PATHS.conversations, conversationDecoder, 'POST', conceptId
      ? { entryPoint: 'CONCEPT', contextConceptId: conceptId, ...(stageId && { contextStageId: stageId }) }
      : { entryPoint: 'NAV' });
    if (result) { select(result, showHistory); setConversationPage(1); conversations.reload(); setNotice('새 대화를 시작했어요.'); }
    return result;
  };
  const send = async () => {
    const question = input.trim();
    if (!question || question.length > 4000 || sending.current || action.busy || health.data?.fastapi !== 'CONNECTED' || !usage.data || usage.data.remaining <= 0) return;
    // 첫 대화 생성부터 질문 전송까지 한 요청으로 표시해 중간 상태에서도 모래시계가 유지됩니다.
    sending.current = true;
    revealLatest.current = true;
    setSendingQuestion(question);
    setNotice('');
    try {
      const room = selectedConversation ?? await create();
      if (!room) return;
      const roomId = room.conversationId;
      // 응답이 유실된 같은 질문은 기존 식별자로 다시 전송해 서버 중복 기록을 피합니다.
      if (request.current?.question !== question || request.current.conversation !== roomId) request.current = { conversation: roomId, question, id: `app-${Date.now()}-${Math.random().toString(36).slice(2)}` };
      setNotice('');
      // 대화 목록에서 다시 열어도 현재 URL이 아니라 선택한 대화의 개념으로 질문합니다.
      const context = room.entryPoint === 'CONCEPT' && isLearningId(room.contextConceptId)
        ? { entryPoint: 'CONCEPT', conceptId: room.contextConceptId,
            ...(isLearningId(room.contextStageId) && { stageId: room.contextStageId }) }
        : undefined;
      const result = await action.run(TUTOR_MESSAGES_PATH, answerDecoder, 'POST', {
        conversationId: roomId, question, modelTier: 'BASIC', clientMessageId: request.current.id, ...(context && { context }),
      });
      messages.reload(); usage.reload();
      if (result) {
        setInput('');
        request.current = null;
        setNotice('답변이 도착했어요.');
        setMessagePage(Math.max(1, Math.ceil(((messages.data?.total ?? 0) + (result.duplicate ? 0 : 2)) / 20)));
      }
    } finally {
      sending.current = false;
      setSendingQuestion('');
    }
  };
  // 새 질문과 대기 표시가 긴 대화 아래에 가려지지 않도록 전송 흐름에서만 끝으로 이동합니다.
  const revealNewMessage = () => {
    if (!revealLatest.current || showHistory) return;
    messageScroll.current?.scrollToEnd({ animated: false });
    if (!sending.current && messages.status !== 'loading') revealLatest.current = false;
  };
  const isSending = Boolean(sendingQuestion);
  const canSend = !isSending && !action.busy && !!input.trim() && input.trim().length <= 4000
    && health.data?.fastapi === 'CONNECTED' && !!usage.data && usage.data.remaining > 0;
  const visibleMessages = messages.data?.items ?? [];
  const latestMessage = visibleMessages[visibleMessages.length - 1];
  const latestQuestion = [...visibleMessages].reverse().find(message => message.role === 'USER');
  // 서버가 같은 질문의 대기 말풍선을 이미 내려줬다면 임시 말풍선은 중복으로 그리지 않습니다.
  const showPendingReply = isSending && !(latestMessage?.status === 'PENDING' && latestQuestion?.content === sendingQuestion);
  const composer = <>
    <Row style={s.composeRow}>
      <View style={s.field}><LerenInput label="메시지" value={input} onChangeText={setInput}
        placeholder="궁금한 내용을 입력해 주세요" editable={!isSending && !action.busy} /></View>
      <LerenButton title="전송" style={s.send} disabled={!canSend} onPress={send} />
    </Row>
    {input.length > 4000 && <Body muted>메시지는 최대 4000자까지 보낼 수 있어요.</Body>}
    {usage.data && <Body muted>오늘 남은 질문 {usage.data.remaining} / {usage.data.dailyLimit}회</Body>}
  </>;
  const backWithinTutor = showHistory || openedFromHistory ? closeHistory : undefined;
  return <Screen title="AI 튜터" tabs onBack={backWithinTutor} footer={!showHistory ? composer : undefined}
    scrollRef={messageScroll} onContentSizeChange={revealNewMessage}
    right={<Pressable accessibilityRole="button" accessibilityLabel="대화 목록" onPress={showHistory ? closeHistory : openHistory}>
      <Image source={tutorHeader} resizeMode="contain" style={s.headerImage} />
    </Pressable>}>
    {showHistory ? <>
      <Heading>나의 대화</Heading><ApiStatus resource={conversations} label="대화 목록" empty={conversations.data?.total === 0} />
      {conversations.data?.items.map((c, i) => <LinkRow key={c.conversationId} title={`대화 ${(conversationPage - 1) * 10 + i + 1}${conversation === c.conversationId ? ' · 선택됨' : ''}`} subtitle={new Date(c.createdAt).toLocaleString('ko-KR')} onPress={() => {
        if (action.busy) return;
        if (conversation !== c.conversationId) setInput('');
        select(c, true);
      }} />)}
      {(conversationPage > 1 || (conversations.data?.total ?? 0) > 10) && <Row><LerenButton title="이전 대화" style={s.page} variant="secondary" disabled={conversationPage <= 1 || action.busy} onPress={() => setConversationPage(p => p - 1)} /><LerenButton title="다음 대화" style={s.page} variant="secondary" disabled={!conversations.data || conversationPage * 10 >= conversations.data.total || action.busy} onPress={() => setConversationPage(p => p + 1)} /></Row>}
      <LerenButton title="새 대화 시작하기" disabled={action.busy} loading={action.busy} onPress={create} />
    </> : <>
      {!conversation && !isSending && <View style={s.welcome}>
        <Image source={tutor} resizeMode="contain" style={s.friend} accessibilityLabel="책을 든 AI 튜터" />
        <View style={s.welcomeBubble}>
          <Text style={s.speaker}>{activeConceptTitle ? `${activeConceptTitle}에서 이어진 질문` : '경제 개념 질문'}</Text>
          <Body>{activeConceptTitle ? '학습 내용과 방금 본 문항을 함께 살펴볼게요.' : '궁금한 개념의 표현을 쉽게 풀어 함께 생각해요.'}</Body>
        </View>
      </View>}
      {(activeConceptTitle || activeConceptId) && <LerenCard variant="info" title={activeConceptTitle ? `학습 맥락 · ${activeConceptTitle}` : '학습 맥락'}>
        {isLearningId(activeStageId) && <LinkRow title="연결된 학습 확인" onPress={() => router.navigate({ pathname: '/lesson', params: { stageId: activeStageId } })} />}
      </LerenCard>}
      {conversation && <>
        <ApiStatus resource={messages} label="대화 내용" empty={messages.data?.total === 0} />
        {messages.data?.items.map((m, index, list) => {
          const mine = m.role === 'USER';
          const content = mine ? m.content : withoutTutorCitationIds(m.content);
          const previous = list.slice(0, index).reverse().find(message => message.role === 'USER');
          return <View key={m.messageId} style={[s.message, mine && s.mine]}>
            {!mine && <Image source={tutor} resizeMode="contain" style={s.avatar} accessibilityLabel="AI 튜터" />}
            <View style={[s.bubble, mine && s.myBubble]}><Text style={s.speaker}>{mine ? '나' : 'AI 튜터'}</Text>
              {!!content && <Body>{content}</Body>}
              {m.status === 'FAILED' && <Body muted>답변을 받지 못했어요.</Body>}
              {!mine && m.status === 'PENDING' && <TutorReplyPlaceholder />}
              {!mine && !!content && !m.sources.length && m.status !== 'PENDING' && <>
                <Body muted>이 답변에 첨부된 출처가 없어요.</Body>
                {previous && <LerenButton title="질문 다시 쓰기" variant="secondary" disabled={!!input.trim()} onPress={() => setInput(previous.content)} />}
              </>}
              {!mine && m.sources.length > 0 && <TutorReferences sources={m.sources} />}
            </View>
          </View>;
        })}
        {(messagePage > 1 || (messages.data?.total ?? 0) > 20) && <Row><LerenButton title="이전 메시지" style={s.page} variant="secondary" disabled={messagePage <= 1} onPress={() => setMessagePage(p => p - 1)} /><LerenButton title="다음 메시지" style={s.page} variant="secondary" disabled={!messages.data || messagePage * 20 >= messages.data.total} onPress={() => setMessagePage(p => p + 1)} /></Row>}
      </>}
      {showPendingReply && <>
        {latestQuestion?.content !== sendingQuestion && <View style={[s.message, s.mine]}>
          <View style={[s.bubble, s.myBubble]}><Text style={s.speaker}>나</Text><Body>{sendingQuestion}</Body></View>
        </View>}
        <View style={s.message}>
          <Image source={tutor} resizeMode="contain" style={s.avatar} accessible={false} />
          <View style={[s.bubble, s.pendingBubble]}>
            <Text style={s.speaker}>AI 튜터</Text>
            <TutorReplyPlaceholder />
          </View>
        </View>
      </>}
      {!conversation && !isSending && <Row style={s.suggestions}>{['기회비용이 뭔가요?', '돈의 역할이 궁금해요'].map(q => <Chip label={q} key={q} onPress={() => setInput(q)} />)}</Row>}
      {health.data && health.data.fastapi !== 'CONNECTED' && <Notice>튜터가 잠시 응답할 수 없어요. 잠시 후 다시 시도해 주세요.</Notice>}
      {usage.status !== 'success' && <ApiStatus resource={usage} label="질문 한도" />}
      {health.status !== 'success' && <ApiStatus resource={health} label="튜터 상태" />}
    </>}
    {!!notice && <Notice tone="success">{notice}</Notice>}{!!action.error && <Notice tone="error">{action.error}</Notice>}
  </Screen>;
}
/** 응답에 연결된 학습 자료를 한 번씩 표시합니다. 현재 API는 원문 주소를 제공하지 않습니다. */
function TutorReferences({ sources }: { sources: TutorReference[] }) {
  return <View style={s.references}>
    <Text style={s.referencesTitle}>참고 자료</Text>
    {uniqueTutorReferences(sources).map(source =>
      <View key={source.documentId} style={s.referenceItem}>
        <View style={s.referenceIcon} aria-hidden>
          <LerenIcon name="BookOpen" size={15} color={COLORS.primary} />
        </View>
        <Text style={s.referenceText}>{source.title}</Text>
      </View>
    )}
  </View>;
}

/** 응답을 기다리는 동안 Figma 18번의 픽셀 모래시계와 세 줄 스켈레톤을 표시합니다. */
function TutorReplyPlaceholder() {
  return <View style={s.pendingContent}>
    <Text accessibilityLiveRegion="polite" style={s.pendingText}>답변을 준비하고 있어요</Text>
    <View style={s.skeletonRow} aria-hidden>
      <TutorHourglass />
      <View style={s.skeletonLines}>
        <View style={s.skeletonLine} />
        <View style={[s.skeletonLine, s.skeletonMedium]} />
        <View style={[s.skeletonLine, s.skeletonShort]} />
      </View>
    </View>
  </View>;
}
const tutor = require('../../../assets/figma06/tutor-hero.png');
const tutorHeader = require('../../../assets/figma06/tutor-header.png');
const s = StyleSheet.create({
  composeRow: { alignItems: 'flex-end', gap: 10 }, field: { flex: 1, minWidth: 0 }, send: { width: 64, minHeight: 56, paddingHorizontal: 4 },
  welcome: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  welcomeBubble: { flex: 1, backgroundColor: COLORS.soft, borderRadius: 14, padding: 14, gap: 5 },
  friend: { width: 89, height: 81 }, headerImage: { width: 31, height: 31 },
  suggestions: { flexWrap: 'wrap' }, page: { flex: 1, width: undefined },
  message: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' }, mine: { justifyContent: 'flex-end' },
  avatar: { width: 40, height: 40 }, bubble: { flexShrink: 1, maxWidth: '83%', borderRadius: 16, padding: 12, gap: 4, borderWidth: 1, borderColor: COLORS.line },
  references: { borderTopWidth: 1, borderColor: COLORS.line, marginTop: 10, paddingTop: 10, gap: 6 },
  referencesTitle: { ...TYPOGRAPHY.label, fontSize: 13, lineHeight: 20, color: COLORS.ink },
  referenceItem: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 8, backgroundColor: '#F4F7FD', paddingHorizontal: 8, paddingVertical: 6 },
  referenceIcon: { alignItems: 'center', justifyContent: 'center', width: 25, height: 25, borderRadius: 6, backgroundColor: COLORS.soft },
  referenceText: { ...TYPOGRAPHY.small, flex: 1, fontSize: 13, lineHeight: 19, color: COLORS.primary },
  pendingBubble: { flex: 1, maxWidth: 290, backgroundColor: COLORS.surface },
  pendingContent: { gap: 6 },
  pendingText: { ...TYPOGRAPHY.small, color: COLORS.ink },
  skeletonRow: { flexDirection: 'row', minHeight: 48, alignItems: 'center', gap: 13 },
  skeletonLines: { flex: 1, gap: 7 },
  skeletonLine: { height: 8, borderRadius: 4, width: '100%', backgroundColor: '#DEE5F3' },
  skeletonMedium: { width: '84%', backgroundColor: '#E4E9F5' },
  skeletonShort: { width: '58%', backgroundColor: '#EBEFF8' },
  myBubble: { backgroundColor: COLORS.soft }, speaker: { ...TYPOGRAPHY.small, color: COLORS.primary },
});
