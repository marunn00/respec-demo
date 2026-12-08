import type { DecorRotation } from "../contracts";

/** Number of cells per side of the pet room grid (0..7). */
export const ROOM_GRID_SIZE = 8;

/** Reserved front-center doorway threshold tile where furniture cannot be placed. */
export const ROOM_DOOR_TILE: Readonly<{ x: number; y: number }> = { x: 3, y: 7 };

/** Wall-mounted or wall-flush furniture item IDs that snap to the back (y=0) or left (x=0) wall. */
export const WALL_SNAP_ITEM_IDS = ["neon_sign", "shelf_keepsake"] as const;

/** Set form of wall-snapping furniture IDs. */
export const WALL_SNAP_ITEMS: ReadonlySet<string> = new Set(WALL_SNAP_ITEM_IDS);

/** Low floor furniture IDs the pet may walk directly over without blocking pathing. */
export const WALKABLE_FURNITURE_IDS = ["rug_woven", "yoga_mat"] as const;

/** Set form of walkable floor furniture IDs. */
export const WALKABLE_FURNITURE_ITEMS: ReadonlySet<string> = new Set(WALKABLE_FURNITURE_IDS);

/** Base (rotation=0) tile footprints for multi-tile room furniture. Unlisted items are 1x1. */
export const FURNITURE_BASE_FOOTPRINTS: Readonly<Record<string, { w: number; h: number }>> = {
  bed_cozy: { w: 1, h: 2 },
  yoga_mat: { w: 1, h: 2 },
  dining_table_wood: { w: 2, h: 1 },
  folding_screen: { w: 2, h: 1 },
};

export type PlacementInvalidReason =
  | "out_of_bounds"
  | "door_blocked"
  | "pet_wait_blocked"
  | "collision"
  | "wall_required";

export interface PlacedFootprintInput {
  key?: string;
  itemId: string;
  x: number;
  y: number;
  rotation: number;
}

export interface PlacementValidationOptions {
  existingItems: ReadonlyArray<PlacedFootprintInput>;
  ignoreKey?: string | null;
  petWaitTile?: readonly [number, number] | null;
  gridSize?: number;
}

export interface PlacementValidationResult {
  valid: boolean;
  reason?: PlacementInvalidReason;
  tiles: Array<{ x: number; y: number }>;
}

/** Returns true when an item ID requires placement along the back or left wall. */
export function isWallSnapItem(itemId: string): boolean {
  return WALL_SNAP_ITEMS.has(itemId);
}

/** Returns true when the pet may stand/walk over this floor furniture item. */
export function isWalkableFurniture(itemId: string): boolean {
  return WALKABLE_FURNITURE_ITEMS.has(itemId);
}

/** Snaps any degree angle to canonical quarter-turn rotation `0 | 90 | 180 | 270`. */
export function normalizeDecorRotation(rotation: number): DecorRotation {
  if (!Number.isFinite(rotation)) return 0;
  const snapped = (((Math.round(rotation / 90) * 90) % 360) + 360) % 360;
  return snapped as DecorRotation;
}

/** Returns `{ w, h }` grid footprint dimensions for an item at `rotation` degrees. */
export function getFurnitureFootprint(itemId: string, rotation: number): { w: number; h: number } {
  const base = FURNITURE_BASE_FOOTPRINTS[itemId] ?? { w: 1, h: 1 };
  const deg = normalizeDecorRotation(rotation);
  return deg === 90 || deg === 270 ? { w: base.h, h: base.w } : { w: base.w, h: base.h };
}

/** Returns every `{ x, y }` grid tile covered by an item anchored at top-left `(x, y)`. */
export function getOccupiedTiles(
  itemId: string,
  x: number,
  y: number,
  rotation: number
): Array<{ x: number; y: number }> {
  const { w, h } = getFurnitureFootprint(itemId, rotation);
  const ax = Math.round(x);
  const ay = Math.round(y);
  const tiles: Array<{ x: number; y: number }> = [];
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      tiles.push({ x: ax + dx, y: ay + dy });
    }
  }
  return tiles;
}

/** Converts a `(x, y)` anchor and `(w, h)` footprint into centered Three.js room world `(wx, wz)`. */
export function footprintWorldCenter(
  x: number,
  y: number,
  w: number,
  h: number
): { wx: number; wz: number } {
  return {
    wx: x + (w - 1) * 0.5 - 3.5,
    wz: y + (h - 1) * 0.5 - 3.5,
  };
}

/**
 * Clamps an item to valid room grid bounds and, for wall-snapped items, snaps
 * to the back wall (`y=0, rot=0`) or left wall (`x=0, rot=90`).
 * At the corner `(0, 0)`, requested rotation decides between back (`0`) and left (`90`).
 */
export function snapWallPlacement(
  itemId: string,
  x: number,
  y: number,
  rotation: number,
  gridSize = ROOM_GRID_SIZE
): { x: number; y: number; rotation: DecorRotation } {
  const deg = normalizeDecorRotation(rotation);
  const fp = getFurnitureFootprint(itemId, deg);
  const maxX = Math.max(0, gridSize - fp.w);
  const maxY = Math.max(0, gridSize - fp.h);
  const cx = Math.max(0, Math.min(maxX, Math.round(x)));
  const cy = Math.max(0, Math.min(maxY, Math.round(y)));

  if (!isWallSnapItem(itemId)) {
    return { x: cx, y: cy, rotation: deg };
  }

  // Pick back wall (y=0, faces +Z) vs left wall (x=0, faces +X) without leaving floor mid-air.
  if (cx === 0 && cy === 0) {
    const cornerRot: DecorRotation = deg === 90 || deg === 270 ? 90 : 0;
    const cfp = getFurnitureFootprint(itemId, cornerRot);
    return {
      x: Math.min(cx, Math.max(0, gridSize - cfp.w)),
      y: Math.min(cy, Math.max(0, gridSize - cfp.h)),
      rotation: cornerRot,
    };
  }

  if (cx < cy) {
    const lfp = getFurnitureFootprint(itemId, 90);
    return {
      x: 0,
      y: Math.max(0, Math.min(gridSize - lfp.h, cy)),
      rotation: 90,
    };
  }

  const bfp = getFurnitureFootprint(itemId, 0);
  return {
    x: Math.max(0, Math.min(gridSize - bfp.w, cx)),
    y: 0,
    rotation: 0,
  };
}

/**
 * Shared client/server validation for room furniture placement. Checks integer bounds,
 * doorway `[3, 7]`, optional reserved pet wait tile, wall-snap constraint, and collisions.
 */
export function validateRoomPlacement(
  candidate: { itemId: string; x: number; y: number; rotation: number },
  opts: PlacementValidationOptions
): PlacementValidationResult {
  const gridSize = opts.gridSize ?? ROOM_GRID_SIZE;
  if (!Number.isInteger(candidate.x) || !Number.isInteger(candidate.y)) {
    return { valid: false, reason: "out_of_bounds", tiles: [] };
  }

  const deg = normalizeDecorRotation(candidate.rotation);
  const tiles = getOccupiedTiles(candidate.itemId, candidate.x, candidate.y, deg);

  for (const t of tiles) {
    if (t.x < 0 || t.y < 0 || t.x >= gridSize || t.y >= gridSize) {
      return { valid: false, reason: "out_of_bounds", tiles };
    }
  }

  if (isWallSnapItem(candidate.itemId)) {
    if (candidate.x !== 0 && candidate.y !== 0) {
      return { valid: false, reason: "wall_required", tiles };
    }
  }

  for (const t of tiles) {
    if (t.x === ROOM_DOOR_TILE.x && t.y === ROOM_DOOR_TILE.y) {
      return { valid: false, reason: "door_blocked", tiles };
    }
    if (opts.petWaitTile && t.x === opts.petWaitTile[0] && t.y === opts.petWaitTile[1]) {
      return { valid: false, reason: "pet_wait_blocked", tiles };
    }
  }

  const occupied = new Set<string>();
  for (const item of opts.existingItems) {
    if (opts.ignoreKey && item.key === opts.ignoreKey) continue;
    for (const t of getOccupiedTiles(item.itemId, item.x, item.y, item.rotation)) {
      occupied.add(`${t.x},${t.y}`);
    }
  }

  for (const t of tiles) {
    if (occupied.has(`${t.x},${t.y}`)) {
      return { valid: false, reason: "collision", tiles };
    }
  }

  return { valid: true, tiles };
}
