import { getSeasonNow } from "./calendar/solarTerms";
import {
  COLLECTION_CATALOG,
  emitCollectionUnlocked,
  unlockCollectionEntryTx,
  type CollectionCatalogItem,
} from "./collections";
import type { CollectionEntryDto, CollectionKind, RewardDto } from "./contracts";
import { prisma, runSqliteTx } from "./db";
import { kstDateKey, now as clockNow } from "./life/clock";
import { emitPetProgressed, grantPetProgress } from "./progression";
import { ApiError } from "./users";

/** Verified walkable tiles on the 24x24 Starwood island (layout.ts). */
const COLLECTIBLE_SPAWN_TILES: readonly { tileX: number; tileZ: number }[] = [
  { tileX: 9, tileZ: 20 },  // south beach west
  { tileX: 13, tileZ: 20 }, // south beach east
  { tileX: 4, tileZ: 13 },  // flower meadow
  { tileX: 5, tileZ: 13 },  // flower meadow
  { tileX: 14, tileZ: 18 }, // south-east flower patch
  { tileX: 10, tileZ: 11 }, // main road west of plaza
  { tileX: 13, tileZ: 11 }, // main road east of plaza
  { tileX: 18, tileZ: 11 }, // east bridge approach
  { tileX: 6, tileZ: 5 },   // plateau lane
  { tileX: 8, tileZ: 6 },   // observatory path
  { tileX: 18, tileZ: 15 }, // east bank meadow
  { tileX: 19, tileZ: 12 }, // east kitchen area
];

const DAILY_COLLECTIBLE_COUNT = 4;

export interface WorldCollectibleDto {
  id: number;
  itemKey: string;
  kind: CollectionKind;
  name: string;
  rarity: 1 | 2 | 3;
  tileX: number;
  tileZ: number;
}

function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function worldItemPool(season: string): CollectionCatalogItem[] {
  const pool = COLLECTION_CATALOG.filter(
    (c) => c.kind !== "saju_card" && (c.seasonal === null || c.seasonal === season)
  );
  return pool.length > 0 ? pool : [...COLLECTION_CATALOG];
}

export async function listDailyWorldCollectibles(
  userId: number,
  at: Date = clockNow()
): Promise<{ date: string; collectibles: WorldCollectibleDto[] }> {
  const dateKey = kstDateKey(at);
  const existing = await prisma.worldCollectible.findMany({
    where: { userId, date: dateKey },
    orderBy: { slotIndex: "asc" },
  });

  let rows = existing;
  if (rows.length === 0) {
    const season = getSeasonNow(at).season;
    const pool = worldItemPool(season);
    const seed = hashSeed(`${userId}:${dateKey}`);
    const usedTiles = new Set<number>();
    const toCreate: Array<{
      userId: number;
      date: string;
      slotIndex: number;
      itemKey: string;
      kind: string;
      name: string;
      rarity: number;
      tileX: number;
      tileZ: number;
    }> = [];

    for (let slotIndex = 0; slotIndex < DAILY_COLLECTIBLE_COUNT; slotIndex++) {
      const itemHash = hashSeed(`${seed}:item:${slotIndex}`);
      const item = pool[itemHash % pool.length];
      let tileIdx = hashSeed(`${seed}:tile:${slotIndex}`) % COLLECTIBLE_SPAWN_TILES.length;
      while (usedTiles.has(tileIdx)) tileIdx = (tileIdx + 1) % COLLECTIBLE_SPAWN_TILES.length;
      usedTiles.add(tileIdx);
      const tile = COLLECTIBLE_SPAWN_TILES[tileIdx];
      toCreate.push({
        userId,
        date: dateKey,
        slotIndex,
        itemKey: item.itemKey,
        kind: item.kind,
        name: item.name,
        rarity: item.rarity,
        tileX: tile.tileX,
        tileZ: tile.tileZ,
      });
    }

    await runSqliteTx(
      async (tx) => {
        for (const data of toCreate) {
          await tx.worldCollectible.upsert({
            where: { userId_date_slotIndex: { userId, date: dateKey, slotIndex: data.slotIndex } },
            create: data,
            update: {},
          });
        }
      },
      { retryOnUnique: true }
    );

    rows = await prisma.worldCollectible.findMany({
      where: { userId, date: dateKey },
      orderBy: { slotIndex: "asc" },
    });
  }

  return {
    date: dateKey,
    collectibles: rows
      .filter((r) => !r.collected)
      .map((r) => ({
        id: r.id,
        itemKey: r.itemKey,
        kind: r.kind as CollectionKind,
        name: r.name,
        rarity: (r.rarity === 2 || r.rarity === 3 ? r.rarity : 1) as 1 | 2 | 3,
        tileX: r.tileX,
        tileZ: r.tileZ,
      })),
  };
}

export async function collectWorldCollectible(
  userId: number,
  collectibleId: number,
  at: Date = clockNow()
): Promise<{
  collectibleId: number;
  entry: CollectionEntryDto;
  reward: RewardDto;
}> {
  const txResult = await runSqliteTx(async (tx) => {
    const row = await tx.worldCollectible.findFirst({
      where: { id: collectibleId, userId },
    });
    if (!row) throw new ApiError(404, "collectible_not_found");
    if (row.collected) throw new ApiError(409, "already_collected");

    await tx.worldCollectible.update({
      where: { id: row.id },
      data: { collected: true, collectedAt: at },
    });

    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, activePetId: true },
    });
    let targetPetId = user.activePetId;
    if (!targetPetId) {
      const firstPet = await tx.pet.findFirst({
        where: { userId },
        orderBy: { id: "asc" },
        select: { id: true },
      });
      targetPetId = firstPet?.id ?? null;
    }

    const unlocked = await unlockCollectionEntryTx(tx, {
      userId,
      petId: targetPetId,
      kind: row.kind as CollectionKind,
      itemKey: row.itemKey,
      note: "별숲 섬 산책길에서 발견했어",
      at,
    });

    const points = 10;
    const clovers = row.rarity >= 2 ? 1 : 0;
    const xp = 8;
    const bondXp = 5;

    let progressed: Awaited<ReturnType<typeof grantPetProgress>> | null = null;
    if (targetPetId) {
      progressed = await grantPetProgress(tx, {
        petId: targetPetId,
        source: "collectible",
        xp,
        bondXp,
        points,
        clovers,
        label: `섬 수집: ${row.name}`,
        idempotencyKey: `world_collect:${row.id}`,
        at,
      });
    } else {
      await tx.user.update({
        where: { id: userId },
        data: {
          points: { increment: points },
          ...(clovers > 0 ? { clovers: { increment: clovers } } : {}),
        },
      });
      await tx.pointLog.create({
        data: {
          userId,
          currency: "points",
          source: "collectible",
          delta: points,
          reason: `섬 수집: ${row.name}`,
          idempotencyKey: `world_collect:${row.id}`,
          createdAt: at,
        },
      });
      if (clovers > 0) {
        await tx.pointLog.create({
          data: {
            userId,
            currency: "clovers",
            source: "collectible",
            delta: clovers,
            reason: `섬 수집: ${row.name}`,
            idempotencyKey: `world_collect:${row.id}:clover`,
            createdAt: at,
          },
        });
      }
    }

    return {
      collectibleId: row.id,
      unlocked,
      progressed,
      reward: {
        points,
        clovers: clovers + unlocked.bonusClovers,
        xp: targetPetId ? xp : 0,
        bondXp: targetPetId ? bondXp : 0,
      } satisfies RewardDto,
    };
  });

  if (txResult.progressed) {
    emitPetProgressed(txResult.progressed, "collectible", at);
  }
  emitCollectionUnlocked(
    txResult.unlocked.nickname,
    txResult.unlocked.entry,
    txResult.unlocked.isNew,
    at
  );

  return {
    collectibleId: txResult.collectibleId,
    entry: txResult.unlocked.entry,
    reward: txResult.reward,
  };
}
