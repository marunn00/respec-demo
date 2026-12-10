import type {
  CollectionDto,
  CollectionKind,
  PetGiftDto,
  RitualLampId,
  RitualTodayDto,
  Season,
  SeasonDto,
} from "@/lib/contracts";

export const COLLECTION_KIND_LABELS: Record<CollectionKind, string> = {
  creature: "생물",
  constellation: "별자리",
  seasonal: "절기",
  food: "음식",
  keepsake: "기념품",
  saju_card: "사주 카드",
};

export const SEASON_LABELS: Record<Season, string> = {
  spring: "봄",
  summer: "여름",
  autumn: "가을",
  winter: "겨울",
};

function kstDateStr(now: Date): string {
  return new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

export function createMockRitualToday(now: Date = new Date()): RitualTodayDto {
  const date = kstDateStr(now);
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getTime() - (6 - i) * 86_400_000);
    return {
      date: kstDateStr(d),
      lit: i === 6 ? 1 : i >= 2 ? 2 : 1,
      shielded: i === 1,
    };
  });
  return {
    date,
    lamps: [
      { id: "energy", label: "기운", done: true, petId: null, hint: "오늘의 기운 확인하기" },
      { id: "meal", label: "끼니", done: false, petId: null, hint: "오늘 먹은 것 남기기" },
      { id: "talk", label: "한마디", done: false, petId: null, hint: "펫과 한 번 대화하기" },
    ],
    warmth: 4,
    shields: 1,
    week,
    weeklyClaimable: true,
    welcomeBack: false,
  };
}

export function createMockSeasonNow(now: Date = new Date()): SeasonDto {
  const date = kstDateStr(now);
  const m = Number(date.slice(5, 7));
  const season: Season =
    m >= 3 && m <= 5 ? "spring" : m >= 6 && m <= 8 ? "summer" : m >= 9 && m <= 11 ? "autumn" : "winter";
  const term =
    season === "winter"
      ? { key: "daeseol", name: "대설", startsAt: `${date.slice(0, 4)}-12-07` }
      : season === "autumn"
        ? { key: "sanggang", name: "상강", startsAt: `${date.slice(0, 4)}-10-23` }
        : season === "summer"
          ? { key: "haji", name: "하지", startsAt: `${date.slice(0, 4)}-06-21` }
          : { key: "chunbun", name: "춘분", startsAt: `${date.slice(0, 4)}-03-20` };
  return {
    date,
    season,
    solarTerm: term,
    nextSolarTerm: { key: "dongji", name: "동지", startsAt: `${date.slice(0, 4)}-12-21`, daysLeft: 14 },
    holiday: null,
    festivalId: season === "winter" ? "first_snow" : null,
  };
}

export function createMockCollection(): CollectionDto {
  return {
    entries: [
      {
        kind: "seasonal",
        itemKey: "winter_pinecone",
        name: "눈 쌓인 솔방울",
        rarity: 1,
        count: 1,
        discoveredAt: "2026-12-05T03:00:00.000Z",
        note: "아침 산책길에서 콩이가 주웠어",
        petId: null,
      },
      {
        kind: "saju_card",
        itemKey: "star_compass",
        name: "별빛 나침반",
        rarity: 2,
        count: 1,
        discoveredAt: "2026-12-05T06:00:00.000Z",
        note: "오늘 기운을 살피다가 찾아냈어",
        petId: null,
      },
    ],
    catalog: [
      {
        kind: "seasonal",
        itemKey: "winter_pinecone",
        name: "눈 쌓인 솔방울",
        rarity: 1,
        hint: "겨울 산책을 다녀오면 찾을 수 있어요",
        seasonal: "winter",
      },
      {
        kind: "saju_card",
        itemKey: "star_compass",
        name: "별빛 나침반",
        rarity: 2,
        hint: "오늘의 기운을 3번 살펴보세요",
        seasonal: null,
      },
      {
        kind: "constellation",
        itemKey: "orion_dew",
        name: "오리온 이슬",
        rarity: 3,
        hint: "겨울 밤 관측대 근처에서 빛나요",
        seasonal: "winter",
      },
      {
        kind: "food",
        itemKey: "warm_citron_tea",
        name: "따뜻한 유자차",
        rarity: 1,
        hint: "오늘 끼니를 펫에게 들려주세요",
        seasonal: "winter",
      },
    ],
  };
}

export function createMockGifts(): PetGiftDto[] {
  return [
    {
      id: 101,
      petId: 7,
      itemKey: "winter_bell",
      name: "작은 풍경 방울",
      note: "처마 밑에서 흔들리는 걸 보고 챙겨 왔어",
      foundAt: new Date().toISOString(),
      claimed: false,
    },
  ];
}

export function ritualSummary(ritual: RitualTodayDto): {
  doneCount: number;
  totalCount: number;
  canClaimWeekly: boolean;
  nextLamp: RitualTodayDto["lamps"][number] | null;
} {
  const doneCount = ritual.lamps.filter((l) => l.done).length;
  const nextLamp = ritual.lamps.find((l) => !l.done) ?? null;
  return {
    doneCount,
    totalCount: ritual.lamps.length,
    canClaimWeekly: ritual.weeklyClaimable,
    nextLamp,
  };
}

export function applyRitualLampDone(ritual: RitualTodayDto, lampId: RitualLampId, petId: number | null): RitualTodayDto {
  let changed = false;
  const lamps = ritual.lamps.map((lamp) => {
    if (lamp.id !== lampId) return lamp;
    if (!lamp.done || (petId !== null && lamp.petId === null)) {
      changed = true;
      return { ...lamp, done: true, petId: petId ?? lamp.petId };
    }
    return lamp;
  });
  if (!changed) return ritual;
  return { ...ritual, lamps };
}

export function claimWeeklyInMock(ritual: RitualTodayDto): RitualTodayDto {
  if (!ritual.weeklyClaimable) return ritual;
  return {
    ...ritual,
    weeklyClaimable: false,
    warmth: ritual.warmth + 1,
    shields: Math.min(2, ritual.shields + 1),
  };
}

export function claimGiftInMock(gifts: readonly PetGiftDto[], giftId: number): PetGiftDto[] {
  return gifts.map((g) => (g.id === giftId ? { ...g, claimed: true } : g));
}

export function nextUnclaimedGift(gifts: readonly PetGiftDto[]): PetGiftDto | null {
  return gifts.find((g) => !g.claimed) ?? null;
}

export function mergeCollectionCatalog(dto: CollectionDto): CollectionDto["catalog"] {
  const merged = [...dto.catalog];
  const seen = new Set(dto.catalog.map((c) => c.itemKey));
  for (const entry of dto.entries) {
    if (seen.has(entry.itemKey)) continue;
    seen.add(entry.itemKey);
    merged.push({
      kind: entry.kind,
      itemKey: entry.itemKey,
      name: entry.name,
      rarity: entry.rarity,
      hint: "",
      seasonal: null,
    });
  }
  return merged;
}

export function collectionStats(dto: CollectionDto): {
  collectedCount: number;
  totalCount: number;
  byKind: Record<CollectionKind, { collected: number; total: number }>;
} {
  const merged = mergeCollectionCatalog(dto);
  const owned = new Set(dto.entries.map((e) => e.itemKey));
  const kinds: CollectionKind[] = ["creature", "constellation", "seasonal", "food", "keepsake", "saju_card"];
  const byKind = Object.fromEntries(kinds.map((k) => [k, { collected: 0, total: 0 }])) as Record<
    CollectionKind,
    { collected: number; total: number }
  >;
  for (const item of merged) {
    if (!byKind[item.kind]) continue;
    byKind[item.kind].total += 1;
    if (owned.has(item.itemKey)) {
      byKind[item.kind].collected += 1;
    }
  }
  return {
    collectedCount: owned.size,
    totalCount: merged.length,
    byKind,
  };
}

export function isHudWithinBudget(hudHeightPx: number, viewportHeightPx: number): boolean {
  if (viewportHeightPx <= 0) return false;
  return hudHeightPx / viewportHeightPx <= 0.25;
}

/** True only once the signed-in nickname and initial devClock state are both resolved. */
export function shouldFetchInitialGame(nickname: string | null, devClockLoaded: boolean): boolean {
  return Boolean(nickname && devClockLoaded);
}

/**
 * Lamps the user can actually light with the pets they have (2026-12-10 feedback: a meal-only user
 * should not be told to check 사주·날씨). 기운 needs a saju or weather pet, 끼니 needs a meal pet.
 */
export function lampsForPets<T extends { id: string }>(lamps: T[], categories: string[]): T[] {
  const has = (c: string[]) => categories.some((x) => c.includes(x));
  return lamps.filter((l) => {
    if (l.id === "energy") return has(["saju", "compat", "love", "weather"]);
    if (l.id === "meal") return has(["meal", "diet"]);
    return true;
  });
}
