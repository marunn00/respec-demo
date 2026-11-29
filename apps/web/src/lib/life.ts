import { prisma, runSqliteTx } from "./db";
import { publishUserEvent } from "./events";
import {
  computeLevelFromXp,
  PET_WITH_ROOM_INCLUDE,
  serializePet,
  type PetSummary,
} from "./pets";
import {
  computeCompatibility,
  computeFourPillars,
  ELEMENT_LABELS_KO,
  type CompatibilityResult,
  type SajuProfile,
} from "./saju";
import { ApiError, requireUserByNickname } from "./users";

export const DAILY_LIFE_REWARD_LIMIT = 2;
export const LIFE_REWARD_POINTS = 15;
export const LIFE_REWARD_XP = 30;

export type LifeReadingKind = "saju" | "compat" | "love";

const VALID_READING_KINDS: readonly LifeReadingKind[] = [
  "saju",
  "compat",
  "love",
];

const PUBLIC_DEMO_FRIEND_NICKNAMES = new Set(["jisu", "minsu"]);

export interface LifeReadingSummary {
  id: number;
  petId: number;
  kind: LifeReadingKind;
  targetName: string | null;
  targetBirthDate: string | null;
  targetBirthHour: number | null;
  topic: string | null;
  sajuData: {
    saju: SajuProfile;
    targetSaju?: SajuProfile | null;
    compatibility?: CompatibilityResult | null;
  };
  summaryText: string;
  rewarded: boolean;
  createdAt: string;
}

export interface LifeReadingOutcome {
  reading: LifeReadingSummary;
  saju: SajuProfile;
  targetSaju: SajuProfile | null;
  compatibility: CompatibilityResult | null;
  rewarded: boolean;
  rewardPoints: number;
  rewardXp: number;
  dailyRewardsUsed: number;
  dailyRewardLimit: number;
  points: number;
  xp: number;
  pet: PetSummary;
}

function getLocalDayBounds(now = new Date()): {
  startOfToday: Date;
  startOfTomorrow: Date;
} {
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );
  const startOfTomorrow = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1
  );
  return { startOfToday, startOfTomorrow };
}

function formatLocalDate(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseOptionalBirthHour(raw: unknown): number | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (typeof raw === "string" && raw.trim() === "") return null;
  if (typeof raw !== "number" && typeof raw !== "string") {
    throw new ApiError(400, "invalid_birthhour");
  }
  const parsed =
    typeof raw === "number"
      ? raw
      : /^\d+$/.test(raw.trim())
        ? Number(raw.trim())
        : NaN;
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 23) {
    throw new ApiError(400, "invalid_birthhour");
  }
  return parsed;
}

function parseOptionalTrimmedText(
  raw: unknown,
  maxLength: number,
  errorCode: string
): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "string") {
    throw new ApiError(400, errorCode);
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > maxLength) {
    throw new ApiError(400, errorCode);
  }
  return trimmed;
}

function resolveUserBirthDate(
  user: { birthYear: number; birthDate: string | null },
  overrideBirthDate?: unknown
): string {
  if (
    overrideBirthDate !== undefined &&
    overrideBirthDate !== null &&
    overrideBirthDate !== ""
  ) {
    if (typeof overrideBirthDate !== "string") {
      throw new ApiError(400, "invalid_birthdate");
    }
    return overrideBirthDate;
  }
  return user.birthDate ?? `${user.birthYear}-01-01`;
}

function buildSummaryText(params: {
  kind: LifeReadingKind;
  saju: SajuProfile;
  compatibility: CompatibilityResult | null;
  targetName: string | null;
  topic: string | null;
}): string {
  const domKo = ELEMENT_LABELS_KO[params.saju.dominant];
  const lackKo = ELEMENT_LABELS_KO[params.saju.lacking];
  const topicPrefix = params.topic ? `[${params.topic}] ` : "";

  if (params.kind === "saju") {
    return `${topicPrefix}일주 ${params.saju.dayPillar} 기준 ${domKo} 기운이 두드러지며, ${lackKo} 기운을 보완하면 집중과 균형이 살아납니다.`;
  }

  const score = params.compatibility?.score ?? 70;
  const label = params.targetName ? `${params.targetName}님과의 ` : "";
  const synergyText =
    params.compatibility && params.compatibility.synergyElements.length > 0
      ? params.compatibility.synergyElements
          .map((e) => ELEMENT_LABELS_KO[e])
          .join("·")
      : domKo;

  if (params.kind === "compat") {
    return `${topicPrefix}${label}궁합 점수는 ${score}점입니다. ${synergyText} 오행이 서로의 리듬을 부드럽게 이어줍니다.`;
  }

  return `${topicPrefix}${label}연애·인연 리듬 점수는 ${score}점입니다. ${domKo}의 매력을 살리면서 ${lackKo}의 여유를 더해보세요.`;
}

function serializeLifeReading(row: {
  id: number;
  petId: number;
  kind: string;
  targetName: string | null;
  targetBirthDate: string | null;
  targetBirthHour: number | null;
  topic: string | null;
  sajuJson: string;
  summaryText: string;
  rewarded: boolean;
  createdAt: Date;
}): LifeReadingSummary {
  let sajuData: LifeReadingSummary["sajuData"];
  try {
    const parsed = JSON.parse(row.sajuJson) as Partial<
      LifeReadingSummary["sajuData"]
    > &
      Partial<SajuProfile>;
    if (parsed.saju) {
      sajuData = {
        saju: parsed.saju,
        targetSaju: parsed.targetSaju ?? null,
        compatibility: parsed.compatibility ?? null,
      };
    } else {
      sajuData = {
        saju: parsed as SajuProfile,
        targetSaju: null,
        compatibility: null,
      };
    }
  } catch {
    sajuData = {
      saju: computeFourPillars("2000-01-01", null),
      targetSaju: null,
      compatibility: null,
    };
  }

  return {
    id: row.id,
    petId: row.petId,
    kind: row.kind as LifeReadingKind,
    targetName: row.targetName,
    targetBirthDate: row.targetBirthDate,
    targetBirthHour: row.targetBirthHour,
    topic: row.topic,
    sajuData,
    summaryText: row.summaryText,
    rewarded: row.rewarded,
    createdAt: row.createdAt.toISOString(),
  };
}

async function persistLifeReadingWithCap(params: {
  userId: number;
  petId: number;
  kind: LifeReadingKind;
  targetName: string | null;
  targetBirthDate: string | null;
  targetBirthHour: number | null;
  topic: string | null;
  saju: SajuProfile;
  targetSaju: SajuProfile | null;
  compatibility: CompatibilityResult | null;
  summaryText: string;
}): Promise<LifeReadingOutcome> {
  const { startOfToday, startOfTomorrow } = getLocalDayBounds();

  const txResult = await runSqliteTx(async (tx) => {
    const pet = await tx.pet.findFirst({
      where: { id: params.petId, userId: params.userId },
      include: {
        user: { select: { nickname: true, points: true } },
        ...PET_WITH_ROOM_INCLUDE,
      },
    });
    if (!pet) {
      throw new ApiError(404, "pet_not_found");
    }
    if (pet.track !== "life") {
      throw new ApiError(400, "invalid_pet_track");
    }

    const reasonPrefix = `life:${params.petId}:`;
    const todayRewardCount = await tx.pointLog.count({
      where: {
        userId: params.userId,
        reason: { startsWith: reasonPrefix },
        createdAt: { gte: startOfToday, lt: startOfTomorrow },
      },
    });

    const rewarded = todayRewardCount < DAILY_LIFE_REWARD_LIMIT;
    const rewardPoints = rewarded ? LIFE_REWARD_POINTS : 0;
    const rewardXp = rewarded ? LIFE_REWARD_XP : 0;

    let nextPoints = pet.user.points;
    let currentPet = pet;

    if (rewarded) {
      await tx.pointLog.create({
        data: {
          userId: params.userId,
          delta: LIFE_REWARD_POINTS,
          reason: `${reasonPrefix}${params.kind}`,
        },
      });

      const updatedUser = await tx.user.update({
        where: { id: params.userId },
        data: { points: { increment: LIFE_REWARD_POINTS } },
        select: { points: true },
      });
      nextPoints = updatedUser.points;

      const nextXp = pet.xp + LIFE_REWARD_XP;
      const updatedPet = await tx.pet.update({
        where: { id: params.petId },
        data: {
          xp: nextXp,
          level: computeLevelFromXp(nextXp),
          mood: "serene",
        },
        include: {
          user: { select: { nickname: true, points: true } },
          ...PET_WITH_ROOM_INCLUDE,
        },
      });
      currentPet = updatedPet;
    }

    const createdReading = await tx.lifeReading.create({
      data: {
        petId: params.petId,
        kind: params.kind,
        targetName: params.targetName,
        targetBirthDate: params.targetBirthDate,
        targetBirthHour: params.targetBirthHour,
        topic: params.topic,
        sajuJson: JSON.stringify({
          saju: params.saju,
          targetSaju: params.targetSaju,
          compatibility: params.compatibility,
        }),
        summaryText: params.summaryText,
        rewarded,
      },
    });

    return {
      nickname: pet.user.nickname,
      dailyRewardsUsed: rewarded ? todayRewardCount + 1 : todayRewardCount,
      outcome: {
        reading: serializeLifeReading(createdReading),
        saju: params.saju,
        targetSaju: params.targetSaju,
        compatibility: params.compatibility,
        rewarded,
        rewardPoints,
        rewardXp,
        dailyRewardsUsed: rewarded ? todayRewardCount + 1 : todayRewardCount,
        dailyRewardLimit: DAILY_LIFE_REWARD_LIMIT,
        points: nextPoints,
        xp: currentPet.xp,
        pet: serializePet(currentPet),
      } satisfies LifeReadingOutcome,
    };
  });

  if (txResult.outcome.rewarded) {
    publishUserEvent({
      type: "pet_updated",
      nickname: txResult.nickname,
      petId: params.petId,
      payload: {
        action: "life_reading",
        kind: params.kind,
        rewardPoints: txResult.outcome.rewardPoints,
        rewardXp: txResult.outcome.rewardXp,
      },
      ts: new Date().toISOString(),
    });
  }

  return txResult.outcome;
}

/** Generates and persists a deterministic Saju/Compat/Love reading with a 2/day reward cap per pet. */
export async function createLifeReading(
  userId: number,
  petId: number,
  input: {
    kind: unknown;
    birthDate?: unknown;
    birthHour?: unknown;
    targetName?: unknown;
    targetBirthDate?: unknown;
    targetBirthHour?: unknown;
    topic?: unknown;
  }
): Promise<LifeReadingOutcome> {
  if (
    typeof input.kind !== "string" ||
    !(VALID_READING_KINDS as readonly string[]).includes(input.kind)
  ) {
    throw new ApiError(400, "invalid_reading_kind");
  }
  const kind = input.kind as LifeReadingKind;

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new ApiError(404, "user_not_found");
  }

  const myBirthDate = resolveUserBirthDate(user, input.birthDate);
  const parsedHour = parseOptionalBirthHour(input.birthHour);
  const myBirthHour = parsedHour !== undefined ? parsedHour : user.birthHour;
  const saju = computeFourPillars(myBirthDate, myBirthHour);

  const targetName = parseOptionalTrimmedText(
    input.targetName,
    40,
    "invalid_target_name"
  );
  const topic = parseOptionalTrimmedText(input.topic, 80, "invalid_topic");
  const targetBirthHour = parseOptionalBirthHour(input.targetBirthHour) ?? null;

  let targetBirthDate: string | null = null;
  if (
    input.targetBirthDate !== undefined &&
    input.targetBirthDate !== null &&
    input.targetBirthDate !== ""
  ) {
    if (typeof input.targetBirthDate !== "string") {
      throw new ApiError(400, "invalid_birthdate");
    }
    targetBirthDate = input.targetBirthDate.trim();
  }

  let targetSaju: SajuProfile | null = null;
  let compatibility: CompatibilityResult | null = null;

  if (kind === "compat") {
    if (!targetBirthDate) {
      throw new ApiError(400, "target_birthdate_required");
    }
    targetSaju = computeFourPillars(targetBirthDate, targetBirthHour);
    compatibility = computeCompatibility(saju, targetSaju);
  } else if (kind === "love") {
    if (targetBirthDate) {
      targetSaju = computeFourPillars(targetBirthDate, targetBirthHour);
      compatibility = computeCompatibility(saju, targetSaju);
    } else {
      const todayEnergy = computeFourPillars(formatLocalDate(), null);
      compatibility = computeCompatibility(saju, todayEnergy);
    }
  }

  const summaryText = buildSummaryText({
    kind,
    saju,
    compatibility,
    targetName,
    topic,
  });

  return persistLifeReadingWithCap({
    userId,
    petId,
    kind,
    targetName,
    targetBirthDate,
    targetBirthHour,
    topic,
    saju,
    targetSaju,
    compatibility,
    summaryText,
  });
}

/** Lists recent LifeReading entries and daily reward usage for a user's pet. */
export async function listLifeReadings(
  userId: number,
  petId: number
): Promise<{
  readings: LifeReadingSummary[];
  dailyRewardsUsed: number;
  dailyRewardLimit: number;
}> {
  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    select: { id: true },
  });
  if (!pet) {
    throw new ApiError(404, "pet_not_found");
  }

  const { startOfToday, startOfTomorrow } = getLocalDayBounds();
  const [rows, dailyRewardsUsed] = await Promise.all([
    prisma.lifeReading.findMany({
      where: { petId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 30,
    }),
    prisma.pointLog.count({
      where: {
        userId,
        reason: { startsWith: `life:${petId}:` },
        createdAt: { gte: startOfToday, lt: startOfTomorrow },
      },
    }),
  ]);

  return {
    readings: rows.map(serializeLifeReading),
    dailyRewardsUsed,
    dailyRewardLimit: DAILY_LIFE_REWARD_LIMIT,
  };
}

/** Computes Saju compatibility between the requester and a friend, applying the pet's 2/day reward cap. */
export async function computeFriendCompat(
  userId: number,
  friendNicknameRaw: unknown,
  rawPetId?: unknown
): Promise<{
  friend: {
    id: number;
    nickname: string;
    birthDate: string;
    birthHour: number | null;
  };
  mySaju: SajuProfile;
  friendSaju: SajuProfile;
  compatibility: CompatibilityResult;
  reading: LifeReadingSummary | null;
  rewarded: boolean;
  rewardPoints: number;
  rewardXp: number;
  dailyRewardsUsed: number;
  dailyRewardLimit: number;
  points: number;
  xp: number;
  pet: PetSummary | null;
}> {
  const [user, friend] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId } }),
    requireUserByNickname(friendNicknameRaw),
  ]);
  if (!user) {
    throw new ApiError(404, "user_not_found");
  }
  if (friend.id === user.id) {
    throw new ApiError(400, "cannot_compat_self");
  }

  const friendship = await prisma.friendship.findUnique({
    where: { userId_friendId: { userId: user.id, friendId: friend.id } },
    select: { id: true },
  });
  if (!friendship && !PUBLIC_DEMO_FRIEND_NICKNAMES.has(friend.nickname)) {
    throw new ApiError(404, "friend_not_found");
  }

  const myBirthDate = resolveUserBirthDate(user);
  const friendBirthDate = resolveUserBirthDate(friend);
  const mySaju = computeFourPillars(myBirthDate, user.birthHour);
  const friendSaju = computeFourPillars(friendBirthDate, friend.birthHour);
  const compatibility = computeCompatibility(mySaju, friendSaju);

  let resolvedPetId: number | null = null;
  if (rawPetId !== undefined && rawPetId !== null) {
    if (
      typeof rawPetId !== "number" ||
      !Number.isSafeInteger(rawPetId) ||
      rawPetId <= 0
    ) {
      throw new ApiError(400, "invalid_pet_id");
    }
    const requestedPet = await prisma.pet.findFirst({
      where: { id: rawPetId, userId: user.id },
      select: { id: true, track: true },
    });
    if (!requestedPet) {
      throw new ApiError(404, "pet_not_found");
    }
    if (requestedPet.track !== "life") {
      throw new ApiError(400, "invalid_pet_track");
    }
    resolvedPetId = requestedPet.id;
  } else if (user.activePetId !== null) {
    const activePet = await prisma.pet.findFirst({
      where: { id: user.activePetId, userId: user.id },
      select: { id: true, track: true },
    });
    if (activePet?.track === "life") {
      resolvedPetId = activePet.id;
    }
  }

  if (resolvedPetId !== null) {
    const summaryText = buildSummaryText({
      kind: "compat",
      saju: mySaju,
      compatibility,
      targetName: friend.nickname,
      topic: "친구 궁합",
    });

    const persisted = await persistLifeReadingWithCap({
      userId: user.id,
      petId: resolvedPetId,
      kind: "compat",
      targetName: friend.nickname,
      targetBirthDate: friendBirthDate,
      targetBirthHour: friend.birthHour,
      topic: "친구 궁합",
      saju: mySaju,
      targetSaju: friendSaju,
      compatibility,
      summaryText,
    });

    return {
      friend: {
        id: friend.id,
        nickname: friend.nickname,
        birthDate: friendBirthDate,
        birthHour: friend.birthHour,
      },
      mySaju,
      friendSaju,
      compatibility,
      reading: persisted.reading,
      rewarded: persisted.rewarded,
      rewardPoints: persisted.rewardPoints,
      rewardXp: persisted.rewardXp,
      dailyRewardsUsed: persisted.dailyRewardsUsed,
      dailyRewardLimit: persisted.dailyRewardLimit,
      points: persisted.points,
      xp: persisted.xp,
      pet: persisted.pet,
    };
  }

  return {
    friend: {
      id: friend.id,
      nickname: friend.nickname,
      birthDate: friendBirthDate,
      birthHour: friend.birthHour,
    },
    mySaju,
    friendSaju,
    compatibility,
    reading: null,
    rewarded: false,
    rewardPoints: 0,
    rewardXp: 0,
    dailyRewardsUsed: 0,
    dailyRewardLimit: DAILY_LIFE_REWARD_LIMIT,
    points: user.points,
    xp: 0,
    pet: null,
  };
}
