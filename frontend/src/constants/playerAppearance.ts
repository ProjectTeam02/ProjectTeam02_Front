/** 로그인한 사용자의 모든 화면에서 같은 장착 이미지와 직업별 전투 효과를 선택합니다. */
import type { Member } from '../services/backend';
import { getCostumeImage, getCostumeStyle } from './costumeImages';
import { heroImage } from './heroImage';

export function getPlayerAppearance(member: Member | null | undefined) {
  const job = member?.characterClass;
  const classCode = job?.classCode.toUpperCase();

  // 장착 목록에는 기본 복장이나 이미지가 없는 항목이 함께 올 수 있습니다.
  // 표시 가능한 상점 의상부터 찾고, 없으면 현재 직업의 기본 모습으로 돌아갑니다.
  for (const item of member?.equippedCostumes ?? []) {
    const source = getCostumeImage(item.costumeCode ?? '', item.name?.trim());
    const costume = getCostumeStyle(source);
    if (costume) return { hero: costume.image, name: costume.name, classCode, costume };
  }
  return { hero: heroImage(job), name: job?.name, classCode, costume: undefined };
}
