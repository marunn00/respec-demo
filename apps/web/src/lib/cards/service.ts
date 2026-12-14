import { getSeasonNow } from "../calendar/solarTerms";
import { emitCollectionUnlocked, findCollectionCatalogItem, unlockCollectionEntryTx } from "../collections";
import type { CollectionEntryDto, CollectionKind, RewardDto, WeatherCondition } from "../contracts";
import { prisma, runSqliteTx } from "../db";
import { kstDateKey, now as clockNow } from "../life/clock";
import { FOOD_BY_CODE } from "../meal/foods";
import { ageFromBirthYear, isMealMinor } from "../meal/targets";
import { emitPetProgressed, grantPetProgress } from "../progression";
import { kstWeekStart } from "../rituals";
import { computeFourPillars } from "../saju";
import { computeDailyFortuneV2 } from "../saju/luck";
import { ApiError } from "../users";
import { cellOf, readCachedWeather } from "../weather/service";
import {
  buildChallengerDeck,
  buildTodayOffers,
  CLASH_MAX_DECK_SIZE,
  CLASH_MAX_PER_ELEMENT,
  CLASH_MEMORY_CARD_KEYS,
  collectionEntryToClashCard,
  ELEMENT_NAME_KO,
  simulateClashMatch,
  validateDeckSelection,
} from "./engine";
import type { ClashCardDto, ClashElement, ClashResultDto, ClashTodayDto } from "./types";

function weatherConditionToElement(condition: WeatherCondition | undefined): ClashElement {
  switch (condition) {
    case "clear":
      return "fire";
    case "partly_cloudy":
    case "cloudy":
      return "wood";
    case "fog":
      return "earth";
    case "thunder":
      return "metal";
    case "drizzle":
    case "rain":
    case "heavy_rain":
    case "snow":
      return "water";
    default:
      return "wood";
  }
}

function weatherLabelKo(condition: WeatherCondition | undefined): string {
  switch (condition) {
    case "clear":
      return "맑은 햇살 하늘";
    case "partly_cloudy":
      return "구름 사이 햇빛";
    case "cloudy":
      return "포근한 구름 하늘";
    case "fog":
      return "안개 낀 아침";
    case "drizzle":
    case "rain":
    case "heavy_rain":
      return "촉촉한 빗방울";
    case "snow":
      return "하얀 눈꽃 하늘";
    case "thunder":
      return "번쩍이는 먹구름";
    default:
      return "산들바람 섬 하늘";
  }
}

async function buildTodayContext(userId: number, at: Date): Promise<{
  today: ClashTodayDto;
  seed: string;
  sajuElement: ClashElement;
  weatherElement: ClashElement;
  mealBalanced: boolean;
  challengerName: string;
  challengerPillar: string;
  challengerDeck: ClashCardDto[];
}> {
  const dateKey = kstDateKey(at);
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      birthYear: true,
      birthDate: true,
      birthHour: true,
      birthMinute: true,
      birthCalendar: true,
      birthIsLeapMonth: true,
      locationLat: true,
      locationLon: true,
    },
  });
  if (!user) throw new ApiError(404, "user_not_found");

  // 1. Saju daily energy card
  const birthDate = user.birthDate ?? `${user.birthYear}-01-01`;
  const saju = computeFourPillars(birthDate, user.birthHour, {
    birthMinute: user.birthMinute,
    calendarType: user.birthCalendar === "lunar" ? "lunar" : "solar",
    isLeapMonth: user.birthIsLeapMonth,
  });
  const fortune = computeDailyFortuneV2(saju, dateKey);
  const sajuElement = saju.yongshin;
  const sajuCard: ClashCardDto = {
    id: `today:saju:${sajuElement}`,
    key: `today_saju_${sajuElement}`,
    name: `오늘의 ${ELEMENT_NAME_KO[sajuElement]} 기운`,
    element: sajuElement,
    baseStars: fortune.overall >= 70 ? 3 : 2,
    source: "saju",
    synergyTag: "saju_harmony",
    description: `${fortune.day.pillar} 일진과 용신이 어울려요`,
  };

  // 2. Meal balance card (minors < 19: balance & water ONLY, never reading or exposing calories)
  const age = ageFromBirthYear(user.birthYear, at);
  const minor = isMealMinor(age);
  const mealPets = await prisma.pet.findMany({
    where: { userId, category: "meal" },
    select: { id: true },
  });
  const mealPetIds = mealPets.map((p) => p.id);

  let mealLogsCount = 0;
  let waterMl = 0;
  const roles = new Set<string>();

  if (mealPetIds.length > 0) {
    const [logs, waterAgg] = await Promise.all([
      prisma.mealLog.findMany({
        where: { petId: { in: mealPetIds }, date: dateKey },
        select: {
          id: true,
          items: { select: { foodCode: true } },
        },
      }),
      prisma.waterLog.aggregate({
        where: { petId: { in: mealPetIds }, date: dateKey },
        _sum: { ml: true },
      }),
    ]);
    mealLogsCount = logs.length;
    waterMl = waterAgg._sum.ml ?? 0;
    for (const l of logs) {
      for (const it of l.items) {
        const role = FOOD_BY_CODE.get(it.foodCode)?.role;
        if (role) roles.add(role);
      }
    }
  }

  const mealBalanced = minor
    ? mealLogsCount >= 2 || (mealLogsCount >= 1 && waterMl >= 750)
    : roles.size >= 2 || (mealLogsCount >= 2 && waterMl >= 750);

  const mealElement: ClashElement =
    waterMl >= 750 ? "water" : mealBalanced ? "earth" : "wood";
  const mealDesc = minor
    ? waterMl >= 750
      ? "수분과 규칙적인 식사 균형"
      : "오늘의 든든한 식습관"
    : roles.size >= 2
      ? "고른 식품군과 수분 균형"
      : "오늘 챙긴 한 끼의 온기";

  const mealCard: ClashCardDto = {
    id: `today:meal:${mealElement}`,
    key: `today_meal_${mealElement}`,
    name: mealBalanced ? "균형 잡힌 밥상 카드" : "따뜻한 한 끼 카드",
    element: mealElement,
    baseStars: mealBalanced ? 3 : 2,
    source: "meal",
    synergyTag: "meal_balance",
    description: mealDesc,
  };

  // 3. Weather card (cached real weather)
  const cachedWeather = await readCachedWeather(cellOf(user.locationLat, user.locationLon));
  const condition = cachedWeather?.bundle.current.condition;
  const weatherElement = weatherConditionToElement(condition);
  const weatherCard: ClashCardDto = {
    id: `today:weather:${weatherElement}`,
    key: `today_weather_${weatherElement}`,
    name: weatherLabelKo(condition),
    element: weatherElement,
    baseStars: condition === "clear" || condition === "rain" ? 3 : 2,
    source: "weather",
    synergyTag: "weather_sync",
    description: `오늘 하늘 ${ELEMENT_NAME_KO[weatherElement]} 기운`,
  };

  const hand = [sajuCard, mealCard, weatherCard];
  const seed = `${userId}:${dateKey}`;
  const offers = buildTodayOffers(seed, hand);

  // 4. Collection bench options
  const collections = await prisma.collectionEntry.findMany({
    where: { userId },
    orderBy: [{ rarity: "desc" }, { discoveredAt: "desc" }],
  });
  const benchOptions = collections.map((c) => {
    const cat = findCollectionCatalogItem(c.kind, c.itemKey);
    return collectionEntryToClashCard({
      kind: c.kind as CollectionKind,
      itemKey: c.itemKey,
      name: cat?.name ?? c.itemKey,
      rarity: (c.rarity === 2 || c.rarity === 3 ? c.rarity : 1) as 1 | 2 | 3,
    });
  });

  // 5. Challenger from 일진 & current solar term
  const season = getSeasonNow(at).season;
  const chal = buildChallengerDeck({
    seed,
    dayPillar: fortune.day.pillar,
    stemElement: fortune.day.stemElement,
    branchElement: fortune.day.branchElement,
    season,
  });

  const existingMatch = await prisma.cardMatch.findUnique({
    where: { userId_date: { userId, date: dateKey } },
  });
  let lastResult: ClashResultDto | null = null;
  if (existingMatch) {
    try {
      lastResult = JSON.parse(existingMatch.resultJson) as ClashResultDto;
    } catch {
      lastResult = null;
    }
  }

  return {
    today: {
      date: dateKey,
      hand,
      offers,
      benchOptions,
      maxDeckSize: CLASH_MAX_DECK_SIZE,
      maxPerElement: CLASH_MAX_PER_ELEMENT,
      alreadyPlayed: Boolean(existingMatch),
      lastResult,
      challengerPreview: {
        name: chal.challengerName,
        pillar: fortune.day.pillar,
        element: fortune.day.stemElement,
      },
    },
    seed,
    sajuElement,
    weatherElement,
    mealBalanced,
    challengerName: chal.challengerName,
    challengerPillar: fortune.day.pillar,
    challengerDeck: chal.deck,
  };
}

export async function getClashToday(userId: number, at: Date = clockNow()): Promise<ClashTodayDto> {
  const ctx = await buildTodayContext(userId, at);
  return ctx.today;
}

export async function playClashToday(
  userId: number,
  input: { draftCardId: unknown; benchKeys?: unknown },
  at: Date = clockNow()
): Promise<{
  alreadyPlayed: boolean;
  match: ClashResultDto;
  result: ClashResultDto;
  reward: RewardDto;
}> {
  if (typeof input.draftCardId !== "string" || input.draftCardId.trim().length === 0) {
    throw new ApiError(400, "invalid_draft_card");
  }
  const draftCardId = input.draftCardId.trim();

  const benchKeys: string[] = [];
  if (input.benchKeys !== undefined && input.benchKeys !== null) {
    if (!Array.isArray(input.benchKeys) || input.benchKeys.length > 2) {
      throw new ApiError(400, "invalid_bench_cards");
    }
    const seen = new Set<string>();
    for (const k of input.benchKeys) {
      if (typeof k !== "string" || k.trim().length === 0) {
        throw new ApiError(400, "invalid_bench_cards");
      }
      const clean = k.trim();
      if (seen.has(clean)) throw new ApiError(400, "duplicate_bench_card");
      seen.add(clean);
      benchKeys.push(clean);
    }
  }

  const ctx = await buildTodayContext(userId, at);
  if (ctx.today.alreadyPlayed && ctx.today.lastResult) {
    return {
      alreadyPlayed: true,
      match: ctx.today.lastResult,
      result: ctx.today.lastResult,
      reward: { points: 0, clovers: 0, xp: 0, bondXp: 0 },
    };
  }

  const draftCard = ctx.today.offers.find(
    (o) => o.id === draftCardId || o.key === draftCardId
  );
  if (!draftCard) {
    throw new ApiError(400, "invalid_draft_card");
  }

  const benchCards: ClashCardDto[] = [];
  for (const bk of benchKeys) {
    const found = ctx.today.benchOptions.find((b) => b.id === bk || b.key === bk);
    if (!found) {
      throw new ApiError(400, "bench_card_not_owned");
    }
    benchCards.push(found);
  }

  const validation = validateDeckSelection(ctx.today.hand, draftCard, benchCards);
  if (!validation.ok) {
    throw new ApiError(400, validation.error);
  }

  const dateKey = ctx.today.date;
  const weekStart = kstWeekStart(dateKey);

  const txOutcome = await runSqliteTx(
    async (tx) => {
      const again = await tx.cardMatch.findUnique({
        where: { userId_date: { userId, date: dateKey } },
      });
      if (again) {
        const parsed = JSON.parse(again.resultJson) as ClashResultDto;
        return {
          alreadyPlayed: true,
          result: parsed,
          reward: { points: 0, clovers: 0, xp: 0, bondXp: 0 } satisfies RewardDto,
          progressed: null,
          unlocked: null,
        };
      }

      const sim = simulateClashMatch({
        seed: ctx.seed,
        ownerDeck: validation.deck,
        challengerDeck: ctx.challengerDeck,
        challengerName: ctx.challengerName,
        challengerPillar: ctx.challengerPillar,
        context: {
          weatherElement: ctx.weatherElement,
          sajuElement: ctx.sajuElement,
          mealBalanced: ctx.mealBalanced,
        },
      });

      const isAheadOrTied = sim.ownerTotal >= sim.challengerTotal;
      let reward: RewardDto = {
        points: isAheadOrTied ? 25 : 15,
        clovers: isAheadOrTied ? 2 : 1,
        xp: 15,
        bondXp: 10,
      };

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

      let progressed: Awaited<ReturnType<typeof grantPetProgress>> | null = null;
      const clashKey = `clash:${userId}:${dateKey}`;

      if (targetPetId) {
        progressed = await grantPetProgress(tx, {
          petId: targetPetId,
          source: "activity",
          xp: reward.xp ?? 15,
          bondXp: reward.bondXp ?? 10,
          points: reward.points,
          clovers: reward.clovers,
          label: "오늘의 한판",
          idempotencyKey: clashKey,
          at,
        });
      } else {
        await tx.user.update({
          where: { id: userId },
          data: {
            points: { increment: reward.points },
            clovers: { increment: reward.clovers },
          },
        });
        await tx.pointLog.create({
          data: {
            userId,
            currency: "points",
            source: "activity",
            delta: reward.points,
            reason: "오늘의 한판",
            idempotencyKey: clashKey,
            createdAt: at,
          },
        });
        await tx.pointLog.create({
          data: {
            userId,
            currency: "clovers",
            source: "activity",
            delta: reward.clovers,
            reason: "오늘의 한판",
            idempotencyKey: `${clashKey}:clover`,
            createdAt: at,
          },
        });
      }

      // Rare weekly memory card (at most 1/week into CollectionEntry kind saju_card)
      let unlockedCard: CollectionEntryDto | null = null;
      let unlockedInfo: Awaited<ReturnType<typeof unlockCollectionEntryTx>> | null = null;
      const weeklyMemKey = `clash_memory:${userId}:${weekStart}`;
      const memAlready = await tx.pointLog.findUnique({
        where: { idempotencyKey: weeklyMemKey },
        select: { id: true },
      });

      if (!memAlready && isAheadOrTied) {
        const ownedMemory = await tx.collectionEntry.findMany({
          where: { userId, kind: "saju_card", itemKey: { in: [...CLASH_MEMORY_CARD_KEYS] } },
          select: { itemKey: true },
        });
        const ownedSet = new Set(ownedMemory.map((m) => m.itemKey));
        const unowned = CLASH_MEMORY_CARD_KEYS.filter((k) => !ownedSet.has(k));
        const pickKey =
          unowned.length > 0
            ? unowned[Math.abs(userId + Number(dateKey.replace(/-/g, ""))) % unowned.length]
            : CLASH_MEMORY_CARD_KEYS[0];

        unlockedInfo = await unlockCollectionEntryTx(tx, {
          userId,
          petId: targetPetId,
          kind: "saju_card",
          itemKey: pickKey,
          note: "오늘의 한판에서 모은 특별한 기억 카드야",
          at,
        });
        unlockedCard = unlockedInfo.entry;
        if (unlockedInfo.bonusClovers > 0) {
          reward = {
            ...reward,
            clovers: reward.clovers + unlockedInfo.bonusClovers,
          };
        }

        await tx.pointLog.create({
          data: {
            userId,
            petId: targetPetId,
            currency: "clovers",
            source: "collectible",
            delta: 0,
            reason: `주간 기억 카드: ${unlockedCard.name}`,
            idempotencyKey: weeklyMemKey,
            createdAt: at,
          },
        });
      }

      const fullResult: ClashResultDto = {
        date: dateKey,
        seed: sim.seed,
        challengerName: sim.challengerName,
        challengerPillar: sim.challengerPillar,
        deck: validation.deck,
        challengerDeck: ctx.challengerDeck,
        rounds: sim.rounds,
        ownerTotal: sim.ownerTotal,
        challengerTotal: sim.challengerTotal,
        outcome: sim.outcome,
        reward,
        unlockedCard,
      };

      await tx.cardMatch.create({
        data: {
          userId,
          date: dateKey,
          seed: sim.seed,
          challengerPillar: sim.challengerPillar,
          ownerTotal: sim.ownerTotal,
          challengerTotal: sim.challengerTotal,
          outcome: sim.outcome,
          resultJson: JSON.stringify(fullResult),
          createdAt: at,
        },
      });

      return {
        alreadyPlayed: false,
        result: fullResult,
        reward,
        progressed,
        unlocked: unlockedInfo,
      };
    },
    { retryOnUnique: true }
  );

  if (txOutcome.progressed) {
    emitPetProgressed(txOutcome.progressed, "activity", at);
  }
  if (txOutcome.unlocked) {
    emitCollectionUnlocked(
      txOutcome.unlocked.nickname,
      txOutcome.unlocked.entry,
      txOutcome.unlocked.isNew,
      at
    );
  }

  return {
    alreadyPlayed: txOutcome.alreadyPlayed,
    match: txOutcome.result,
    result: txOutcome.result,
    reward: txOutcome.reward,
  };
}
