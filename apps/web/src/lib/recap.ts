import { prisma } from "./db";
import { obj, subj } from "./life/activity/diary";
import { kstDateKey, kstInstant, now as clockNow, shiftKstDate } from "./life/clock";
import { ageFromBirthYear, isMealMinor } from "./meal/targets";
import { countLitLamps, kstWeekStart } from "./rituals";
import { ApiError } from "./users";

export interface WeeklyWarmthDayDto {
  date: string;
  lit: number;
  shielded: boolean;
  warmth: number;
}

export interface WeeklyMealsRecapDto {
  mealCount: number;
  waterCount: number;
  /** Adult users only (>= 19); null for under-19 users. */
  totalWaterMl: number | null;
  /** Adult users only (>= 19); null for under-19 users. */
  avgDailyKcal: number | null;
}

export interface WeeklyDiaryMomentDto {
  id: number;
  petId: number;
  petName: string;
  kind: string;
  text: string;
  at: string;
}

export interface WeeklyPetSummaryDto {
  petId: number;
  name: string;
  category: string;
  species: string;
  level: number;
  bondLevel: number;
  line: string;
}

export interface WeeklyRecapDto {
  weekStart: string;
  weekEnd: string;
  nickname: string;
  isMinor: boolean;
  lamps: {
    energyDays: number;
    mealDays: number;
    talkDays: number;
    activeDays: number;
    shieldedDays: number;
  };
  warmth: {
    current: number;
    shieldedDays: number;
    activeDays: number;
    trend: WeeklyWarmthDayDto[];
  };
  meals: WeeklyMealsRecapDto;
  sajuReadings: number;
  weatherCheckins: number;
  giftsFound: number;
  giftsClaimed: number;
  collectiblesFound: number;
  collectionsUnlocked: number;
  clash: {
    plays: number;
    aheadCount: number;
    tiedCount: number;
    behindCount: number;
  };
  commitments: {
    kept: number;
    missed: number;
    active: number;
    skipped: number;
    total: number;
  };
  diaryMoments: WeeklyDiaryMomentDto[];
  petSummaries: WeeklyPetSummaryDto[];
  suggestion: string;
  suggestionKey:
    | "energy"
    | "meal"
    | "talk"
    | "commitment"
    | "clash"
    | "collectible"
    | "keep_going";
}

function parseWeekStart(rawWeek: string | undefined, at: Date): string {
  if (!rawWeek || rawWeek.trim().length === 0) {
    return kstWeekStart(kstDateKey(at));
  }
  const trimmed = rawWeek.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new ApiError(400, "invalid_week");
  }
  const noon = new Date(`${trimmed}T12:00:00+09:00`);
  if (Number.isNaN(noon.getTime()) || kstDateKey(noon) !== trimmed) {
    throw new ApiError(400, "invalid_week");
  }
  return kstWeekStart(trimmed);
}

const DIARY_KIND_PRIORITY: Record<string, number> = {
  user_event: 5,
  stargaze: 4,
  visit_friend: 4,
  chat_friend: 4,
  fish: 3,
  garden: 3,
  decorate: 3,
  cook: 2,
  eat: 2,
  stroll: 2,
  water_plants: 2,
  read: 1,
  daydream: 1,
  tidy_home: 1,
  sleep: 0,
};

function pickTopDiaryMoments(
  entries: Array<{ id: number; petId: number; kind: string; text: string; at: Date }>,
  petNameById: Map<number, string>
): WeeklyDiaryMomentDto[] {
  if (entries.length === 0) return [];
  const ranked = [...entries].sort((a, b) => {
    const pa = DIARY_KIND_PRIORITY[a.kind] ?? 1;
    const pb = DIARY_KIND_PRIORITY[b.kind] ?? 1;
    if (pb !== pa) return pb - pa;
    const timeDiff = b.at.getTime() - a.at.getTime();
    if (timeDiff !== 0) return timeDiff;
    return b.id - a.id;
  });

  // Prefer one highlight per pet first, then fill up to 3.
  const picked: typeof entries = [];
  const usedIds = new Set<number>();
  const usedPets = new Set<number>();
  for (const e of ranked) {
    if (picked.length >= 3) break;
    if (!usedPets.has(e.petId)) {
      usedPets.add(e.petId);
      usedIds.add(e.id);
      picked.push(e);
    }
  }
  for (const e of ranked) {
    if (picked.length >= 3) break;
    if (!usedIds.has(e.id)) {
      usedIds.add(e.id);
      picked.push(e);
    }
  }

  return picked.map((e) => ({
    id: e.id,
    petId: e.petId,
    petName: petNameById.get(e.petId) ?? "친구",
    kind: e.kind,
    text: e.text,
    at: e.at.toISOString(),
  }));
}

function withGwa(word: string): string {
  const ch = word.trim().slice(-1);
  const code = ch.charCodeAt(0);
  const hasBatchim = code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0;
  return `${word}${hasBatchim ? "과" : "와"}`;
}

function buildPetSummaryLine(
  pet: { id: number; name: string; category: string },
  counts: {
    pages: number;
    meals: number;
    water: number;
    readings: number;
    weather: number;
    diary: number;
    gifts: number;
    chats: number;
  }
): string {
  const petSubj = subj(pet.name);
  const petWith = withGwa(pet.name);

  if (pet.category === "book") {
    return counts.pages ? `${petWith} 이번 주에 ${counts.pages}쪽을 읽었어요.` : `${petWith} 같이 읽을 책을 골라 볼까요?`;
  }
  if (pet.category === "saju" || pet.category === "compat" || pet.category === "love") {
    if (counts.readings > 0) {
      return `이번 주에 ${petWith} 오늘의 기운을 ${counts.readings}번 봤어요.`;
    }
    if (counts.chats > 0) {
      return `이번 주에 ${petWith} ${counts.chats}번 이야기했어요.`;
    }
    return `이번 주엔 ${petWith} 함께한 기록이 없어요. 아침에 오늘 기운을 한번 열어 보세요.`;
  }

  if (pet.category === "meal" || pet.category === "diet") {
    // Strictly no body weights, calories, or portion numbers in summary templates.
    if (counts.meals > 0 && counts.water > 0) {
      return `이번 주에 ${petWith} 식사 ${counts.meals}번, 물 ${counts.water}번을 기록했어요.`;
    }
    if (counts.meals > 0) {
      return `이번 주에 ${petWith} 식사를 ${counts.meals}번 기록했어요.`;
    }
    if (counts.diary > 0) {
      return `${petSubj} 이번 주에 부엌과 텃밭에서 ${counts.diary}번 일했어요.`;
    }
    return `이번 주엔 식사 기록이 없어요. 한 끼만 남겨도 ${petSubj} 알아봐요.`;
  }

  if (pet.category === "weather") {
    if (counts.weather > 0) {
      return `이번 주에 ${petWith} 날씨를 ${counts.weather}번 확인했어요.`;
    }
    if (counts.gifts > 0) {
      return `${petSubj} 이번 주에 섬을 돌다가 선물 ${counts.gifts}개를 가져왔어요.`;
    }
    return `이번 주엔 날씨 확인 기록이 없어요. 외출 전에 ${obj(pet.name)} 불러 보세요.`;
  }

  if (counts.diary > 0) {
    return `${petSubj} 이번 주에 섬에서 ${counts.diary}번 활동했어요.`;
  }
  return `이번 주엔 ${petWith} 함께한 기록이 없어요.`;
}

function buildNextWeekSuggestion(params: {
  energyDays: number;
  mealDays: number;
  talkDays: number;
  keptCommitments: number;
  missedCommitments: number;
  clashPlays: number;
  collectiblesFound: number;
  /** categories of the user's pets: suggestions only point at things those pets do (2026-12-10) */
  categories?: string[];
}): { suggestion: string; suggestionKey: WeeklyRecapDto["suggestionKey"] } {
  const cats = params.categories ?? ["saju", "meal", "weather"];
  const hasSaju = cats.some((c) => ["saju", "compat", "love"].includes(c));
  const hasWeather = cats.includes("weather");
  const hasMeal = cats.some((c) => c === "meal" || c === "diet");
  const lamps: Array<{ key: "energy" | "meal" | "talk"; days: number }> = [
    ...(hasSaju || hasWeather ? [{ key: "energy" as const, days: params.energyDays }] : []),
    ...(hasMeal ? [{ key: "meal" as const, days: params.mealDays }] : []),
    { key: "talk", days: params.talkDays },
  ];
  const minLamp = lamps.reduce((best, cur) => (cur.days < best.days ? cur : best), lamps[0]);

  if (minLamp.days < 5) {
    if (minLamp.key === "talk") {
      return {
        suggestionKey: "talk",
        suggestion: "대화 등불이 가장 적게 켜졌어요. 다음 주엔 펫에게 먼저 한마디 걸어 보세요.",
      };
    }
    if (minLamp.key === "meal") {
      return {
        suggestionKey: "meal",
        suggestion: "끼니 등불이 가장 적게 켜졌어요. 다음 주엔 식사나 물 한 잔을 기록해 보세요.",
      };
    }
    return {
      suggestionKey: "energy",
      suggestion: `기운 등불이 가장 적게 켜졌어요. 다음 주엔 아침에 ${hasSaju && hasWeather ? "오늘 기운이나 날씨를" : hasSaju ? "오늘 기운을" : "오늘 날씨를"} 확인해 보세요.`,
    };
  }

  if (params.missedCommitments > params.keptCommitments) {
    return {
      suggestionKey: "commitment",
      suggestion: "놓친 약속이 지킨 약속보다 많았어요. 다음 주엔 약속을 하나만 잡아 보세요.",
    };
  }

  if (params.clashPlays === 0) {
    return {
      suggestionKey: "clash",
      suggestion: "이번 주엔 오늘의 한판을 안 했어요. 마을 메뉴나 광장 게시판에서 한 판 해 보세요.",
    };
  }

  if (params.collectiblesFound === 0) {
    return {
      suggestionKey: "collectible",
      suggestion: "이번 주엔 섬 수집품을 줍지 않았어요. 반짝이는 곳을 눌러 보세요.",
    };
  }

  return {
    suggestionKey: "keep_going",
    suggestion: `${lamps.length === 3 ? "세" : lamps.length === 2 ? "두" : "한"} 등불이 모두 주 5일 이상 켜졌어요. 다음 주도 이대로면 돼요.`,
  };
}

function buildWarmthTrend(
  days: Array<{ date: string; lit: number; shielded: boolean }>,
  currentWarmth: number,
  warmthLastDate: string
): WeeklyWarmthDayDto[] {
  const anchorIdx = days.findIndex((d) => d.date === warmthLastDate);
  if (anchorIdx >= 0) {
    const out: WeeklyWarmthDayDto[] = days.map((d) => ({ ...d, warmth: 0 }));
    out[anchorIdx].warmth = currentWarmth;
    // Walk backward from anchor day
    for (let i = anchorIdx - 1; i >= 0; i--) {
      const next = out[i + 1];
      if (next.warmth <= 0) {
        out[i].warmth = 0;
      } else if (next.lit > 0) {
        out[i].warmth = Math.max(0, next.warmth - 1);
      } else if (next.shielded) {
        out[i].warmth = next.warmth;
      } else {
        out[i].warmth = 0;
      }
    }
    // Walk forward from anchor day
    for (let i = anchorIdx + 1; i < out.length; i++) {
      const prev = out[i - 1];
      const cur = out[i];
      if (cur.lit > 0) cur.warmth = prev.warmth + 1;
      else if (cur.shielded) cur.warmth = prev.warmth;
      else cur.warmth = 0;
    }
    return out;
  }

  let running = 0;
  return days.map((d) => {
    if (d.lit > 0) running += 1;
    else if (!d.shielded) running = 0;
    return { ...d, warmth: running };
  });
}

export async function getWeeklyRecap(
  userId: number,
  rawWeek?: string,
  at: Date = clockNow()
): Promise<WeeklyRecapDto> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      nickname: true,
      birthYear: true,
      warmth: true,
      warmthLastDate: true,
      pets: {
        orderBy: { id: "asc" },
        select: {
          id: true,
          name: true,
          category: true,
          species: true,
          level: true,
          bondLevel: true,
        },
      },
    },
  });
  if (!user) throw new ApiError(404, "user_not_found");

  const weekStart = parseWeekStart(rawWeek, at);
  const weekEnd = shiftKstDate(weekStart, 6);
  const startAt = kstInstant(weekStart, "00:00");
  const endExclusive = kstInstant(shiftKstDate(weekStart, 7), "00:00");

  const age = ageFromBirthYear(user.birthYear, at);
  const isMinor = isMealMinor(age);
  const petIds = user.pets.map((p) => p.id);
  const petNameById = new Map(user.pets.map((p) => [p.id, p.name]));

  const [
    bookLogs,
    ritualRows,
    mealRows,
    waterRows,
    readings,
    weatherLogs,
    giftsFoundRows,
    giftsClaimedCount,
    collectiblesFoundCount,
    collectionsUnlockedCount,
    clashMatches,
    commitmentRows,
    diaryEntries,
    chatMessages,
  ] = await Promise.all([
    user.pets.some(p => p.category === "book")
      ? prisma.readingLog.findMany({
          where: { petId: { in: petIds }, date: { gte: weekStart, lte: weekEnd } },
          select: { petId: true, fromPage: true, toPage: true },
        })
      : [],
    prisma.dailyRitualProgress.findMany({
      where: { userId, date: { gte: weekStart, lte: weekEnd } },
    }),
    petIds.length
      ? prisma.mealLog.findMany({
          where: { petId: { in: petIds }, date: { gte: weekStart, lte: weekEnd } },
          select: isMinor
            ? { id: true, petId: true, date: true }
            : {
                id: true,
                petId: true,
                date: true,
                items: { select: { kcal: true } },
              },
        })
      : Promise.resolve([]),
    petIds.length
      ? prisma.waterLog.findMany({
          where: { petId: { in: petIds }, date: { gte: weekStart, lte: weekEnd } },
          select: isMinor ? { id: true, petId: true } : { id: true, petId: true, ml: true },
        })
      : Promise.resolve([]),
    petIds.length
      ? prisma.lifeReading.findMany({
          where: { petId: { in: petIds }, createdAt: { gte: startAt, lt: endExclusive } },
          select: { id: true, petId: true },
        })
      : Promise.resolve([]),
    prisma.pointLog.findMany({
      where: {
        userId,
        source: "weather",
        currency: "points",
        createdAt: { gte: startAt, lt: endExclusive },
      },
      select: { id: true, petId: true },
    }),
    prisma.petGift.findMany({
      where: { userId, foundDate: { gte: weekStart, lte: weekEnd } },
      select: { id: true, petId: true },
    }),
    prisma.petGift.count({
      where: { userId, claimed: true, claimedAt: { gte: startAt, lt: endExclusive } },
    }),
    prisma.worldCollectible.count({
      where: { userId, date: { gte: weekStart, lte: weekEnd }, collected: true },
    }),
    prisma.collectionEntry.count({
      where: { userId, discoveredAt: { gte: startAt, lt: endExclusive } },
    }),
    prisma.cardMatch.findMany({
      where: { userId, date: { gte: weekStart, lte: weekEnd } },
      select: { outcome: true },
    }),
    prisma.petCommitment.findMany({
      where: {
        userId,
        windowStart: { lt: endExclusive },
        windowEnd: { gt: startAt },
      },
      select: { id: true, petId: true, status: true },
    }),
    petIds.length
      ? prisma.petDiaryEntry.findMany({
          where: { petId: { in: petIds }, at: { gte: startAt, lt: endExclusive } },
          orderBy: [{ at: "desc" }, { id: "desc" }],
          take: 50,
          select: { id: true, petId: true, kind: true, text: true, at: true },
        })
      : Promise.resolve([]),
    petIds.length
      ? prisma.chatMessage.findMany({
          where: {
            petId: { in: petIds },
            role: "user",
            createdAt: { gte: startAt, lt: endExclusive },
          },
          select: { petId: true },
        })
      : Promise.resolve([]),
  ]);

  // Ritual lamps & warmth trend
  const byDate = new Map(ritualRows.map((r) => [r.date, r]));
  let energyDays = 0;
  let mealDays = 0;
  let talkDays = 0;
  let activeDays = 0;
  let shieldedDays = 0;

  const rawDays: Array<{ date: string; lit: number; shielded: boolean }> = [];
  for (let i = 0; i < 7; i++) {
    const d = shiftKstDate(weekStart, i);
    const row = byDate.get(d);
    const lit = countLitLamps(row);
    const shielded = Boolean(row?.shielded);
    if (row?.energyDone) energyDays += 1;
    if (row?.mealDone) mealDays += 1;
    if (row?.talkDone) talkDays += 1;
    if (lit > 0) activeDays += 1;
    if (shielded) shieldedDays += 1;
    rawDays.push({ date: d, lit, shielded });
  }
  const warmthTrend = buildWarmthTrend(rawDays, user.warmth, user.warmthLastDate);

  // Meals & water (never calculate or expose kcal/amounts for under-19)
  let totalWaterMl: number | null = null;
  let avgDailyKcal: number | null = null;
  if (!isMinor) {
    let waterSum = 0;
    for (const w of waterRows as Array<{ ml?: number }>) {
      waterSum += w.ml ?? 0;
    }
    totalWaterMl = waterSum;

    const loggedDates = new Set<string>();
    let totalKcal = 0;
    for (const m of mealRows as Array<{ date: string; items?: Array<{ kcal: number }> }>) {
      loggedDates.add(m.date);
      for (const item of m.items ?? []) totalKcal += item.kcal;
    }
    avgDailyKcal = loggedDates.size > 0 ? Math.round(totalKcal / loggedDates.size) : 0;
  }

  // Commitments kept vs missed
  let kept = 0;
  let missed = 0;
  let active = 0;
  let skipped = 0;
  for (const c of commitmentRows) {
    if (c.status === "succeeded") kept += 1;
    else if (c.status === "expired" || c.status === "failed") missed += 1;
    else if (c.status === "skipped" || c.status === "cancelled") skipped += 1;
    else active += 1;
  }

  // Clash counts
  let aheadCount = 0;
  let tiedCount = 0;
  let behindCount = 0;
  for (const cm of clashMatches) {
    if (cm.outcome === "ahead") aheadCount += 1;
    else if (cm.outcome === "tied") tiedCount += 1;
    else behindCount += 1;
  }

  // Per-pet counts for template summaries
  const countByPet = (rows: Array<{ petId: number | null }>, petId: number) =>
    rows.reduce((n, r) => (r.petId === petId ? n + 1 : n), 0);

  const petSummaries: WeeklyPetSummaryDto[] = user.pets.map((pet) => {
    const line = buildPetSummaryLine(pet, {
      pages: bookLogs.reduce((sum, l) => l.petId === pet.id ? sum + l.toPage - l.fromPage + 1 : sum, 0),
      meals: countByPet(mealRows, pet.id),
      water: countByPet(waterRows, pet.id),
      readings: countByPet(readings, pet.id),
      weather: countByPet(weatherLogs, pet.id),
      diary: countByPet(diaryEntries, pet.id),
      gifts: countByPet(giftsFoundRows, pet.id),
      chats: countByPet(chatMessages, pet.id),
    });
    return {
      petId: pet.id,
      name: pet.name,
      category: pet.category,
      species: pet.species,
      level: pet.level,
      bondLevel: pet.bondLevel,
      line,
    };
  });

  const { suggestion, suggestionKey } = buildNextWeekSuggestion({
    energyDays,
    mealDays,
    talkDays,
    keptCommitments: kept,
    missedCommitments: missed,
    clashPlays: clashMatches.length,
    collectiblesFound: collectiblesFoundCount,
    categories: user.pets.map((p) => p.category),
  });

  return {
    weekStart,
    weekEnd,
    nickname: user.nickname,
    isMinor,
    lamps: {
      energyDays,
      mealDays,
      talkDays,
      activeDays,
      shieldedDays,
    },
    warmth: {
      current: user.warmth,
      shieldedDays,
      activeDays,
      trend: warmthTrend,
    },
    meals: {
      mealCount: mealRows.length,
      waterCount: waterRows.length,
      totalWaterMl,
      avgDailyKcal,
    },
    sajuReadings: readings.length,
    weatherCheckins: weatherLogs.length,
    giftsFound: giftsFoundRows.length,
    giftsClaimed: giftsClaimedCount,
    collectiblesFound: collectiblesFoundCount,
    collectionsUnlocked: collectionsUnlockedCount,
    clash: {
      plays: clashMatches.length,
      aheadCount,
      tiedCount,
      behindCount,
    },
    commitments: {
      kept,
      missed,
      active,
      skipped,
      total: commitmentRows.length,
    },
    diaryMoments: pickTopDiaryMoments(diaryEntries, petNameById),
    petSummaries,
    suggestion,
    suggestionKey,
  };
}
