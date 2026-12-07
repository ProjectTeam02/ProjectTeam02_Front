/** 실제 대화·메시지·한도를 조회하고 AI가 준비된 경우에만 전송합니다. 예시 답변으로 대체하지 않습니다. */
import { useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import Screen from '../../components/ui/Screen';
import { Body, Chip, Heading, LinkRow, Notice, Row } from '../../components/ui/Primitives';
import { ApiStatus } from '../../components/ui/ApiStatus';
import LerenButton from '../../components/common/LerenButton';
import LerenInput from '../../components/common/LerenInput';
import LerenCard from '../../components/common/LerenCard';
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
  const [input, setInput] = useState(initialQuestion);
  const [selectedConversation, setSelectedConversation] = useState<TutorConversation | null>(null);
  const [conversationPage, setConversationPage] = useState(1);
  const [messagePage, setMessagePage] = useState(1);
  const [notice, setNotice] = useState('');
  const request = useRef<{ conversation: string; question: string; id: string } | null>(null);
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
  const select = (room: TutorConversation) => {
    if (action.busy) return;
    setSelectedConversation(room); setMessagePage(1); setShowHistory(false); setNotice(''); request.current = null;
  };
  const create = async () => {
    const result = await action.run(PATHS.conversations, conversationDecoder, 'POST', conceptId
      ? { entryPoint: 'CONCEPT', contextConceptId: conceptId, ...(stageId && { contextStageId: stageId }) }
      : { entryPoint: 'NAV' });
    if (result) { select(result); setConversationPage(1); conversations.reload(); setNotice('새 대화를 시작했어요.'); }
    return result;
  };
  const send = async () => {
    const question = input.trim();
    if (!question || question.length > 4000 || action.busy || health.data?.fastapi !== 'CONNECTED' || !usage.data || usage.data.remaining <= 0) return;
    const room = selectedConversation ?? await create();
    if (!room) return;
    const roomId = room.conversationId;
    // 응답을 잃고 같은 질문을 재전송해도 서버에 중복 메시지를 만들지 않도록 같은 식별자를 유지합니다.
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
    if (result) { setInput(''); request.current = null; setNotice('답변이 도착했어요.'); setMessagePage(Math.max(1, Math.ceil(((messages.data?.total ?? 0) + (result.duplicate ? 0 : 2)) / 20))); }
  };
  const canSend = !action.busy && !!input.trim() && input.trim().length <= 4000
    && health.data?.fastapi === 'CONNECTED' && !!usage.data && usage.data.remaining > 0;
  const composer = <>
    <Row style={s.composeRow}>
      <View style={s.field}><LerenInput label="메시지" value={input} onChangeText={setInput}
        placeholder="궁금한 내용을 입력해 주세요" editable={!action.busy} /></View>
      <LerenButton title="전송" style={s.send} loading={action.busy} disabled={!canSend} onPress={send} />
    </Row>
    {input.length > 4000 && <Body muted>메시지는 최대 4000자까지 보낼 수 있어요.</Body>}
    {usage.data && <Body muted>오늘 남은 질문 {usage.data.remaining} / {usage.data.dailyLimit}회</Body>}
  </>;
  return <Screen title="AI 튜터" tabs footer={!showHistory ? composer : undefined}
    right={<Pressable accessibilityRole="button" accessibilityLabel="대화 목록" onPress={() => setShowHistory(v => !v)}>
      <Image source={tutorHeader} resizeMode="contain" style={s.headerImage} />
    </Pressable>}>
    {showHistory ? <>
      <Heading>나의 대화</Heading><ApiStatus resource={conversations} label="대화 목록" empty={conversations.data?.total === 0} />
      {conversations.data?.items.map((c, i) => <LinkRow key={c.conversationId} title={`대화 ${(conversationPage - 1) * 10 + i + 1}${conversation === c.conversationId ? ' · 선택됨' : ''}`} subtitle={new Date(c.createdAt).toLocaleString('ko-KR')} onPress={() => {
        if (action.busy) return;
        if (conversation !== c.conversationId) setInput('');
        select(c);
      }} />)}
      {(conversationPage > 1 || (conversations.data?.total ?? 0) > 10) && <Row><LerenButton title="이전 대화" style={s.page} variant="secondary" disabled={conversationPage <= 1 || action.busy} onPress={() => setConversationPage(p => p - 1)} /><LerenButton title="다음 대화" style={s.page} variant="secondary" disabled={!conversations.data || conversationPage * 10 >= conversations.data.total || action.busy} onPress={() => setConversationPage(p => p + 1)} /></Row>}
      <LerenButton title="새 대화 시작하기" disabled={action.busy} loading={action.busy} onPress={create} />
    </> : <>
      {!conversation && <View style={s.welcome}>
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
          const previous = list.slice(0, index).reverse().find(message => message.role === 'USER');
          return <View key={m.messageId} style={[s.message, mine && s.mine]}>
            {!mine && <Image source={tutor} resizeMode="contain" style={s.avatar} accessibilityLabel="AI 튜터" />}
            <View style={[s.bubble, mine && s.myBubble]}><Text style={s.speaker}>{mine ? '나' : 'AI 튜터'}</Text>
              {!!m.content && <Body>{m.content}</Body>}
              {m.status === 'FAILED' && <Body muted>답변을 받지 못했어요.</Body>}
              {m.status === 'PENDING' && <Body muted>답변을 작성하고 있어요…</Body>}
              {!mine && !!m.content && !m.sources.length && m.status !== 'PENDING' && <>
                <Body muted>이 답변에 첨부된 출처가 없어요.</Body>
                {previous && <LerenButton title="질문 다시 쓰기" variant="secondary" disabled={!!input.trim()} onPress={() => setInput(previous.content)} />}
              </>}
              {m.sources.map((source, i) => <Body key={`${source.documentId}-${i}`} muted>출처 · {source.title}</Body>)}
            </View>
          </View>;
        })}
        {(messagePage > 1 || (messages.data?.total ?? 0) > 20) && <Row><LerenButton title="이전 메시지" style={s.page} variant="secondary" disabled={messagePage <= 1} onPress={() => setMessagePage(p => p - 1)} /><LerenButton title="다음 메시지" style={s.page} variant="secondary" disabled={!messages.data || messagePage * 20 >= messages.data.total} onPress={() => setMessagePage(p => p + 1)} /></Row>}
      </>}
      {!conversation && <Row style={s.suggestions}>{['기회비용이 뭔가요?', '돈의 역할이 궁금해요'].map(q => <Chip label={q} key={q} onPress={() => setInput(q)} />)}</Row>}
      {health.data && health.data.fastapi !== 'CONNECTED' && <Notice>튜터가 잠시 응답할 수 없어요. 잠시 후 다시 시도해 주세요.</Notice>}
      {usage.status !== 'success' && <ApiStatus resource={usage} label="질문 한도" />}
      {health.status !== 'success' && <ApiStatus resource={health} label="튜터 상태" />}
      {conversation && action.busy && <Body muted>튜터가 답변을 작성하고 있어요…</Body>}
    </>}
    {!!notice && <Notice tone="success">{notice}</Notice>}{!!action.error && <Notice tone="error">{action.error}</Notice>}
  </Screen>;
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
  myBubble: { backgroundColor: COLORS.soft }, speaker: { ...TYPOGRAPHY.small, color: COLORS.primary },
});
