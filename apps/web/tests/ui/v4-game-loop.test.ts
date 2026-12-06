import { describe, expect, it, vi } from "vitest";
import {
  applyRitualLampDone,
  claimGiftInMock,
  claimWeeklyInMock,
  collectionStats,
  createMockCollection,
  createMockGifts,
  createMockRitualToday,
  isHudWithinBudget,
  nextUnclaimedGift,
  ritualSummary,
} from "@/components/game/gameModel";
import {
  claimGift,
  claimWeeklyRitual,
  fetchCollections,
  fetchGifts,
  fetchRitualToday,
  fetchSeasonNow,
} from "@/components/game/gameApi";

describe("v4 game model (rituals, gifts, collection)", () => {
  it("tracks 3 daily ritual lamps without shaming and supports weekly claim", () => {
    let ritual = createMockRitualToday();
    expect(ritual.lamps.map((l) => l.id)).toEqual(["energy", "meal", "talk"]);
    expect(ritualSummary(ritual).doneCount).toBe(1);

    ritual = applyRitualLampDone(ritual, "meal", 8);
    expect(ritualSummary(ritual).doneCount).toBe(2);
    expect(ritual.lamps.find((l) => l.id === "meal")?.petId).toBe(8);

    // Marking the final lamp lights all 3 and increases warmth
    ritual = applyRitualLampDone(ritual, "talk", 7);
    expect(ritualSummary(ritual).doneCount).toBe(3);

    const beforeWarmth = ritual.warmth;
    const claimed = claimWeeklyInMock(ritual);
    expect(claimed.weeklyClaimable).toBe(false);
    expect(claimed.warmth).toBeGreaterThan(beforeWarmth);
  });

  it("summarizes collection entries and picks unclaimed gifts", () => {
    const col = createMockCollection();
    const stats = collectionStats(col);
    expect(stats.collectedCount).toBe(col.entries.length);
    expect(stats.totalCount).toBe(col.catalog.length);
    expect(stats.collectedCount).toBeGreaterThan(0);

    const gifts = createMockGifts();
    const next = nextUnclaimedGift(gifts);
    expect(next).not.toBeNull();
    expect(next?.claimed).toBe(false);

    const updated = claimGiftInMock(gifts, next!.id);
    expect(updated.find((g) => g.id === next!.id)?.claimed).toBe(true);
  });

  it("enforces compact mobile village HUD height budget (<= 25%)", () => {
    expect(isHudWithinBudget(180, 844)).toBe(true);
    expect(isHudWithinBudget(211, 844)).toBe(true);
    expect(isHudWithinBudget(260, 844)).toBe(false);
  });
});

describe("v4 gameApi graceful V4-WIRE fallback", () => {
  it("falls back to realistic mock DTOs when BE endpoints return 404", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 404 })) as typeof fetch;
    try {
      const ritual = await fetchRitualToday();
      const season = await fetchSeasonNow();
      const collections = await fetchCollections();
      const gifts = await fetchGifts();

      expect(ritual.lamps).toHaveLength(3);
      expect(season.season).toMatch(/spring|summer|autumn|winter/);
      expect(collections.catalog.length).toBeGreaterThan(0);
      expect(gifts.length).toBeGreaterThan(0);

      const claimedGift = await claimGift(gifts[0].id);
      expect(claimedGift?.claimed).toBe(true);

      const claimedWeekly = await claimWeeklyRitual();
      expect(claimedWeekly.ok).toBe(true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
