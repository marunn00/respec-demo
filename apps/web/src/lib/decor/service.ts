import { FURNITURE_BASE_FOOTPRINTS, getFurnitureFootprint as sharedFootprint, isWallSnapItem } from "./footprint";
import {
  CATALOG_ITEMS,
  getCatalogItem,
  getCatalogItemFootprint,
  getCatalogItemMeta,
  getDailyDeals,
  getShopCategoryKey,
  isHouseSkinId,
  type ShopCategoryKey,
} from "../catalog";
import { prisma, runSqliteTx } from "../db";
import { buyCatalogItem, publishMutationEvents, withUserDecorLock } from "../inventory";
import { now as clockNow } from "../life/clock";
import {
  PET_WITH_ROOM_INCLUDE,
  parseWearablesJson,
  serializePet,
  type PetSummary,
} from "../pets";
import type { CatalogItemType, PetWearables, WearableSlot } from "../types";
import { ApiError } from "../users";
import type {
  DecorDraftDto,
  DecorDraftItem,
  DecorInventoryItemDto,
  DecorInventoryResponseDto,
  DecorInventoryUsageDto,
  DecorItemErrorDto,
  DecorRotation,
  DecorSaveResultDto,
  DecorScope,
  ShopBuyStudioResultDto,
  ShopCatalogResponseDto,
  ShopCategoryGroupDto,
  ShopItemDetailDto,
  WearablesMovedNoticeDto,
  WearablesPutResultDto,
} from "./types";

const ROOM_MAX_COORD = 7;
const ROOM_MAX_ITEMS = 64;
const YARD_MAX_X = 2;
const YARD_MAX_Y = 1;
const YARD_MAX_ITEMS = 6;
const VALID_ROTATIONS = new Set<number>([0, 90, 180, 270]);
const VALID_WEARABLE_SLOTS: readonly WearableSlot[] = ["head", "face", "back"];

const SHOP_CATEGORY_LABELS: ReadonlyArray<{ key: ShopCategoryKey; label: string }> = [
  { key: "room_furniture", label: "방 가구" },
  { key: "yard", label: "마당" },
  { key: "theme", label: "벽지·바닥" },
  { key: "house_skin", label: "집 외관" },
  { key: "wearable", label: "펫 옷" },
];

function normRotation(r: number): DecorRotation {
  return (VALID_ROTATIONS.has(r) ? r : 0) as DecorRotation;
}

/** Room footprints come from the shared module (same rules as the room engine); yard and other
 *  zones keep the catalog size. */
function getFurnitureFootprint(
  itemId: string,
  rotation: DecorRotation | number = 0
): { w: number; h: number; wallSnap: boolean } {
  if (FURNITURE_BASE_FOOTPRINTS[itemId]) {
    const fp = sharedFootprint(itemId, Number(rotation));
    return { ...fp, wallSnap: isWallSnapItem(itemId) };
  }
  const fp = getCatalogItemFootprint(itemId);
  const rotated = rotation === 90 || rotation === 270;
  return {
    w: rotated ? fp.depth : fp.width,
    h: rotated ? fp.width : fp.depth,
    wallSnap: false,
  };
}

function parseKeptRowId(key: string): number | null {
  if (/^\d+$/.test(key)) return Number(key);
  const pMatch = /^p(\d+)$/.exec(key);
  return pMatch ? Number(pMatch[1]) : null;
}

function parseInventoryScope(
  rawScope: string | null | undefined
): "all" | DecorScope | "wearable" {
  if (!rawScope || rawScope.trim().length === 0) return "all";
  const s = rawScope.trim();
  if (s === "room" || s === "yard" || s === "wearable") return s;
  if (s === "pet") return "wearable";
  throw new ApiError(400, "invalid_scope");
}

function matchesInventoryScope(
  kind: ShopCategoryKey,
  scope: "all" | DecorScope | "wearable"
): boolean {
  if (scope === "all") return true;
  if (scope === "room") return kind === "room_furniture" || kind === "theme";
  if (scope === "yard") return kind === "yard" || kind === "house_skin";
  return kind === "wearable";
}

function buildUsageMap(
  pets: Array<{
    id: number;
    name: string;
    wearablesJson: string;
    room: {
      themeId: string;
      houseSkinId: string;
      furniture: Array<{ id: number; itemId: string; x: number; y: number }>;
      yardItems?: Array<{ id: number; itemId: string; x: number; z: number }>;
    } | null;
  }>
) {
  const usedCount = new Map<string, number>();
  const usedInMap = new Map<string, DecorInventoryUsageDto[]>();

  const record = (itemId: string, loc: DecorInventoryUsageDto) => {
    usedCount.set(itemId, (usedCount.get(itemId) ?? 0) + 1);
    const list = usedInMap.get(itemId);
    if (list) list.push(loc);
    else usedInMap.set(itemId, [loc]);
  };

  for (const pet of pets) {
    const wearables = parseWearablesJson(pet.wearablesJson);
    for (const slot of VALID_WEARABLE_SLOTS) {
      const equipped = wearables[slot];
      if (equipped) {
        record(equipped, {
          petId: pet.id,
          petName: pet.name,
          scope: "wearable",
          slot,
        });
      }
    }

    if (pet.room) {
      record(pet.room.themeId, {
        petId: pet.id,
        petName: pet.name,
        scope: "room",
      });
      if (pet.room.houseSkinId && pet.room.houseSkinId !== "skin_default") {
        record(pet.room.houseSkinId, {
          petId: pet.id,
          petName: pet.name,
          scope: "yard",
        });
      }
      for (const f of pet.room.furniture) {
        record(f.itemId, {
          petId: pet.id,
          petName: pet.name,
          scope: "room",
          placementId: f.id,
          x: f.x,
          y: f.y,
        });
      }
      for (const y of pet.room.yardItems ?? []) {
        record(y.itemId, {
          petId: pet.id,
          petName: pet.name,
          scope: "yard",
          placementId: y.id,
          x: y.x,
          y: y.z,
        });
      }
    }
  }

  return { usedCount, usedInMap };
}

function toDecorInventoryItemDto(
  row: { itemId: string; type: string; quantity: number },
  usedCount: Map<string, number>,
  usedInMap: Map<string, DecorInventoryUsageDto[]>
): DecorInventoryItemDto {
  const catalog = getCatalogItem(row.itemId);
  const meta = getCatalogItemMeta(row.itemId);
  const footprint = getCatalogItemFootprint(row.itemId);
  const kind = getShopCategoryKey(row.itemId);
  const ownedQty = row.quantity;
  const usedQty = usedCount.get(row.itemId) ?? 0;
  const remainingQty =
    row.type === "room_theme"
      ? ownedQty > 0
        ? 1
        : 0
      : Math.max(0, ownedQty - usedQty);

  return {
    itemId: row.itemId,
    name: catalog?.name ?? row.itemId,
    type: row.type as CatalogItemType,
    kind,
    zone: meta.zone,
    category: catalog?.category ?? "custom",
    description: catalog?.description ?? "",
    slot: catalog?.slot,
    footprint,
    emitsLight: catalog?.emitsLight,
    paletteHex: catalog?.paletteHex,
    price: catalog?.price ?? 0,
    currency: meta.currency,
    ownedQty,
    usedQty,
    remainingQty,
    availableQty: remainingQty,
    usedIn: usedInMap.get(row.itemId) ?? [],
  };
}

/** Returns drawer-ready inventory items with cross-pet/cross-room usage, footprints, zones, and categories. */
export async function listDecorInventory(
  userId: number,
  rawScope?: string | null
): Promise<DecorInventoryResponseDto> {
  const scope = parseInventoryScope(rawScope);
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

  const { usedCount, usedInMap } = buildUsageMap(pets);
  const items = inventoryRows
    .map((row) => toDecorInventoryItemDto(row, usedCount, usedInMap))
    .filter((item) => matchesInventoryScope(item.kind, scope));

  return { scope, items };
}

/** Loads the current room or yard layout formatted as a DecorDraftDto. */
export async function getDecorDraft(
  userId: number,
  petId: number,
  rawScope?: string | null
): Promise<{ draft: DecorDraftDto; pet: PetSummary }> {
  const scope = parseDecorScope(rawScope ?? "room");
  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    include: PET_WITH_ROOM_INCLUDE,
  });
  if (!pet) throw new ApiError(404, "pet_not_found");
  if (!pet.room) throw new ApiError(404, "room_not_found");

  const serialized = serializePet(pet);
  const draft: DecorDraftDto =
    scope === "room"
      ? {
          scope: "room",
          petId: pet.id,
          themeId: pet.room.themeId,
          items: pet.room.furniture.map((f) => ({
            key: String(f.id),
            itemId: f.itemId,
            x: f.x,
            y: f.y,
            rotation: normRotation(f.rotation),
          })),
        }
      : {
          scope: "yard",
          petId: pet.id,
          skinId: pet.room.houseSkinId || "skin_default",
          items: (pet.room.yardItems ?? []).map((y) => ({
            key: String(y.id),
            itemId: y.itemId,
            x: y.x,
            y: y.z,
            rotation: normRotation(y.rotation),
          })),
        };

  return { draft, pet: serialized };
}

function parseDecorScope(raw: unknown): DecorScope {
  if (raw === "room" || raw === "yard") return raw;
  throw new ApiError(400, "invalid_scope");
}

/**
 * Atomically replaces a pet's room or yard decor layout after validating ownership across
 * all of the user's rooms and yards, footprint bounds, overlaps, and theme/skin ownership.
 */
export async function saveDecorDraft(
  userId: number,
  petId: number,
  input: {
    scope?: unknown;
    themeId?: unknown;
    skinId?: unknown;
    items?: unknown;
  }
): Promise<DecorSaveResultDto> {
  const scope = parseDecorScope(input.scope);

  if (!Array.isArray(input.items)) {
    throw new ApiError(400, "invalid_decor_items", {
      message: "배치 목록 형식이 올바르지 않아요.",
      itemErrors: [],
    });
  }

  const maxItems = scope === "room" ? ROOM_MAX_ITEMS : YARD_MAX_ITEMS;
  if (input.items.length > maxItems) {
    throw new ApiError(400, "decor_validation_failed", {
      message:
        scope === "room"
          ? `방에는 최대 ${ROOM_MAX_ITEMS}개까지 놓을 수 있어요.`
          : `마당에는 최대 ${YARD_MAX_ITEMS}개까지 놓을 수 있어요.`,
      itemErrors: [],
    });
  }

  let requestedThemeId: string | undefined;
  if (scope === "room" && input.themeId !== undefined && input.themeId !== null) {
    if (typeof input.themeId !== "string" || input.themeId.trim().length === 0) {
      throw new ApiError(400, "decor_validation_failed", {
        message: "올바른 방 테마가 아니에요.",
        itemErrors: [],
        themeError: "올바른 방 테마가 아니에요.",
      });
    }
    requestedThemeId = input.themeId.trim();
  }

  let requestedSkinId: string | undefined;
  if (scope === "yard" && input.skinId !== undefined && input.skinId !== null) {
    if (typeof input.skinId !== "string" || input.skinId.trim().length === 0) {
      throw new ApiError(400, "decor_validation_failed", {
        message: "올바른 집 외관이 아니에요.",
        itemErrors: [],
        skinError: "올바른 집 외관이 아니에요.",
      });
    }
    requestedSkinId = input.skinId.trim();
  }

  const rawItems = input.items;

  const txResult = await withUserDecorLock(userId, () =>
    runSqliteTx(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { id: true, nickname: true },
      });
      if (!user) throw new ApiError(404, "user_not_found");

      const targetPet = await tx.pet.findFirst({
        where: { id: petId, userId },
        include: PET_WITH_ROOM_INCLUDE,
      });
      if (!targetPet) throw new ApiError(404, "pet_not_found");
      if (!targetPet.room) throw new ApiError(404, "room_not_found");

      const itemErrors: DecorItemErrorDto[] = [];
      let themeError: string | undefined;
      let skinError: string | undefined;

      // Normalize submitted items and check local structural/footprint/overlap rules first
      const candidateItemIds = new Set<string>();
      const normalized: Array<{
        index: number;
        key: string;
        itemId: string;
        x: number;
        y: number;
        rotation: DecorRotation;
        hasStructuralError: boolean;
      }> = [];
      const seenKeys = new Set<string>();
      const occupiedCells = new Map<string, string>();
      const maxX = scope === "room" ? ROOM_MAX_COORD : YARD_MAX_X;
      const maxY = scope === "room" ? ROOM_MAX_COORD : YARD_MAX_Y;

      for (let index = 0; index < rawItems.length; index += 1) {
        const raw = rawItems[index];
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
          itemErrors.push({
            key: `idx:${index}`,
            index,
            itemId: "",
            code: "invalid_item",
            message: "아이템 형식이 올바르지 않아요.",
          });
          continue;
        }
        const obj = raw as Record<string, unknown>;
        const rawKey = typeof obj.key === "string" ? obj.key.trim() : "";
        const key = rawKey.length > 0 ? rawKey : `idx:${index}`;
        const itemId = typeof obj.itemId === "string" ? obj.itemId.trim() : "";
        const x = typeof obj.x === "number" ? obj.x : NaN;
        const y = typeof obj.y === "number" ? obj.y : NaN;
        const rot = typeof obj.rotation === "number" ? obj.rotation : 0;

        let hasErr = false;
        if (rawKey.length === 0 || seenKeys.has(rawKey)) {
          itemErrors.push({
            key,
            index,
            itemId,
            code: "invalid_key",
            message: "아이템 식별 키가 중복되었거나 비어 있어요.",
          });
          hasErr = true;
        } else {
          seenKeys.add(rawKey);
        }

        const cat = itemId ? getCatalogItem(itemId) : undefined;
        if (!cat || cat.type !== "furniture") {
          itemErrors.push({
            key,
            index,
            itemId,
            code: "invalid_item",
            message: "놓을 수 없는 아이템이에요.",
          });
          hasErr = true;
        } else {
          candidateItemIds.add(itemId);
          const meta = getCatalogItemMeta(itemId);
          if (scope === "room" && meta.zone !== "room") {
            itemErrors.push({
              key,
              index,
              itemId,
              code: "wrong_scope",
              message: "마당에만 놓을 수 있는 아이템이에요.",
            });
            hasErr = true;
          } else if (scope === "yard" && meta.zone !== "yard") {
            itemErrors.push({
              key,
              index,
              itemId,
              code: "wrong_scope",
              message: "방 안에만 놓을 수 있는 아이템이에요.",
            });
            hasErr = true;
          }
        }

        if (!VALID_ROTATIONS.has(rot)) {
          itemErrors.push({
            key,
            index,
            itemId,
            code: "invalid_rotation",
            message: "회전 각도가 올바르지 않아요.",
          });
          hasErr = true;
        }

        const { w: spanW, h: spanD } = itemId
          ? getFurnitureFootprint(itemId, rot)
          : { w: 1, h: 1 };

        const validCoords =
          Number.isInteger(x) &&
          Number.isInteger(y) &&
          x >= 0 &&
          y >= 0 &&
          x + spanW - 1 <= maxX &&
          y + spanD - 1 <= maxY;

        if (!validCoords) {
          itemErrors.push({
            key,
            index,
            itemId,
            code: "out_of_bounds",
            message: scope === "room" ? "방 경계를 벗어났어요." : "마당 경계를 벗어났어요.",
          });
          hasErr = true;
        } else {
          let conflictedKey: string | undefined;
          for (let dx = 0; dx < spanW; dx += 1) {
            for (let dy = 0; dy < spanD; dy += 1) {
              const cell = `${x + dx},${y + dy}`;
              const existingKey = occupiedCells.get(cell);
              if (existingKey !== undefined && conflictedKey === undefined) {
                conflictedKey = existingKey;
              }
            }
          }
          if (conflictedKey !== undefined) {
            itemErrors.push({
              key,
              index,
              itemId,
              code: "tile_occupied",
              message: "다른 가구와 자리가 겹쳐요.",
              conflictsWithKey: conflictedKey,
            });
            hasErr = true;
          } else {
            for (let dx = 0; dx < spanW; dx += 1) {
              for (let dy = 0; dy < spanD; dy += 1) {
                occupiedCells.set(`${x + dx},${y + dy}`, key);
              }
            }
          }
        }

        normalized.push({
          index,
          key,
          itemId,
          x,
          y,
          rotation: normRotation(rot),
          hasStructuralError: hasErr,
        });
      }

      // Check theme/skin catalog validity & ownership
      const invLookupIds = new Set(candidateItemIds);
      if (requestedThemeId) invLookupIds.add(requestedThemeId);
      if (requestedSkinId && requestedSkinId !== "skin_default") invLookupIds.add(requestedSkinId);

      const itemIdList = [...invLookupIds];
      const [invRows, otherRoomGroups, otherYardGroups] = await Promise.all([
        itemIdList.length > 0
          ? tx.inventoryItem.findMany({
              where: { userId, itemId: { in: itemIdList } },
              select: { itemId: true, quantity: true },
            })
          : Promise.resolve([]),
        candidateItemIds.size > 0
          ? tx.placedFurniture.groupBy({
              by: ["itemId"],
              where: {
                itemId: { in: [...candidateItemIds] },
                room: {
                  pet: { userId },
                  ...(scope === "room" ? { id: { not: targetPet.room.id } } : {}),
                },
              },
              _count: { _all: true },
            })
          : Promise.resolve([]),
        candidateItemIds.size > 0
          ? tx.placedYardItem.groupBy({
              by: ["itemId"],
              where: {
                itemId: { in: [...candidateItemIds] },
                room: {
                  pet: { userId },
                  ...(scope === "yard" ? { id: { not: targetPet.room.id } } : {}),
                },
              },
              _count: { _all: true },
            })
          : Promise.resolve([]),
      ]);

      const ownedMap = new Map(invRows.map((r) => [r.itemId, r.quantity]));
      const usedElsewhereMap = new Map<string, number>();
      for (const g of otherRoomGroups) {
        usedElsewhereMap.set(g.itemId, (usedElsewhereMap.get(g.itemId) ?? 0) + g._count._all);
      }
      for (const g of otherYardGroups) {
        usedElsewhereMap.set(g.itemId, (usedElsewhereMap.get(g.itemId) ?? 0) + g._count._all);
      }

      if (requestedThemeId) {
        const themeCat = getCatalogItem(requestedThemeId);
        if (!themeCat || themeCat.type !== "room_theme" || isHouseSkinId(requestedThemeId)) {
          themeError = "올바른 방 테마가 아니에요.";
        } else if ((ownedMap.get(requestedThemeId) ?? 0) < 1) {
          themeError = "보유하지 않은 방 테마예요.";
        }
      }

      if (requestedSkinId && requestedSkinId !== "skin_default") {
        const skinCat = getCatalogItem(requestedSkinId);
        if (!skinCat || skinCat.type !== "room_theme" || !isHouseSkinId(requestedSkinId)) {
          skinError = "올바른 집 외관이 아니에요.";
        } else if ((ownedMap.get(requestedSkinId) ?? 0) < 1) {
          skinError = "보유하지 않은 집 외관이에요.";
        }
      }

      // Cross-room and cross-yard quantity validation per item in draft order
      const draftUsageCount = new Map<string, number>();
      for (const entry of normalized) {
        if (!entry.itemId || !getCatalogItem(entry.itemId)) continue;
        const ownedQty = ownedMap.get(entry.itemId) ?? 0;
        const usedElsewhere = usedElsewhereMap.get(entry.itemId) ?? 0;
        const nextDraftCount = (draftUsageCount.get(entry.itemId) ?? 0) + 1;
        draftUsageCount.set(entry.itemId, nextDraftCount);

        if (ownedQty < 1) {
          itemErrors.push({
            key: entry.key,
            index: entry.index,
            itemId: entry.itemId,
            code: "item_not_owned",
            message: "보유하지 않은 아이템이에요.",
          });
        } else if (usedElsewhere + nextDraftCount > ownedQty) {
          itemErrors.push({
            key: entry.key,
            index: entry.index,
            itemId: entry.itemId,
            code: "insufficient_quantity",
            message: "다른 방이나 마당에서 이미 모두 쓰고 있어요.",
          });
        }
      }

      if (itemErrors.length > 0 || themeError || skinError) {
        throw new ApiError(400, "decor_validation_failed", {
          message: "배치할 수 없는 항목이 있어요.",
          itemErrors,
          ...(themeError ? { themeError } : {}),
          ...(skinError ? { skinError } : {}),
        });
      }

      // Atomic replacement keeping stable DB row IDs for unchanged keys
      const keyMap: Record<string, string> = {};
      const roomId = targetPet.room.id;

      if (scope === "room") {
        const existingById = new Map(targetPet.room.furniture.map((f) => [f.id, f]));
        const keptIds = new Set<number>();
        const ops: Array<{
          submittedKey: string;
          existingId: number | null;
          itemId: string;
          x: number;
          y: number;
          rotation: DecorRotation;
        }> = [];

        for (const item of normalized) {
          const candidateId = parseKeptRowId(item.key);
          const existing =
            candidateId !== null && !keptIds.has(candidateId)
              ? existingById.get(candidateId)
              : undefined;
          if (existing && existing.itemId === item.itemId) {
            keptIds.add(existing.id);
            ops.push({ ...item, submittedKey: item.key, existingId: existing.id });
          } else {
            ops.push({ ...item, submittedKey: item.key, existingId: null });
          }
        }

        await tx.placedFurniture.deleteMany({
          where: { roomId, ...(keptIds.size > 0 ? { id: { notIn: [...keptIds] } } : {}) },
        });

        for (const op of ops) {
          if (op.existingId !== null) {
            await tx.placedFurniture.update({
              where: { id: op.existingId },
              data: { x: op.x, y: op.y, rotation: op.rotation },
            });
            keyMap[op.submittedKey] = String(op.existingId);
          } else {
            const created = await tx.placedFurniture.create({
              data: { roomId, itemId: op.itemId, x: op.x, y: op.y, rotation: op.rotation },
              select: { id: true },
            });
            keyMap[op.submittedKey] = String(created.id);
          }
        }

        if (requestedThemeId) {
          await tx.petRoom.update({
            where: { id: roomId },
            data: { themeId: requestedThemeId },
          });
        }
      } else {
        const existingById = new Map((targetPet.room.yardItems ?? []).map((y) => [y.id, y]));
        const keptIds = new Set<number>();
        const ops: Array<{
          submittedKey: string;
          existingId: number | null;
          itemId: string;
          x: number;
          z: number;
          rotation: DecorRotation;
        }> = [];

        for (const item of normalized) {
          const candidateId = parseKeptRowId(item.key);
          const existing =
            candidateId !== null && !keptIds.has(candidateId)
              ? existingById.get(candidateId)
              : undefined;
          if (existing && existing.itemId === item.itemId) {
            keptIds.add(existing.id);
            ops.push({
              submittedKey: item.key,
              existingId: existing.id,
              itemId: item.itemId,
              x: item.x,
              z: item.y,
              rotation: item.rotation,
            });
          } else {
            ops.push({
              submittedKey: item.key,
              existingId: null,
              itemId: item.itemId,
              x: item.x,
              z: item.y,
              rotation: item.rotation,
            });
          }
        }

        await tx.placedYardItem.deleteMany({
          where: { roomId, ...(keptIds.size > 0 ? { id: { notIn: [...keptIds] } } : {}) },
        });

        for (const op of ops) {
          if (op.existingId !== null) {
            await tx.placedYardItem.update({
              where: { id: op.existingId },
              data: { x: op.x, z: op.z, rotation: op.rotation },
            });
            keyMap[op.submittedKey] = String(op.existingId);
          } else {
            const created = await tx.placedYardItem.create({
              data: { roomId, itemId: op.itemId, x: op.x, z: op.z, rotation: op.rotation },
              select: { id: true },
            });
            keyMap[op.submittedKey] = String(created.id);
          }
        }

        if (requestedSkinId) {
          await tx.petRoom.update({
            where: { id: roomId },
            data: { houseSkinId: requestedSkinId },
          });
        }
      }

      const refreshed = await tx.pet.findUniqueOrThrow({
        where: { id: targetPet.id },
        include: PET_WITH_ROOM_INCLUDE,
      });
      const petSummary = serializePet(refreshed);
      const savedDraftItems: DecorDraftItem[] = normalized.map((n) => ({
        key: keyMap[n.key] ?? n.key,
        itemId: n.itemId,
        x: n.x,
        y: n.y,
        rotation: n.rotation,
      }));

      const draft: DecorDraftDto =
        scope === "room"
          ? {
              scope: "room",
              petId: petSummary.id,
              themeId: petSummary.room?.themeId ?? "theme_cozy_loft",
              items: savedDraftItems,
            }
          : {
              scope: "yard",
              petId: petSummary.id,
              skinId: petSummary.room?.houseSkinId ?? "skin_default",
              items: savedDraftItems,
            };

      return {
        nickname: user.nickname,
        draft,
        keyMap,
        pet: petSummary,
      };
    })
  );

  publishMutationEvents({
    type: "room_updated",
    nickname: txResult.nickname,
    targetPetId: txResult.pet.id,
    targetPayload:
      scope === "yard"
        ? {
            action: "house_decor_updated",
            skinId: txResult.draft.skinId,
            yard: txResult.pet.room?.yard ?? [],
          }
        : {
            action: "decor_batch_saved",
            themeId: txResult.draft.themeId,
          },
  });

  return {
    draft: txResult.draft,
    keyMap: txResult.keyMap,
    pet: txResult.pet,
  };
}

function normalizeOptionalSlotItem(
  raw: unknown,
  slot: WearableSlot
): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "string") {
    throw new ApiError(400, "invalid_item_id");
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  const cat = getCatalogItem(trimmed);
  if (!cat || cat.type !== "wearable") {
    throw new ApiError(400, "invalid_wearable_item");
  }
  if (cat.slot !== slot) {
    throw new ApiError(400, "wearable_slot_mismatch");
  }
  return trimmed;
}

/** Atomically replaces a pet's 3 wearable slots (head, face, back) with cross-pet swap semantics. */
export async function setPetWearables(
  userId: number,
  petId: number,
  input: {
    head?: unknown;
    face?: unknown;
    back?: unknown;
    swap?: unknown;
    moveFromPetId?: unknown;
  }
): Promise<WearablesPutResultDto> {
  const nextWearables: PetWearables = {
    head: normalizeOptionalSlotItem(input.head, "head"),
    face: normalizeOptionalSlotItem(input.face, "face"),
    back: normalizeOptionalSlotItem(input.back, "back"),
  };
  const allowSwap = input.swap === true;
  const moveFromPetId =
    input.moveFromPetId === undefined || input.moveFromPetId === null
      ? undefined
      : typeof input.moveFromPetId === "number" &&
          Number.isSafeInteger(input.moveFromPetId) &&
          input.moveFromPetId > 0
        ? input.moveFromPetId
        : (() => {
            throw new ApiError(400, "invalid_pet_id");
          })();

  const txResult = await withUserDecorLock(userId, () =>
    runSqliteTx(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { id: true, nickname: true },
      });
      if (!user) throw new ApiError(404, "user_not_found");

      const pets = await tx.pet.findMany({
        where: { userId },
        include: PET_WITH_ROOM_INCLUDE,
        orderBy: { id: "asc" },
      });

      const targetPet = pets.find((p) => p.id === petId);
      if (!targetPet) throw new ApiError(404, "pet_not_found");

      const neededItemIds = VALID_WEARABLE_SLOTS.map((s) => nextWearables[s]).filter(
        (id): id is string => id !== null
      );
      const invRows =
        neededItemIds.length > 0
          ? await tx.inventoryItem.findMany({
              where: { userId, itemId: { in: neededItemIds } },
              select: { itemId: true, quantity: true },
            })
          : [];
      const ownedMap = new Map(invRows.map((r) => [r.itemId, r.quantity]));

      const otherPets = pets
        .filter((p) => p.id !== targetPet.id)
        .map((p) => ({
          id: p.id,
          name: p.name,
          wearables: parseWearablesJson(p.wearablesJson),
          dirty: false,
        }));

      const movedFrom: WearablesMovedNoticeDto[] = [];

      for (const slot of VALID_WEARABLE_SLOTS) {
        const itemId = nextWearables[slot];
        if (!itemId) continue;

        const ownedQty = ownedMap.get(itemId) ?? 0;
        if (ownedQty < 1) {
          throw new ApiError(403, "item_not_owned", { itemId, slot });
        }

        const otherWearers = otherPets.filter((op) => op.wearables[slot] === itemId);
        if (otherWearers.length >= ownedQty) {
          if (!allowSwap) {
            throw new ApiError(409, "wearable_in_use", {
              itemId,
              slot,
              usedByPetIds: otherWearers.map((o) => o.id),
              message: "다른 펫이 착용하고 있어요. 옮겨 입히려면 교체를 선택해 주세요.",
            });
          }

          let source = otherWearers[0];
          if (moveFromPetId !== undefined) {
            const explicitSource = otherWearers.find((o) => o.id === moveFromPetId);
            if (!explicitSource) {
              throw new ApiError(409, "item_not_equipped_on_source", {
                itemId,
                slot,
                moveFromPetId,
              });
            }
            source = explicitSource;
          }

          source.wearables[slot] = null;
          source.dirty = true;
          movedFrom.push({
            slot,
            itemId,
            fromPetId: source.id,
            fromPetName: source.name,
          });
        }
      }

      for (const op of otherPets) {
        if (!op.dirty) continue;
        await tx.pet.update({
          where: { id: op.id },
          data: { wearablesJson: JSON.stringify(op.wearables) },
        });
      }

      const updatedTarget = await tx.pet.update({
        where: { id: targetPet.id },
        data: { wearablesJson: JSON.stringify(nextWearables) },
        include: PET_WITH_ROOM_INCLUDE,
      });

      return {
        nickname: user.nickname,
        pet: serializePet(updatedTarget),
        wearables: nextWearables,
        movedFrom,
      };
    })
  );

  publishMutationEvents({
    type: "pet_updated",
    nickname: txResult.nickname,
    targetPetId: txResult.pet.id,
    sourcePetId: txResult.movedFrom[0]?.fromPetId,
    targetPayload: {
      action: "wearables_updated",
      wearables: txResult.wearables,
    },
    sourcePayload: { action: "wearables_swapped" },
  });

  for (const extra of txResult.movedFrom.slice(1)) {
    publishMutationEvents({
      type: "pet_updated",
      nickname: txResult.nickname,
      targetPetId: extra.fromPetId,
      targetPayload: {
        action: "wearables_swapped",
        slot: extra.slot,
      },
    });
  }

  return {
    pet: txResult.pet,
    wearables: txResult.wearables,
    movedFrom: txResult.movedFrom,
  };
}

/** Returns shop items grouped into v4.1 studio categories with footprints, zones, deals, and owned counts. */
export async function getShopCatalog(
  userId: number | null,
  filters?: {
    type?: string | null;
    category?: string | null;
    kind?: string | null;
    at?: Date;
  }
): Promise<ShopCatalogResponseDto> {
  const at = filters?.at ?? clockNow();
  const dailyDeals = getDailyDeals(at);
  const dealPriceByItem = new Map(dailyDeals.map((d) => [d.itemId, d.salePrice]));

  let inventory: DecorInventoryItemDto[] | undefined;
  let invById = new Map<string, DecorInventoryItemDto>();
  let wallet: { points: number; clovers: number } | undefined;

  if (userId !== null) {
    const [invRes, user] = await Promise.all([
      listDecorInventory(userId),
      prisma.user.findUnique({
        where: { id: userId },
        select: { points: true, clovers: true },
      }),
    ]);
    inventory = invRes.items;
    invById = new Map(inventory.map((i) => [i.itemId, i]));
    if (user) wallet = { points: user.points, clovers: user.clovers };
  }

  const detailedItems: ShopItemDetailDto[] = CATALOG_ITEMS.filter((item) => {
    if (filters?.type && item.type !== filters.type) return false;
    if (filters?.category && item.category !== filters.category && item.category !== "all") {
      return false;
    }
    const kind = getShopCategoryKey(item.id);
    if (filters?.kind && kind !== filters.kind) return false;
    return true;
  }).map((item) => {
    const meta = getCatalogItemMeta(item.id);
    const kind = getShopCategoryKey(item.id);
    const footprint = getCatalogItemFootprint(item.id);
    const inv = invById.get(item.id);
    return {
      id: item.id,
      name: item.name,
      type: item.type,
      kind,
      slot: item.slot,
      zone: meta.zone,
      footprint,
      category: item.category,
      description: item.description,
      emitsLight: item.emitsLight,
      paletteHex: item.paletteHex,
      price: item.price,
      ...(dealPriceByItem.has(item.id) ? { salePrice: dealPriceByItem.get(item.id) } : {}),
      currency: meta.currency,
      ownedCount: inv?.ownedQty ?? 0,
      usedCount: inv?.usedQty ?? 0,
      remainingCount: inv?.remainingQty ?? 0,
    };
  });

  const categories: ShopCategoryGroupDto[] = SHOP_CATEGORY_LABELS.map((cat) => ({
    key: cat.key,
    label: cat.label,
    items: detailedItems.filter((item) => item.kind === cat.key),
  }));

  return {
    items: detailedItems,
    categories,
    dailyDeals,
    ...(wallet
      ? {
          wallet,
          points: wallet.points,
          clovers: wallet.clovers,
          inventory,
        }
      : {}),
  };
}

/** Purchases an item and returns wallet + full DecorInventoryItemDto so UI can open '바로 놓기' directly. */
export async function buyShopItemForStudio(
  userId: number,
  rawItemId: unknown,
  opts?: { useDailyDeal?: boolean; at?: Date }
): Promise<ShopBuyStudioResultDto> {
  const base = await buyCatalogItem(userId, rawItemId, opts);
  const invRes = await listDecorInventory(userId);
  const inventoryRow =
    invRes.items.find((i) => i.itemId === base.item.id) ??
    toDecorInventoryItemDto(
      {
        itemId: base.item.id,
        type: base.item.type,
        quantity: base.inventoryItem.quantity,
      },
      new Map(),
      new Map()
    );

  const kind = getShopCategoryKey(base.item.id);
  const meta = getCatalogItemMeta(base.item.id);
  const footprint = getCatalogItemFootprint(base.item.id);
  const readyScope: "room" | "yard" | "pet" =
    kind === "wearable" ? "pet" : kind === "yard" || kind === "house_skin" ? "yard" : "room";

  const enrichedItem: ShopItemDetailDto = {
    id: base.item.id,
    name: base.item.name,
    type: base.item.type,
    kind,
    slot: base.item.slot,
    zone: meta.zone,
    footprint,
    category: base.item.category,
    description: base.item.description,
    emitsLight: base.item.emitsLight,
    paletteHex: base.item.paletteHex,
    price: base.item.price,
    ...(base.paidPrice !== base.item.price ? { salePrice: base.paidPrice } : {}),
    currency: meta.currency,
    ownedCount: inventoryRow.ownedQty,
    usedCount: inventoryRow.usedQty,
    remainingCount: inventoryRow.remainingQty,
  };

  return {
    ...base,
    item: enrichedItem,
    inventoryRow,
    readyScope,
    wallet: {
      points: base.points,
      clovers: base.clovers,
    },
  };
}
