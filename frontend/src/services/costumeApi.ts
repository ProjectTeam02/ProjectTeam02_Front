/** 코스튬 상품·구매·보유·장착 API 계약입니다. */
import { BackendError, object } from './backend.ts';

const invalid = (): never => { throw new BackendError('코스튬 API 응답 형식이 예상과 다릅니다.', 0, 'INVALID_COSTUME_RESPONSE'); };
const str = (v: unknown): string => typeof v === 'string' ? v : invalid();
const integer = (v: unknown): number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : invalid();
const nullable = (v: unknown): string | null => v === null ? null : str(v);
const nullablePrice = (v: unknown): number | null => v === null ? null : integer(v);
const bool = (v: unknown): boolean => typeof v === 'boolean' ? v : invalid();
const array = <T>(v: unknown, decode: (item: unknown) => T): T[] => Array.isArray(v) ? v.map(decode) : invalid();

const CLASS_NAMES = { WARRIOR: '검사', MAGE: '마법사', ARCHER: '궁수' } as const;
type CostumeClassCode = keyof typeof CLASS_NAMES;
type CostumeAcquireType = 'DEFAULT' | 'PURCHASE';

// 서버가 연결 직업을 지정한 상품에만 안내 이름을 표시합니다.
export const costumeClassName = (code: CostumeClassCode | null) => code ? CLASS_NAMES[code] : null;

export interface Costume {
  itemId: string; costumeCode: string; name: string; description: string | null; flavorText: string | null;
  category: string; priceCoin: number | null; imageKey: string | null; thumbnailKey: string | null;
  isOnSale: boolean; owned: boolean; equipped: boolean;
  classCode: CostumeClassCode | null; acquireType?: CostumeAcquireType;
}
export const costumeDecoder = (value: unknown): Costume => {
  const d = object(value);
  const code = d.classCode;
  const classCode = code == null ? null : code === 'WARRIOR' || code === 'MAGE' || code === 'ARCHER' ? code : invalid();
  const acquired = d.acquireType;
  const acquireType = acquired === undefined || acquired === 'DEFAULT' || acquired === 'PURCHASE' ? acquired : invalid();
  return { itemId: str(d.itemId), costumeCode: str(d.costumeCode), name: str(d.name),
    description: nullable(d.description), flavorText: nullable(d.flavorText), category: str(d.category),
    priceCoin: nullablePrice(d.priceCoin), imageKey: nullable(d.imageKey), thumbnailKey: nullable(d.thumbnailKey),
    isOnSale: bool(d.isOnSale), owned: bool(d.owned), equipped: bool(d.equipped), classCode, acquireType };
};
export interface CostumeList { items: Costume[]; page: number; size: number; total: number }
export const costumesDecoder = (value: unknown): CostumeList => {
  const d = object(value);
  return { items: array(d.items, costumeDecoder), page: integer(d.page), size: integer(d.size), total: integer(d.total) };
};
export interface CostumePurchase { purchaseId: string; itemId: string; coinBalance: number; duplicate?: boolean }
export const purchaseDecoder = (value: unknown): CostumePurchase => {
  const d = object(value);
  return { purchaseId: str(d.purchaseId), itemId: str(d.itemId), coinBalance: integer(d.coinBalance),
    duplicate: d.duplicate === undefined ? undefined : bool(d.duplicate) };
};

export interface CostumeInventory { items: Costume[]; purchasedItems: Costume[]; equipped: { category: string; itemId: string }[] }
export const inventoryDecoder = (value: unknown): CostumeInventory => {
  const d = object(value);
  const items = array(d.items, costumeDecoder);
  // 획득 방식이 없는 이전 API에서는 가격이 저장된 상품만 보유 코스튬에 포함합니다.
  const purchasedItems = items.filter(item => item.acquireType === 'PURCHASE' || (item.acquireType === undefined && item.priceCoin !== null));
  return { items, purchasedItems, equipped: array(d.equipped, value => {
    const item = object(value);
    return { category: str(item.category), itemId: str(item.itemId) };
  }) };
};
export const equipDecoder = (value: unknown) => {
  const d = object(value);
  return { category: str(d.category), itemId: str(d.itemId) };
};

export const COSTUME_PATHS = {
  shop: '/api/v1/shop/costumes',
  detail: (itemId: string) => `/api/v1/shop/costumes/${encodeURIComponent(itemId)}`,
  purchase: '/api/v1/shop/purchases',
  inventory: '/api/v1/inventory',
};
export const equipCostumePath = (itemId: string) => `/api/v1/inventory/${encodeURIComponent(itemId)}/equip`;
