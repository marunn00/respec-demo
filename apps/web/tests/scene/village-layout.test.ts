import { describe, it, expect } from "vitest";
import type { VillagePetInput, VillageLocation } from "@/lib/contracts";
import { buildVillageLayout, findPath, isWalkable } from "@/scene/village/layout";

function pet(id: number, category: VillagePetInput["category"], over: Partial<VillagePetInput> = {}): VillagePetInput {
  return {
    id,
    name: `펫${id}`,
    species: category === "saju" ? "spirit" : "fox",
    formStage: 1,
    category,
    location: "home",
    routineSlot: "rest",
    hasUnread: false,
    ...over,
  };
}

const LOCATIONS: VillageLocation[] = ["home", "plaza", "garden", "observatory", "kitchen"];

describe("buildVillageLayout", () => {
  it("village_layout_with_zero_and_one_pet", () => {
    const empty = buildVillageLayout([]);
    expect(empty.size).toBe(24);
    expect(empty.tiles).toHaveLength(24);
    expect(empty.tiles.every((row) => row.length === 24)).toBe(true);
    expect(empty.lots.length).toBeGreaterThanOrEqual(4);
    expect(empty.lots.every((l) => l.petId === null && l.houseKind === "empty")).toBe(true);

    const one = buildVillageLayout([pet(7, "saju")]);
    const lot = one.lots.find((l) => l.petId === 7);
    expect(lot?.houseKind).toBe("observatory");
    expect(one.lots.filter((l) => l.houseKind === "empty").length).toBeGreaterThanOrEqual(3);
  });

  it("gives a meal pet a kitchen house and other categories a cottage", () => {
    const layout = buildVillageLayout([pet(1, "meal"), pet(2, "study")]);
    expect(layout.lots.find((l) => l.petId === 1)?.houseKind).toBe("kitchen");
    expect(layout.lots.find((l) => l.petId === 2)?.houseKind).toBe("cottage");
  });

  it("is deterministic and independent of input order", () => {
    const a = buildVillageLayout([pet(3, "meal"), pet(9, "saju")]);
    const b = buildVillageLayout([pet(9, "saju"), pet(3, "meal")]);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(buildVillageLayout([]))).toBe(JSON.stringify(buildVillageLayout([])));
  });

  it("always leaves at least one empty lot while lots remain, and never crashes on many pets", () => {
    const many = Array.from({ length: 9 }, (_, i) => pet(i + 1, i % 2 ? "saju" : "meal"));
    const layout = buildVillageLayout(many);
    const housed = layout.lots.filter((l) => l.petId !== null);
    expect(new Set(housed.map((l) => l.petId)).size).toBe(housed.length);
    expect(layout.lots.length).toBeLessThanOrEqual(6);
    const two = buildVillageLayout([pet(1, "meal"), pet(2, "saju")]);
    expect(two.lots.some((l) => l.houseKind === "empty")).toBe(true);
  });

  it("every lot door and every spot is reachable from the plaza", () => {
    for (const pets of [[], [pet(1, "saju")], [pet(1, "saju"), pet(2, "meal")]]) {
      const layout = buildVillageLayout(pets);
      const plaza = layout.spots.plaza;
      for (const loc of LOCATIONS) {
        const p = findPath(layout, plaza, layout.spots[loc]);
        expect(p.length, `spot ${loc}`).toBeGreaterThan(0);
      }
      for (const lot of layout.lots) {
        const p = findPath(layout, plaza, lot.door);
        expect(p.length, `lot ${lot.lotId}`).toBeGreaterThan(0);
        expect(p[p.length - 1]).toEqual(lot.door);
      }
    }
  });

  it("water tiles are never walkable except bridges, and paths never cross water", () => {
    const layout = buildVillageLayout([pet(1, "saju"), pet(2, "meal")]);
    let bridges = 0;
    for (let z = 0; z < layout.size; z++) {
      for (let x = 0; x < layout.size; x++) {
        const t = layout.tiles[z][x];
        if (t === "water") expect(isWalkable(layout, x, z)).toBe(false);
        if (t === "bridge") {
          bridges++;
          expect(isWalkable(layout, x, z)).toBe(true);
        }
      }
    }
    expect(bridges).toBeGreaterThan(0);
    const path = findPath(layout, layout.spots.plaza, layout.spots.kitchen);
    for (const step of path) expect(layout.tiles[step.z][step.x]).not.toBe("water");
  });

  it("paths only step between neighbouring tiles and change height only on stairs", () => {
    const layout = buildVillageLayout([pet(1, "saju")]);
    const path = findPath(layout, layout.spots.plaza, layout.spots.observatory);
    expect(path.length).toBeGreaterThan(1);
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1];
      const b = path[i];
      expect(Math.abs(a.x - b.x) + Math.abs(a.z - b.z)).toBe(1);
      if (layout.heights[a.z][a.x] !== layout.heights[b.z][b.x]) {
        expect(layout.tiles[a.z][a.x]).toBe("path");
        expect(layout.tiles[b.z][b.x]).toBe("path");
      }
    }
  });

  it("findPath returns [] for unreachable targets and [from] when already there", () => {
    const layout = buildVillageLayout([]);
    expect(findPath(layout, layout.spots.plaza, { x: 0, z: 0 })).toEqual([]);
    expect(findPath(layout, layout.spots.plaza, layout.spots.plaza)).toEqual([layout.spots.plaza]);
  });
});
