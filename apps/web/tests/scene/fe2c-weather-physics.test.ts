import { describe, it, expect } from "vitest";
import { buildVillageLayout } from "@/scene/village/layout";
import { sunStateAt, estimateSunTimes } from "@/scene/village/sunModel";
import { weatherTargets } from "@/scene/village/weatherState";
import { paletteForSun } from "@/scene/village/VillageScene";
import { windStrength } from "@/scene/village/weatherFx";
import { buildHeightMapData, HEIGHT_MIN, HEIGHT_MAX, WATER_Y } from "@/scene/village/terrain";
import { paintIconPainter } from "@/scene/village/pixelArt";

describe("weather physics & heightmap (TDD)", () => {
  it("windStrength is 0 under reducedMotion and scales monotonically with windKmh", () => {
    expect(windStrength(25, true)).toBe(0);
    const calm = windStrength(0, false);
    const breeze = windStrength(8, false);
    const gale = windStrength(24, false);
    const storm = windStrength(80, false);
    expect(calm).toBeGreaterThan(0);
    expect(breeze).toBeGreaterThan(calm);
    expect(gale).toBeGreaterThan(breeze);
    expect(storm).toBeLessThanOrEqual(3.8);
  });

  it("buildHeightMapData encodes water, bridge, sand, lowland, plateau, and solid masks", () => {
    const layout = buildVillageLayout([
      { id: 1, name: "별이", species: "spirit", formStage: 1, category: "saju", location: "home", routineSlot: "rest", hasUnread: false },
    ]);
    const hm = buildHeightMapData(layout);
    expect(hm.size).toBe(24);
    expect(hm.data.length).toBe(24 * 24 * 4);

    const readTile = (x: number, z: number) => {
      const i = (z * hm.size + x) * 4;
      const y = HEIGHT_MIN + (hm.data[i] / 255) * (HEIGHT_MAX - HEIGHT_MIN);
      const mask = hm.data[i + 1];
      return { y, mask };
    };

    // River water tile (15, 3)
    const water = readTile(15, 3);
    expect(water.y).toBeCloseTo(WATER_Y + 0.02, 1);
    expect(water.mask).toBe(255);

    // Bridge tile (16, 11) — at z=11, riverCols(11) = [16, 17]
    const bridge = readTile(16, 11);
    expect(bridge.y).toBeCloseTo(0.08, 1);
    expect(bridge.mask).toBe(255);

    // Beach sand tile (8, 20)
    const sand = readTile(8, 20);
    expect(sand.y).toBeCloseTo(-0.105, 1);
    expect(sand.mask).toBe(255);

    // Lowland plaza tile (10, 13)
    const plaza = readTile(10, 13);
    expect(plaza.y).toBeCloseTo(0.02, 1);
    expect(plaza.mask).toBe(255);

    // Plateau tile (8, 2)
    const plateau = readTile(8, 2);
    expect(plateau.y).toBeCloseTo(1.02, 1);
    expect(plateau.mask).toBe(255);

    // Saju house footprint (lot at 3,2) is masked out (G = 0)
    const house = readTile(4, 3);
    expect(house.mask).toBe(0);
  });

  it("paintIconPainter('drop') paints a blue water droplet distinct from 'note'", () => {
    const drop = paintIconPainter("drop");
    const note = paintIconPainter("note");
    expect(drop.w).toBe(16);
    expect(drop.h).toBe(16);
    let diff = 0;
    let bluePixels = 0;
    for (let i = 0; i < drop.data.length; i += 4) {
      if (drop.data[i] !== note.data[i] || drop.data[i + 1] !== note.data[i + 1] || drop.data[i + 2] !== note.data[i + 2] || drop.data[i + 3] !== note.data[i + 3]) {
        diff++;
      }
      if (drop.data[i + 3] > 0 && drop.data[i + 2] > drop.data[i] + 30) {
        bluePixels++;
      }
    }
    expect(diff).toBeGreaterThan(10);
    expect(bluePixels).toBeGreaterThan(8);
  });

  it("daytime thunderstorm activates lamp glow (> 0.5)", () => {
    const noon = new Date("2026-07-15T12:30:00+09:00");
    const { sunrise, sunset } = estimateSunTimes(noon);
    const sun = sunStateAt(noon, sunrise, sunset);
    const thunder = weatherTargets("thunder", 1);
    const pal = paletteForSun(sun, { ...thunder, wet: 1, snowCover: 0 });
    expect(pal.glow).toBeGreaterThan(0.5);
  });
});
