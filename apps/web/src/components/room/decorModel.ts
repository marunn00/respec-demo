/**
 * Room decorating draft (UX spec §8.1). Everything is client-side until 저장; saving turns the
 * difference between the original room and the draft into one batch of room actions.
 */
import type { PetRoomSummary } from "@/lib/pets";
import type { RoomMutationAction } from "@/lib/inventory";

export const ROOM_SIZE = 8;
export const HISTORY_LIMIT = 30;

export type Rotation = 0 | 90 | 180 | 270;

export interface DraftItem {
  key: string;
  itemId: string;
  x: number;
  y: number;
  rotation: Rotation;
  /** Server placement id for items that already exist in the room. */
  placementId?: number;
}

export interface RoomDraft {
  themeId: string;
  items: DraftItem[];
}

export interface DecorHistory {
  past: RoomDraft[];
  present: RoomDraft;
  future: RoomDraft[];
}

export function normRotation(r: number): Rotation {
  const v = ((Math.round(r / 90) * 90) % 360 + 360) % 360;
  return v as Rotation;
}

export function draftFromRoom(room: PetRoomSummary | null): RoomDraft {
  return {
    themeId: room?.themeId ?? "theme_cozy_loft",
    items: (room?.furniture ?? []).map((f) => ({
      key: `p${f.id}`,
      itemId: f.itemId,
      x: f.x,
      y: f.y,
      rotation: normRotation(f.rotation),
      placementId: f.id,
    })),
  };
}

export function initHistory(draft: RoomDraft): DecorHistory {
  return { past: [], present: draft, future: [] };
}

export function commit(h: DecorHistory, next: RoomDraft): DecorHistory {
  const past = [...h.past, h.present].slice(-HISTORY_LIMIT);
  return { past, present: next, future: [] };
}

export function undo(h: DecorHistory): DecorHistory {
  if (!h.past.length) return h;
  const prev = h.past[h.past.length - 1];
  return { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future] };
}

export function redo(h: DecorHistory): DecorHistory {
  if (!h.future.length) return h;
  const [next, ...rest] = h.future;
  return { past: [...h.past, h.present], present: next, future: rest };
}

export function isInside(x: number, y: number): boolean {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < ROOM_SIZE && y < ROOM_SIZE;
}

/** Why a tile is not usable, or null when it is. `ignoreKey` lets an item move onto its own tile. */
export function tileProblem(draft: RoomDraft, x: number, y: number, ignoreKey?: string): string | null {
  if (!isInside(x, y)) return "방 밖이에요";
  if (draft.items.some((it) => it.key !== ignoreKey && it.x === x && it.y === y)) return "다른 가구와 겹쳐요";
  return null;
}

/** Closest free tile to the room center (where a new item first appears). */
export function nearestEmptyTile(draft: RoomDraft): { x: number; y: number } | null {
  const c = (ROOM_SIZE - 1) / 2;
  let best: { x: number; y: number; d: number } | null = null;
  for (let y = 0; y < ROOM_SIZE; y += 1) {
    for (let x = 0; x < ROOM_SIZE; x += 1) {
      if (tileProblem(draft, x, y)) continue;
      const d = (x - c) ** 2 + (y - c) ** 2;
      if (!best || d < best.d) best = { x, y, d };
    }
  }
  return best ? { x: best.x, y: best.y } : null;
}

export function placeItem(draft: RoomDraft, itemId: string, x: number, y: number, rotation: Rotation, key: string): RoomDraft {
  return { ...draft, items: [...draft.items, { key, itemId, x, y, rotation }] };
}

export function moveItem(draft: RoomDraft, key: string, x: number, y: number): RoomDraft {
  return { ...draft, items: draft.items.map((it) => (it.key === key ? { ...it, x, y } : it)) };
}

export function rotateItem(draft: RoomDraft, key: string): RoomDraft {
  return {
    ...draft,
    items: draft.items.map((it) => (it.key === key ? { ...it, rotation: normRotation(it.rotation + 90) } : it)),
  };
}

export function storeItem(draft: RoomDraft, key: string): RoomDraft {
  return { ...draft, items: draft.items.filter((it) => it.key !== key) };
}

export function setTheme(draft: RoomDraft, themeId: string): RoomDraft {
  return { ...draft, themeId };
}

export function isDirty(original: RoomDraft, draft: RoomDraft): boolean {
  return diffOps(original, draft).length > 0;
}

/** Stock left in the drawer for an item, given what the draft added or stored. */
export function availableInDraft(itemId: string, inventoryAvailable: number, original: RoomDraft, draft: RoomDraft): number {
  const before = original.items.filter((i) => i.itemId === itemId).length;
  const now = draft.items.filter((i) => i.itemId === itemId).length;
  return inventoryAvailable - (now - before);
}

/**
 * Ops in server order: remove → place (new and moved) → rotate → set_theme.
 * A moved item is removed and placed again so the server never sees two items on one tile mid-batch.
 */
export function diffOps(original: RoomDraft, draft: RoomDraft): RoomMutationAction[] {
  const removes: RoomMutationAction[] = [];
  const places: RoomMutationAction[] = [];
  const rotates: RoomMutationAction[] = [];
  const byPlacement = new Map(draft.items.filter((i) => i.placementId).map((i) => [i.placementId as number, i]));

  for (const o of original.items) {
    if (!o.placementId) continue;
    const d = byPlacement.get(o.placementId);
    if (!d) {
      removes.push({ action: "remove", placementId: o.placementId });
    } else if (d.x !== o.x || d.y !== o.y) {
      removes.push({ action: "remove", placementId: o.placementId });
      places.push({ action: "place", itemId: d.itemId, x: d.x, y: d.y, rotation: d.rotation });
    } else if (d.rotation !== o.rotation) {
      rotates.push({ action: "rotate", placementId: o.placementId, rotation: d.rotation });
    }
  }
  for (const d of draft.items) {
    if (!d.placementId) places.push({ action: "place", itemId: d.itemId, x: d.x, y: d.y, rotation: d.rotation });
  }
  const ops = [...removes, ...places, ...rotates];
  if (draft.themeId !== original.themeId) ops.push({ action: "set_theme", themeId: draft.themeId });
  return ops;
}

/** One-line pet reaction after saving, by the last placed item's kind (template, no LLM). */
export function decorReaction(itemId: string | null): string {
  if (!itemId) return "방이 새로워졌다. 마음에 들어";
  if (/book|shelf/.test(itemId)) return "여기 책 많다. 밤에 읽을래";
  if (/bed|sofa|cushion/.test(itemId)) return "푹신하다. 여기서 쉬어야지";
  if (/lamp|light|star|projector/.test(itemId)) return "불빛이 예쁘다. 밤이 기다려져";
  if (/plant|flower|pot/.test(itemId)) return "초록색이 생겼어. 물 줘야지";
  if (/water|fridge|table|kitchen/.test(itemId)) return "여기서 밥 먹으면 맛있겠다";
  return "새 가구 고마워. 여기 마음에 들어";
}

export type DecorItemTapOutcome = "ghost_preview" | "cancel_move" | "blocked_overlap" | "select";

/** Decides what tapping a placed 3D item means; prevents switching selection mid-move. */
export function resolveDecorItemTap(
  state: { ghost: boolean; selected: string | null; moving: boolean },
  tappedKey: string
): DecorItemTapOutcome {
  if (state.ghost) return "ghost_preview";
  if (state.selected && state.moving) {
    return tappedKey === state.selected ? "cancel_move" : "blocked_overlap";
  }
  return "select";
}
