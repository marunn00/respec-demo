import { describe, it, expect } from "vitest";
import type { Season } from "@/lib/contracts";
import { computeLocalSeason } from "@/scene/village/sunModel";
import { SEASON_PAL } from "@/scene/village/pixelArt";

describe("24 solar terms, KST season fallback, and seasonal palettes (TDD)", () => {
  it("computes spring cherry blossom, summer hydrangea, autumn chuseok, and winter dongji/first_snow", () => {
    const spring = computeLocalSeason(new Date("2026-04-05T12:00:00+09:00"));
    expect(spring.season).toBe("spring");
    expect(spring.festivalId).toBe("cherry_blossom");
    expect(spring.solarTerm.key).toBe("cheongmyeong");

    const summer = computeLocalSeason(new Date("2026-07-01T12:00:00+09:00"));
    expect(summer.season).toBe("summer");
    expect(summer.festivalId).toBe("summer_hydrangea");

    const chuseok = computeLocalSeason(new Date("2026-09-25T12:00:00+09:00"));
    expect(chuseok.season).toBe("autumn");
    expect(chuseok.holiday?.key).toBe("chuseok");
    expect(chuseok.festivalId).toBe("chuseok_lanterns");

    const dongji = computeLocalSeason(new Date("2026-12-22T12:00:00+09:00"));
    expect(dongji.season).toBe("winter");
    expect(dongji.solarTerm.key).toBe("dongji");
    expect(dongji.festivalId).toBe("dongji_patjuk");

    const dec6 = computeLocalSeason(new Date("2026-12-06T12:00:00+09:00"));
    expect(dec6.season).toBe("winter");
    expect(dec6.solarTerm.key).toBe("soseol");
    expect(dec6.nextSolarTerm.key).toBe("daeseol");
    expect(dec6.nextSolarTerm.daysLeft).toBeGreaterThanOrEqual(1);
    expect(dec6.nextSolarTerm.daysLeft).toBeLessThanOrEqual(2);
    expect(dec6.festivalId).toBe("first_snow");
  });

  it("keeps nextSolarTerm.daysLeft valid across the year in KST", () => {
    for (let m = 1; m <= 12; m++) {
      const d = new Date(`2026-${String(m).padStart(2, "0")}-15T01:00:00+09:00`);
      const s = computeLocalSeason(d);
      expect(s.date).toBe(`2026-${String(m).padStart(2, "0")}-15`);
      expect(s.nextSolarTerm.daysLeft).toBeGreaterThanOrEqual(1);
      expect(s.nextSolarTerm.daysLeft).toBeLessThanOrEqual(20);
      expect(s.solarTerm.key).not.toBe(s.nextSolarTerm.key);
    }
  });

  it("defines distinct seasonal palettes while keeping sand warm in winter", () => {
    const seasons: Season[] = ["spring", "summer", "autumn", "winter"];
    const tree1Mids = new Set<string>();
    const grassMids = new Set<string>();
    for (const s of seasons) {
      const p = SEASON_PAL[s];
      expect(p).toBeTruthy();
      expect(p.grass.length).toBeGreaterThanOrEqual(5);
      expect(p.tree1.length).toBeGreaterThanOrEqual(5);
      tree1Mids.add(p.tree1[2]);
      grassMids.add(p.grass[2]);
    }
    expect(tree1Mids.size).toBe(4);
    expect(grassMids.size).toBe(4);
    // Winter sand remains warm tan (R > B + 20)
    const hex = SEASON_PAL.winter.sand[2].replace("#", "");
    const r = parseInt(hex.slice(0, 2), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    expect(r - b).toBeGreaterThan(20);
  });
});
