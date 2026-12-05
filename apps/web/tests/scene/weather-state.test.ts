import { describe, it, expect } from "vitest";
import type { WeatherCondition } from "@/lib/contracts";
import { WeatherState, weatherTargets } from "@/scene/village/weatherState";

const ALL: WeatherCondition[] = ["clear", "partly_cloudy", "cloudy", "fog", "drizzle", "rain", "heavy_rain", "snow", "thunder"];

describe("weather targets", () => {
  it("every condition maps to bounded amounts", () => {
    for (const c of ALL)
      for (const i of [0, 0.5, 1]) {
        const t = weatherTargets(c, i);
        for (const k of ["cloud", "rain", "snow", "fog", "thunder"] as const) {
          expect(t[k]).toBeGreaterThanOrEqual(0);
          expect(t[k]).toBeLessThanOrEqual(1);
        }
      }
  });

  it("precipitation scales with intensity and with the condition", () => {
    expect(weatherTargets("heavy_rain", 1).rain).toBeGreaterThan(weatherTargets("rain", 1).rain);
    expect(weatherTargets("rain", 1).rain).toBeGreaterThan(weatherTargets("drizzle", 1).rain);
    expect(weatherTargets("rain", 1).rain).toBeGreaterThan(weatherTargets("rain", 0).rain);
    expect(weatherTargets("snow", 0.7).snow).toBeGreaterThan(0.5);
    expect(weatherTargets("thunder", 0.5).thunder).toBe(1);
    expect(weatherTargets("fog", 1).fog).toBe(1);
    expect(weatherTargets("cloudy", 1).cloud).toBeGreaterThan(weatherTargets("partly_cloudy", 1).cloud);
    expect(weatherTargets("rain", 0.5, 40).wind).toBe(40);
  });
});

describe("weather transitions", () => {
  it("eases to the new state in about 3 s", () => {
    const w = new WeatherState();
    w.setTarget({ condition: "heavy_rain", intensity: 1 });
    let t = 0;
    while (t < 1) {
      w.update(1 / 60);
      t += 1 / 60;
    }
    expect(w.mix.rain).toBeGreaterThan(0.4);
    expect(w.mix.rain).toBeLessThan(0.9);
    while (t < 3.2) {
      w.update(1 / 60);
      t += 1 / 60;
    }
    expect(w.mix.rain).toBeGreaterThan(0.93);
  });

  it("instant mode (reduced motion / first frame) jumps there", () => {
    const w = new WeatherState();
    w.setTarget({ condition: "snow", intensity: 1 });
    w.update(0.016, true);
    expect(w.mix.snow).toBeCloseTo(1, 5);
    expect(w.mix.snowCover).toBeGreaterThan(0.5);
  });

  it("snow cover builds over minutes and melts slowly; ground dries after rain", () => {
    const w = new WeatherState();
    w.setTarget({ condition: "snow", intensity: 1 });
    for (let i = 0; i < 60 * 60; i++) w.update(1 / 60); // 1 min
    const afterMinute = w.mix.snowCover;
    expect(afterMinute).toBeGreaterThan(0.15);
    expect(afterMinute).toBeLessThan(0.6);
    w.setTarget({ condition: "clear", intensity: 0 });
    for (let i = 0; i < 60 * 30; i++) w.update(1 / 60); // 30 s
    expect(w.mix.snowCover).toBeGreaterThan(afterMinute - 0.1);

    const r = new WeatherState();
    r.setTarget({ condition: "rain", intensity: 1 });
    for (let i = 0; i < 60 * 60; i++) r.update(1 / 60);
    expect(r.mix.wet).toBeGreaterThan(0.5);
    r.setTarget(null);
    for (let i = 0; i < 60 * 60; i++) r.update(1 / 60);
    expect(r.mix.wet).toBeLessThan(0.9);
    expect(r.mix.rain).toBeLessThan(0.01);
  });
});
