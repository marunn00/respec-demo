/**
 * Pure client-side model for 3x2 yard decorating & house skin customization.
 * Mirrors backend constraints in `lib/inventory.ts` (`YARD_MAX_X = 2`, `YARD_MAX_Z = 1`)
 * and maintains undo/redo history until the user confirms saving via PATCH.
 */
import { formatApiError } from "@/lib/apiClient";
import { CATALOG_ITEMS, getCatalogItemMeta, isHouseSkinId } from "@/lib/catalog";
import type { HouseDecorDto } from "@/lib/contracts";
import type { InventoryItemSummary } from "@/lib/inventory";

export const YARD_COLS = 3;
export const YARD_ROWS = 2;
export const YARD_MAX_ITEMS = 6;
export const YARD_HISTORY_LIMIT = 30;
export const DEFAULT_HOUSE_SKIN_ID = "skin_default";

export type YardRotation = 0 | 90 | 180 | 270;

export interface YardPlacementDraft {
  key: string;
  itemId: string;
  x: number;
  z: number;
  rotation: YardRotation;
}

export interface YardDraft {
  skinId: string;
  yard: YardPlacementDraft[];
}

export interface YardHistory {
  past: YardDraft[];
  present: YardDraft;
  future: YardDraft[];
}

export interface HouseSkinOption {
  id: string;
  name: string;
  description: string;
  paletteHex: string;
  price: number;
  owned: boolean;
}

const VALID_ROTATIONS = new Set<number>([0, 90, 180, 270]);

export function normalizeYardRotation(deg: number): YardRotation {
  const n = ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
  return (VALID_ROTATIONS.has(n) ? n : 0) as YardRotation;
}

export function isInsideYard(x: number, z: number): boolean {
  return Number.isInteger(x) && Number.isInteger(z) && x >= 0 && x < YARD_COLS && z >= 0 && z < YARD_ROWS;
}

export function draftFromHouseDecor(decor: HouseDecorDto | null | undefined): YardDraft {
  const skinId = decor?.skinId && decor.skinId.trim() ? decor.skinId.trim() : DEFAULT_HOUSE_SKIN_ID;
  const yard: YardPlacementDraft[] = (decor?.yard ?? [])
    .filter((it) => isInsideYard(it.x, it.z))
    .slice(0, YARD_MAX_ITEMS)
    .map((it, idx) => ({
      key: it.id ? `y${it.id}` : `yinit-${idx}-${it.itemId}`,
      itemId: it.itemId,
      x: it.x,
      z: it.z,
      rotation: normalizeYardRotation(it.rotation),
    }));
  return { skinId, yard };
}

export function toHouseDecorPayload(draft: YardDraft): {
  skinId: string;
  yard: Array<{ itemId: string; x: number; z: number; rotation: YardRotation }>;
} {
  return {
    skinId: draft.skinId || DEFAULT_HOUSE_SKIN_ID,
    yard: draft.yard.map(({ itemId, x, z, rotation }) => ({ itemId, x, z, rotation })),
  };
}

export function yardTileProblem(draft: YardDraft, x: number, z: number, ignoreKey?: string): string | null {
  if (!isInsideYard(x, z)) return "마당 밖이에요";
  if (draft.yard.some((it) => it.key !== ignoreKey && it.x === x && it.z === z)) {
    return "이미 소품이 놓여 있어요";
  }
  return null;
}

/** First free cell in the 3x2 front yard, preferring the center-front tile (1, 0) outward. */
export function nearestEmptyYardTile(draft: YardDraft): { x: number; z: number } | null {
  const order: Array<[number, number]> = [
    [1, 0],
    [0, 0],
    [2, 0],
    [1, 1],
    [0, 1],
    [2, 1],
  ];
  for (const [x, z] of order) {
    if (!yardTileProblem(draft, x, z)) return { x, z };
  }
  return null;
}

export function findYardItemAt(draft: YardDraft, x: number, z: number): YardPlacementDraft | null {
  return draft.yard.find((it) => it.x === x && it.z === z) ?? null;
}

export function placeYardItem(
  draft: YardDraft,
  itemId: string,
  x: number,
  z: number,
  rotation: YardRotation,
  key: string
): YardDraft {
  return {
    ...draft,
    yard: [...draft.yard, { key, itemId, x, z, rotation: normalizeYardRotation(rotation) }],
  };
}

export function moveYardItem(draft: YardDraft, key: string, x: number, z: number): YardDraft {
  return {
    ...draft,
    yard: draft.yard.map((it) => (it.key === key ? { ...it, x, z } : it)),
  };
}

export function rotateYardItem(draft: YardDraft, key: string): YardDraft {
  return {
    ...draft,
    yard: draft.yard.map((it) =>
      it.key === key ? { ...it, rotation: normalizeYardRotation(it.rotation + 90) } : it
    ),
  };
}

export function removeYardItem(draft: YardDraft, key: string): YardDraft {
  return {
    ...draft,
    yard: draft.yard.filter((it) => it.key !== key),
  };
}

export function setHouseSkin(draft: YardDraft, skinId: string): YardDraft {
  return {
    ...draft,
    skinId: skinId || DEFAULT_HOUSE_SKIN_ID,
  };
}

export function initYardHistory(present: YardDraft): YardHistory {
  return { past: [], present, future: [] };
}

export function commitYard(history: YardHistory, next: YardDraft): YardHistory {
  if (JSON.stringify(history.present) === JSON.stringify(next)) return history;
  return {
    past: [...history.past.slice(-(YARD_HISTORY_LIMIT - 1)), history.present],
    present: next,
    future: [],
  };
}

export function undoYard(history: YardHistory): YardHistory {
  if (history.past.length === 0) return history;
  const prev = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: prev,
    future: [history.present, ...history.future].slice(0, YARD_HISTORY_LIMIT),
  };
}

export function redoYard(history: YardHistory): YardHistory {
  if (history.future.length === 0) return history;
  const [next, ...rest] = history.future;
  return {
    past: [...history.past, history.present].slice(-YARD_HISTORY_LIMIT),
    present: next,
    future: rest,
  };
}

function sortedYardKey(items: readonly YardPlacementDraft[]): string {
  return items
    .map((it) => `${it.itemId}@${it.x},${it.z},${it.rotation}`)
    .sort()
    .join("|");
}

export function isYardDirty(original: YardDraft, draft: YardDraft): boolean {
  if (original.skinId !== draft.skinId) return true;
  return sortedYardKey(original.yard) !== sortedYardKey(draft.yard);
}

/** Remaining placeable stock for `itemId` taking unsaved additions/removals into account. */
export function availableYardStock(
  itemId: string,
  inventoryAvailable: number,
  original: YardDraft,
  draft: YardDraft
): number {
  const before = original.yard.filter((i) => i.itemId === itemId).length;
  const now = draft.yard.filter((i) => i.itemId === itemId).length;
  return inventoryAvailable - (now - before);
}

/** Owned inventory items that belong to `zone: "yard"` and are placeable outdoor props. */
export function filterYardInventoryProps(items: readonly InventoryItemSummary[]): InventoryItemSummary[] {
  return items.filter(
    (it) => it.type === "furniture" && it.ownedQty > 0 && getCatalogItemMeta(it.itemId).zone === "yard"
  );
}

/** All house skins (default + catalog skins) annotated with ownership from inventory. */
export function resolveHouseSkinOptions(items: readonly InventoryItemSummary[]): HouseSkinOption[] {
  const ownedSet = new Set(
    items.filter((it) => it.ownedQty > 0 && isHouseSkinId(it.itemId)).map((it) => it.itemId)
  );
  const options: HouseSkinOption[] = [
    {
      id: DEFAULT_HOUSE_SKIN_ID,
      name: "기본 오두막 외관",
      description: "따뜻한 원목 기둥과 아담한 지붕이 어우러진 기본 외관",
      paletteHex: "#9b7b5b",
      price: 0,
      owned: true,
    },
  ];
  for (const item of CATALOG_ITEMS) {
    if (item.type === "room_theme" && isHouseSkinId(item.id) && item.id !== DEFAULT_HOUSE_SKIN_ID) {
      options.push({
        id: item.id,
        name: item.name,
        description: item.description,
        paletteHex: item.paletteHex ?? "#8d7b68",
        price: item.price,
        owned: ownedSet.has(item.id),
      });
    }
  }
  return options;
}

const YARD_ERROR_MESSAGES: Record<string, string> = {
  invalid_house_skin: "선택한 집 외관 정보를 다시 확인해 주세요.",
  skin_not_owned: "아직 보유하지 않은 집 외관이에요. 상점에서 먼저 구매해 주세요.",
  invalid_yard_layout: "마당에는 최대 6개의 소품만 놓을 수 있어요.",
  invalid_yard_item: "마당에 놓을 수 없는 소품이 포함되어 있어요.",
  invalid_yard_coordinates: "마당 칸 좌표(3×2)가 올바르지 않아요.",
  tile_occupied: "같은 마당 칸에는 소품을 하나씩만 놓을 수 있어요.",
  item_not_owned: "보유하지 않은 소품은 배치할 수 없어요.",
  insufficient_quantity: "다른 마당이나 방에서 사용 중이어서 남은 수량이 부족해요.",
  nothing_to_update: "변경된 내용이 없어 저장할 수 없어요.",
  room_not_found: "이 펫의 집 정보를 아직 찾지 못했어요.",
  network_error: "네트워크 연결이 불안정해 저장하지 못했어요. 잠시 후 다시 시도해 주세요.",
};

export function formatYardError(err: unknown): string {
  if (err && typeof err === "object" && "code" in err) {
    const code = String((err as { code: unknown }).code);
    if (code in YARD_ERROR_MESSAGES) return YARD_ERROR_MESSAGES[code];
  }
  if (err instanceof Error && err.message in YARD_ERROR_MESSAGES) {
    return YARD_ERROR_MESSAGES[err.message];
  }
  return formatApiError(err);
}

export function yardSaveReaction(lastItemId: string | null, skinChanged: boolean): string {
  if (skinChanged && !lastItemId) return "우리 집 겉모습이 새로워졌어!";
  if (lastItemId === "yard_bench") return "집 앞 벤치에 잠깐 앉아 쉴래";
  if (lastItemId === "yard_lantern") return "밤에도 마당 앞이 환해졌어";
  if (lastItemId === "yard_flower_arch") return "꽃 아치 아래로 지나갈 때마다 기분이 좋아";
  if (lastItemId === "yard_mailbox") return "우체통에 편지가 올까 기다려져";
  if (lastItemId === "yard_pinwheel") return "바람 불 때마다 바람개비가 빙글빙글 돌아";
  return "집 앞 마당이 예뻐졌어!";
}
