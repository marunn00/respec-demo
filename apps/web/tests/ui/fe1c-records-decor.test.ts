import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildDateStripDays, buildWeatherPetCopy, kstDateString } from "@/components/records/recordsModel";
import { resolveDecorItemTap } from "@/components/room/decorModel";
import { getCatalogItemMeta } from "@/lib/catalog";
import { parseSheetQuery, withSheetQuery } from "@/components/shell/sheetUrl";

const EMOJI_RE = /\p{Extended_Pictographic}/u;

describe("fe1c Records tab & Weather pet copy", () => {
  it("always builds 7 KST days for DateStrip even without a meal pet", () => {
    const now = new Date("2026-12-06T13:30:00+09:00");
    expect(kstDateString(now)).toBe("2026-12-06");
    const days = buildDateStripDays(now, null);
    expect(days).toHaveLength(7);
    expect(days[0].date).toBe("2026-11-30");
    expect(days[6].date).toBe("2026-12-06");
  });

  it("merges mealWeek statuses into the 7-day strip when mealWeek exists", () => {
    const now = new Date("2026-12-06T13:30:00+09:00");
    const days = buildDateStripDays(now, [
      { date: "2026-12-05", status: "in", waterDone: true },
      { date: "2026-12-06", status: "under", waterDone: false },
    ]);
    expect(days.find((d) => d.date === "2026-12-05")).toMatchObject({ status: "in", waterDone: true });
    expect(days.find((d) => d.date === "2026-12-06")).toMatchObject({ status: "under", waterDone: false });
  });

  it("builds weather pet todayLine (반말, no emoji) and practical outingTip", () => {
    const now = new Date("2026-12-06T13:30:00+09:00");
    const copy = buildWeatherPetCopy(
      "구름이",
      {
        now: {
          locationName: "서울",
          condition: "rain",
          intensity: 0.7,
          temperatureC: 5,
          feelsLikeC: 2,
          precipitationMm: 3,
          cloudCover: 90,
          windKmh: 12,
          isDay: true,
          sunrise: "2026-12-06T07:30:00+09:00",
          sunset: "2026-12-06T17:15:00+09:00",
          airGrade: "나쁨",
          updatedAt: "2026-12-06T13:00:00+09:00",
        },
        forecast: {
          hourly: [],
          daily: [
            {
              date: "2026-12-06",
              minC: 1,
              maxC: 7,
              precipitationProbabilityMax: 80,
              condition: "rain",
              sunrise: "2026-12-06T07:30:00+09:00",
              sunset: "2026-12-06T17:15:00+09:00",
            },
          ],
        },
        location: { name: "서울", lat: 37.6, lon: 127.0, source: "city", outingTime: "08:30" },
      },
      now
    );
    expect(copy.todayLine).not.toMatch(EMOJI_RE);
    expect(copy.todayLine).toContain("비");
    expect(copy.outingTip).toContain("우산");
    expect(copy.outingTip).toContain("마스크");
    expect(copy.outingTip).toContain("08:30");
  });

  it("removes '리딩' terminology and uses always-on DateStrip in records", () => {
    const recSrc = fs.readFileSync(path.resolve(__dirname, "../../src/app/(app)/records/page.tsx"), "utf-8");
    const tlSrc = fs.readFileSync(path.resolve(__dirname, "../../src/components/records/SajuTimeline.tsx"), "utf-8");
    expect(recSrc).not.toContain("리딩");
    expect(tlSrc).not.toContain("리딩");
    expect(recSrc).toContain("<WeatherPetCard");
    expect(recSrc).not.toMatch(/\{mealPet\s*\?\s*<DateStrip/);
    expect(recSrc).not.toContain("Date.now()");
  });
});

describe("fe1c DecorEditor interaction & layout", () => {
  it("prevents selecting another item while moving a placed item", () => {
    expect(resolveDecorItemTap({ ghost: true, selected: "p1", moving: false }, "p2")).toBe("ghost_preview");
    expect(resolveDecorItemTap({ ghost: false, selected: "p1", moving: true }, "p1")).toBe("cancel_move");
    expect(resolveDecorItemTap({ ghost: false, selected: "p1", moving: true }, "p2")).toBe("blocked_overlap");
    expect(resolveDecorItemTap({ ghost: false, selected: "p1", moving: false }, "p2")).toBe("select");
    expect(resolveDecorItemTap({ ghost: false, selected: null, moving: false }, "p2")).toBe("select");
  });

  it("uses renderItemThumbnail and 3-col desktop grid in DecorEditor", () => {
    const src = fs.readFileSync(path.resolve(__dirname, "../../src/components/room/DecorEditor.tsx"), "utf-8");
    const css = fs.readFileSync(path.resolve(__dirname, "../../src/components/room/decorV4.module.css"), "utf-8");
    expect(src).toContain("renderItemThumbnail");
    expect(src).toContain("getCatalogItemMeta");
    expect(css).toContain("repeat(3, minmax(0, 1fr))");
    expect(getCatalogItemMeta("skin_starlight_roof").zone).toBe("yard");
    expect(getCatalogItemMeta("yard_mailbox").zone).toBe("yard");
  });

  it("registers collection and gift sheets in SheetsHost and removes GameSheetsOverlay from AppShell", () => {
    expect(parseSheetQuery("?collection=1")).toEqual({ kind: "collection", petId: null });
    expect(parseSheetQuery("?gift=1")).toEqual({ kind: "gift", petId: 1 });
    expect(withSheetQuery("/home", { kind: "collection", petId: null })).toBe("/home?collection=1");

    const hostSrc = fs.readFileSync(path.resolve(__dirname, "../../src/components/shell/SheetsHost.tsx"), "utf-8");
    const shellSrc = fs.readFileSync(path.resolve(__dirname, "../../src/components/shell/AppShell.tsx"), "utf-8");
    expect(hostSrc).toContain("<GiftClaimSheet />");
    expect(hostSrc).toContain("<CollectionSheet />");
    expect(hostSrc).toContain('"collection"');
    expect(hostSrc).toContain('"gift"');
    expect(shellSrc).not.toContain("GameSheetsOverlay");
  });
});
