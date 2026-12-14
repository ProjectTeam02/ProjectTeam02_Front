
/** 서버 코스튬 코드와 이름을 로컬 이미지에 연결합니다. */
import type { ImageSourcePropType } from 'react-native';

export type BasicCostumeJob = 'warrior' | 'mage' | 'archer';

const BASIC_IMAGES: Record<BasicCostumeJob, ImageSourcePropType> = {
  warrior: require('../../assets/characters/leren_warrior.png'),
  mage: require('../../assets/characters/leren_mage.png'),
  archer: require('../../assets/characters/leren_archer.png'),
};

interface CostumeStyle {
  code: string;
  name: string;
  image: ImageSourcePropType;
  base: string;
  shade: string;
  accent: string;
}

const SHOP_COSTUMES: CostumeStyle[] = [
  { code: 'BLUE_DAWN_ROBE', name: '푸른 새벽 로브', image: require('../../assets/costumes/blue_dawn_robe.png'), base: '#E8EEFC', shade: '#D3DFF9', accent: '#7BBEFF' },
  { code: 'STARLIGHT_ROBE', name: '별빛 로브', image: require('../../assets/costumes/starlight_robe.png'), base: '#EFEEF9', shade: '#D9D7E9', accent: '#C8B2FF' },
  { code: 'GOLDEN_GUARDIAN', name: '황금 수호자', image: require('../../assets/costumes/golden_guardian.png'), base: '#FFF3D7', shade: '#ECDDAE', accent: '#FFD570' },
  { code: 'JADE_FOREST_TRACKER', name: '비취숲 추적자', image: require('../../assets/costumes/jade_forest_tracker.png'), base: '#E8F3ED', shade: '#C9E1D3', accent: '#70DFAD' },
  { code: 'EMBER_SENTINEL', name: '잿불 파수꾼', image: require('../../assets/costumes/ember_sentinel.png'), base: '#FCEDDF', shade: '#EED1BE', accent: '#FF9365' },
  { code: 'FROST_VANGUARD', name: '서리 선봉대', image: require('../../assets/costumes/frost_vanguard.png'), base: '#E5F3FB', shade: '#C8E1EE', accent: '#8AE4FF' },
  { code: 'TWILIGHT_ORACLE', name: '황혼의 현자', image: require('../../assets/costumes/twilight_oracle.png'), base: '#F2EBFA', shade: '#E0D1F0', accent: '#CEACFF' },
  { code: 'CRIMSON_HAWK', name: '붉은매 사냥꾼', image: require('../../assets/costumes/crimson_hawk.png'), base: '#FCEBEC', shade: '#EED0D1', accent: '#FF9974' },
  { code: 'MOONLIT_RANGER', name: '달숲 길잡이', image: require('../../assets/costumes/moonlit_ranger.png'), base: '#ECECF9', shade: '#D6D5EF', accent: '#C7BBFF' },
];

export function getCostumeStyle(source?: ImageSourcePropType) {
  return SHOP_COSTUMES.find(costume => costume.image === source);
}

export function getBasicCostumeJob(
  costumeCode: string,
  name: string,
  currentJob?: BasicCostumeJob
): BasicCostumeJob | undefined {
  const code = costumeCode.toUpperCase();
  const normalizedName = name.trim();

  // 기존 상점의 특별 코스튬은 기본 의상으로 변경하지 않음
  if (SHOP_COSTUMES.some(costume => costume.code === code)) return undefined;

  const basic =
    /BASIC|DEFAULT|STARTER|기본/.test(code) ||
    /기본|초기 의상|초기 코스튬/.test(normalizedName);

  if (!basic) return undefined;

  if (/WARRIOR|SWORD|FIGHTER|검사|전사/.test(code + normalizedName)) {
    return 'warrior';
  }

  if (/MAGE|WIZARD|MAGICIAN|마법사/.test(code + normalizedName)) {
    return 'mage';
  }

  if (/ARCHER|BOW|궁수/.test(code + normalizedName)) {
    return 'archer';
  }

  // 직업 구분이 없는 공용 기본 의상
  return currentJob;
}

export const getCostumeImage = (
  costumeCode: string,
  name?: string
): ImageSourcePropType | undefined => {
  const code = costumeCode.toUpperCase();
  const normalizedName = name?.trim();
  const costume = SHOP_COSTUMES.find(item => item.code === code)
    ?? SHOP_COSTUMES.find(item => item.name === normalizedName);
  if (costume) return costume.image;

  const basicJob = getBasicCostumeJob(code, normalizedName ?? '');
  return basicJob ? BASIC_IMAGES[basicJob] : undefined;
};
