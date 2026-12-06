import { describe, it, expect } from "vitest";
import { buildVillageLayout } from "@/scene/village/layout";
import { worldToTile } from "@/scene/village/terrain";
import { createAmbientState, stepAmbientState } from "@/scene/village/ambientLife";

describe("ambientLife simulation (TDD)", () => {
  const layout = buildVillageLayout([
    { id: 1, name: "별이", species: "spirit", formStage: 1, category: "saju", location: "home", routineSlot: "rest", hasUnread: false },
    { id: 2, name: "콩이", species: "panda", formStage: 1, category: "meal", location: "home", routineSlot: "rest", hasUnread: false },
  ]);

  it("spawns crabs on sand, fish on water, sparrows, gulls, and seasonal drift", () => {
    const state = createAmbientState(layout);
    expect(state.crabs.length).toBeGreaterThanOrEqual(5);
    expect(state.crabs.length).toBeLessThanOrEqual(6);
    for (const c of state.crabs) {
      const t = worldToTile(c.x, c.z);
      expect(layout.tiles[t.z]?.[t.x]).toBe("sand");
      expect(layout.blocked[t.z]?.[t.x]).toBe(false);
    }

    expect(state.fish.length).toBeGreaterThanOrEqual(8);
    expect(state.fish.length).toBeLessThanOrEqual(10);
    for (const f of state.fish) {
      const t = worldToTile(f.x, f.z);
      expect(layout.tiles[t.z]?.[t.x]).toBe("water");
    }

    expect(state.sparrows.length).toBeGreaterThanOrEqual(4);
    expect(state.gulls.length).toBeGreaterThanOrEqual(3);
    expect(state.drifts.length).toBeGreaterThanOrEqual(24);
  });

  it("keeps crabs on sand, fish on water, hides birds at night/thunder, and scales drift speed with wind", () => {
    const state = createAmbientState(layout);
    for (let i = 0; i < 60 * 60; i++) {
      stepAmbientState(state, 1 / 60, {
        time: i / 60,
        night: 0,
        windKmh: 10,
        snowCover: 0,
        thunder: 0,
        season: "spring",
        reducedMotion: false,
      });
    }

    for (const c of state.crabs) {
      expect(Number.isFinite(c.x)).toBe(true);
      expect(Number.isFinite(c.z)).toBe(true);
      expect(c.visible).toBe(true);
      const t = worldToTile(c.x, c.z);
      expect(layout.tiles[t.z]?.[t.x]).toBe("sand");
    }

    for (const f of state.fish) {
      expect(Number.isFinite(f.x)).toBe(true);
      expect(Number.isFinite(f.z)).toBe(true);
      const t = worldToTile(f.x, f.z);
      expect(layout.tiles[t.z]?.[t.x]).toBe("water");
    }

    // Night + snow hides birds and crabs
    stepAmbientState(state, 0.016, {
      time: 61,
      night: 0.9,
      windKmh: 8,
      snowCover: 0.8,
      thunder: 0,
      season: "winter",
      reducedMotion: false,
    });
    expect(state.sparrows.every((b) => !b.visible)).toBe(true);
    expect(state.gulls.every((b) => !b.visible)).toBe(true);
    expect(state.crabs.every((c) => !c.visible)).toBe(true);

    // Thunderstorm also hides birds
    stepAmbientState(state, 0.016, {
      time: 62,
      night: 0,
      windKmh: 28,
      snowCover: 0,
      thunder: 0.8,
      season: "summer",
      reducedMotion: false,
    });
    expect(state.sparrows.every((b) => !b.visible)).toBe(true);
    expect(state.gulls.every((b) => !b.visible)).toBe(true);

    // Wind speed accelerates drift particles
    const sSlow = createAmbientState(layout);
    const sFast = createAmbientState(layout);
    const x0 = sSlow.drifts[0].x;
    for (let i = 0; i < 30; i++) {
      stepAmbientState(sSlow, 1 / 60, { time: i / 60, night: 0, windKmh: 4, snowCover: 0, thunder: 0, season: "spring", reducedMotion: false });
      stepAmbientState(sFast, 1 / 60, { time: i / 60, night: 0, windKmh: 30, snowCover: 0, thunder: 0, season: "spring", reducedMotion: false });
    }
    expect(Math.abs(sFast.drifts[0].x - x0)).toBeGreaterThan(Math.abs(sSlow.drifts[0].x - x0));
  });
});
