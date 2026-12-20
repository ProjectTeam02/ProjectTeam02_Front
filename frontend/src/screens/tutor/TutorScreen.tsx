/** 실제 대화·메시지·한도를 조회하고 AI가 준비된 경우에만 전송합니다. 예시 답변으로 대체하지 않습니다. */
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { Image, Platform, StyleSheet, Text, View, useWindowDimensions, type ScrollView } from 'react-native';
import Pressable from '../../components/common/MotionPressable';
import { COLORS, TYPOGRAPHY } from '../../constants/theme';
import Screen from '../../components/ui/Screen';
import { Body, Chip, Heading, Notice, Row } from '../../components/ui/Primitives';
import { ApiStatus } from '../../components/ui/ApiStatus';
import Reauthenticate from '../../components/ui/Reauthenticate';
import LerenButton from '../../components/common/LerenButton';
import LerenInput from '../../components/common/LerenInput';
import LerenIcon from '../../components/common/LerenIcon';
import { TutorAnswer, TutorReplyPlaceholder, TutorTypedAnswer } from './TutorReply';
import { isTutorSubmitKey, PAGE_SIZE, receivedTutorPage, tutorReplyStatus, visibleTutorPage, type TutorSnapshot } from './tutorMessages';
import { useTutorDrafts } from './TutorDraftContext';
import { withoutTutorCitationIds } from './tutorReferences';
import { starterScope, tutorSuggestions } from './tutorSuggestions';
import { conversationTitle } from './conversationTitle';
import { TutorRoomRow, TutorTitleButton, TutorTitleSheet, type TitleTarget } from './TutorTitle';
import LearningReferences from '../../components/game/LearningReferences';
import { useAuth } from '../../context/AuthContext';
import { useBackend, useBackendAction } from '../../hooks/useBackend';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { conceptDecoder, isLearningId, LEARNING_PATHS } from '../../services/learningApi';
import { TUTOR_MESSAGES_PATH } from '../../services/aiRequestPolicy';
import { PATHS, conversationsDecoder, conversationDecoder, messagesDecoder, answerDecoder, usageDecoder, dependenciesDecoder, type TutorConversation } from '../../services/backend';

export default function TutorScreen() {
  const { session } = useAuth();
  const token = session?.accessToken;
  const [scope, setScope] = useState({ token, revision: 0 });
  const params = useLocalSearchParams<{ question?: string; concept?: string; conceptId?: string; stageId?: string }>();
  const question = typeof params.question === 'string' ? params.question : '';
  const concept = typeof params.concept === 'string' ? params.concept : undefined;
  const conceptId = isLearningId(params.conceptId) ? params.conceptId : undefined;
  const stageId = isLearningId(params.stageId) ? params.stageId : undefined;
  // 로그인 세션이 바뀌면 이전 대화·재시도 키를 분리합니다. 자동 인증 갱신은 같은 세션 키를 유지합니다.
  if (scope.token !== token) {
    setScope({ token, revision: scope.revision + 1 });
    return null;
  }
  return <TutorChat key={JSON.stringify([scope.revision, conceptId, stageId, concept, question])} {...{ question, concept, conceptId, stageId }} />;
}

function TutorChat({ question: initialQuestion, concept, conceptId, stageId }: {
  question: string; concept?: string; conceptId?: string; stageId?: string;
}) {
  // 수업에서 시작한 질문과 자유 질문을 섞지 않고, 작성하던 대화가 있다면 같은 대화로 돌아갑니다.
  const drafts = useTutorDrafts();
  const { requests } = drafts;
  const entry = JSON.stringify([conceptId, stageId, conceptId ? undefined : concept, initialQuestion]);
  const [selectedConversation, setSelectedConversation] = useState(() => drafts.resume(entry));
  const conversation = selectedConversation?.conversationId;
  const [editing, setEditing] = useState<TitleTarget | null>(null);
  // 기록에서 연 방을 복원한 경우에도, 방을 만들기 전 쓰던 질문은 목록을 닫아 다시 찾을 수 있습니다.
  const freeDraft = conversation ? drafts.read(entry, null) : undefined;
  const [view, setView] = useState<'chat' | 'list' | 'detail'>(freeDraft ? 'detail' : 'chat');
  const showHistory = view === 'list';
  const [input, setInput] = useState(() => drafts.read(entry, selectedConversation) ?? (conversation ? '' : initialQuestion));
  const updateInput = (value: string) => {
    drafts.save(entry, selectedConversation, value);
    setInput(value);
  };
  const [conversationPage, setConversationPage] = useState(1);
  const [messagePage, setMessagePage] = useState(1);
  const [notice, setNotice] = useState('');
  const [sendingQuestion, setSendingQuestion] = useState('');
  const [failedQuestion, setFailedQuestion] = useState(() => conversation ? requests.question(conversation) : '');
  const [snapshot, setSnapshot] = useState<TutorSnapshot | null>(null);
  const [typingId, setTypingId] = useState<string | null>(null);
  const reduceMotion = useReducedMotion();
  const { width, fontScale } = useWindowDimensions();
  const sending = useRef(false);
  const messageScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const revealLatest = useRef(false);
  const beforeHistory = useRef<{
    conversation: TutorConversation | null;
    input: string;
    messagePage: number;
    notice: string;
    failedQuestion: string;
  } | null>(freeDraft
    ? { conversation: null, input: freeDraft, messagePage: 1, notice: '', failedQuestion: '' }
    : null);
  const activeConceptId = selectedConversation ? selectedConversation.contextConceptId : conceptId;
  const activeStageId = selectedConversation ? selectedConversation.contextStageId : stageId;
  const navigation = useNavigation();
  const openLinkedLesson = () => {
    if (!isLearningId(activeStageId)) return;
    // 수업에서 곧바로 질문했다면 보던 쪽으로 돌아갑니다. 목록에서 연 방은 뒤로가기가
    // 목록으로 연결되므로 수업을 따로 열어 해당 대화로 복귀할 수 있게 합니다.
    const stack = navigation.getState();
    const previous = stack?.routes[stack.index - 1];
    if (view === 'chat' && previous?.name === 'lesson' && previous.params && 'stageId' in previous.params
      && previous.params.stageId === activeStageId) {
      router.back();
    } else {
      router.push({ pathname: '/lesson', params: { stageId: activeStageId,
        ...(isLearningId(activeConceptId) && { conceptId: activeConceptId }) } });
    }
  };
  const fromSameConcept = (activeConceptId ?? undefined) === conceptId;
  const storedConcept = useBackend(!fromSameConcept && isLearningId(activeConceptId) ? LEARNING_PATHS.concept(activeConceptId) : null, conceptDecoder);
  const activeConceptTitle = (fromSameConcept ? concept : undefined) ?? storedConcept.data?.title;
  const conversations = useBackend(`${PATHS.conversations}?page=${conversationPage}&pageSize=10`, conversationsDecoder);
  const messages = useBackend(conversation ? `${PATHS.conversations}/${conversation}/messages?page=${messagePage}&pageSize=${PAGE_SIZE}` : null, messagesDecoder);
  const page = visibleTutorPage(messages, snapshot, conversation, messagePage);
  const request = conversation ? requests.get(conversation) : undefined;
  const replyStatus = tutorReplyStatus(page, request);
  const isSending = Boolean(sendingQuestion);
  // 응답을 받기 전에 이탈했거나 연결이 끊긴 경우, 같은 대화의 서버 기록을 먼저 확인합니다.
  const checkingReply = !!request && !isSending && (messages.status === 'loading' || replyStatus === 'PENDING');
  const lastPage = Math.ceil((messages.data?.total ?? 0) / PAGE_SIZE);
  const [checkedRequest, setCheckedRequest] = useState<string>();
  if (request && !isSending && !replyStatus && lastPage > messagePage && checkedRequest !== request.id) {
    // 긴 대화에서 탭 복귀 시 최신 질문이 있는 마지막 페이지를 한 번만 조회합니다.
    setCheckedRequest(request.id);
    setMessagePage(lastPage);
  }
  // 화면에 실패 안내를 그리기 전에 일치하는 전송만 정리하고 별도로 편집한 입력은 보존합니다.
  if (request && !isSending && replyStatus === 'COMPLETED') {
    if (failedQuestion) setFailedQuestion('');
    if (input.trim() === request.question) setInput('');
  }
  useEffect(() => {
    if (!request || !selectedConversation || isSending) return;
    if (replyStatus === 'COMPLETED') {
      drafts.sent(entry, selectedConversation, request.question, request.id);
    } else if (replyStatus === 'FAILED') {
      // 서버가 실패를 확정한 ID는 재사용할 수 없습니다. 작성한 내용은 그대로 둡니다.
      requests.finish(request.conversation, request.id);
    }
  }, [drafts, entry, isSending, replyStatus, request, requests, selectedConversation]);

  // POST를 다시 보내지 않고, 탭에 돌아왔을 때 아직 생성 중인 답변만 짧게 재조회합니다.
  const poll = useRef({ id: '', count: 0 });
  const reloadMessages = messages.reload;
  useEffect(() => {
    if (!request || isSending || replyStatus !== 'PENDING' || messages.status !== 'success') return;
    if (poll.current.id !== request.id) poll.current = { id: request.id, count: 0 };
    if (poll.current.count >= 4) return;
    const timer = setTimeout(() => {
      poll.current.count++;
      reloadMessages();
    }, 1500 * (poll.current.count + 1));
    return () => clearTimeout(timer);
  }, [isSending, messages.status, reloadMessages, replyStatus, request]);
  // 수동 재조회도 마지막으로 확인한 내용에서 시작합니다. 권한 오류 이후에는 예전 응답을 복원하지 않습니다.
  if (messages.data && conversation && messages.data !== snapshot?.data) {
    setSnapshot({ conversation, page: messagePage, data: messages.data });
  } else if (snapshot && !page && messages.status === 'error') {
    setSnapshot(null);
  }
  const usage = useBackend(PATHS.usage, usageDecoder);
  const health = useBackend('/api/v1/health/dependencies', dependenciesDecoder);
  const action = useBackendAction();
  const [historyCreateFailed, setHistoryCreateFailed] = useState(false);
  const openHistory = () => {
    if (sending.current || action.busy) return;
    setHistoryCreateFailed(false);
    setTypingId(null);
    // 목록에서 원래 방을 다시 열어 입력을 바꿨다면 가장 최근 초안을 복귀 지점으로 갱신합니다.
    if (!beforeHistory.current || beforeHistory.current.conversation?.conversationId === conversation) {
      beforeHistory.current = { conversation: selectedConversation, input, messagePage, notice, failedQuestion };
    }
    setView('list');
  };
  const restoreOriginal = () => {
    const previous = beforeHistory.current;
    if (previous && previous.conversation?.conversationId !== conversation) {
      drafts.select(entry, previous.conversation);
      setSelectedConversation(previous.conversation);
      setInput(previous.input);
      setMessagePage(previous.messagePage);
      setNotice(previous.notice);
      setFailedQuestion(previous.failedQuestion);
      setSnapshot(null);
    }
  };
  const closeHistory = () => {
    if (sending.current || action.busy) return;
    setTypingId(null);
    restoreOriginal();
    beforeHistory.current = null;
    setView('chat');
  };
  const select = (room: TutorConversation, fromHistory = false) => {
    if (action.busy) return;
    // 같은 방을 골라도 뒤로가기는 방금 본 목록을 거칩니다. 목록 페이지도 유지합니다.
    setView(fromHistory ? 'detail' : 'chat');
    if (fromHistory && conversation === room.conversationId) return;
    if (fromHistory && beforeHistory.current?.conversation?.conversationId === room.conversationId) {
      restoreOriginal();
      return;
    }
    if (!sending.current) revealLatest.current = false;
    const retry = requests.question(room.conversationId);
    if (fromHistory) {
      drafts.select(entry, room);
      // 실패한 질문을 사용자가 지운 경우 입력란에 되살리지 않고 '이전 질문 다시 쓰기'로만 제안합니다.
      setInput(drafts.read(entry, room) ?? '');
    } else {
      drafts.bind(entry, room, input);
    }
    setFailedQuestion(retry); setTypingId(null); setSnapshot(null);
    setSelectedConversation(room); setMessagePage(1); setNotice('');
  };
  // 대화 제목만 교체합니다. 보고 있던 답변 페이지, 질문 입력값, 재시도 키는 보존합니다.
  const savedTitle = (room: TutorConversation) => {
    drafts.rename(room);
    if (room.conversationId === conversation) setSelectedConversation(room);
    if (beforeHistory.current?.conversation?.conversationId === room.conversationId) {
      beforeHistory.current.conversation = room;
    }
    setEditing(null);
    conversations.reload();
  };
  const create = async () => {
    setHistoryCreateFailed(false);
    const result = await action.run(PATHS.conversations, conversationDecoder, 'POST', conceptId
      ? { entryPoint: 'CONCEPT', contextConceptId: conceptId, ...(stageId && { contextStageId: stageId }) }
      : { entryPoint: 'NAV' });
    if (result) { select(result, showHistory); setConversationPage(1); conversations.reload(); setNotice('새 대화를 시작했어요.'); }
    else if (showHistory) setHistoryCreateFailed(true);
    return result;
  };
  const send = async () => {
    const question = input.trim();
    if (!question || question.length > 4000 || sending.current || action.busy || health.data?.fastapi !== 'CONNECTED' || !usage.data || usage.data.remaining <= 0) return;
    // 대화 생성부터 답변 수신까지 같은 대기 말풍선을 사용합니다.
    sending.current = true;
    revealLatest.current = true;
    setSendingQuestion(question);
    setFailedQuestion('');
    setTypingId(null);
    setNotice('');
    try {
      const room = selectedConversation ?? await create();
      if (!room) { setFailedQuestion(question); return; }
      const roomId = room.conversationId;
      // 응답이 유실된 같은 질문은 기존 식별자로 다시 전송해 서버 중복 기록을 피합니다.
      const clientMessageId = requests.begin(roomId, question);
      setNotice('');
      // 대화 목록에서 다시 열어도 현재 URL이 아니라 선택한 대화의 개념으로 질문합니다.
      const context = room.entryPoint === 'CONCEPT' && isLearningId(room.contextConceptId)
        ? { entryPoint: 'CONCEPT', conceptId: room.contextConceptId,
            ...(isLearningId(room.contextStageId) && { stageId: room.contextStageId }) }
        : undefined;
      const result = await action.run(TUTOR_MESSAGES_PATH, answerDecoder, 'POST', {
        conversationId: roomId, question, modelTier: 'BASIC', clientMessageId,
        ...(context ? { context } : starterScope(room, question)),
      });
      // 다음 GET이 진행되는 동안 성공 시에는 방금 받은 답변까지, 실패 시에는 직전 대화까지 유지합니다.
      if (result) {
        // 빈 방에서 첫 질문을 보낸 경우 서버 목록의 기본 제목도 새로 읽습니다.
        if (!room.title) conversations.reload();
        const next = receivedTutorPage(roomId, messagePage, page, result);
        setSnapshot(next);
        setMessagePage(next.page);
        const answer = result.assistantMessage;
        if (!reduceMotion && !result.duplicate && answer.status === 'COMPLETED' && withoutTutorCitationIds(answer.content)) {
          setTypingId(answer.messageId);
        }
        if (answer.status === 'FAILED') {
          // 서버가 실패로 확정한 답변은 초안을 보존하고 다음 전송에서 새 시도로 처리합니다.
          setFailedQuestion(question);
          requests.finish(roomId, clientMessageId);
        } else {
          drafts.sent(entry, room, question, clientMessageId);
          setInput(current => current.trim() === question ? '' : current);
        }
        setNotice('');
      } else {
        setFailedQuestion(question);
      }
      messages.reload(); usage.reload();
    } finally {
      sending.current = false;
      setSendingQuestion('');
    }
  };
  // 새 질문과 대기 표시가 긴 대화 아래에 가려지지 않도록 전송 흐름에서만 끝으로 이동합니다.
  const revealNewMessage = () => {
    if (!revealLatest.current || showHistory) return;
    messageScroll.current?.scrollToEnd({ animated: false });
    if (!sending.current && !typingId && messages.status !== 'loading') revealLatest.current = false;
  };
  const finishTyping = useCallback(() => setTypingId(null), []);
  const canSend = !isSending && !checkingReply && !action.busy && !!input.trim() && input.trim().length <= 4000
    && health.data?.fastapi === 'CONNECTED' && !!usage.data && usage.data.remaining > 0;
  const visibleMessages = page?.items ?? [];
  const latestMessage = visibleMessages[visibleMessages.length - 1];
  const latestQuestion = [...visibleMessages].reverse().find(message => message.role === 'USER');
  // GET이 POST보다 먼저 도착하면 서버의 말풍선만 표시합니다. 구형 응답의 대기 표시도 한 번만 그립니다.
  const showPendingReply = isSending && !replyStatus && !(latestMessage?.status === 'PENDING' && !latestQuestion?.clientMessageId && latestQuestion?.content === sendingQuestion);
  const unavailable = health.status === 'error' || usage.status === 'error' || (health.data && health.data.fastapi !== 'CONNECTED');
  // 문구를 누르면 입력란에만 담습니다. 작성 중인 초안과 이전 요청을 덮어쓰지 않습니다.
  // 새로 만든 빈 대화에도 기본 질문을 보여 주고, 지난 페이지의 답변에는 후속 질문을 붙이지 않습니다.
  const suggestions = tutorSuggestions(
    !!conversation && page?.total !== 0,
    activeConceptTitle,
    page && messagePage * PAGE_SIZE >= page.total ? latestMessage : undefined,
  );
  const composer = <>
    <Row style={s.composeRow}>
      {/* 전송 중인 질문은 말풍선에만 표시하고 실패할 때를 위해 초안은 유지합니다. */}
      <View style={s.field}><LerenInput label="메시지" hideLabel value={isSending || (checkingReply && input.trim() === request?.question) ? '' : input} onChangeText={updateInput}
        multiline={Platform.OS === 'web'} submitBehavior={Platform.OS === 'web' ? 'newline' : undefined}
        onKeyPress={Platform.OS !== 'web' ? undefined : event => {
          // RN Web은 브라우저의 keydown을 전달합니다. Shift+Enter나 한글 확정은 가로채지 않습니다.
          if (!isTutorSubmitKey(event.nativeEvent)) return;
          event.preventDefault();
          if (canSend) void send();
        }}
        placeholder={width / fontScale < 360 ? '질문을 입력해 주세요' : '궁금한 내용을 입력해 주세요'} editable={!isSending && !checkingReply && !action.busy} /></View>
      <Pressable accessibilityRole="button" accessibilityLabel="전송" accessibilityState={{ disabled: !canSend }}
        style={[s.send, !canSend && s.inactive]} disabled={!canSend} onPress={send}>
        <LerenIcon name="Send" size={22} color={canSend ? COLORS.surface : COLORS.muted} />
      </Pressable>
    </Row>
    {input.length > 4000 && <Body muted>메시지는 최대 4000자까지 보낼 수 있어요.</Body>}
    {usage.data && <Text style={s.quota}>오늘 남은 질문 {usage.data.remaining} / {usage.data.dailyLimit}회</Text>}
  </>;
  const listed = conversations.data?.items.find(item => item.conversationId === conversation);
  const firstQuestion = messagePage === 1 ? visibleMessages.find(item => item.role === 'USER')?.content : undefined;
  const title = selectedConversation ? conversationTitle(listed ?? selectedConversation, firstQuestion) : '';
  // 상단 화살표, 기기 뒤로가기, 현재 탭 다시 누르기 모두 상세 → 목록 → 원래 화면 순서입니다.
  const historyBack = showHistory ? closeHistory : view === 'detail' ? openHistory : undefined;
  const onTabPress = (path: string, navigate: () => void) => {
    if (path !== '/tutor') navigate();
    else historyBack?.();
  };
  // 한꺼번에 여러 조회가 실패해도 재로그인 버튼은 한 번만 보여 주고 기존 대화는 숨깁니다.
  if ([action, conversations, messages, usage, health, storedConcept].some(resource => resource.httpStatus === 401)) {
    return <Screen title="AI 튜터" tabs>
      <Notice tone="error">대화를 계속하려면 다시 로그인해 주세요.</Notice>
      <Reauthenticate />
    </Screen>;
  }
  return <Screen title="AI 튜터" tabs onBack={historyBack} footer={!showHistory ? composer : undefined}
    interceptBack={view !== 'chat'} onTabPress={onTabPress}
    titleAccessory={!showHistory && conversation ? <TutorTitleButton title={title} disabled={isSending || action.busy}
      onEdit={() => setEditing({ conversationId: conversation, title })} /> : null}
    scrollRef={messageScroll} onContentSizeChange={revealNewMessage}
    right={<Pressable accessibilityRole="button" accessibilityLabel="대화 목록" disabled={isSending || action.busy} onPress={showHistory ? closeHistory : openHistory}>
      <Image source={tutorHeader} resizeMode="contain" style={s.headerImage} />
    </Pressable>}>
    {showHistory ? <>
      <Heading>나의 대화</Heading><ApiStatus resource={conversations} label="대화 목록" empty={conversations.data?.total === 0} />
      {conversations.data?.items.map(room => {
        const name = conversationTitle(room);
        return <TutorRoomRow key={room.conversationId} title={name} selected={conversation === room.conversationId}
          createdAt={room.createdAt} disabled={action.busy} onOpen={() => select(room, true)}
          onEdit={() => setEditing({ conversationId: room.conversationId, title: name })} />;
      })}
      {(conversationPage > 1 || (conversations.data?.total ?? 0) > 10) && <Row><LerenButton title="이전 대화" style={s.page} variant="secondary" disabled={conversationPage <= 1 || action.busy} onPress={() => setConversationPage(p => p - 1)} /><LerenButton title="다음 대화" style={s.page} variant="secondary" disabled={!conversations.data || conversationPage * 10 >= conversations.data.total || action.busy} onPress={() => setConversationPage(p => p + 1)} /></Row>}
      <LerenButton title="새 대화 시작하기" disabled={action.busy} loading={action.busy} onPress={create} />
    </> : <>
      {(activeConceptTitle || activeConceptId) && <Pressable style={s.topic} accessibilityRole={isLearningId(activeStageId) ? 'button' : 'text'}
        disabled={!isLearningId(activeStageId)} accessibilityLabel={isLearningId(activeStageId) ? '연결된 학습 확인' : activeConceptTitle} onPress={openLinkedLesson}>
        <LerenIcon name="BookOpen" /><Text style={s.topicTitle}>{activeConceptTitle ?? '연결된 개념'}</Text>
        {isLearningId(activeStageId) && <LerenIcon name="ChevronRight" size={17} />}
      </Pressable>}
      {!conversation && !isSending && <View style={s.welcome}>
        <Image source={tutor} resizeMode="contain" style={s.friend} accessibilityLabel="책을 든 AI 튜터" />
        <View style={s.welcomeBubble}>
          <Text style={s.greeting}>{activeConceptTitle ? '함께 알아볼까요?' : '어떤 개념이 궁금해요?'}</Text>
          <Body>{activeConceptTitle ? '배운 개념을 예시로 살펴봐요.' : '경제 이야기를 쉽게 풀어 드릴게요.'}</Body>
        </View>
      </View>}
      {conversation && <>
        {!(messages.status === 'loading' && (isSending || page)) && <ApiStatus resource={messages} label="대화 내용" empty={page?.total === 0} />}
        {visibleMessages.map((m, index, list) => {
          const mine = m.role === 'USER';
          const hasReferences = m.status === 'COMPLETED' && m.groundingStatus === 'GROUNDED' && m.sources.length > 0;
          const content = mine ? m.content : withoutTutorCitationIds(m.content);
          const previous = list.slice(0, index).reverse().find(message => message.role === 'USER');
          return <View key={m.messageId} style={[s.message, mine && s.mine]}>
            {!mine && <Image source={tutor} resizeMode="contain" style={s.avatar} accessibilityLabel="AI 튜터" />}
            <View style={[s.bubble, mine && s.myBubble, !mine && m.status === 'PENDING' && s.pendingBubble]}>{!mine && <Text style={s.speaker}>AI 튜터</Text>}
              {!!content && (mine ? <Text selectable style={s.myText}>{content}</Text>
                : !reduceMotion && typingId === m.messageId
                ? <TutorTypedAnswer content={content} onDone={finishTyping} />
                : <TutorAnswer content={content} concept={activeConceptTitle} />)}
              {m.status === 'FAILED' && <Body muted>답변을 받지 못했어요.</Body>}
              {!mine && m.status === 'PENDING' && <>
                <TutorReplyPlaceholder reduceMotion={reduceMotion} />
                {!isSending && <LerenButton title="답변 다시 확인" variant="secondary" disabled={messages.status === 'loading'} onPress={messages.reload} />}
              </>}
              {!mine && (m.status === 'FAILED' || (!!content && !hasReferences && m.status !== 'PENDING')) && <>
                {m.status !== 'FAILED' && m.groundingStatus !== 'INSUFFICIENT' && <Body muted>이 답변에 첨부된 출처가 없어요.</Body>}
                {previous && <LerenButton title="질문 다시 쓰기" variant="secondary" disabled={!!input.trim()} onPress={() => updateInput(previous.content)} />}
              </>}
              {!mine && hasReferences && <LearningReferences compact sources={m.sources} />}
            </View>
          </View>;
        })}
        {(messagePage > 1 || (page?.total ?? 0) > PAGE_SIZE) && <Row>
          <LerenButton title="이전 메시지" style={s.page} variant="secondary" disabled={isSending || messagePage <= 1} onPress={() => { setTypingId(null); setMessagePage(p => p - 1); }} />
          <LerenButton title="다음 메시지" style={s.page} variant="secondary" disabled={isSending || !page || messagePage * PAGE_SIZE >= page.total} onPress={() => { setTypingId(null); setMessagePage(p => p + 1); }} />
        </Row>}
      </>}
      {showPendingReply && <>
        {!(latestMessage?.role === 'USER' && latestMessage.content === sendingQuestion) && <View style={[s.message, s.mine]}>
          <View style={[s.bubble, s.myBubble]}><Text style={s.myText}>{sendingQuestion}</Text></View>
        </View>}
        <View style={s.message}>
          <Image source={tutor} resizeMode="contain" style={s.avatar} accessible={false} />
          <View style={[s.bubble, s.pendingBubble]}>
            <Text style={s.speaker}>AI 튜터</Text>
            <TutorReplyPlaceholder reduceMotion={reduceMotion} />
          </View>
        </View>
      </>}
      {!isSending && !action.busy && !typingId && !input && !failedQuestion && suggestions.length > 0 && <Row style={s.suggestions}>
        {suggestions.map(({ label, prompt }) => <Chip label={label} key={label} onPress={() => updateInput(prompt ?? label)} />)}
      </Row>}
      {unavailable && <>
        <Notice>튜터 연결을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.</Notice>
        <LerenButton title="튜터 상태 다시 확인" variant="secondary" onPress={() => {
          if (health.status === 'error' || health.data?.fastapi !== 'CONNECTED') health.reload();
          if (usage.status === 'error') usage.reload();
        }} />
      </>}
      {usage.data?.remaining === 0 && <Notice>오늘의 질문을 모두 사용했어요.</Notice>}
    </>}
    {!showHistory && !!notice && <Notice tone="success">{notice}</Notice>}
    {editing && <TutorTitleSheet target={editing} onClose={() => setEditing(null)} onSaved={savedTitle} />}
    {showHistory && historyCreateFailed && !!action.error && <Notice tone="error">{action.error}</Notice>}
    {!showHistory && !checkingReply && !!failedQuestion && <>
      <Notice tone="error">{action.error || '질문을 보내지 못했어요.'} 작성한 질문은 그대로 남아 있어요.</Notice>
      {input.trim() === failedQuestion
        ? !unavailable && <LerenButton title="다시 시도" variant="secondary" disabled={!canSend} onPress={send} />
        : <LerenButton title="이전 질문 다시 쓰기" variant="secondary" disabled={!!input.trim()} onPress={() => updateInput(failedQuestion)} />}
    </>}
  </Screen>;
}

const tutor = require('../../../assets/figma06/tutor-hero.png');
const tutorHeader = require('../../../assets/figma06/tutor-header.png');
const s = StyleSheet.create({
  composeRow: { alignItems: 'flex-end', gap: 10 }, field: { flex: 1, minWidth: 0 }, send: { width: 54, height: 54, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
  inactive: { backgroundColor: COLORS.disabled },
  quota: { ...TYPOGRAPHY.micro, color: COLORS.muted, alignSelf: 'flex-end' },
  topic: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 11, borderBottomWidth: 1, borderColor: COLORS.line, minHeight: 44 },
  topicTitle: { ...TYPOGRAPHY.label, color: COLORS.ink, flex: 1 },
  greeting: { ...TYPOGRAPHY.label, color: COLORS.ink },
  welcome: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  welcomeBubble: { flex: 1, backgroundColor: COLORS.soft, borderRadius: 14, padding: 14, gap: 5 },
  friend: { width: 89, height: 81 }, headerImage: { width: 31, height: 31 },
  suggestions: { flexWrap: 'wrap' }, page: { flex: 1, width: undefined },
  message: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' }, mine: { justifyContent: 'flex-end' },
  avatar: { width: 38, height: 38 }, bubble: { flexShrink: 1, maxWidth: '85%', borderRadius: 17, borderTopLeftRadius: 5, padding: 14, gap: 5, backgroundColor: COLORS.soft },
  pendingBubble: { flex: 1, maxWidth: 245 },
  myBubble: { backgroundColor: COLORS.primary, borderTopLeftRadius: 17, borderTopRightRadius: 5 },
  myText: { ...TYPOGRAPHY.body, color: COLORS.surface }, speaker: { ...TYPOGRAPHY.small, color: COLORS.primary },
});
