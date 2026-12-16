/** 퀴즈 결과와 학습 이력 상세에서 같은 기록의 답안·해설을 조회할 때 쓰는 경로입니다. */
import { PATHS, type HistoryRecord } from './backend.ts';

export type LearningRecordRef = Pick<HistoryRecord, 'recordType' | 'recordId'>;

/** 상세 화면의 경로 매개변수가 API 주소의 다른 구간에 섞이지 않도록 각각 인코딩합니다. */
export function learningHistoryDetailPath({ recordType, recordId }: LearningRecordRef): string {
  return `${PATHS.history}/${encodeURIComponent(recordType)}/${encodeURIComponent(recordId)}`;
}
