import { describe, it, expect } from "vitest";
import { DEFAULT_FURNITURE, roomThemeFor } from "@/scene/village/rooms";
import { burstFor, routeReaction } from "@/scene/village/VillageApi";

describe("room themes", () => {
  it("picks the theme by pet category", () => {
    expect(roomThemeFor("saju")).toBe("saju");
    expect(roomThemeFor("meal")).toBe("meal");
    expect(roomThemeFor("study")).toBe("cozy");
    expect(roomThemeFor("unknown-category")).toBe("cozy");
  });

  it("meal room defaults include the table and dispenser used by eat/drink paths", () => {
    const ids = DEFAULT_FURNITURE.meal.map((f) => f.itemId);
    expect(ids).toContain("tea_table");
    expect(ids).toContain("water_station");
  });

  it("default furniture stays on the 8x8 grid without overlaps", () => {
    for (const list of Object.values(DEFAULT_FURNITURE)) {
      const seen = new Set<string>();
      for (const f of list) {
        expect(f.x).toBeGreaterThanOrEqual(0);
        expect(f.x).toBeLessThan(8);
        expect(f.y).toBeGreaterThanOrEqual(0);
        expect(f.y).toBeLessThan(8);
        const k = `${f.x},${f.y}`;
        expect(seen.has(k)).toBe(false);
        seen.add(k);
      }
    }
  });
});

describe("playReaction routing", () => {
  it("is a no-op for an unknown pet", () => {
    expect(routeReaction("village", null, 99, [1, 2])).toBe("noop");
    expect(routeReaction("room", 1, 99, [1, 2])).toBe("noop");
  });

  it("plays in the room for the room's pet and in the village otherwise", () => {
    expect(routeReaction("room", 1, 1, [1, 2])).toBe("room");
    expect(routeReaction("room", 1, 2, [1, 2])).toBe("village");
    expect(routeReaction("village", null, 2, [1, 2])).toBe("village");
  });

  it("maps reaction kinds to particles", () => {
    expect(burstFor("happy")).toBe("heart");
    expect(burstFor("levelup")).toBe("star");
    expect(burstFor("drink")).toBe("drop");
    expect(burstFor("eat")).toBe("food");
  });
});
