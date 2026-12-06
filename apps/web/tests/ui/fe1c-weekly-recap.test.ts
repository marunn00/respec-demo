import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  buildWarmthChartPoints,
  describeCommitments,
  fetchWeeklyRecap,
  formatMealsSummary,
  formatWeekRangeKo,
  isSundayEveningKst,
  kstMondayOf,
  resolveSuggestionAction,
  shiftDateKey,
} from "@/components/records/weeklyRecapModel";

describe("fe1c Weekly Recap postcard model & styling", () => {
  it("computes KST Monday, week shifts, Sunday-evening trigger, and readable range", () => {
    expect(kstMondayOf(new Date("2026-12-06T20:00:00+09:00"))).toBe("2026-11-30");
    expect(shiftDateKey("2026-11-30", -7)).toBe("2026-11-23");
    expect(formatWeekRangeKo("2026-11-30", "2026-12-06")).toBe("11월 30일 – 12월 6일");
    expect(formatWeekRangeKo("2026-12-07", "2026-12-13")).toBe("12월 7일 – 13일");

    expect(isSundayEveningKst(new Date("2026-12-06T17:59:00+09:00"))).toBe(false);
    expect(isSundayEveningKst(new Date("2026-12-06T18:00:00+09:00"))).toBe(true);
    expect(isSundayEveningKst(new Date("2026-12-07T20:00:00+09:00"))).toBe(false);
  });

  it("never exposes or fabricates meal/water amounts for under-19 users", () => {
    const minorNull = formatMealsSummary(
      { mealCount: 4, waterCount: 6, totalWaterMl: null, avgDailyKcal: null },
      true
    );
    expect(minorNull.primary).toBe("식사 4끼 · 물 6잔");
    expect(minorNull.secondary).toBeNull();

    // Defensive check: even if non-null numbers ever slipped in, under-19 hides them
    const minorGuarded = formatMealsSummary(
      { mealCount: 3, waterCount: 5, totalWaterMl: 1200, avgDailyKcal: 1800 },
      true
    );
    expect(minorGuarded.secondary).toBeNull();

    const adult = formatMealsSummary(
      { mealCount: 5, waterCount: 7, totalWaterMl: 1750, avgDailyKcal: 1920 },
      false
    );
    expect(adult.secondary).toContain("1,920 kcal");
    expect(adult.secondary).toContain("1,750 mL");
  });

  it("uses gentle commitment wording and never styles missed commitments red", () => {
    const css = fs.readFileSync(
      path.resolve(__dirname, "../../src/components/records/weeklyRecap.module.css"),
      "utf-8"
    );
    expect(css).not.toContain("--danger");
    expect(css).not.toContain("var(--meal)");

    const mixed = describeCommitments({ kept: 2, missed: 1, active: 1, skipped: 0, total: 4 });
    expect(mixed.headline).toContain("2건은 지켰고");
    expect(mixed.note).toBeTruthy();

    const zero = describeCommitments({ kept: 0, missed: 0, active: 0, skipped: 0, total: 0 });
    expect(zero.headline).toContain("약속");
  });

  it("builds finite SVG warmth trend points across flat and ascending series", () => {
    const empty = buildWarmthChartPoints([]);
    expect(empty.points).toEqual([]);
    expect(empty.linePath).toBe("");

    const flat = buildWarmthChartPoints([
      { date: "2026-11-30", lit: 0, shielded: false, warmth: 0 },
      { date: "2026-12-01", lit: 0, shielded: false, warmth: 0 },
    ]);
    expect(flat.points).toHaveLength(2);
    expect(flat.linePath).not.toContain("NaN");

    const rising = buildWarmthChartPoints([
      { date: "2026-11-30", lit: 2, shielded: false, warmth: 1 },
      { date: "2026-12-01", lit: 3, shielded: false, warmth: 2 },
      { date: "2026-12-02", lit: 0, shielded: true, warmth: 2 },
    ]);
    expect(rising.points.map((p) => p.dayLabel)).toEqual(["월", "화", "수"]);
    expect(rising.areaPath).toContain("Z");
  });

  it("maps every WeeklyRecapDto suggestionKey to an actionable lamp CTA", () => {
    for (const k of ["energy", "meal", "talk", "commitment", "clash", "collectible", "keep_going"] as const) {
      const action = resolveSuggestionAction(k);
      expect(action.lampLabel).toBeTruthy();
      expect(action.ctaLabel).toBeTruthy();
      expect(action.icon).toBeTruthy();
    }
  });

  it("fetches GET /api/recap/weekly and wires WeeklyRecapCard + WeeklyRecapSheet in records page", async () => {
    const origFetch = globalThis.fetch;
    const requested: string[] = [];
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL) => {
      requested.push(String(url));
      return new Response(JSON.stringify({ ok: true, recap: { weekStart: "2026-11-23" } }), { status: 200 });
    }) as typeof fetch;

    try {
      const recap = await fetchWeeklyRecap("demo", "2026-11-23");
      expect(recap.weekStart).toBe("2026-11-23");
      expect(requested[0]).toBe("/api/recap/weekly?nickname=demo&week=2026-11-23");
    } finally {
      globalThis.fetch = origFetch;
    }

    const pageSrc = fs.readFileSync(
      path.resolve(__dirname, "../../src/app/(app)/records/page.tsx"),
      "utf-8"
    );
    expect(pageSrc).toContain("<WeeklyRecapCard");
    expect(pageSrc).toContain("<WeeklyRecapSheet");
  });
});
