/** 조회 결과를 한곳에서 확인합니다. 쓰기 API는 이 화면을 열었다는 이유만으로 실행하지 않습니다. */
import { router } from 'expo-router';
import Screen from '../../components/ui/Screen';
import { Body, Heading, LinkRow, Notice } from '../../components/ui/Primitives';
import { ApiStatus } from '../../components/ui/ApiStatus';
import { useBackendProfile } from '../../context/BackendProfileContext';
import { useBackend } from '../../hooks/useBackend';
import { PATHS, historyDecoder, conversationsDecoder, usageDecoder, monthDecoder, dependenciesDecoder } from '../../services/backend';
import { seoulToday } from '../../services/calendarUtils';
import { COSTUME_PATHS, costumesDecoder, inventoryDecoder } from '../../services/costumeApi';
import { JOB_PATHS, jobsDecoder } from '../../services/jobApi';
import { growthDecoder, LEARNING_PATHS, rewardHistoryDecoder, topicsDecoder } from '../../services/learningApi';
import { REVIEW, reviewPage } from '../../services/reviewApi';
import { STATISTICS_PATHS, conceptsDecoder } from '../../services/statisticsApi';
export default function ApiConnectionsScreen() {
  const profile = useBackendProfile();
  const history = useBackend(`${PATHS.history}?page=1&pageSize=1`, historyDecoder);
  const conversations = useBackend(`${PATHS.conversations}?page=1&pageSize=1`, conversationsDecoder);
  const usage = useBackend(PATHS.usage, usageDecoder);
  const month = seoulToday().slice(0, 7);
  const calendar = useBackend(`${PATHS.calendar}?month=${month}`, monthDecoder);
  const topics = useBackend(LEARNING_PATHS.topics, topicsDecoder);
  const dependencies = useBackend('/api/v1/health/dependencies', dependenciesDecoder);
  // 고정된 미연결 문구 대신 실제 화면과 동일한 응답 검증으로 성공·빈 목록·실패를 구분합니다.
  const growth = useBackend(LEARNING_PATHS.growth, growthDecoder);
  const rewards = useBackend(LEARNING_PATHS.recentRewards, rewardHistoryDecoder);
  const jobs = useBackend(JOB_PATHS.list, jobsDecoder);
  const inventory = useBackend(COSTUME_PATHS.inventory, inventoryDecoder);
  const shop = useBackend(`${COSTUME_PATHS.shop}?size=1`, costumesDecoder);
  const concepts = useBackend(STATISTICS_PATHS.concepts, conceptsDecoder);
  const review = useBackend(REVIEW.items('ALL', 1, 1), reviewPage);
  return <Screen title="API 연결 현황" back tabs>
    <Body muted>현재 로그인한 계정의 실시간 조회 결과입니다. 저장·삭제·AI 전송은 각 화면에서 직접 실행해야 확인할 수 있습니다.</Body>
    <Heading>회원·캐릭터</Heading>
    <ApiStatus resource={profile} label="회원·지갑" />
    <ApiStatus resource={growth} label="성장 정보" />
    <ApiStatus resource={rewards} label="최근 보상 기록" empty={rewards.data?.length === 0} />
    <ApiStatus resource={jobs} label="직업 목록" empty={jobs.data?.items.length === 0} />
    <ApiStatus resource={inventory} label="보유 코스튬" empty={inventory.data?.items.length === 0} />
    <ApiStatus resource={shop} label="코스튬 상품" empty={shop.data?.total === 0} />
    <LinkRow title="나의 성장" onPress={() => router.push('/growth')} />
    <Heading>학습·복습</Heading>
    <ApiStatus resource={calendar} label="월별 달력" empty={calendar.data?.days.every(d => !d.hasCompletedLearning && !d.hasScheduledLearning)} />
    <ApiStatus resource={history} label="학습 이력" empty={history.data?.total === 0} />
    <ApiStatus resource={concepts} label="개념별 통계" empty={concepts.data?.items.length === 0} />
    <ApiStatus resource={review} label="복습 이력" empty={review.data?.total === 0} />
    <ApiStatus resource={topics} label="공개 학습 주제" empty={topics.data?.items.length === 0} />
    <LinkRow title="학습·퀴즈 시작하기" subtitle="주제 선택 → 학습 → 응시·채점·결과" onPress={() => router.push('/explore')} />
    <Heading>서버·AI 튜터</Heading>
    <ApiStatus resource={conversations} label="튜터 대화" empty={conversations.data?.total === 0} />
    <ApiStatus resource={usage} label="튜터 사용량" />
    <ApiStatus resource={dependencies} label="EC2 서버 의존성 조회" />
    {dependencies.data && <Body>서버 {dependencies.data.status} · DB {dependencies.data.database} · AI {dependencies.data.fastapi}</Body>}
    <Heading>입력·저장 기능</Heading>
    <LinkRow title="프로필 수정" onPress={() => router.push('/profile')} />
    <LinkRow title="직업 변경·코스튬 장착" onPress={() => router.push('/wardrobe')} />
    <LinkRow title="코스튬 구매" onPress={() => router.push('/shop')} />
    <LinkRow title="학습 알림 켜기·끄기" subtitle="저장 API 연결 · 저장 후 성공 여부 표시" onPress={() => router.push('/notifications')} />
    <LinkRow title="학습 일정" subtitle="조회·추가·수정·삭제 연결 · 실제 단계·개념 필요" onPress={() => router.push('/calendar')} />
    <LinkRow title="AI 튜터" subtitle="대화 생성·메시지 조회·전송 연결 · AI 서버 필요" onPress={() => router.push('/tutor')} />
    <Notice>비밀번호 재설정은 로그인 화면에서 이용할 수 있어요.</Notice>
  </Screen>;
}
