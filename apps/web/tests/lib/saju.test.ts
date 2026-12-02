import { describe, it, expect } from "vitest";
import {
  computeCompatibility,
  computeDailyFortune,
  computeFourPillars,
} from "@/lib/saju";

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

  it("matches_korean_manseryeok_with_30min_solar_correction_and_natal_chart_details_for_1990_08_30_21_00", () => {
    const p2100 = computeFourPillars("1990-08-30", 21, { birthMinute: 0 });
    expect(p2100.yearPillar).toBe("경오");
    expect(p2100.monthPillar).toBe("갑신");
    expect(p2100.dayPillar).toBe("정묘");
    expect(p2100.hourPillar).toBe("경술");
    expect(p2100.elements).toEqual({
      wood: 2,
      fire: 2,
      earth: 1,
      metal: 3,
      water: 0,
    });
    expect(p2100.dominant).toBe("metal");
    expect(p2100.lacking).toBe("water");
    expect(p2100.missingElements).toEqual(["water"]);
    expect(p2100.zodiacAnimal).toBe("말띠");
    expect(p2100.lunarDate).toEqual({ date: "1990-07-11", isLeapMonth: false });
    expect(p2100.timeCorrection).toMatchObject({
      applied: true,
      offsetMinutes: -30,
      inputTime: "21:00",
      correctedTime: "20:30",
      sijinName: "술시(戌時)",
    });

    // Ten gods & 12운성 & 지장간 verification for 정화 일간
    expect(p2100.pillars.year.stem.tenGod).toBe("정재");
    expect(p2100.pillars.year.branch.tenGod).toBe("비견");
    expect(p2100.pillars.year.branch.twelveStage).toBe("건록");
    expect(p2100.pillars.month.stem.tenGod).toBe("정인");
    expect(p2100.pillars.month.branch.tenGod).toBe("정재");
    expect(p2100.pillars.month.branch.twelveStage).toBe("목욕");
    expect(p2100.pillars.day.stem.tenGod).toBe("일간");
    expect(p2100.pillars.day.branch.tenGod).toBe("편인");
    expect(p2100.pillars.day.branch.twelveStage).toBe("병");
    expect(p2100.pillars.hour?.stem.tenGod).toBe("정재");
    expect(p2100.pillars.hour?.branch.tenGod).toBe("상관");
    expect(p2100.pillars.hour?.branch.twelveStage).toBe("양");
    expect(p2100.pillars.hour?.branch.hiddenStems).toEqual(["신", "정", "무"]);

    expect(p2100.strength.band).toBe("신약");
    expect(p2100.yongshin).toBe("wood");
    expect(p2100.interactions.some((i) => i.label.includes("묘술합"))).toBe(true);
    expect(p2100.interactions.some((i) => i.label.includes("오술"))).toBe(true);

    // 21:29 stays 술시 (경술), while 21:30 switches to 해시 (신해)
    const p2129 = computeFourPillars("1990-08-30", 21, { birthMinute: 29 });
    expect(p2129.hourPillar).toBe("경술");
    expect(p2129.elements.earth).toBe(1);
    expect(p2129.elements.water).toBe(0);

    const p2130 = computeFourPillars("1990-08-30", 21, { birthMinute: 30 });
    expect(p2130.hourPillar).toBe("신해");
    expect(p2130.elements.earth).toBe(0);
    expect(p2130.elements.water).toBe(1);
  });

  it("handles_midnight_yajasi_and_solar_term_and_dst_boundaries", () => {
    // Midnight wraparound around 자시 / 해시
    const p0010 = computeFourPillars("1990-08-30", 0, { birthMinute: 10 });
    expect(p0010.dayPillar).toBe("정묘");
    expect(p0010.hourPillar).toBe("경자");

    const p0040 = computeFourPillars("1990-08-30", 0, { birthMinute: 40 });
    expect(p0040.hourPillar).toBe("경자");

    const p2310 = computeFourPillars("1990-08-30", 23, { birthMinute: 10 });
    expect(p2310.hourPillar).toBe("신해");

    const p2340 = computeFourPillars("1990-08-30", 23, { birthMinute: 40 });
    expect(p2340.dayPillar).toBe("정묘");
    expect(p2340.hourPillar).toBe("경자");

    // 2024 입춘 (2024-02-04 17:27 KST)
    const beforeIpchun = computeFourPillars("2024-02-04", 17, { birthMinute: 0 });
    expect(beforeIpchun.yearPillar).toBe("계묘");
    expect(beforeIpchun.monthPillar).toBe("을축");

    const afterIpchun = computeFourPillars("2024-02-04", 17, { birthMinute: 30 });
    expect(afterIpchun.yearPillar).toBe("갑진");
    expect(afterIpchun.monthPillar).toBe("병인");

    // 1988 Korean DST (UTC+10): 1988-07-01 00:10 -> 1988-06-30 standard clock
    const dst = computeFourPillars("1988-07-01", 0, { birthMinute: 10 });
    expect(dst.dayPillar).toBe("병진");
    expect(dst.hourPillar).toBe("기해");
    expect(dst.timeCorrection?.clockNotice).toContain("서머타임");
  });

  it("supports_lunar_and_leap_month_roundtrip_and_rejects_invalid_lunar_dates", () => {
    const solar = computeFourPillars("1990-08-30", 21, { birthMinute: 0 });
    const lunar = computeFourPillars("1990-07-11", 21, {
      birthMinute: 0,
      calendarType: "lunar",
      isLeapMonth: false,
    });
    expect(lunar.solarDate).toBe("1990-08-30");
    expect(lunar.yearPillar).toBe(solar.yearPillar);
    expect(lunar.monthPillar).toBe(solar.monthPillar);
    expect(lunar.dayPillar).toBe(solar.dayPillar);
    expect(lunar.hourPillar).toBe(solar.hourPillar);
    expect(lunar.elements).toEqual(solar.elements);

    // Valid KASI leap month: 2023 윤2월 1일 -> 2023-03-22
    const leap2023 = computeFourPillars("2023-02-01", 9, {
      birthMinute: 30,
      calendarType: "lunar",
      isLeapMonth: true,
    });
    expect(leap2023.solarDate).toBe("2023-03-22");
    expect(leap2023.yearPillar).toBe("계묘");

    // Non-existent leap month -> 400 invalid_lunar_leap_month
    expect(() =>
      computeFourPillars("1990-08-30", null, {
        calendarType: "lunar",
        isLeapMonth: true,
      })
    ).toThrow(/invalid_lunar_leap_month/);

    // Small lunar month 30th day (2023-01 has 29 days) -> 400 invalid_lunar_date
    expect(() =>
      computeFourPillars("2023-01-30", null, {
        calendarType: "lunar",
        isLeapMonth: false,
      })
    ).toThrow(/invalid_lunar_date/);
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

  it("computes_daily_fortune_and_symmetric_compatibility", () => {
    const a = computeFourPillars("1998-05-14", 10);
    const b = computeFourPillars("1999-09-21", 14);
    const c = computeFourPillars("1997-03-08", 22);

    const daily = computeDailyFortune(a, "2026-11-30");
    expect(daily.dayPillar).toHaveLength(2);
    expect(daily.dayPillarHanja).toHaveLength(2);
    expect(daily.advice.length).toBeGreaterThan(20);

    const ab = computeCompatibility(a, b);
    const ba = computeCompatibility(b, a);
    expect(ab).toEqual(ba);
    expect(ab.details && ab.details.length).toBeGreaterThan(0);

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
