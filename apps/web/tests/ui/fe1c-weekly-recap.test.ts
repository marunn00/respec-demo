import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  buildWarmthChartPoints,
  describeCommitments,
  fetchWeeklyRecap,
  formatMealsSummary,
  formatRecapSheetTitle,
  formatRecapWeekTag,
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
    expect(rising.pendingPath).toBe("");
  });

  it("renders unlit today as a pending dashed carry-over with no 0 label and never drops future days", () => {
    const sundayPending = buildWarmthChartPoints(
      [
        { date: "2026-11-30", lit: 3, shielded: false, warmth: 2 },
        { date: "2026-12-01", lit: 2, shielded: false, warmth: 3 },
        { date: "2026-12-02", lit: 0, shielded: true, warmth: 3 },
        { date: "2026-12-03", lit: 3, shielded: false, warmth: 4 },
        { date: "2026-12-04", lit: 2, shielded: false, warmth: 5 },
        { date: "2026-12-05", lit: 3, shielded: false, warmth: 6 },
        { date: "2026-12-06", lit: 0, shielded: false, warmth: 0 },
      ],
      { todayKey: "2026-12-06", currentWarmth: 6 }
    );
    const sat = sundayPending.points[5];
    const sun = sundayPending.points[6];
    expect(sun.state).toBe("pending");
    expect(sun.displayWarmth).toBe(6);
    expect(sun.y).toBe(sat.y);
    expect(sun.showLabel).toBe(false);
    expect(sat.showLabel).toBe(true);
    expect(sundayPending.pendingPath).toBe(`M ${sat.x} ${sat.y} L ${sun.x} ${sun.y}`);
    expect(sundayPending.linePath).not.toContain(`${sun.x} ${sun.y}`);

    const midWeekPending = buildWarmthChartPoints(
      [
        { date: "2026-11-30", lit: 2, shielded: false, warmth: 2 },
        { date: "2026-12-01", lit: 1, shielded: false, warmth: 3 },
        { date: "2026-12-02", lit: 0, shielded: false, warmth: 0 },
        { date: "2026-12-03", lit: 0, shielded: false, warmth: 0 },
      ],
      { todayKey: "2026-12-02", currentWarmth: 3 }
    );
    expect(midWeekPending.points[2]).toMatchObject({
      state: "pending",
      displayWarmth: 3,
      showLabel: false,
      y: midWeekPending.points[1].y,
    });
    expect(midWeekPending.points[3]).toMatchObject({ state: "future", showLabel: false });
    expect(midWeekPending.pendingPath).toBe(
      `M ${midWeekPending.points[1].x} ${midWeekPending.points[1].y} L ${midWeekPending.points[2].x} ${midWeekPending.points[2].y}`
    );

    const litToday = buildWarmthChartPoints(
      [
        { date: "2026-12-05", lit: 2, shielded: false, warmth: 6 },
        { date: "2026-12-06", lit: 1, shielded: false, warmth: 7 },
      ],
      { todayKey: "2026-12-06", currentWarmth: 7 }
    );
    expect(litToday.points[1]).toMatchObject({ state: "lit", displayWarmth: 7, showLabel: true });
    expect(litToday.pendingPath).toBe("");
  });

  it("uses '쉬어가기 이불' terminology and never '방패' in recap UI", () => {
    const sheetSrc = fs.readFileSync(
      path.resolve(__dirname, "../../src/components/records/WeeklyRecapSheet.tsx"),
      "utf-8"
    );
    const cardSrc = fs.readFileSync(
      path.resolve(__dirname, "../../src/components/records/WeeklyRecapCard.tsx"),
      "utf-8"
    );
    expect(sheetSrc).toContain("쉬어가기 이불");
    expect(sheetSrc).toContain("이불");
    expect(sheetSrc).not.toContain("방패");
    expect(cardSrc).not.toContain("방패");
  });

  it("updates WeeklyRecapSheet header title and tag when navigating to previous weeks", () => {
    expect(formatRecapSheetTitle("2026-12-07", "2026-12-07")).toBe("이번 주 펫들과의 기록");
    expect(formatRecapSheetTitle("2026-11-30", "2026-12-07")).toBe("지난 주 펫들과의 기록");
    expect(formatRecapSheetTitle("2026-11-23", "2026-12-07")).toBe("그 주의 펫들과의 기록");

    expect(formatRecapWeekTag("2026-12-07", "2026-12-07", true)).toBe("일요일 저녁 엽서");
    expect(formatRecapWeekTag("2026-12-07", "2026-12-07", false)).toBe("이번 주 기록");
    expect(formatRecapWeekTag("2026-11-30", "2026-12-07", false)).toBe("지난 주 보관 엽서");
    expect(formatRecapWeekTag("2026-11-23", "2026-12-07", false)).toBe("보관된 주간 엽서");

    const sheetSrc = fs.readFileSync(
      path.resolve(__dirname, "../../src/components/records/WeeklyRecapSheet.tsx"),
      "utf-8"
    );
    expect(sheetSrc).toContain("formatRecapSheetTitle(");
    expect(sheetSrc).toContain("title={sheetTitle}");
    expect(sheetSrc).not.toContain('title="이번 주 펫들과의 기록"');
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
