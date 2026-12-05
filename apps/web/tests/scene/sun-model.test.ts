import { describe, it, expect } from "vitest";
import { atLocalTime, estimateSunTimes, sunStateAt, timeForPeriod } from "@/scene/village/sunModel";

const sunrise = new Date("2026-12-05T07:30:00+09:00");
const sunset = new Date("2026-12-05T17:15:00+09:00");
const at = (hhmm: string) => new Date(`2026-12-05T${hhmm}:00+09:00`);

describe("sun model", () => {
  it("estimates Seoul's December sunrise/sunset within a few minutes", () => {
    const { sunrise: sr, sunset: ss } = estimateSunTimes(new Date("2026-12-05T12:00:00+09:00"));
    const kst = (d: Date) => (d.getUTCHours() + 9) % 24 + d.getUTCMinutes() / 60;
    expect(kst(sr)).toBeGreaterThan(7.2);
    expect(kst(sr)).toBeLessThan(7.75);
    expect(kst(ss)).toBeGreaterThan(17.0);
    expect(kst(ss)).toBeLessThan(17.5);
  });

  it("walks through the phases of a day continuously", () => {
    expect(sunStateAt(at("03:00"), sunrise, sunset).phase).toBe("night");
    expect(sunStateAt(at("07:15"), sunrise, sunset).phase).toBe("blue");
    expect(sunStateAt(at("07:50"), sunrise, sunset).phase).toBe("golden_morning");
    expect(sunStateAt(at("12:20"), sunrise, sunset).phase).toBe("day");
    expect(sunStateAt(at("16:55"), sunrise, sunset).phase).toBe("golden_evening");
    expect(sunStateAt(at("17:30"), sunrise, sunset).phase).toBe("twilight");
    expect(sunStateAt(at("22:00"), sunrise, sunset).phase).toBe("night");
  });

  it("the sun rises in the east, crosses the south at noon and sets in the west", () => {
    const am = sunStateAt(at("08:30"), sunrise, sunset);
    const noon = sunStateAt(at("12:22"), sunrise, sunset);
    const pm = sunStateAt(at("16:30"), sunrise, sunset);
    expect(am.dir[0]).toBeGreaterThan(0.3); // east = +x
    expect(pm.dir[0]).toBeLessThan(-0.3);
    expect(Math.abs(noon.dir[0])).toBeLessThan(0.1);
    expect(noon.dir[2]).toBeGreaterThan(0.5); // south = +z (in front of the island)
    expect(noon.elevation).toBeGreaterThan(am.elevation);
  });

  it("glow (windows/lanterns) and night ramp up smoothly through dusk", () => {
    const xs = ["16:30", "17:00", "17:15", "17:30", "17:50", "19:00"].map((h) => sunStateAt(at(h), sunrise, sunset));
    for (let i = 1; i < xs.length; i++) {
      expect(xs[i].glow).toBeGreaterThanOrEqual(xs[i - 1].glow - 1e-9);
      expect(xs[i].night).toBeGreaterThanOrEqual(xs[i - 1].night - 1e-9);
    }
    expect(xs[0].glow).toBeLessThan(0.6);
    expect(xs[xs.length - 1].night).toBeGreaterThan(0.95);
  });

  it("maps legacy periods to representative times", () => {
    expect(sunStateAt(timeForPeriod("morning", sunrise, sunset), sunrise, sunset).period).toBe("morning");
    expect(sunStateAt(timeForPeriod("day", sunrise, sunset), sunrise, sunset).period).toBe("day");
    expect(sunStateAt(timeForPeriod("sunset", sunrise, sunset), sunrise, sunset).period).toBe("sunset");
    expect(sunStateAt(timeForPeriod("night", sunrise, sunset), sunrise, sunset).period).toBe("night");
  });

  it("parses HH:MM on the reference day", () => {
    const d = atLocalTime(new Date(2026, 11, 5, 3, 0), "18:40")!;
    expect(d.getHours()).toBe(18);
    expect(d.getMinutes()).toBe(40);
    expect(atLocalTime(new Date(), "nope")).toBeNull();
  });
});
