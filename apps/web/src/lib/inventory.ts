import type { Prisma } from "@prisma/client";
import { getCatalogItem, getCatalogItemMeta, getDailyDeals, isHouseSkinId } from "./catalog";
import { prisma, runSqliteTx } from "./db";
import { publishUserEvent } from "./events";
import { kstDateKey, now as clockNow } from "./life/clock";
import {
  PET_WITH_ROOM_INCLUDE,
  parseWearablesJson,
  serializePet,
  type PetRoomSummary,
  type PetSummary,
} from "./pets";
import type {
  CatalogItem,
  CatalogItemType,
  PetWearables,
  WearableSlot,
} from "./types";
import { ApiError } from "./users";

const VALID_WEARABLE_SLOTS: readonly WearableSlot[] = ["head", "face", "back"];
const VALID_ROTATIONS = new Set([0, 90, 180, 270]);
const GRID_MIN = 0;
const GRID_MAX = 7;

export interface InventoryUsageLocation {
  petId: number;
  petName: string;
  locationType: "wearable" | "room";
  slot?: WearableSlot;
  placementId?: number;
  x?: number;
  y?: number;
}

export interface InventoryItemSummary {
  itemId: string;
  type: CatalogItemType;
  name: string;
  slot?: WearableSlot;
  price: number;
  category: string;
  description: string;
  emitsLight?: boolean;
  paletteHex?: string;
  ownedQty: number;
  usedQty: number;
  availableQty: number;
  usedIn: InventoryUsageLocation[];
}

export interface BuyCatalogResult {
  item: CatalogItem;
  inventoryItem: {
    itemId: string;
    type: CatalogItemType;
    quantity: number;
  };
  points: number;
  clovers: number;
  currency: "points" | "clovers";
  paidPrice: number;
}

export type RoomMutationAction =
  | { action: "set_theme"; themeId: string }
  | {
      action: "place";
      itemId: string;
      x: number;
      y: number;
      rotation?: number;
    }
  | {
      action: "move_place";
      fromPetId?: number;
      fromPlacementId?: number;
      itemId?: string;
      x: number;
      y: number;
      rotation?: number;
    }
  | { action: "rotate"; placementId: number; rotation: number }
  | { action: "remove"; placementId: number }
  | {
      action: "recall";
      placementId?: number;
      itemId?: string;
      fromPetId?: number;
    }
  /** Applies ops in one transaction: all succeed or none (UX spec §12-2). */
  | { action: "batch"; ops: RoomMutationAction[] };

function requirePositiveIntField(raw: unknown, errorCode: string): number {
  if (typeof raw !== "number" || !Number.isSafeInteger(raw) || raw <= 0) {
    throw new ApiError(400, errorCode);
  }
  return raw;
}

function validateGridCoordinate(raw: unknown): number {
  if (
    typeof raw !== "number" ||
    !Number.isInteger(raw) ||
    raw < GRID_MIN ||
    raw > GRID_MAX
  ) {
    throw new ApiError(400, "invalid_room_coordinates");
  }
  return raw;
}

function validateRotation(
  raw: unknown,
  defaultValue?: number
): 0 | 90 | 180 | 270 {
  if (raw === undefined && defaultValue !== undefined) {
    return defaultValue as 0 | 90 | 180 | 270;
  }
  if (typeof raw !== "number" || !VALID_ROTATIONS.has(raw)) {
    throw new ApiError(400, "invalid_rotation");
  }
  return raw as 0 | 90 | 180 | 270;
}

function countWearableUsageAcrossPets(
  wearablesList: PetWearables[],
  itemId: string
): number {
  let used = 0;
  for (const w of wearablesList) {
    for (const slot of VALID_WEARABLE_SLOTS) {
      if (w[slot] === itemId) {
        used += 1;
      }
    }
  }
  return used;
}

const globalDecorLock = globalThis as unknown as {
  __respecUserDecorLocks?: Map<number, Promise<unknown>>;
};

/** Serializes decor/wearable/shop mutations per user so cross-room & stock checks never race. */
export async function withUserDecorLock<T>(
  userId: number,
  fn: () => Promise<T>
): Promise<T> {
  if (!globalDecorLock.__respecUserDecorLocks) {
    globalDecorLock.__respecUserDecorLocks = new Map();
  }
  const map = globalDecorLock.__respecUserDecorLocks;
  const prev = map.get(userId) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(fn);
  const tail = next.catch(() => undefined);
  map.set(userId, tail);
  try {
    return await next;
  } finally {
    if (map.get(userId) === tail) {
      map.delete(userId);
    }
  }
}

/** Purchases a catalog item using 2-A hybrid ownership (single-unlock theme vs quantity-based props). */
export async function buyCatalogItem(
  userId: number,
  rawItemId: unknown,
  opts?: { useDailyDeal?: boolean; at?: Date }
): Promise<BuyCatalogResult> {
  if (typeof rawItemId !== "string" || rawItemId.trim().length === 0) {
    throw new ApiError(400, "invalid_item_id");
  }
  const item = getCatalogItem(rawItemId.trim());
  if (!item) {
    throw new ApiError(404, "item_not_found");
  }

  const meta = getCatalogItemMeta(item.id);
  const currency = meta.currency;
  const at = opts?.at ?? clockNow();
  const todayKey = kstDateKey(at);
  let effectivePrice = item.price;
  let dealKey: string | undefined;

  if (opts?.useDailyDeal) {
    const deal = getDailyDeals(at).find((d) => d.itemId === item.id);
    if (!deal) {
      throw new ApiError(400, "deal_not_available");
    }
    effectivePrice = deal.salePrice;
    dealKey = `daily_deal:${userId}:${todayKey}:${item.id}`;
  }

  return withUserDecorLock(userId, () =>
    runSqliteTx(
    async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { id: true, points: true, clovers: true },
      });
      if (!user) {
        throw new ApiError(404, "user_not_found");
      }

      if (dealKey) {
        const alreadyBoughtDeal = await tx.pointLog.findUnique({
          where: { idempotencyKey: dealKey },
          select: { id: true },
        });
        if (alreadyBoughtDeal) {
          throw new ApiError(409, "deal_already_claimed");
        }
      }

      if (item.type === "room_theme") {
        const existing = await tx.inventoryItem.findUnique({
          where: { userId_itemId: { userId, itemId: item.id } },
          select: { id: true, quantity: true },
        });
        if (existing && existing.quantity >= 1) {
          throw new ApiError(409, "already_owned");
        }
      }

      const deducted =
        currency === "clovers"
          ? await tx.user.updateMany({
              where: { id: userId, clovers: { gte: effectivePrice } },
              data: { clovers: { decrement: effectivePrice } },
            })
          : await tx.user.updateMany({
              where: { id: userId, points: { gte: effectivePrice } },
              data: { points: { decrement: effectivePrice } },
            });
      if (deducted.count === 0) {
        throw new ApiError(400, currency === "clovers" ? "insufficient_clovers" : "insufficient_points");
      }

      const inv =
        item.type === "room_theme"
          ? await tx.inventoryItem.create({
              data: {
                userId,
                itemId: item.id,
                type: item.type,
                quantity: 1,
                starterQty: 0,
                purchasedQty: 1,
              },
            })
          : await tx.inventoryItem.upsert({
              where: { userId_itemId: { userId, itemId: item.id } },
              create: {
                userId,
                itemId: item.id,
                type: item.type,
                quantity: 1,
                starterQty: 0,
                purchasedQty: 1,
              },
              update: {
                quantity: { increment: 1 },
                purchasedQty: { increment: 1 },
              },
            });

      await tx.pointLog.create({
        data: {
          userId,
          currency,
          source: "shop",
          delta: -effectivePrice,
          reason: `shop_buy:${item.id}`,
          ...(dealKey ? { idempotencyKey: dealKey } : {}),
          createdAt: at,
        },
      });

      const updatedUser = await tx.user.findUnique({
        where: { id: userId },
        select: { points: true, clovers: true },
      });

      return {
        item,
        inventoryItem: {
          itemId: inv.itemId,
          type: inv.type as CatalogItemType,
          quantity: inv.quantity,
        },
        points: updatedUser?.points ?? 0,
        clovers: updatedUser?.clovers ?? 0,
        currency,
        paidPrice: effectivePrice,
      };
    },
    { retryOnUnique: true }
  )
  );
}

/** Lists user inventory with cross-pet/cross-room usage counts and locations. */
export async function getInventoryWithUsage(
  userId: number
): Promise<InventoryItemSummary[]> {
  const [inventoryRows, pets] = await Promise.all([
    prisma.inventoryItem.findMany({
      where: { userId },
      orderBy: [{ type: "asc" }, { itemId: "asc" }],
    }),
    prisma.pet.findMany({
      where: { userId },
      include: PET_WITH_ROOM_INCLUDE,
      orderBy: { id: "asc" },
    }),
  ]);

  const usedCount = new Map<string, number>();
  const usedInMap = new Map<string, InventoryUsageLocation[]>();

  const recordUsage = (itemId: string, loc: InventoryUsageLocation) => {
    usedCount.set(itemId, (usedCount.get(itemId) ?? 0) + 1);
    const list = usedInMap.get(itemId);
    if (list) {
      list.push(loc);
    } else {
      usedInMap.set(itemId, [loc]);
    }
  };

  for (const pet of pets) {
    const wearables = parseWearablesJson(pet.wearablesJson);
    for (const slot of VALID_WEARABLE_SLOTS) {
      const equippedId = wearables[slot];
      if (equippedId) {
        recordUsage(equippedId, {
          petId: pet.id,
          petName: pet.name,
          locationType: "wearable",
          slot,
        });
      }
    }

    if (pet.room) {
      recordUsage(pet.room.themeId, {
        petId: pet.id,
        petName: pet.name,
        locationType: "room",
      });
      if (pet.room.houseSkinId && pet.room.houseSkinId !== "skin_default") {
        recordUsage(pet.room.houseSkinId, {
          petId: pet.id,
          petName: pet.name,
          locationType: "room",
        });
      }
      for (const f of pet.room.furniture) {
        recordUsage(f.itemId, {
          petId: pet.id,
          petName: pet.name,
          locationType: "room",
          placementId: f.id,
          x: f.x,
          y: f.y,
        });
      }
      for (const y of pet.room.yardItems ?? []) {
        recordUsage(y.itemId, {
          petId: pet.id,
          petName: pet.name,
          locationType: "room",
          placementId: y.id,
          x: y.x,
          y: y.z,
        });
      }
    }
  }

  return inventoryRows.map((row) => {
    const catalog = getCatalogItem(row.itemId);
    const ownedQty = row.quantity;
    const usedQty = usedCount.get(row.itemId) ?? 0;
    const availableQty =
      row.type === "room_theme"
        ? ownedQty > 0
          ? 1
          : 0
        : Math.max(0, ownedQty - usedQty);

    return {
      itemId: row.itemId,
      type: row.type as CatalogItemType,
      name: catalog?.name ?? row.itemId,
      slot: catalog?.slot,
      price: catalog?.price ?? 0,
      category: catalog?.category ?? "custom",
      description: catalog?.description ?? "",
      emitsLight: catalog?.emitsLight,
      paletteHex: catalog?.paletteHex,
      ownedQty,
      usedQty,
      availableQty,
      usedIn: usedInMap.get(row.itemId) ?? [],
    };
  });
}

export function publishMutationEvents(opts: {
  type: "pet_updated" | "room_updated";
  nickname: string;
  targetPetId: number;
  sourcePetId?: number;
  targetPayload: Record<string, unknown>;
  sourcePayload?: Record<string, unknown>;
}): void {
  const ts = new Date().toISOString();
  const distinctSourcePetId =
    opts.sourcePetId !== undefined && opts.sourcePetId !== opts.targetPetId
      ? opts.sourcePetId
      : undefined;

  publishUserEvent({
    type: opts.type,
    nickname: opts.nickname,
    petId: opts.targetPetId,
    payload: {
      ...opts.targetPayload,
      ...(distinctSourcePetId !== undefined
        ? { fromPetId: distinctSourcePetId }
        : {}),
    },
    ts,
  });

  if (distinctSourcePetId !== undefined) {
    publishUserEvent({
      type: opts.type,
      nickname: opts.nickname,
      petId: distinctSourcePetId,
      payload: {
        ...opts.targetPayload,
        ...(opts.sourcePayload ?? {}),
        fromPetId: distinctSourcePetId,
        toPetId: opts.targetPetId,
      },
      ts,
    });
  }
}

/** Equips, unequips, or atomically transfers a wearable slot across pets of the same user. */
export async function updatePetWearable(
  userId: number,
  petId: number,
  input: {
    slot: WearableSlot;
    itemId: string | null;
    moveFromPetId?: number;
  }
): Promise<PetSummary> {
  if (
    typeof input.slot !== "string" ||
    !(VALID_WEARABLE_SLOTS as readonly string[]).includes(input.slot)
  ) {
    throw new ApiError(400, "invalid_wearable_slot");
  }
  const slot = input.slot;

  if (input.itemId !== null && typeof input.itemId !== "string") {
    throw new ApiError(400, "invalid_item_id");
  }
  const normalizedItemId =
    input.itemId === null ? null : input.itemId.trim();
  if (normalizedItemId !== null && normalizedItemId.length === 0) {
    throw new ApiError(400, "invalid_item_id");
  }

  const moveFromPetId =
    input.moveFromPetId === undefined || input.moveFromPetId === null
      ? undefined
      : requirePositiveIntField(input.moveFromPetId, "invalid_pet_id");

  const { pet, nickname, sourcePetId } = await withUserDecorLock(userId, () =>
    runSqliteTx(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true, nickname: true },
    });
    if (!user) {
      throw new ApiError(404, "user_not_found");
    }

    const pets = await tx.pet.findMany({
      where: { userId },
      include: PET_WITH_ROOM_INCLUDE,
      orderBy: { id: "asc" },
    });

    const targetPet = pets.find((p) => p.id === petId);
    if (!targetPet) {
      throw new ApiError(404, "pet_not_found");
    }

    const targetWearables = parseWearablesJson(targetPet.wearablesJson);

    if (normalizedItemId === null) {
      targetWearables[slot] = null;
      const updated = await tx.pet.update({
        where: { id: targetPet.id },
        data: { wearablesJson: JSON.stringify(targetWearables) },
        include: PET_WITH_ROOM_INCLUDE,
      });
      return {
        pet: serializePet(updated),
        nickname: user.nickname,
        sourcePetId: undefined as number | undefined,
      };
    }

    const catalogItem = getCatalogItem(normalizedItemId);
    if (!catalogItem || catalogItem.type !== "wearable") {
      throw new ApiError(400, "invalid_wearable_item");
    }
    if (catalogItem.slot !== slot) {
      throw new ApiError(400, "wearable_slot_mismatch");
    }

    const inv = await tx.inventoryItem.findUnique({
      where: { userId_itemId: { userId, itemId: normalizedItemId } },
      select: { quantity: true },
    });
    const ownedQty = inv?.quantity ?? 0;
    if (ownedQty < 1) {
      throw new ApiError(403, "item_not_owned");
    }

    if (targetWearables[slot] === normalizedItemId) {
      return {
        pet: serializePet(targetPet),
        nickname: user.nickname,
        sourcePetId: undefined as number | undefined,
      };
    }

    let movedSourcePetId: number | undefined;
    if (moveFromPetId !== undefined) {
      const sourcePet = pets.find((p) => p.id === moveFromPetId);
      if (!sourcePet) {
        throw new ApiError(404, "source_pet_not_found");
      }
      if (sourcePet.id === targetPet.id) {
        throw new ApiError(400, "invalid_move_source");
      }
      const sourceWearables = parseWearablesJson(sourcePet.wearablesJson);
      if (sourceWearables[slot] !== normalizedItemId) {
        throw new ApiError(409, "item_not_equipped_on_source");
      }

      sourceWearables[slot] = null;
      await tx.pet.update({
        where: { id: sourcePet.id },
        data: { wearablesJson: JSON.stringify(sourceWearables) },
      });
      movedSourcePetId = sourcePet.id;
    } else {
      const allWearables = pets.map((p) => parseWearablesJson(p.wearablesJson));
      const usedQty = countWearableUsageAcrossPets(
        allWearables,
        normalizedItemId
      );
      if (usedQty >= ownedQty) {
        throw new ApiError(409, "insufficient_quantity");
      }
    }

    targetWearables[slot] = normalizedItemId;
    const updated = await tx.pet.update({
      where: { id: targetPet.id },
      data: { wearablesJson: JSON.stringify(targetWearables) },
      include: PET_WITH_ROOM_INCLUDE,
    });

    return {
      pet: serializePet(updated),
      nickname: user.nickname,
      sourcePetId: movedSourcePetId,
    };
  })
  );

  publishMutationEvents({
    type: "pet_updated",
    nickname,
    targetPetId: pet.id,
    sourcePetId,
    targetPayload: {
      action: "wearables_updated",
      slot,
      itemId: normalizedItemId,
    },
    sourcePayload: { itemId: null },
  });

  return pet;
}

type PetWithRoomRow = Prisma.PetGetPayload<{
  include: typeof PET_WITH_ROOM_INCLUDE;
}>;

async function handleRoomSetTheme(
  tx: Prisma.TransactionClient,
  userId: number,
  targetRoomId: number,
  rawThemeId: unknown
): Promise<void> {
  if (typeof rawThemeId !== "string" || rawThemeId.trim().length === 0) {
    throw new ApiError(400, "invalid_room_theme");
  }
  const themeId = rawThemeId.trim();
  const catalogItem = getCatalogItem(themeId);
  if (!catalogItem || catalogItem.type !== "room_theme" || isHouseSkinId(themeId)) {
    throw new ApiError(400, "invalid_room_theme");
  }

  const inv = await tx.inventoryItem.findUnique({
    where: { userId_itemId: { userId, itemId: themeId } },
    select: { quantity: true },
  });
  if (!inv || inv.quantity < 1) {
    throw new ApiError(403, "theme_not_owned");
  }

  await tx.petRoom.update({
    where: { id: targetRoomId },
    data: { themeId },
  });
}

async function handleRoomPlace(
  tx: Prisma.TransactionClient,
  userId: number,
  targetRoom: NonNullable<PetWithRoomRow["room"]>,
  input: { itemId?: unknown; x?: unknown; y?: unknown; rotation?: unknown }
): Promise<void> {
  if (typeof input.itemId !== "string" || input.itemId.trim().length === 0) {
    throw new ApiError(400, "invalid_furniture_item");
  }
  const itemId = input.itemId.trim();
  const catalogItem = getCatalogItem(itemId);
  if (!catalogItem || catalogItem.type !== "furniture") {
    throw new ApiError(400, "invalid_furniture_item");
  }
  if (getCatalogItemMeta(itemId).zone === "yard") {
    throw new ApiError(400, "yard_only_item");
  }

  const x = validateGridCoordinate(input.x);
  const y = validateGridCoordinate(input.y);
  const rotation = validateRotation(input.rotation, 0);

  const inv = await tx.inventoryItem.findUnique({
    where: { userId_itemId: { userId, itemId } },
    select: { quantity: true },
  });
  const ownedQty = inv?.quantity ?? 0;
  if (ownedQty < 1) {
    throw new ApiError(403, "item_not_owned");
  }

  const occupied = targetRoom.furniture.some((f) => f.x === x && f.y === y);
  if (occupied) {
    throw new ApiError(409, "tile_occupied");
  }

  const [usedRoomQty, usedYardQty] = await Promise.all([
    tx.placedFurniture.count({
      where: { itemId, room: { pet: { userId } } },
    }),
    tx.placedYardItem.count({
      where: { itemId, room: { pet: { userId } } },
    }),
  ]);
  const usedQty = usedRoomQty + usedYardQty;
  if (usedQty >= ownedQty) {
    throw new ApiError(409, "insufficient_quantity");
  }

  await tx.placedFurniture.create({
    data: {
      roomId: targetRoom.id,
      itemId,
      x,
      y,
      rotation,
    },
  });
}

async function handleRoomMovePlace(
  tx: Prisma.TransactionClient,
  userId: number,
  targetRoom: NonNullable<PetWithRoomRow["room"]>,
  input: {
    fromPetId?: unknown;
    fromPlacementId?: unknown;
    itemId?: unknown;
    x?: unknown;
    y?: unknown;
    rotation?: unknown;
  }
): Promise<number> {
  const x = validateGridCoordinate(input.x);
  const y = validateGridCoordinate(input.y);

  const fromPetId =
    input.fromPetId === undefined || input.fromPetId === null
      ? undefined
      : requirePositiveIntField(input.fromPetId, "invalid_pet_id");
  const fromPlacementId =
    input.fromPlacementId === undefined || input.fromPlacementId === null
      ? undefined
      : requirePositiveIntField(input.fromPlacementId, "invalid_placement_id");

  let source: {
    id: number;
    roomId: number;
    itemId: string;
    rotation: number;
  } | null = null;
  let sourcePetId: number;

  if (fromPlacementId !== undefined) {
    const found = await tx.placedFurniture.findFirst({
      where: { id: fromPlacementId, room: { pet: { userId } } },
      include: { room: { select: { petId: true } } },
    });
    if (!found) {
      throw new ApiError(404, "placement_not_found");
    }
    if (fromPetId !== undefined && found.room.petId !== fromPetId) {
      throw new ApiError(404, "placement_not_found");
    }
    if (
      typeof input.itemId === "string" &&
      input.itemId.trim().length > 0 &&
      found.itemId !== input.itemId.trim()
    ) {
      throw new ApiError(400, "item_mismatch");
    }
    source = found;
    sourcePetId = found.room.petId;
  } else if (fromPetId !== undefined) {
    if (typeof input.itemId !== "string" || input.itemId.trim().length === 0) {
      throw new ApiError(400, "invalid_furniture_item");
    }
    const itemId = input.itemId.trim();
    const sourcePet = await tx.pet.findFirst({
      where: { id: fromPetId, userId },
      include: PET_WITH_ROOM_INCLUDE,
    });
    if (!sourcePet || !sourcePet.room) {
      throw new ApiError(404, "source_pet_not_found");
    }
    const found = sourcePet.room.furniture.find((f) => f.itemId === itemId);
    if (!found) {
      throw new ApiError(409, "item_not_placed_in_source");
    }
    source = found;
    sourcePetId = sourcePet.id;
  } else {
    throw new ApiError(400, "move_source_required");
  }

  const nextRotation = validateRotation(input.rotation, source.rotation);

  const occupied = targetRoom.furniture.some(
    (f) => f.x === x && f.y === y && f.id !== source.id
  );
  if (occupied) {
    throw new ApiError(409, "tile_occupied");
  }

  await tx.placedFurniture.update({
    where: { id: source.id },
    data: {
      roomId: targetRoom.id,
      x,
      y,
      rotation: nextRotation,
    },
  });

  return sourcePetId;
}

async function handleRoomRotate(
  tx: Prisma.TransactionClient,
  targetRoom: NonNullable<PetWithRoomRow["room"]>,
  input: { placementId?: unknown; rotation?: unknown }
): Promise<void> {
  const placementId = requirePositiveIntField(
    input.placementId,
    "invalid_placement_id"
  );
  const rotation = validateRotation(input.rotation);

  const existing = targetRoom.furniture.find((f) => f.id === placementId);
  if (!existing) {
    throw new ApiError(404, "placement_not_found");
  }

  await tx.placedFurniture.update({
    where: { id: placementId },
    data: { rotation },
  });
}

async function handleRoomRemove(
  tx: Prisma.TransactionClient,
  targetRoom: NonNullable<PetWithRoomRow["room"]>,
  input: { placementId?: unknown }
): Promise<void> {
  const placementId = requirePositiveIntField(
    input.placementId,
    "invalid_placement_id"
  );
  const existing = targetRoom.furniture.find((f) => f.id === placementId);
  if (!existing) {
    throw new ApiError(404, "placement_not_found");
  }

  await tx.placedFurniture.delete({ where: { id: placementId } });
}

async function handleRoomRecall(
  tx: Prisma.TransactionClient,
  userId: number,
  targetPetId: number,
  input: { placementId?: unknown; itemId?: unknown; fromPetId?: unknown }
): Promise<number> {
  const fromPetId =
    input.fromPetId === undefined || input.fromPetId === null
      ? undefined
      : requirePositiveIntField(input.fromPetId, "invalid_pet_id");

  if (input.placementId !== undefined && input.placementId !== null) {
    const placementId = requirePositiveIntField(
      input.placementId,
      "invalid_placement_id"
    );
    const found = await tx.placedFurniture.findFirst({
      where: { id: placementId, room: { pet: { userId } } },
      include: { room: { select: { petId: true } } },
    });
    if (!found) {
      throw new ApiError(404, "placement_not_found");
    }
    if (fromPetId !== undefined && found.room.petId !== fromPetId) {
      throw new ApiError(404, "placement_not_found");
    }
    await tx.placedFurniture.delete({ where: { id: found.id } });
    return found.room.petId;
  }

  if (typeof input.itemId !== "string" || input.itemId.trim().length === 0) {
    throw new ApiError(400, "invalid_furniture_item");
  }
  const itemId = input.itemId.trim();
  const lookupPetId = fromPetId ?? targetPetId;
  const sourcePet = await tx.pet.findFirst({
    where: { id: lookupPetId, userId },
    include: PET_WITH_ROOM_INCLUDE,
  });
  if (!sourcePet || !sourcePet.room) {
    throw new ApiError(404, "source_pet_not_found");
  }
  const found = sourcePet.room.furniture.find((f) => f.itemId === itemId);
  if (!found) {
    throw new ApiError(404, "placement_not_found");
  }
  await tx.placedFurniture.delete({ where: { id: found.id } });
  return sourcePet.id;
}

/** Mutates a pet's 8x8 room theme or furniture placements atomically and emits room_updated. */
export async function mutatePetRoom(
  userId: number,
  petId: number,
  rawAction: RoomMutationAction | Record<string, unknown>
): Promise<{ room: PetRoomSummary; pet: PetSummary }> {
  const actionObj = rawAction as Record<string, unknown>;
  const actionName =
    typeof actionObj.action === "string"
      ? actionObj.action
      : typeof actionObj.type === "string"
        ? actionObj.type
        : "";

  const MAX_BATCH_OPS = 50;
  const ops: Record<string, unknown>[] =
    actionName === "batch"
      ? Array.isArray(actionObj.ops)
        ? (actionObj.ops as unknown[]).map((op) => {
            if (!op || typeof op !== "object" || Array.isArray(op)) {
              throw new ApiError(400, "invalid_room_action");
            }
            const name = (op as Record<string, unknown>).action;
            if (name === "batch") throw new ApiError(400, "invalid_room_action");
            return op as Record<string, unknown>;
          })
        : []
      : [actionObj];
  if (actionName === "batch" && (ops.length === 0 || ops.length > MAX_BATCH_OPS)) {
    throw new ApiError(400, "invalid_batch_size");
  }

  // One transaction for all ops: a failing op rolls the whole batch back.
  const { pet, nickname, sourcePetIds } = await withUserDecorLock(userId, () =>
    runSqliteTx(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true, nickname: true },
    });
    if (!user) {
      throw new ApiError(404, "user_not_found");
    }

    const affected = new Set<number>();
    let targetPetId = petId;
    for (const op of ops) {
      const opName =
        typeof op.action === "string" ? op.action : typeof op.type === "string" ? op.type : "";
      // Re-read the room each op so later ops see earlier placements.
      const targetPet = await tx.pet.findFirst({
        where: { id: petId, userId },
        include: PET_WITH_ROOM_INCLUDE,
      });
      if (!targetPet) {
        throw new ApiError(404, "pet_not_found");
      }
      if (!targetPet.room) {
        throw new ApiError(404, "room_not_found");
      }
      targetPetId = targetPet.id;

      let affectedSourcePetId: number | undefined;
      switch (opName) {
        case "set_theme":
          await handleRoomSetTheme(tx, userId, targetPet.room.id, op.themeId);
          break;
        case "place":
          await handleRoomPlace(tx, userId, targetPet.room, op);
          break;
        case "move_place":
          affectedSourcePetId = await handleRoomMovePlace(tx, userId, targetPet.room, op);
          break;
        case "rotate":
          await handleRoomRotate(tx, targetPet.room, op);
          break;
        case "remove":
          await handleRoomRemove(tx, targetPet.room, op);
          break;
        case "recall":
          affectedSourcePetId = await handleRoomRecall(tx, userId, targetPet.id, op);
          break;
        default:
          throw new ApiError(400, "invalid_room_action");
      }
      if (affectedSourcePetId !== undefined) affected.add(affectedSourcePetId);
    }

    const refreshed = await tx.pet.findUniqueOrThrow({
      where: { id: targetPetId },
      include: PET_WITH_ROOM_INCLUDE,
    });

    return {
      pet: serializePet(refreshed),
      nickname: user.nickname,
      sourcePetIds: [...affected],
    };
  })
  );

  const sourcePetId = sourcePetIds[0];
  for (const extra of sourcePetIds.slice(1)) {
    publishMutationEvents({
      type: "room_updated",
      nickname,
      targetPetId: extra,
      targetPayload: { action: actionName },
    });
  }

  publishMutationEvents({
    type: "room_updated",
    nickname,
    targetPetId: pet.id,
    sourcePetId,
    targetPayload: { action: actionName },
  });

  return {
    room: pet.room!,
    pet,
  };
}

const YARD_MAX_X = 2;
const YARD_MAX_Z = 1;
const YARD_MAX_ITEMS = 6;

export interface HouseYardItem {
  id?: number;
  itemId: string;
  x: number;
  z: number;
  rotation: 0 | 90 | 180 | 270;
}

export interface HouseDecorDto {
  skinId: string;
  yard: HouseYardItem[];
}

function validateYardCoord(raw: unknown, max: number): number {
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 0 || raw > max) {
    throw new ApiError(400, "invalid_yard_coordinates");
  }
  return raw;
}

export async function getHouseDecor(
  userId: number,
  petId: number
): Promise<HouseDecorDto> {
  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    include: {
      room: {
        include: { yardItems: { orderBy: { id: "asc" } } },
      },
    },
  });
  if (!pet) throw new ApiError(404, "pet_not_found");
  if (!pet.room) throw new ApiError(404, "room_not_found");

  return {
    skinId: pet.room.houseSkinId || "skin_default",
    yard: pet.room.yardItems.map((y) => ({
      id: y.id,
      itemId: y.itemId,
      x: y.x,
      z: y.z,
      rotation: (VALID_ROTATIONS.has(y.rotation) ? y.rotation : 0) as 0 | 90 | 180 | 270,
    })),
  };
}

/** Persists a pet's house skin and 3x2 yard item placements with ownership & quantity validation. */
export async function updateHouseDecor(
  userId: number,
  petId: number,
  input: { skinId?: unknown; yard?: unknown }
): Promise<{ petId: number; houseDecor: HouseDecorDto; pet: PetSummary }> {
  let nextSkinId: string | undefined;
  if (input.skinId !== undefined) {
    if (typeof input.skinId !== "string" || input.skinId.trim().length === 0) {
      throw new ApiError(400, "invalid_house_skin");
    }
    const candidate = input.skinId.trim();
    if (candidate !== "skin_default") {
      const cat = getCatalogItem(candidate);
      if (!cat || cat.type !== "room_theme" || !isHouseSkinId(candidate)) {
        throw new ApiError(400, "invalid_house_skin");
      }
    }
    nextSkinId = candidate;
  }

  let nextYard: Array<{ itemId: string; x: number; z: number; rotation: 0 | 90 | 180 | 270 }> | undefined;
  if (input.yard !== undefined) {
    if (!Array.isArray(input.yard) || input.yard.length > YARD_MAX_ITEMS) {
      throw new ApiError(400, "invalid_yard_layout");
    }
    const seenTiles = new Set<string>();
    nextYard = input.yard.map((raw) => {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        throw new ApiError(400, "invalid_yard_layout");
      }
      const row = raw as Record<string, unknown>;
      if (typeof row.itemId !== "string" || row.itemId.trim().length === 0) {
        throw new ApiError(400, "invalid_yard_item");
      }
      const itemId = row.itemId.trim();
      const cat = getCatalogItem(itemId);
      if (!cat || cat.type !== "furniture" || getCatalogItemMeta(itemId).zone !== "yard") {
        throw new ApiError(400, "invalid_yard_item");
      }
      const x = validateYardCoord(row.x, YARD_MAX_X);
      const z = validateYardCoord(row.z, YARD_MAX_Z);
      const rotation = validateRotation(row.rotation, 0);
      const tileKey = `${x},${z}`;
      if (seenTiles.has(tileKey)) {
        throw new ApiError(409, "tile_occupied");
      }
      seenTiles.add(tileKey);
      return { itemId, x, z, rotation };
    });
  }

  if (nextSkinId === undefined && nextYard === undefined) {
    throw new ApiError(400, "nothing_to_update");
  }

  const txResult = await withUserDecorLock(userId, () =>
    runSqliteTx(async (tx) => {
    const pet = await tx.pet.findFirst({
      where: { id: petId, userId },
      include: {
        user: { select: { nickname: true } },
        room: { include: { yardItems: true } },
      },
    });
    if (!pet) throw new ApiError(404, "pet_not_found");
    if (!pet.room) throw new ApiError(404, "room_not_found");

    if (nextSkinId !== undefined && nextSkinId !== "skin_default") {
      const inv = await tx.inventoryItem.findUnique({
        where: { userId_itemId: { userId, itemId: nextSkinId } },
        select: { quantity: true },
      });
      if (!inv || inv.quantity < 1) {
        throw new ApiError(403, "skin_not_owned");
      }
    }

    if (nextYard !== undefined) {
      const neededCounts = new Map<string, number>();
      for (const item of nextYard) {
        neededCounts.set(item.itemId, (neededCounts.get(item.itemId) ?? 0) + 1);
      }
      for (const [itemId, need] of neededCounts.entries()) {
        const inv = await tx.inventoryItem.findUnique({
          where: { userId_itemId: { userId, itemId } },
          select: { quantity: true },
        });
        const ownedQty = inv?.quantity ?? 0;
        if (ownedQty < 1) {
          throw new ApiError(403, "item_not_owned");
        }
        const [usedInRooms, usedInOtherYards] = await Promise.all([
          tx.placedFurniture.count({
            where: { itemId, room: { pet: { userId } } },
          }),
          tx.placedYardItem.count({
            where: { itemId, roomId: { not: pet.room.id }, room: { pet: { userId } } },
          }),
        ]);
        if (usedInRooms + usedInOtherYards + need > ownedQty) {
          throw new ApiError(409, "insufficient_quantity");
        }
      }

      await tx.placedYardItem.deleteMany({ where: { roomId: pet.room.id } });
      if (nextYard.length > 0) {
        await tx.placedYardItem.createMany({
          data: nextYard.map((y) => ({
            roomId: pet.room!.id,
            itemId: y.itemId,
            x: y.x,
            z: y.z,
            rotation: y.rotation,
          })),
        });
      }
    }

    if (nextSkinId !== undefined) {
      await tx.petRoom.update({
        where: { id: pet.room.id },
        data: { houseSkinId: nextSkinId },
      });
    }

    const refreshed = await tx.pet.findUniqueOrThrow({
      where: { id: pet.id },
      include: PET_WITH_ROOM_INCLUDE,
    });
    const serialized = serializePet(refreshed);
    const houseDecor: HouseDecorDto = {
      skinId: serialized.room?.houseSkinId ?? "skin_default",
      yard: (serialized.room?.yard ?? []).map((y) => ({
        id: y.id,
        itemId: y.itemId,
        x: y.x,
        z: y.z,
        rotation: (VALID_ROTATIONS.has(y.rotation) ? y.rotation : 0) as 0 | 90 | 180 | 270,
      })),
    };

    return {
      nickname: pet.user.nickname,
      pet: serialized,
      houseDecor,
    };
  })
  );

  publishMutationEvents({
    type: "room_updated",
    nickname: txResult.nickname,
    targetPetId: petId,
    targetPayload: {
      action: "house_decor_updated",
      skinId: txResult.houseDecor.skinId,
      yard: txResult.houseDecor.yard,
    },
  });

  return {
    petId,
    houseDecor: txResult.houseDecor,
    pet: txResult.pet,
  };
}
