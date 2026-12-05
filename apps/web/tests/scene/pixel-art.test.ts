import { describe, it, expect } from "vitest";
import { composePetFrame, GRID_SIZE, supportsDiagonalFacings, type PetGenome } from "@respec/pixel-engine";
import { quantizeZoom, snapToTexelGrid, texelSize } from "@/scene/village/pixelPipeline";
import {
  breathOffset,
  FACING8_ORDER,
  relativeYaw,
  resolveFacing8,
  snapToPixels,
  toFacing4,
  turnScaleAt,
  TURN_HALF_SEC,
  TURN_MIN_SCALE,
} from "@/scene/petMotion";

const DEG = Math.PI / 180;

describe("pixel pipeline math", () => {
  it("quantizeZoom picks an integer upscale and the exact half height for the density", () => {
    const q = quantizeZoom(9.4, 1800, 16);
    expect(Number.isInteger(q.k)).toBe(true);
    // 1 RT px == 1/16 world unit exactly at the target plane
    expect((1800 / q.k) / (2 * q.halfH)).toBeCloseTo(16, 9);
    expect(quantizeZoom(1000, 100, 16).k).toBe(1); // never below 1
  });

  it('quantizeZoom "out" steps out only when the nearest scale would crop more than 8%', () => {
    // exact k = 2.6 → nearest 3 crops 15% → out picks 2
    expect(quantizeZoom(900 / (2 * 2.6 * 16), 900, 16, "out").k).toBe(2);
    // exact k = 2.9 → nearest 3 crops 3% → keep 3
    expect(quantizeZoom(900 / (2 * 2.9 * 16), 900, 16, "out").k).toBe(3);
  });

  it("texelSize is world height per RT pixel", () => {
    expect(texelSize(10, 320)).toBeCloseTo(1 / 16, 12);
  });

  it("snapToTexelGrid lands on whole texels along right/up and reports the opposite remainder", () => {
    const right = { x: Math.cos(0.3), y: 0, z: -Math.sin(0.3) };
    // orthonormal camera basis: yaw 0.3, pitch 0.8
    const p = 0.8;
    const u = { x: Math.sin(0.3) * Math.sin(p), y: Math.cos(p), z: Math.cos(0.3) * Math.sin(p) };
    const texel = 1 / 16;
    const pos = { x: 3.1234, y: 20.987, z: -7.4321 };
    const r = snapToTexelGrid(pos, right, u, texel);
    const a = (r.pos.x * right.x + r.pos.y * right.y + r.pos.z * right.z) / texel;
    const b = (r.pos.x * u.x + r.pos.y * u.y + r.pos.z * u.z) / texel;
    expect(Math.abs(a - Math.round(a))).toBeLessThan(1e-6);
    expect(Math.abs(b - Math.round(b))).toBeLessThan(1e-6);
    const a0 = (pos.x * right.x + pos.y * right.y + pos.z * right.z) / texel;
    expect(r.offset[0]).toBeCloseTo(-(Math.round(a0) - a0), 9);
    expect(Math.abs(r.offset[0])).toBeLessThanOrEqual(0.5);
    expect(Math.abs(r.offset[1])).toBeLessThanOrEqual(0.5);
  });

  it("a camera moving by whole texels keeps the same remainder (no pixel creep)", () => {
    const right = { x: 1, y: 0, z: 0 };
    const up = { x: 0, y: 1, z: 0 };
    const t = 1 / 16;
    const a = snapToTexelGrid({ x: 1.01, y: 2.02, z: 0 }, right, up, t);
    const b = snapToTexelGrid({ x: 1.01 + 5 * t, y: 2.02 - 3 * t, z: 0 }, right, up, t);
    expect(b.offset[0]).toBeCloseTo(a.offset[0], 9);
    expect(b.offset[1]).toBeCloseTo(a.offset[1], 9);
    expect(b.pos.x - a.pos.x).toBeCloseTo(5 * t, 9);
  });
});

describe("8-way facing", () => {
  it("relativeYaw is 0 toward the camera and +90° toward screen-right", () => {
    expect(relativeYaw(0, 0)).toBeCloseTo(0);
    expect(relativeYaw(Math.PI / 2, 0)).toBeCloseTo(Math.PI / 2);
  });

  it("selects round(rel/45°) mod 8", () => {
    FACING8_ORDER.forEach((f, i) => {
      const rel = i * 45 * DEG;
      expect(resolveFacing8(Math.atan2(Math.sin(rel), Math.cos(rel)))).toBe(f);
    });
    expect(resolveFacing8(30 * DEG)).toBe("front_right");
    expect(resolveFacing8(-170 * DEG)).toBe("back");
  });

  it("keeps the current facing within the 10° hysteresis band, switches beyond it", () => {
    // boundary between front (0°) and front_right (45°) is 22.5°
    expect(resolveFacing8(30 * DEG, "front")).toBe("front"); // 30 < 22.5+10
    expect(resolveFacing8(34 * DEG, "front")).toBe("front_right");
    expect(resolveFacing8(14 * DEG, "front_right")).toBe("front_right"); // 45-14=31 < 32.5
    expect(resolveFacing8(10 * DEG, "front_right")).toBe("front");
    // wrap-around near ±180°
    expect(resolveFacing8(170 * DEG, "back")).toBe("back");
    expect(resolveFacing8(-170 * DEG, "back")).toBe("back");
  });

  it("collapses diagonals to sides for 4-dir species", () => {
    expect(toFacing4("front_right")).toBe("right");
    expect(toFacing4("back_left")).toBe("left");
    expect(toFacing4("back")).toBe("back");
  });
});

describe("turn transition timing", () => {
  it("squashes to 0.6 over 80 ms, swaps at 80 ms, is back to 1 at 160 ms", () => {
    expect(turnScaleAt(0)).toEqual({ scaleX: 1, swapped: false, done: false });
    const mid = turnScaleAt(TURN_HALF_SEC / 2);
    expect(mid.scaleX).toBeCloseTo(1 - (1 - TURN_MIN_SCALE) / 2);
    expect(mid.swapped).toBe(false);
    const at = turnScaleAt(TURN_HALF_SEC + 1e-6);
    expect(at.swapped).toBe(true);
    expect(at.scaleX).toBeCloseTo(TURN_MIN_SCALE, 3);
    expect(turnScaleAt(TURN_HALF_SEC * 1.5).scaleX).toBeCloseTo(0.8);
    expect(turnScaleAt(2 * TURN_HALF_SEC)).toEqual({ scaleX: 1, swapped: true, done: true });
    expect(TURN_HALF_SEC).toBeCloseTo(0.08);
    expect(TURN_MIN_SCALE).toBeCloseTo(0.6);
  });

  it("bob and breathing move in whole sprite pixels", () => {
    const px = 1.66 / 64;
    expect(snapToPixels(0.05, px) / px).toBe(2);
    expect(breathOffset(0.1)).toBe(0);
    expect(breathOffset(1.3)).toBe(1);
    expect(breathOffset(2.5)).toBe(0);
  });
});

describe("pixel-engine 3/4 views (prototype)", () => {
  const genome = (species: string, formStage: 1 | 2 | 3 = 1): PetGenome =>
    ({
      species,
      formStage,
      paletteId: "default",
      rarity: "common",
      traits: { headGear: "none", tailBack: "tail_1", auraWing: "none", eyes: "default", effect: "none" },
      archetype: "default",
    }) as PetGenome;
  const w = { head: null, face: null, back: null };
  const same = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.length === b.length && a.every((v, i) => v === b[i]);
  const mirror = (a: Uint8ClampedArray) => {
    const out = new Uint8ClampedArray(a.length);
    for (let y = 0; y < GRID_SIZE; y++)
      for (let x = 0; x < GRID_SIZE; x++)
        for (let c = 0; c < 4; c++) out[(y * GRID_SIZE + x) * 4 + c] = a[(y * GRID_SIZE + (GRID_SIZE - 1 - x)) * 4 + c];
    return out;
  };

  it("only panda and spirit have diagonal art", () => {
    expect(supportsDiagonalFacings("panda")).toBe(true);
    expect(supportsDiagonalFacings("spirit")).toBe(true);
    expect(supportsDiagonalFacings("koala")).toBe(false);
  });

  it("panda/spirit diagonals are distinct 3/4 frames and mirror left↔right", () => {
    for (const sp of ["panda", "spirit"]) {
      for (const st of [1, 2, 3] as const) {
        const g = genome(sp, st);
        const front = composePetFrame(g, w, "idle", 0, "front");
        const side = composePetFrame(g, w, "idle", 0, "right");
        const fr = composePetFrame(g, w, "idle", 0, "front_right");
        const fl = composePetFrame(g, w, "idle", 0, "front_left");
        const br = composePetFrame(g, w, "idle", 0, "back_right");
        const bl = composePetFrame(g, w, "idle", 0, "back_left");
        expect(same(fr, front)).toBe(false);
        expect(same(fr, side)).toBe(false);
        expect(same(fl, mirror(fr))).toBe(true);
        expect(same(bl, mirror(br))).toBe(true);
      }
    }
  });

  it("other species fall back to the side view for diagonals, and 4-dir frames are unchanged", () => {
    const g = genome("koala");
    expect(same(composePetFrame(g, w, "idle", 0, "front_right"), composePetFrame(g, w, "idle", 0, "right"))).toBe(true);
    expect(same(composePetFrame(g, w, "idle", 0, "back_left"), composePetFrame(g, w, "idle", 0, "left"))).toBe(true);
  });

  it("blink closes the eyes without changing the silhouette", () => {
    const g = genome("panda");
    const open = composePetFrame(g, w, "idle", 0, "front");
    const shut = composePetFrame(g, w, "idle", 0, "front", { blink: true });
    expect(same(open, shut)).toBe(false);
    for (let i = 3; i < open.length; i += 4) expect(open[i] > 0).toBe(shut[i] > 0);
  });
});
