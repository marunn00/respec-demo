"use client";

import type {
  CollectionDto,
  CollectionEntryDto,
  PetGiftDto,
  RewardDto,
  RitualTodayDto,
  SeasonDto,
  WorldCollectibleDto,
} from "@/lib/contracts";
import {
  claimGiftInMock,
  claimWeeklyInMock,
  createMockCollection,
  createMockGifts,
  createMockRitualToday,
  createMockSeasonNow,
} from "./gameModel";

let mockRitual: RitualTodayDto | null = null;
let mockCollection: CollectionDto | null = null;
let mockGifts: PetGiftDto[] | null = null;

function ensureMockRitual(): RitualTodayDto {
  if (!mockRitual) mockRitual = createMockRitualToday();
  return mockRitual;
}
function ensureMockCollection(): CollectionDto {
  if (!mockCollection) mockCollection = createMockCollection();
  return mockCollection;
}
function ensureMockGifts(): PetGiftDto[] {
  if (!mockGifts) mockGifts = createMockGifts();
  return mockGifts;
}

export async function fetchRitualToday(nickname?: string | null): Promise<RitualTodayDto> {
  if (nickname) {
    try {
      const q = new URLSearchParams({ nickname });
      const res = await fetch(`/api/rituals/today?${q.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as { ritual?: RitualTodayDto } & Partial<RitualTodayDto>;
        if (json.ritual) return json.ritual;
        if (Array.isArray(json.lamps)) return json as RitualTodayDto;
      }
    } catch {
      /* offline or unavailable fallback */
    }
  }
  return ensureMockRitual();
}

export async function claimWeeklyRitual(
  nickname?: string | null
): Promise<{ ok: true; alreadyClaimed?: boolean; reward: RewardDto; ritual: RitualTodayDto }> {
  if (nickname) {
    try {
      const res = await fetch("/api/rituals/weekly-claim", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ nickname }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          alreadyClaimed?: boolean;
          reward: RewardDto;
          ritual: RitualTodayDto;
        };
        if (json.ritual) {
          return { ok: true, alreadyClaimed: json.alreadyClaimed, reward: json.reward, ritual: json.ritual };
        }
      }
    } catch {
      /* fallback below */
    }
  }
  mockRitual = claimWeeklyInMock(ensureMockRitual());
  return { ok: true, reward: { points: 30, clovers: 1 }, ritual: mockRitual };
}

export async function fetchSeasonNow(at?: string): Promise<SeasonDto> {
  try {
    const q = at ? `?${new URLSearchParams({ at }).toString()}` : "";
    const res = await fetch(`/api/season/now${q}`, { cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as { season?: SeasonDto };
      if (json.season) return json.season;
    }
  } catch {
    /* fallback below */
  }
  return createMockSeasonNow(at ? new Date(at) : new Date());
}

export async function fetchCollections(nickname?: string | null): Promise<CollectionDto> {
  if (nickname) {
    try {
      const q = new URLSearchParams({ nickname });
      const res = await fetch(`/api/collections?${q.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as Partial<CollectionDto>;
        if (Array.isArray(json.entries) && Array.isArray(json.catalog)) {
          return { entries: json.entries, catalog: json.catalog };
        }
      }
    } catch {
      /* fallback below */
    }
  }
  return ensureMockCollection();
}

export async function fetchGifts(nickname?: string | null): Promise<PetGiftDto[]> {
  if (nickname) {
    try {
      const q = new URLSearchParams({ nickname });
      const res = await fetch(`/api/gifts?${q.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as { gifts?: PetGiftDto[] };
        if (Array.isArray(json.gifts)) return json.gifts;
      }
    } catch {
      /* fallback below */
    }
  }
  return ensureMockGifts();
}

export async function claimGift(
  giftId: number,
  nickname?: string | null
): Promise<{ claimed: true; entry: CollectionEntryDto | null; reward: RewardDto | null }> {
  if (nickname) {
    try {
      const res = await fetch(`/api/gifts/${giftId}/claim`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ nickname }),
      });
      if (res.ok) {
        const json = (await res.json()) as { entry?: CollectionEntryDto; reward?: RewardDto };
        return { claimed: true, entry: json.entry ?? null, reward: json.reward ?? null };
      }
    } catch {
      /* fallback below */
    }
  }
  const current = ensureMockGifts();
  const gift = current.find((g) => g.id === giftId);
  mockGifts = claimGiftInMock(current, giftId);
  const col = ensureMockCollection();
  if (gift && !col.entries.some((e) => e.itemKey === gift.itemKey)) {
    const newEntry: CollectionEntryDto = {
      kind: "keepsake",
      itemKey: gift.itemKey,
      name: gift.name,
      rarity: 1,
      count: 1,
      discoveredAt: new Date().toISOString(),
      note: gift.note,
      petId: gift.petId,
    };
    mockCollection = {
      entries: [newEntry, ...col.entries],
      catalog: col.catalog.some((c) => c.itemKey === gift.itemKey)
        ? col.catalog
        : [
            ...col.catalog,
            {
              kind: "keepsake",
              itemKey: gift.itemKey,
              name: gift.name,
              rarity: 1,
              hint: "펫이 산책하다가 주워 오는 선물이에요",
              seasonal: null,
            },
          ],
    };
    return { claimed: true, entry: newEntry, reward: { points: 10, clovers: 0 } };
  }
  return { claimed: true, entry: null, reward: null };
}

export async function fetchWorldCollectibles(nickname?: string | null): Promise<WorldCollectibleDto[]> {
  if (!nickname) return [];
  try {
    const q = new URLSearchParams({ nickname });
    const res = await fetch(`/api/village/collectibles?${q.toString()}`, { cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as { collectibles?: WorldCollectibleDto[] };
      if (Array.isArray(json.collectibles)) return json.collectibles;
    }
  } catch {
    /* ignore */
  }
  return [];
}

export async function collectWorldCollectibleApi(
  collectibleId: number,
  nickname?: string | null
): Promise<{ collectibleId: number; entry: CollectionEntryDto | null; reward: RewardDto | null } | null> {
  if (!nickname) return null;
  try {
    const res = await fetch("/api/village/collectibles/collect", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname, collectibleId }),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        collectibleId?: number;
        entry?: CollectionEntryDto;
        reward?: RewardDto;
      };
      return {
        collectibleId: json.collectibleId ?? collectibleId,
        entry: json.entry ?? null,
        reward: json.reward ?? null,
      };
    }
  } catch {
    /* ignore */
  }
  return null;
}
