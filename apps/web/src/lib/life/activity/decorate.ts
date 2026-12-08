/**
 * Home-keeping: a pet occasionally rearranges its own room (≤1/day). Uses the existing room
 * mutation logic (ownership, quantities, occupancy) so the pet can't do anything the user couldn't.
 */
import { getCatalogItem } from "../../catalog";
import { prisma } from "../../db";
import { mutatePetRoom } from "../../inventory";
import { obj, subj } from "./diary";

export const ROOM_SIZE = 8;
/** Where the pet stands in its room (room:center) — never furnished. */
export const RESERVED_TILES: ReadonlySet<string> = new Set(["3,3", "3,4", "4,3", "4,4"]);

/** Free tiles: inside 8×8, not occupied by furniture, not reserved. */
export function freeTiles(furniture: { x: number; y: number }[]): { x: number; y: number }[] {
  const taken = new Set(furniture.map((f) => `${f.x},${f.y}`));
  const out: { x: number; y: number }[] = [];
  for (let y = 0; y < ROOM_SIZE; y++) {
    for (let x = 0; x < ROOM_SIZE; x++) {
      const k = `${x},${y}`;
      if (!taken.has(k) && !RESERVED_TILES.has(k)) out.push({ x, y });
    }
  }
  return out;
}

export interface DecorateResult {
  action: "place" | "move";
  itemId: string;
  x: number;
  y: number;
  text: string;
}

/** Places one owned-but-unplaced item, else moves one existing item. null if nothing possible. */
export async function decorateRoom(
  userId: number,
  petId: number,
  petName: string,
  rand: () => number
): Promise<DecorateResult | null> {
  const room = await prisma.petRoom.findUnique({ where: { petId }, include: { furniture: true } });
  if (!room) return null;
  const tiles = freeTiles(room.furniture);
  if (tiles.length === 0) return null;
  const tile = tiles[Math.floor(rand() * tiles.length)];

  const [owned, placed] = await Promise.all([
    prisma.inventoryItem.findMany({ where: { userId, type: "furniture", quantity: { gt: 0 } } }),
    prisma.placedFurniture.groupBy({ by: ["itemId"], where: { room: { pet: { userId } } }, _count: { _all: true } }),
  ]);
  const placedCount = new Map(placed.map((p) => [p.itemId, p._count._all]));
  const spare = owned.filter((o) => o.quantity > (placedCount.get(o.itemId) ?? 0));

  try {
    if (spare.length > 0) {
      const item = spare[Math.floor(rand() * spare.length)];
      await mutatePetRoom(userId, petId, { action: "place", itemId: item.itemId, x: tile.x, y: tile.y, rotation: 0 });
      const name = getCatalogItem(item.itemId)?.name ?? "새 가구";
      return { action: "place", itemId: item.itemId, x: tile.x, y: tile.y, text: `${subj(petName)} 방에 ${obj(name)} 새로 놓았어` };
    }
    if (room.furniture.length > 0) {
      const f = room.furniture[Math.floor(rand() * room.furniture.length)];
      await mutatePetRoom(userId, petId, { action: "move_place", fromPlacementId: f.id, x: tile.x, y: tile.y, rotation: f.rotation });
      const name = getCatalogItem(f.itemId)?.name ?? "가구";
      return { action: "move", itemId: f.itemId, x: tile.x, y: tile.y, text: `${subj(petName)} ${name} 자리를 옮겨 방을 새로 꾸몄어` };
    }
  } catch (err) {
    console.warn("[activity] decorate failed:", err instanceof Error ? err.message : String(err));
  }
  return null;
}
