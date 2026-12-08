import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { buildVillageLayout, isWalkable } from "@/scene/village/layout";
import {
  generateDailyCollectibles,
  giftDoorWorldPos,
  paintPickupIconPainter,
  pickNearestScreenTarget,
} from "@/scene/village/collectibles";

describe("world gifts & collectibles (TDD)", () => {
  const layout = buildVillageLayout([
    { id: 1, name: "별이", species: "spirit", formStage: 1, category: "saju", location: "home", routineSlot: "rest", hasUnread: false },
    { id: 2, name: "콩이", species: "panda", formStage: 1, category: "meal", location: "home", routineSlot: "rest", hasUnread: false },
  ]);

  it("generateDailyCollectibles returns 3 deterministic numeric-ID walkable collectibles per KST date", () => {
    const d1 = new Date("2026-12-06T12:00:00+09:00");
    const d2 = new Date("2026-12-07T12:00:00+09:00");
    const itemsA = generateDailyCollectibles(layout, d1, "winter");
    const itemsB = generateDailyCollectibles(layout, d1, "winter");
    const itemsNext = generateDailyCollectibles(layout, d2, "winter");

    expect(itemsA).toHaveLength(3);
    expect(itemsA).toEqual(itemsB);
    expect(itemsA.every((it) => typeof it.id === "number" && Number.isInteger(it.id))).toBe(true);
    for (const it of itemsA) {
      expect(isWalkable(layout, it.tileX, it.tileZ)).toBe(true);
    }
    expect(itemsNext.map((i) => `${i.tileX},${i.tileZ}:${i.itemKey}`)).not.toEqual(
      itemsA.map((i) => `${i.tileX},${i.tileZ}:${i.itemKey}`)
    );
  });

  it("giftDoorWorldPos places doorstep gifts clear of the door center and mailbox", () => {
    const door = new THREE.Vector3(-1.5, 0, -2.5);
    const pos = giftDoorWorldPos(door);
    expect(pos.x).toBeLessThan(door.x - 0.3);
    expect(Math.abs(pos.z - door.z)).toBeLessThan(0.5);
    expect(pos.y).toBeCloseTo(door.y, 4);
  });

  it("pickNearestScreenTarget picks the closest candidate within radius or null", () => {
    const candidates = [
      { id: 10, x: 100, y: 200 },
      { id: 20, x: 112, y: 204 },
    ];
    expect(pickNearestScreenTarget(110, 203, candidates, 30)).toBe(20);
    expect(pickNearestScreenTarget(95, 198, candidates, 30)).toBe(10);
    expect(pickNearestScreenTarget(300, 300, candidates, 30)).toBeNull();
  });

  it("paintPickupIconPainter renders crisp 16x16 pixel sprites for BE-2 catalog keys and fallback", () => {
    const keys = [
      "crucian_carp",
      "star_crab",
      "firefly_lantern",
      "golden_koi",
      "snow_finch",
      "star_dipper",
      "season_plum",
      "season_lotus",
      "season_maple",
      "season_patjuk",
      "season_lantern",
      "herb_basil",
      "sweet_tomato",
      "persimmon_dry",
      "citrus_yuja",
      "shell_chime",
      "pressed_clover",
      "weather_prism",
      "starwood_pinecone",
      "element_wood",
      "element_fire",
      "element_earth",
      "element_metal",
      "element_water",
      "unknown_gift",
    ];
    for (const k of keys) {
      const p = paintPickupIconPainter(k);
      expect(p.w).toBe(16);
      expect(p.h).toBe(16);
      let opaque = 0;
      for (let i = 3; i < p.data.length; i += 4) if (p.data[i] > 0) opaque++;
      expect(opaque, k).toBeGreaterThan(25);
    }
  });
});
