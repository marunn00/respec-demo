import type { FacingDirection } from "@respec/pixel-engine";
import { CATALOG_ITEMS, getCatalogItem, getCatalogItemMeta, isHouseSkinId } from "@/lib/catalog";
import { isWallSnapItem, snapWallPlacement, validateRoomPlacement } from "@/lib/decor/footprint";
import type {
  DecorDraftDto,
  DecorDraftItem,
  DecorInventoryItemDto,
  DecorRotation,
  DecorScope,
  HouseDecorDto,
} from "@/lib/contracts";
import type { PetRoomSummary, PetSummary } from "@/lib/pets";
import type { PetWearables, WearableSlot } from "@/lib/types";
import { inferScopeFromItem, type StudioScope } from "./decorStore";

export const ROOM_SIZE = 8;
export const YARD_COLS = 3;
export const YARD_ROWS = 2;
export const YARD_MAX_ITEMS = 6;
export const STUDIO_HISTORY_LIMIT = 30;
export const DEFAULT_ROOM_THEME_ID = "theme_cozy_loft";
export const DEFAULT_HOUSE_SKIN_ID = "skin_default";

export const PET_FACINGS: readonly FacingDirection[] = ["front", "right", "back", "left"];

export const FACING_LABEL_KO: Record<FacingDirection, string> = {
  front: "앞모습",
  right: "오른쪽",
  back: "뒷모습",
  left: "왼쪽",
};

export const WEARABLE_SLOTS: readonly WearableSlot[] = ["head", "face", "back"];

export const WEARABLE_SLOT_LABEL: Record<WearableSlot, string> = {
  head: "머리",
  face: "얼굴",
  back: "등",
};

export interface RoomStudioDraft {
  themeId: string;
  items: DecorDraftItem[];
}

export interface YardStudioDraft {
  skinId: string;
  items: DecorDraftItem[];
}

export interface PetStudioDraft {
  wearables: PetWearables;
  moveFromPet: Partial<Record<WearableSlot, { petId: number; petName: string }>>;
}

export interface StudioHistory<T> {
  past: T[];
  present: T;
  future: T[];
}

export function normDecorRotation(deg: number): DecorRotation {
  const n = ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
  return (n === 0 || n === 90 || n === 180 || n === 270 ? n : 0) as DecorRotation;
}

export function nextDecorRotation(deg: DecorRotation): DecorRotation {
  return normDecorRotation(deg + 90);
}

export function nextPetFacing(cur: FacingDirection, delta: 1 | -1 = 1): FacingDirection {
  const idx = PET_FACINGS.indexOf(cur);
  const start = idx >= 0 ? idx : 0;
  return PET_FACINGS[(start + delta + PET_FACINGS.length) % PET_FACINGS.length];
}

export function initStudioHistory<T>(initial: T): StudioHistory<T> {
  return { past: [], present: initial, future: [] };
}

export function commitStudio<T>(h: StudioHistory<T>, next: T): StudioHistory<T> {
  if (JSON.stringify(h.present) === JSON.stringify(next)) return h;
  return {
    past: [...h.past.slice(-(STUDIO_HISTORY_LIMIT - 1)), h.present],
    present: next,
    future: [],
  };
}

export function undoStudio<T>(h: StudioHistory<T>): StudioHistory<T> {
  if (h.past.length === 0) return h;
  const prev = h.past[h.past.length - 1];
  return {
    past: h.past.slice(0, -1),
    present: prev,
    future: [h.present, ...h.future].slice(0, STUDIO_HISTORY_LIMIT),
  };
}

export function redoStudio<T>(h: StudioHistory<T>): StudioHistory<T> {
  if (h.future.length === 0) return h;
  const [next, ...rest] = h.future;
  return {
    past: [...h.past, h.present].slice(-STUDIO_HISTORY_LIMIT),
    present: next,
    future: rest,
  };
}

export function roomDraftFromDto(dto: DecorDraftDto): RoomStudioDraft {
  return {
    themeId: dto.themeId && dto.themeId.trim() ? dto.themeId : DEFAULT_ROOM_THEME_ID,
    items: dto.items.map((it) => ({
      key: it.key,
      itemId: it.itemId,
      x: it.x,
      y: it.y,
      rotation: normDecorRotation(it.rotation),
    })),
  };
}

export function yardDraftFromDto(dto: DecorDraftDto): YardStudioDraft {
  return {
    skinId: dto.skinId && dto.skinId.trim() ? dto.skinId : DEFAULT_HOUSE_SKIN_ID,
    items: dto.items
      .filter((it) => isInsideGrid("yard", it.x, it.y))
      .slice(0, YARD_MAX_ITEMS)
      .map((it) => ({
        key: it.key,
        itemId: it.itemId,
        x: it.x,
        y: it.y,
        rotation: normDecorRotation(it.rotation),
      })),
  };
}

export function roomDraftFromPet(room: PetRoomSummary | null | undefined): RoomStudioDraft {
  return {
    themeId: room?.themeId ?? DEFAULT_ROOM_THEME_ID,
    items: (room?.furniture ?? []).map((f) => ({
      key: String(f.id),
      itemId: f.itemId,
      x: f.x,
      y: f.y,
      rotation: normDecorRotation(f.rotation),
    })),
  };
}

export function yardDraftFromHouseDecor(decor: HouseDecorDto | null | undefined): YardStudioDraft {
  const skinId = decor?.skinId && decor.skinId.trim() ? decor.skinId.trim() : DEFAULT_HOUSE_SKIN_ID;
  return {
    skinId,
    items: (decor?.yard ?? [])
      .filter((it) => isInsideGrid("yard", it.x, it.z))
      .slice(0, YARD_MAX_ITEMS)
      .map((it, idx) => ({
        key: it.id ? String(it.id) : `yinit-${idx}`,
        itemId: it.itemId,
        x: it.x,
        y: it.z,
        rotation: normDecorRotation(it.rotation),
      })),
  };
}

export function petDraftFromPet(pet: Pick<PetSummary, "wearables"> | null | undefined): PetStudioDraft {
  return {
    wearables: {
      head: pet?.wearables?.head ?? null,
      face: pet?.wearables?.face ?? null,
      back: pet?.wearables?.back ?? null,
    },
    moveFromPet: {},
  };
}

export function isInsideGrid(scope: DecorScope, x: number, y: number): boolean {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0) return false;
  return scope === "room" ? x < ROOM_SIZE && y < ROOM_SIZE : x < YARD_COLS && y < YARD_ROWS;
}

export function studioTileProblem(
  scope: DecorScope,
  items: readonly DecorDraftItem[],
  x: number,
  y: number,
  ignoreKey?: string,
  itemId?: string,
  rotation: DecorRotation = 0
): string | null {
  if (scope === "yard") {
    if (!isInsideGrid("yard", x, y)) {
      return "마당 밖이에요";
    }
    if (!ignoreKey && items.length >= YARD_MAX_ITEMS) {
      return "마당에는 최대 6개까지 놓을 수 있어요";
    }
    if (items.some((it) => it.key !== ignoreKey && it.x === x && it.y === y)) {
      return "이미 소품이 놓여 있어요";
    }
    return null;
  }

  const check = validateRoomPlacement(
    { itemId: itemId ?? "_tile_1x1", x, y, rotation },
    { existingItems: items, ignoreKey: ignoreKey ?? null }
  );
  if (check.valid) return null;
  switch (check.reason) {
    case "out_of_bounds":
      return "방 밖이에요";
    case "door_blocked":
      return "문 앞은 비워 둬야 해요";
    case "wall_required":
      return "벽에 붙여 놓아야 해요";
    case "pet_wait_blocked":
      return "펫이 서는 자리예요";
    case "collision":
    default:
      return "다른 가구와 겹쳐요";
  }
}

export function nearestFreeTile(
  scope: DecorScope,
  items: readonly DecorDraftItem[],
  itemId?: string,
  rotation: DecorRotation = 0
): { x: number; y: number } | null {
  if (scope === "yard") {
    if (items.length >= YARD_MAX_ITEMS) return null;
    const order: Array<[number, number]> = [
      [1, 0],
      [0, 0],
      [2, 0],
      [1, 1],
      [0, 1],
      [2, 1],
    ];
    for (const [x, y] of order) {
      if (!studioTileProblem("yard", items, x, y, undefined, itemId, rotation)) return { x, y };
    }
    return null;
  }

  if (itemId && isWallSnapItem(itemId)) {
    for (let x = 0; x < ROOM_SIZE; x += 1) {
      const snapped = snapWallPlacement(itemId, x, 0, 0);
      if (!studioTileProblem("room", items, snapped.x, snapped.y, undefined, itemId, snapped.rotation)) {
        return { x: snapped.x, y: snapped.y };
      }
    }
    for (let y = 0; y < ROOM_SIZE; y += 1) {
      const snapped = snapWallPlacement(itemId, 0, y, 90);
      if (!studioTileProblem("room", items, snapped.x, snapped.y, undefined, itemId, snapped.rotation)) {
        return { x: snapped.x, y: snapped.y };
      }
    }
    return null;
  }

  const c = (ROOM_SIZE - 1) / 2;
  let best: { x: number; y: number; d: number } | null = null;
  for (let y = 0; y < ROOM_SIZE; y += 1) {
    for (let x = 0; x < ROOM_SIZE; x += 1) {
      if (studioTileProblem("room", items, x, y, undefined, itemId, rotation)) continue;
      const d = (x - c) ** 2 + (y - c) ** 2;
      if (!best || d < best.d) best = { x, y, d };
    }
  }
  return best ? { x: best.x, y: best.y } : null;
}

export function isGridFull(scope: DecorScope, items: readonly DecorDraftItem[]): boolean {
  return nearestFreeTile(scope, items) === null;
}

export function placeStudioItem<T extends { items: DecorDraftItem[] }>(
  draft: T,
  itemId: string,
  x: number,
  y: number,
  rotation: DecorRotation,
  key: string
): T {
  return {
    ...draft,
    items: [...draft.items, { key, itemId, x, y, rotation: normDecorRotation(rotation) }],
  };
}

export function moveStudioItem<T extends { items: DecorDraftItem[] }>(
  draft: T,
  key: string,
  x: number,
  y: number,
  rotation?: DecorRotation
): T {
  return {
    ...draft,
    items: draft.items.map((it) =>
      it.key === key
        ? { ...it, x, y, rotation: rotation !== undefined ? normDecorRotation(rotation) : it.rotation }
        : it
    ),
  };
}

export function rotateStudioItem<T extends { items: DecorDraftItem[] }>(draft: T, key: string): T {
  return {
    ...draft,
    items: draft.items.map((it) =>
      it.key === key ? { ...it, rotation: nextDecorRotation(it.rotation) } : it
    ),
  };
}

export function removeStudioItem<T extends { items: DecorDraftItem[] }>(draft: T, key: string): T {
  return {
    ...draft,
    items: draft.items.filter((it) => it.key !== key),
  };
}

/**
 * Applies a canvas drop onto `draft` atomically. Returns `{ draft, key, accepted }`:
 * if invalid (out of bounds, colliding, full grid), returns original `draft` unchanged (snap-back).
 */
export function applyDropToDraft<T extends { items: DecorDraftItem[] }>(
  scope: DecorScope,
  draft: T,
  event: {
    itemId: string;
    sourceKey: string | null;
    x: number;
    y: number;
    rotation: DecorRotation;
    valid: boolean;
  },
  newKey: string
): { draft: T; key: string | null; accepted: boolean; problem: string | null } {
  const problem = !event.valid
    ? "놓을 수 없는 위치예요"
    : studioTileProblem(
        scope,
        draft.items,
        event.x,
        event.y,
        event.sourceKey ?? undefined,
        event.itemId,
        event.rotation
      );
  if (problem) {
    return { draft, key: event.sourceKey, accepted: false, problem };
  }
  if (event.sourceKey) {
    if (!draft.items.some((it) => it.key === event.sourceKey)) {
      return { draft, key: null, accepted: false, problem: "대상을 찾지 못했어요" };
    }
    return {
      draft: moveStudioItem(draft, event.sourceKey, event.x, event.y, event.rotation),
      key: event.sourceKey,
      accepted: true,
      problem: null,
    };
  }
  return {
    draft: placeStudioItem(draft, event.itemId, event.x, event.y, event.rotation, newKey),
    key: newKey,
    accepted: true,
    problem: null,
  };
}

export function toDecorDraftDto(
  scope: DecorScope,
  petId: number,
  draft: RoomStudioDraft | YardStudioDraft
): DecorDraftDto {
  const cleanItems: DecorDraftItem[] = draft.items.map(({ key, itemId, x, y, rotation }) => ({
    key,
    itemId,
    x,
    y,
    rotation,
  }));
  if (scope === "room") {
    return {
      scope: "room",
      petId,
      items: cleanItems,
      themeId: (draft as RoomStudioDraft).themeId,
    };
  }
  return {
    scope: "yard",
    petId,
    items: cleanItems,
    skinId: (draft as YardStudioDraft).skinId,
  };
}

function sortedPlacementKey(items: readonly DecorDraftItem[]): string {
  return items
    .map((it) => `${it.itemId}@${it.x},${it.y},${it.rotation}`)
    .sort()
    .join("|");
}

export function isRoomDraftDirty(original: RoomStudioDraft, draft: RoomStudioDraft): boolean {
  if (original.themeId !== draft.themeId) return true;
  return sortedPlacementKey(original.items) !== sortedPlacementKey(draft.items);
}

export function isYardDraftDirty(original: YardStudioDraft, draft: YardStudioDraft): boolean {
  if (original.skinId !== draft.skinId) return true;
  return sortedPlacementKey(original.items) !== sortedPlacementKey(draft.items);
}

export function isPetDraftDirty(original: PetWearables, draft: PetStudioDraft): boolean {
  return WEARABLE_SLOTS.some((slot) => (original[slot] ?? null) !== (draft.wearables[slot] ?? null));
}

export function remainingStock(
  itemId: string,
  inventoryAvailable: number,
  originalItems: readonly DecorDraftItem[],
  draftItems: readonly DecorDraftItem[]
): number {
  const before = originalItems.filter((i) => i.itemId === itemId).length;
  const now = draftItems.filter((i) => i.itemId === itemId).length;
  return inventoryAvailable - (now - before);
}

export function scopeForCatalogItem(itemId: string): StudioScope {
  return inferScopeFromItem(itemId, "room");
}

export type RoomFilterKey = "all" | "furniture" | "light_plant" | "theme";
export type YardFilterKey = "props" | "skin";
export type PetFilterKey = "all" | WearableSlot;

export function filterRoomFurniture(
  items: readonly DecorInventoryItemDto[],
  filter: RoomFilterKey,
  query: string
): DecorInventoryItemDto[] {
  const q = query.trim().toLowerCase();
  return items.filter((it) => {
    if (it.ownedQty <= 0 || it.kind !== "room_furniture") return false;
    if (q && !it.name.toLowerCase().includes(q) && !it.itemId.toLowerCase().includes(q)) return false;
    if (filter === "light_plant") {
      return Boolean(it.emitsLight) || /plant|flower|herb|lamp|light|projector|candle|lantern/.test(it.itemId);
    }
    if (filter === "furniture") {
      return !it.emitsLight && !/plant|flower|herb/.test(it.itemId);
    }
    return true;
  });
}

export function filterYardProps(items: readonly DecorInventoryItemDto[], query: string): DecorInventoryItemDto[] {
  const q = query.trim().toLowerCase();
  return items.filter((it) => {
    if (it.ownedQty <= 0 || it.kind !== "yard") return false;
    if (q && !it.name.toLowerCase().includes(q) && !it.itemId.toLowerCase().includes(q)) return false;
    return true;
  });
}

export function filterOwnedThemes(items: readonly DecorInventoryItemDto[], query: string): DecorInventoryItemDto[] {
  const q = query.trim().toLowerCase();
  return items.filter((it) => {
    if (it.ownedQty <= 0 || it.kind !== "theme") return false;
    if (q && !it.name.toLowerCase().includes(q)) return false;
    return true;
  });
}

export interface SkinDrawerOption {
  itemId: string;
  name: string;
  paletteHex: string;
  owned: boolean;
}

export function resolveOwnedSkinOptions(items: readonly DecorInventoryItemDto[]): SkinDrawerOption[] {
  const ownedIds = new Set(items.filter((it) => it.ownedQty > 0 && isHouseSkinId(it.itemId)).map((it) => it.itemId));
  const out: SkinDrawerOption[] = [
    { itemId: DEFAULT_HOUSE_SKIN_ID, name: "기본 오두막 외관", paletteHex: "#9b7b5b", owned: true },
  ];
  for (const c of CATALOG_ITEMS) {
    if (c.type === "room_theme" && isHouseSkinId(c.id) && c.id !== DEFAULT_HOUSE_SKIN_ID && ownedIds.has(c.id)) {
      out.push({ itemId: c.id, name: c.name, paletteHex: c.paletteHex ?? "#8d7b68", owned: true });
    }
  }
  return out;
}

export function filterWearablesForPet(
  items: readonly DecorInventoryItemDto[],
  slotFilter: PetFilterKey,
  query: string
): DecorInventoryItemDto[] {
  const q = query.trim().toLowerCase();
  return items.filter((it) => {
    if (it.ownedQty <= 0 || it.kind !== "wearable") return false;
    const itemMeta = getCatalogItem(it.itemId);
    const slot = it.slot ?? itemMeta?.slot;
    if (slotFilter !== "all" && slot !== slotFilter) return false;
    if (q && !it.name.toLowerCase().includes(q)) return false;
    return true;
  });
}

export interface RectLike {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface StudioViewportInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export function isPointInRect(
  clientX: number,
  clientY: number,
  rect: RectLike | null | undefined
): boolean {
  if (!rect) return false;
  return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
}

export function computeStudioInsets(
  viewport: { width: number; height: number },
  rects: {
    topBar?: RectLike | null;
    drawer?: RectLike | null;
    leftRail?: RectLike | null;
  }
): StudioViewportInsets {
  const top = rects.topBar ? Math.max(0, Math.round(rects.topBar.bottom + 8)) : 0;
  if (viewport.width >= 1024) {
    return {
      top,
      right: rects.drawer ? Math.max(0, Math.round(viewport.width - rects.drawer.left + 8)) : 430,
      bottom: 16,
      left:
        rects.leftRail && rects.leftRail.right > rects.leftRail.left
          ? Math.max(0, Math.round(rects.leftRail.right + 8))
          : 0,
    };
  }
  return {
    top,
    right: 0,
    bottom: rects.drawer ? Math.max(0, Math.round(viewport.height - rects.drawer.top + 8)) : 224,
    left: 0,
  };
}

export function clampToolbarAnchor(
  anchor: { x: number; y: number },
  viewport: { width: number; height: number },
  toolbar: { width: number; height: number } = { width: 176, height: 52 }
): { left: number; top: number } {
  const margin = 12;
  const maxLeft = Math.max(margin, viewport.width - toolbar.width - margin);
  const left = Math.min(maxLeft, Math.max(margin, Math.round(anchor.x - toolbar.width / 2)));
  const preferredTop = Math.round(anchor.y - toolbar.height - 16);
  const maxTop = Math.max(68, viewport.height - toolbar.height - 230);
  const top = Math.min(maxTop, Math.max(68, preferredTop));
  return { left, top };
}

export function decorSaveReaction(scope: DecorScope | "pet", lastItemId: string | null, switchedSurface: boolean): string {
  if (scope === "pet") {
    return "새 옷차림이 잘 어울려요.";
  }
  if (scope === "yard") {
    if (switchedSurface && !lastItemId) return "우리 집 외관이 새로워졌어요.";
    if (lastItemId === "yard_bench") return "마당 벤치에 잠깐 앉아 쉴래요.";
    if (lastItemId === "yard_lantern") return "밤에도 마당 앞이 환해졌어요.";
    return "집 앞 마당이 포근해졌어요.";
  }
  if (switchedSurface && !lastItemId) return "방 분위기가 새로워졌어요.";
  if (lastItemId && /book|shelf/.test(lastItemId)) return "책이 많아서 밤이 기다려져요.";
  if (lastItemId && /bed|sofa|cushion/.test(lastItemId)) return "푹신해서 여기서 쉬기 좋아요.";
  if (lastItemId && /lamp|light|star|projector/.test(lastItemId)) return "불빛이 따뜻해서 마음에 들어요.";
  return "방이 정돈되어 기분이 좋아요.";
}

export function studioMetaOfItem(itemId: string) {
  return getCatalogItemMeta(itemId);
}
