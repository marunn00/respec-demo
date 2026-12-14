import { describe, it, expect } from "vitest";
import {
  buildPetVoxels,
  eggWingLayout,
  composePetFrame,
  projectVoxelModel,
  type AnimState,
  type FacingDirection,
  type PetGenome,
  type PetWearables,
} from "../src";

const SPECIES = ["panda", "deer", "penguin", "koala", "axolotl", "fox", "cat", "redpanda", "tiger", "puppy", "spirit", "owl", "dragon", "shiba", "rabbit"] as const;
const NO_WEARABLES: PetWearables = { head: null, face: null, back: null };
const key = (px: Uint8ClampedArray) => Buffer.from(px).toString("base64");

function genome(species: (typeof SPECIES)[number], formStage: 1 | 2 | 3, traits: Partial<PetGenome["traits"]> = {}): PetGenome {
  return {
    species,
    formStage,
    paletteId: "default",
    rarity: "common",
    traits: { headGear: "none", tailBack: "none", auraWing: "none", eyes: "default", effect: "none", ...traits },
    archetype: "test",
  };
}

function bounds(px: Uint8ClampedArray) {
  let minX = 64, maxX = -1, minY = 64, maxY = -1;
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++)
      if (px[(y * 64 + x) * 4 + 3] > 0) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
  return { w: maxX - minX + 1, h: maxY - minY + 1, maxY };
}

/** 흰 날개 깃털 색이 있는 픽셀 수 */
function wingPixels(px: Uint8ClampedArray) {
  let n = 0;
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] && px[i] === 255 && px[i + 1] === 255 && px[i + 2] === 255) n++;
  return n;
}

describe("Form I is a winged egg for all 15 species", () => {
  it("is an egg with little wings: wider than tall only because of the wings, smaller than the grown pet", () => {
    for (const sp of SPECIES) {
      const egg = bounds(composePetFrame(genome(sp, 1), NO_WEARABLES, "idle", 0));
      const grown = bounds(composePetFrame(genome(sp, 2), NO_WEARABLES, "idle", 0));
      expect(egg.h).toBeLessThan(grown.h + 6);
      expect(egg.w).toBeGreaterThan(30); // 날개가 양옆으로 나와 있음
      expect(wingPixels(composePetFrame(genome(sp, 1), NO_WEARABLES, "idle", 0))).toBeGreaterThan(10);
    }
  });

  it("each species egg has its own shell (colours and markings)", () => {
    const keys = SPECIES.map((sp) => key(composePetFrame(genome(sp, 1), NO_WEARABLES, "idle", 0)));
    expect(new Set(keys).size).toBe(SPECIES.length);
  });

  it("wings flap: walk and happy frames all differ, rest folds the wings", () => {
    for (const sp of SPECIES) {
      for (const st of ["walk", "happy"] as AnimState[]) {
        const frames = [0, 1, 2, 3].map((f) => key(composePetFrame(genome(sp, 1), NO_WEARABLES, st, f)));
        expect(new Set(frames).size, `${sp} ${st}`).toBeGreaterThanOrEqual(3);
      }
      // 걷는 중 날갯짓 프레임에서 붕 떠오른다
      const ground = bounds(composePetFrame(genome(sp, 1), NO_WEARABLES, "walk", 0)).maxY;
      const flap = bounds(composePetFrame(genome(sp, 1), NO_WEARABLES, "walk", 1)).maxY;
      expect(flap).toBeLessThan(ground);
    }
  });

  it("has no face: eye traits, blink and face wearables change nothing", () => {
    for (const sp of SPECIES) {
      const base = composePetFrame(genome(sp, 1), NO_WEARABLES, "idle", 0);
      expect(key(composePetFrame(genome(sp, 1, { eyes: "sleepy" }), NO_WEARABLES, "idle", 0))).toBe(key(base));
      expect(key(composePetFrame(genome(sp, 1), NO_WEARABLES, "idle", 0, "front", { blink: true }))).toBe(key(base));
      expect(key(composePetFrame(genome(sp, 1), { ...NO_WEARABLES, face: "glasses_round" }, "idle", 0))).toBe(key(base));
    }
  });

  it("does not add tail or aura-wing traits on top of its own wings", () => {
    const plain = key(composePetFrame(genome("fox", 1), NO_WEARABLES, "idle", 0));
    expect(key(composePetFrame(genome("fox", 1, { tailBack: "tail_2" }), NO_WEARABLES, "idle", 0))).toBe(plain);
    expect(key(composePetFrame(genome("fox", 1, { auraWing: "wing_1" }), NO_WEARABLES, "idle", 0))).toBe(plain);
  });

  it("every facing is drawable and 3/4 views are real turns", () => {
    for (const sp of SPECIES) {
      for (const facing of ["front", "back", "left", "right", "front_right", "back_left"] as FacingDirection[]) {
        expect(bounds(composePetFrame(genome(sp, 1), NO_WEARABLES, "idle", 0, facing)).w).toBeGreaterThan(15);
      }
      const front = key(composePetFrame(genome(sp, 1), NO_WEARABLES, "idle", 0, "front"));
      expect(key(composePetFrame(genome(sp, 1), NO_WEARABLES, "idle", 0, "front_right"))).not.toBe(front);
    }
  });

  it("3D voxel egg: the body is carved without wings (no thick wing slab) and matches the wingless sprites", () => {
    const pack = (a: Uint8ClampedArray) => {
      const o = new Uint32Array(64 * 64);
      for (let i = 0; i < 64 * 64; i++) if (a[i * 4 + 3]) o[i] = (a[i * 4] | (a[i * 4 + 1] << 8) | (a[i * 4 + 2] << 16) | (255 << 24)) >>> 0;
      return o;
    };
    for (const sp of SPECIES) {
      const g = genome(sp, 1);
      const m = buildPetVoxels(g, NO_WEARABLES);
      for (const view of ["front", "right", "back"] as const) {
        const sprite = pack(composePetFrame(g, NO_WEARABLES, "idle", 0, view, { eggWings: false }));
        const proj = projectVoxelModel(m, view);
        let shape = 0;
        for (let i = 0; i < sprite.length; i++) if (!!sprite[i] !== !!proj[i]) shape++;
        expect(shape, `${sp} ${view}`).toBe(0);
      }
    }
  });

  it("the spirit egg floats and keeps its halo", () => {
    const spirit = bounds(composePetFrame(genome("spirit", 1), NO_WEARABLES, "idle", 0));
    const fox = bounds(composePetFrame(genome("fox", 1), NO_WEARABLES, "idle", 0));
    expect(spirit.maxY).toBeLessThan(fox.maxY);
    expect(spirit.h).toBeGreaterThan(fox.h);
  });
});

describe("egg wing layout for the 3D renderer", () => {
  it("roots sit on the egg's left and right edges at the same row the sprites use", () => {
    for (const sp of SPECIES) {
      const lay = eggWingLayout(sp);
      const body = composePetFrame(genome(sp, 1), NO_WEARABLES, "idle", 0, "front", { eggWings: false });
      const at = (x: number, y: number) => body[(y * 64 + x) * 4 + 3] > 0;
      expect(at(lay.leftRootX, lay.rootY)).toBe(true);
      expect(at(lay.leftRootX - 3, lay.rootY)).toBe(false); // 1px 윤곽선 바깥
      expect(at(lay.rightRootX, lay.rootY)).toBe(true);
      expect(at(lay.rightRootX + 3, lay.rootY)).toBe(false);
      expect(at(32, lay.bottomRow)).toBe(true);
      expect(at(32, lay.bottomRow + 2)).toBe(false);
    }
  });
});
