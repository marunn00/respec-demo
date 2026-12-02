import { STARTER_ROOM_BY_CATEGORY } from "./catalog";
import { prisma, runSqliteTx } from "./db";
import { publishUserEvent } from "./events";
import {
  getIslandTierSpec,
  getNextIslandTier,
  getResidentOfferById,
  ISLAND_EXPANSION_ITEM_TYPE,
  ISLAND_RESIDENT_CATALOG,
  ISLAND_TIERS,
  resolveIslandLevelFromOwnedIds,
  type IslandLevel,
  type IslandResidentOffer,
  type IslandTierSpec,
} from "./island";
import {
  computeLevelFromXp,
  MAX_ACTIVE_PETS,
  serializePet,
  type PetSummary,
} from "./pets";
import type { PetGenome, PetWearables } from "./types";
import { ApiError } from "./users";

export interface IslandStateSummary {
  islandLevel: IslandLevel;
  currentTier: IslandTierSpec;
  nextTier: IslandTierSpec | null;
  residentCap: number;
  currentResidents: number;
  points: number;
  tiers: readonly IslandTierSpec[];
  residentOffers: Array<IslandResidentOffer & { invited: boolean }>;
}

/** Resolves a user's expanded resident capacity (base 8 at Lv.1, up to 16 at Lv.4). */
export async function getUserResidentCapacity(userId: number): Promise<{
  islandLevel: IslandLevel;
  residentCap: number;
}> {
  const rows = await prisma.inventoryItem.findMany({
    where: { userId, type: ISLAND_EXPANSION_ITEM_TYPE, quantity: { gte: 1 } },
    select: { itemId: true },
  });
  const islandLevel = resolveIslandLevelFromOwnedIds(rows.map((r) => r.itemId));
  const spec = getIslandTierSpec(islandLevel);
  return {
    islandLevel,
    residentCap: Math.max(MAX_ACTIVE_PETS, spec.residentCap),
  };
}

export async function getUserIslandState(
  userId: number
): Promise<IslandStateSummary> {
  const [user, expRows, pets] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, points: true },
    }),
    prisma.inventoryItem.findMany({
      where: { userId, type: ISLAND_EXPANSION_ITEM_TYPE, quantity: { gte: 1 } },
      select: { itemId: true },
    }),
    prisma.pet.findMany({
      where: { userId },
      select: { id: true, name: true, species: true },
    }),
  ]);

  if (!user) {
    throw new ApiError(404, "user_not_found");
  }

  const islandLevel = resolveIslandLevelFromOwnedIds(
    expRows.map((r) => r.itemId)
  );
  const currentTier = getIslandTierSpec(islandLevel);
  const nextTier = getNextIslandTier(islandLevel);
  const ownedNameSet = new Set(pets.map((p) => p.name));

  return {
    islandLevel,
    currentTier,
    nextTier,
    residentCap: Math.max(MAX_ACTIVE_PETS, currentTier.residentCap),
    currentResidents: pets.length,
    points: user.points,
    tiers: ISLAND_TIERS,
    residentOffers: ISLAND_RESIDENT_CATALOG.map((offer) => ({
      ...offer,
      invited: ownedNameSet.has(offer.name),
    })),
  };
}

/** Spends reward points to expand the fairytale island to the next level. */
export async function expandUserIsland(userId: number): Promise<{
  island: IslandStateSummary;
  unlockedTier: IslandTierSpec;
}> {
  const result = await runSqliteTx(
    async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { id: true, nickname: true, points: true },
      });
      if (!user) throw new ApiError(404, "user_not_found");

      const expRows = await tx.inventoryItem.findMany({
        where: { userId, type: ISLAND_EXPANSION_ITEM_TYPE, quantity: { gte: 1 } },
        select: { itemId: true },
      });
      const currentLevel = resolveIslandLevelFromOwnedIds(
        expRows.map((r) => r.itemId)
      );
      const nextTier = getNextIslandTier(currentLevel);
      if (!nextTier || !nextTier.itemId) {
        throw new ApiError(409, "island_max_level");
      }

      const deducted = await tx.user.updateMany({
        where: { id: userId, points: { gte: nextTier.cost } },
        data: { points: { decrement: nextTier.cost } },
      });
      if (deducted.count === 0) {
        throw new ApiError(400, "insufficient_points");
      }

      await tx.inventoryItem.upsert({
        where: { userId_itemId: { userId, itemId: nextTier.itemId } },
        create: {
          userId,
          itemId: nextTier.itemId,
          type: ISLAND_EXPANSION_ITEM_TYPE,
          quantity: 1,
        },
        update: { quantity: 1 },
      });

      await tx.pointLog.create({
        data: {
          userId,
          delta: -nextTier.cost,
          reason: `island_expand:lv${nextTier.level}`,
        },
      });

      return { nickname: user.nickname, unlockedTier: nextTier };
    },
    { retryOnUnique: true }
  );

  publishUserEvent({
    type: "pet_updated",
    nickname: result.nickname,
    payload: { islandLevel: result.unlockedTier.level },
    ts: new Date().toISOString(),
  });

  const island = await getUserIslandState(userId);
  return { island, unlockedTier: result.unlockedTier };
}

/** Spends reward points to invite a new fairytale resident (character) to the island. */
export async function inviteIslandResident(
  userId: number,
  rawResidentId: unknown
): Promise<{
  pet: PetSummary;
  island: IslandStateSummary;
}> {
  if (typeof rawResidentId !== "string" || !rawResidentId.trim()) {
    throw new ApiError(400, "resident_not_found");
  }
  const offer = getResidentOfferById(rawResidentId.trim());
  if (!offer) {
    throw new ApiError(404, "resident_not_found");
  }

  const starter = STARTER_ROOM_BY_CATEGORY[offer.category];
  const archetype =
    offer.category === "companion"
      ? "반려동물 돌봄 동반자"
      : offer.category === "schedule"
        ? "시간표 맞춤 코치"
        : offer.track === "life"
          ? "운명의 길잡이"
          : "동화 섬의 단짝";

  const defaultGenome: PetGenome = {
    species: offer.species,
    formStage: 1,
    paletteId: "default",
    rarity: "common",
    traits: {
      headGear: "none",
      tailBack: "tail_1",
      auraWing: "none",
      eyes: "default",
      effect: "none",
    },
    archetype,
  };
  const defaultWearables: PetWearables = {
    head: null,
    face: null,
    back: null,
  };

  const createdResult = await runSqliteTx(
    async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { id: true, nickname: true, points: true },
      });
      if (!user) throw new ApiError(404, "user_not_found");

      const [expRows, existingPets] = await Promise.all([
        tx.inventoryItem.findMany({
          where: { userId, type: ISLAND_EXPANSION_ITEM_TYPE, quantity: { gte: 1 } },
          select: { itemId: true },
        }),
        tx.pet.findMany({
          where: { userId },
          select: { id: true, name: true },
        }),
      ]);

      const islandLevel = resolveIslandLevelFromOwnedIds(
        expRows.map((r) => r.itemId)
      );
      const residentCap = Math.max(
        MAX_ACTIVE_PETS,
        getIslandTierSpec(islandLevel).residentCap
      );
      if (existingPets.length >= residentCap) {
        throw new ApiError(400, "resident_cap_reached");
      }
      if (existingPets.some((p) => p.name === offer.name)) {
        throw new ApiError(409, "resident_already_invited");
      }

      if (offer.cost > 0) {
        const deducted = await tx.user.updateMany({
          where: { id: userId, points: { gte: offer.cost } },
          data: { points: { decrement: offer.cost } },
        });
        if (deducted.count === 0) {
          throw new ApiError(400, "insufficient_points");
        }
        await tx.pointLog.create({
          data: {
            userId,
            delta: -offer.cost,
            reason: `island_invite:${offer.id}`,
          },
        });
      }

      const created = await tx.pet.create({
        data: {
          userId,
          track: offer.track,
          category: offer.category,
          name: offer.name,
          species: offer.species,
          formStage: 1,
          rarity: "common",
          archetype,
          genomeJson: JSON.stringify(defaultGenome),
          wearablesJson: JSON.stringify(defaultWearables),
          xp: 0,
          level: computeLevelFromXp(0),
          streak: 0,
          mood: "happy",
          room: {
            create: {
              themeId: starter.themeId,
              furniture: {
                create: starter.furniture.map((item) => ({
                  itemId: item.itemId,
                  x: item.x,
                  y: item.y,
                  rotation: item.rotation,
                })),
              },
            },
          },
        },
        include: {
          room: {
            include: {
              furniture: { orderBy: { id: "asc" } },
            },
          },
        },
      });

      if (offer.goalTitle) {
        await tx.goalPlan.create({
          data: {
            petId: created.id,
            goalTitle: offer.goalTitle,
            status: "draft",
          },
        });
      }

      return { pet: serializePet(created), nickname: user.nickname };
    },
    { retryOnUnique: true }
  );

  publishUserEvent({
    type: "pet_updated",
    nickname: createdResult.nickname,
    petId: createdResult.pet.id,
    payload: { invitedResident: offer.id },
    ts: new Date().toISOString(),
  });

  const island = await getUserIslandState(userId);
  return { pet: createdResult.pet, island };
}
