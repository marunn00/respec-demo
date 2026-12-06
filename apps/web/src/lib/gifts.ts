import type { Prisma } from "@prisma/client";
import { getSeasonNow } from "./calendar/solarTerms";
import {
  COLLECTION_CATALOG,
  emitCollectionUnlocked,
  unlockCollectionEntryTx,
  type CollectionCatalogItem,
} from "./collections";
import type { CollectionEntryDto, CollectionKind, PetGiftDto, RewardDto } from "./contracts";
import { prisma, runSqliteTx } from "./db";
import { publishUserEvent } from "./events";
import { obj, subj } from "./life/activity/diary";
import { kstDateKey, now as clockNow } from "./life/clock";
import { emitPetProgressed, grantPetProgress } from "./progression";
import { ApiError } from "./users";

const DAILY_GIFT_CAP = 2;
const GIFT_TTL_MS = 3 * 86_400_000;
const GIFT_ACTIVITIES = new Set(["garden", "fish", "stargaze", "stroll", "water_plants"]);
const ACTIVITY_DAILY_PROGRESS_CAP = 4;

const ACTIVITY_KIND_PREFERENCES: Record<string, CollectionKind[]> = {
  fish: ["creature", "keepsake"],
  garden: ["food", "seasonal"],
  water_plants: ["food", "seasonal"],
  stargaze: ["constellation", "saju_card"],
  stroll: ["keepsake", "seasonal", "creature"],
};

function pickGiftItem(
  petId: number,
  petCategory: string,
  activityKind: string,
  at: Date
): CollectionCatalogItem {
  const season = getSeasonNow(at).season;
  const preferredKinds = ACTIVITY_KIND_PREFERENCES[activityKind] ?? ["keepsake", "seasonal"];

  const primaryPool = COLLECTION_CATALOG.filter(
    (c) =>
      preferredKinds.includes(c.kind) &&
      (c.seasonal === null || c.seasonal === season)
  );
  const pool = primaryPool.length > 0 ? primaryPool : COLLECTION_CATALOG;

  // Deterministic seeded pick weighted lightly toward rarity 1/2
  const hash = Math.abs(Math.imul(petId * 31 + Math.floor(at.getTime() / 60_000), 2654435761)) >>> 0;
  const candidates: CollectionCatalogItem[] = [];
  for (const item of pool) {
    const copies = item.rarity === 1 ? 4 : item.rarity === 2 ? 2 : 1;
    for (let i = 0; i < copies; i++) candidates.push(item);
  }
  if (petCategory === "saju") {
    const sajuCards = COLLECTION_CATALOG.filter((c) => c.kind === "saju_card");
    for (const sc of sajuCards) candidates.push(sc);
  }
  return candidates[hash % candidates.length] ?? pool[0];
}

export function giftNoteFor(petName: string, activityKind: string, itemName: string): string {
  const pet = subj(petName);
  const item = obj(itemName);
  switch (activityKind) {
    case "fish":
      return `부두에서 낚시하다가 ${pet} ${item} 건져 왔어`;
    case "garden":
    case "water_plants":
      return `텃밭을 돌보다가 ${pet} ${item} 찾아냈어`;
    case "stargaze":
      return `밤하늘을 바라보다가 ${pet} ${item} 담아 왔어`;
    default:
      return `섬을 산책하다가 ${pet} ${item} 주워 왔어`;
  }
}

export interface OnActivityCompletedResult {
  giftCreated: boolean;
  gift: PetGiftDto | null;
  progressed: boolean;
  nickname: string;
}

/**
 * Hook for BE-1's activity engine (`lib/life/activity/engine.ts`) when a pet completes an activity.
 * Grants small activity XP/bond (capped per pet per KST day) and may create a PetGift (2/day user cap, 3-day TTL).
 */
export async function onActivityCompleted(
  tx: Prisma.TransactionClient,
  input: { petId: number; kind: string; at?: Date }
): Promise<OnActivityCompletedResult> {
  const at = input.at ?? clockNow();
  const pet = await tx.pet.findUnique({
    where: { id: input.petId },
    select: {
      id: true,
      userId: true,
      name: true,
      category: true,
      user: { select: { nickname: true } },
    },
  });
  if (!pet) {
    return { giftCreated: false, gift: null, progressed: false, nickname: "" };
  }

  const dateKey = kstDateKey(at);
  let progressed = false;

  // 1. Small XP & bond progression for living-world activities (capped at 4/day per pet)
  const activityCountToday = await tx.pointLog.count({
    where: {
      petId: pet.id,
      source: "activity",
      createdAt: {
        gte: new Date(`${dateKey}T00:00:00+09:00`),
        lt: new Date(Date.parse(`${dateKey}T00:00:00+09:00`) + 86_400_000),
      },
    },
  });

  if (activityCountToday < ACTIVITY_DAILY_PROGRESS_CAP && input.kind !== "sleep") {
    const idempotencyKey = `activity:${pet.id}:${input.kind}:${at.getTime()}`;
    const res = await grantPetProgress(tx, {
      petId: pet.id,
      source: "activity",
      xp: 4,
      bondXp: 3,
      points: 0,
      label: `마을 활동 (${input.kind})`,
      idempotencyKey,
      at,
    });
    progressed = res.applied;
  }

  // 2. Create PetGift for eligible outdoor activities (max 2 per user per KST day, 3-day TTL)
  if (!GIFT_ACTIVITIES.has(input.kind)) {
    return { giftCreated: false, gift: null, progressed, nickname: pet.user.nickname };
  }

  const giftsToday = await tx.petGift.count({
    where: { userId: pet.userId, foundDate: dateKey },
  });
  if (giftsToday >= DAILY_GIFT_CAP) {
    return { giftCreated: false, gift: null, progressed, nickname: pet.user.nickname };
  }

  const picked = pickGiftItem(pet.id, pet.category, input.kind, at);
  const note = giftNoteFor(pet.name, input.kind, picked.name);
  const row = await tx.petGift.create({
    data: {
      userId: pet.userId,
      petId: pet.id,
      kind: picked.kind,
      itemKey: picked.itemKey,
      name: picked.name,
      note,
      foundDate: dateKey,
      foundAt: at,
      expiresAt: new Date(at.getTime() + GIFT_TTL_MS),
      claimed: false,
    },
  });

  return {
    giftCreated: true,
    progressed,
    nickname: pet.user.nickname,
    gift: {
      id: row.id,
      petId: row.petId,
      itemKey: row.itemKey,
      name: row.name,
      note: row.note,
      foundAt: row.foundAt.toISOString(),
      claimed: row.claimed,
    },
  };
}

export function emitGiftFound(nickname: string, gift: PetGiftDto, at: Date = clockNow()): void {
  publishUserEvent({
    type: "gift_found",
    nickname,
    petId: gift.petId,
    payload: {
      giftId: gift.id,
      itemKey: gift.itemKey,
      name: gift.name,
      note: gift.note,
    },
    ts: at.toISOString(),
  });
}

export async function listPendingGifts(userId: number, at: Date = clockNow()): Promise<PetGiftDto[]> {
  const rows = await prisma.petGift.findMany({
    where: {
      userId,
      claimed: false,
      expiresAt: { gt: at },
    },
    orderBy: [{ foundAt: "desc" }, { id: "desc" }],
  });

  return rows.map((row) => ({
    id: row.id,
    petId: row.petId,
    itemKey: row.itemKey,
    name: row.name,
    note: row.note,
    foundAt: row.foundAt.toISOString(),
    claimed: row.claimed,
  }));
}

export async function claimPetGift(
  userId: number,
  giftId: number,
  at: Date = clockNow()
): Promise<{
  entry: CollectionEntryDto;
  reward: RewardDto;
}> {
  const txResult = await runSqliteTx(async (tx) => {
    const gift = await tx.petGift.findFirst({
      where: { id: giftId, userId },
    });
    if (!gift) throw new ApiError(404, "gift_not_found");
    if (gift.claimed) throw new ApiError(409, "gift_already_claimed");
    if (gift.expiresAt <= at) throw new ApiError(410, "gift_expired");

    await tx.petGift.update({
      where: { id: gift.id },
      data: { claimed: true, claimedAt: at },
    });

    const unlocked = await unlockCollectionEntryTx(tx, {
      userId,
      petId: gift.petId,
      kind: gift.kind as CollectionKind,
      itemKey: gift.itemKey,
      note: gift.note,
      at,
    });

    const basePoints = unlocked.entry.rarity * 10;
    const baseClovers = unlocked.entry.rarity >= 2 ? 1 : 0;
    const xp = 15;
    const bondXp = 10;

    const progressed = await grantPetProgress(tx, {
      petId: gift.petId,
      source: "gift",
      xp,
      bondXp,
      points: basePoints,
      clovers: baseClovers,
      label: `선물 수령: ${gift.name}`,
      idempotencyKey: `gift_claim:${gift.id}`,
      at,
    });

    return {
      unlocked,
      progressed,
      reward: {
        points: basePoints,
        clovers: baseClovers + unlocked.bonusClovers,
        xp,
        bondXp,
      } satisfies RewardDto,
    };
  });

  emitPetProgressed(txResult.progressed, "gift", at);
  emitCollectionUnlocked(txResult.unlocked.nickname, txResult.unlocked.entry, txResult.unlocked.isNew, at);

  return {
    entry: txResult.unlocked.entry,
    reward: txResult.reward,
  };
}
