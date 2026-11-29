import { describe, it, expect } from "vitest";
import { computeCompatibility, computeFourPillars } from "@/lib/saju";

describe("saju engine", () => {
  it("computes_deterministic_pillars_and_5_elements_sum", () => {
    const first = computeFourPillars("1998-05-14", 10);
    const second = computeFourPillars("1998-05-14", 10);

    expect(first).toEqual(second);
    expect(first.yearPillar).toBe("무인");
    expect(first.monthPillar).toBe("정사");
    expect(first.dayPillar).toHaveLength(2);
    expect(first.hourPillar).toHaveLength(2);
    expect(first.dayMaster).toBe(first.dayPillar[0]);

    const totalWithHour = Object.values(first.elements).reduce(
      (sum, v) => sum + v,
      0
    );
    expect(totalWithHour).toBe(8);

    const noHour = computeFourPillars("1998-05-14", null);
    expect(noHour.hourPillar).toBeNull();
    const totalWithoutHour = Object.values(noHour.elements).reduce(
      (sum, v) => sum + v,
      0
    );
    expect(totalWithoutHour).toBe(6);

    expect(["wood", "fire", "earth", "metal", "water"]).toContain(
      first.dominant
    );
    expect(["wood", "fire", "earth", "metal", "water"]).toContain(
      first.lacking
    );
  });

  it("handles_leap_and_boundary_dates_without_NaN", () => {
    const leap = computeFourPillars("2000-02-29", null);
    const dec31 = computeFourPillars("1999-12-31", null);
    const jan01 = computeFourPillars("2000-01-01", null);

    for (const profile of [leap, dec31, jan01]) {
      expect(profile.yearPillar).toHaveLength(2);
      expect(profile.monthPillar).toHaveLength(2);
      expect(profile.dayPillar).toHaveLength(2);
      expect(profile.hourPillar).toBeNull();
      expect(profile.yearPillar).not.toContain("NaN");
      expect(profile.monthPillar).not.toContain("NaN");
      expect(profile.dayPillar).not.toContain("NaN");

      const values = Object.values(profile.elements);
      for (const count of values) {
        expect(Number.isNaN(count)).toBe(false);
        expect(count).toBeGreaterThanOrEqual(0);
      }
      expect(values.reduce((a, b) => a + b, 0)).toBe(6);
    }

    // Consecutive boundary days must produce distinct day pillars
    expect(dec31.dayPillar).not.toBe(jan01.dayPillar);
    expect(jan01.dayPillar).toBe("무오");

    // Invalid calendar dates & formats throw 400 invalid_birthdate
    expect(() => computeFourPillars("2001-02-29", null)).toThrow(
      /invalid_birthdate/
    );
    expect(() => computeFourPillars("2024-04-31", null)).toThrow(
      /invalid_birthdate/
    );
    expect(() => computeFourPillars("not-a-date", null)).toThrow(
      /invalid_birthdate/
    );
  });

  it("compatibility_score_is_symmetric_and_bounded_0_to_100", () => {
    const a = computeFourPillars("1998-05-14", 10);
    const b = computeFourPillars("1999-09-21", 14);
    const c = computeFourPillars("1997-03-08", 22);

    const ab = computeCompatibility(a, b);
    const ba = computeCompatibility(b, a);
    expect(ab.score).toBe(ba.score);
    expect(ab.synergyElements).toEqual(ba.synergyElements);
    expect(ab.cautionElements).toEqual(ba.cautionElements);
    expect(ab.summaryCode).toBe(ba.summaryCode);

    for (const pair of [ab, computeCompatibility(a, c), computeCompatibility(b, c)]) {
      expect(Number.isInteger(pair.score)).toBe(true);
      expect(pair.score).toBeGreaterThanOrEqual(0);
      expect(pair.score).toBeLessThanOrEqual(100);
      expect(typeof pair.summaryCode).toBe("string");
      expect(Array.isArray(pair.synergyElements)).toBe(true);
      expect(Array.isArray(pair.cautionElements)).toBe(true);
    }
  });
});
