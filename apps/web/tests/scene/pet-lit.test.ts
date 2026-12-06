import { describe, it, expect } from "vitest";
import { GRID_SIZE, litFrameKey, type PetGenome } from "@respec/pixel-engine";
import { getPetLitProvider, KIND_FEATURE, KIND_SELOUT, KIND_SHADED, litStep, packLitFrame } from "@/scene/petLit";

const genome = (species: string): PetGenome =>
  ({
    species,
    formStage: 1,
    paletteId: "default",
    rarity: "common",
    traits: { headGear: "none", tailBack: "tail_1", auraWing: "none", eyes: "default", effect: "none" },
    archetype: "default",
  }) as PetGenome;
const W = { head: null, face: null, back: null };
const N = GRID_SIZE;

describe("lit band steps (W6 thresholds)", () => {
  it("maps n·l to deep / shadow / base / highlight", () => {
    expect(litStep(-0.5, 0, 0)).toBe(0);
    expect(litStep(0.1, 0, 0)).toBe(1);
    expect(litStep(0.6, 0, 0)).toBe(2);
    expect(litStep(0.95, 0, 0)).toBe(3);
  });

  const all4 = (v: number, o?: { luma?: number; nearFeature?: boolean }) =>
    new Set([litStep(v, 0, 0, o), litStep(v, 1, 0, o), litStep(v, 0, 1, o), litStep(v, 1, 1, o)]);

  it("dithers only inside a narrow ±0.008 strip at the deep|shadow and shadow|base edges", () => {
    expect(all4(0.32)).toEqual(new Set([1, 2]));
    expect(all4(-0.1)).toEqual(new Set([0, 1]));
    expect(all4(0.335)).toEqual(new Set([2])); // outside the narrowed strip
    expect(all4(0.4)).toEqual(new Set([2]));
  });

  it("never dithers at highlight↔base, on pale colours, or next to face features", () => {
    expect(all4(0.88).size).toBe(1);
    expect(all4(0.879).size).toBe(1);
    expect(all4(0.32, { luma: 0.8 }).size).toBe(1);
    expect(all4(0.32, { nearFeature: true }).size).toBe(1);
  });
});

describe("GPU packing of W6 lit frames", () => {
  const prov = getPetLitProvider(genome("panda"), W);
  const key = litFrameKey(genome("panda"), W, "idle", 0, "right");
  const f = prov.set.frames.get(key)!;

  it("flips rows (texture v=0 = bottom) and keeps kinds, palette rows and selout colours", () => {
    const p = packLitFrame(f, false);
    let shaded = 0;
    let sel = 0;
    let feat = 0;
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const si = y * N + x;
        const di = (N - 1 - y) * N + x;
        if (f.rgba[si * 4 + 3] < 128) {
          expect(p.a[di * 4 + 3]).toBe(0);
          continue;
        }
        const kind = p.a[di * 4 + 3];
        if (f.selout[si]) {
          sel++;
          expect(kind).toBe(KIND_SELOUT);
          expect(p.b[di * 4]).toBe(f.selout[si] & 255);
          expect(p.b[di * 4 + 2]).toBe((f.selout[si] >>> 16) & 255);
        } else if (f.maps.feature[si]) {
          feat++;
          expect(kind).toBe(KIND_FEATURE);
        } else {
          shaded++;
          expect(kind).toBe(KIND_SHADED);
          expect(p.b[di * 4 + 3]).toBe(f.index[si]);
          expect(p.a[di * 4]).toBe(f.maps.normal[si * 4]);
        }
      }
    expect(shaded).toBeGreaterThan(200);
    expect(sel).toBeGreaterThan(20);
    expect(feat).toBeGreaterThan(0);
  });

  it("mirrors left from right with normal.x negated", () => {
    const m = packLitFrame(f, true);
    const n = packLitFrame(f, false);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const a = (y * N + x) * 4;
        const b = (y * N + (N - 1 - x)) * 4;
        expect(m[`a`][a + 3]).toBe(n.a[b + 3]);
        if (n.a[b + 3] === KIND_SHADED && n.b[b + 3] !== 0) {
          expect(Math.abs(m.a[a] - (255 - n.a[b]))).toBe(0);
          expect(m.a[a + 1]).toBe(n.a[b + 1]);
        }
      }
  });

  it("provides lit maps for all 8 facings and mirrors diagonal left facings with normal.x negated", () => {
    for (const facing of ["front", "back", "right", "left", "front_right", "front_left", "back_right", "back_left"] as const) {
      expect(prov.frame("idle", 0, facing, false), facing).not.toBeNull();
    }
    expect(prov.frame("walk", 3, "left", false)).not.toBeNull();
    const fr = prov.frame("idle", 0, "front_right", false)!;
    const fl = prov.frame("idle", 0, "front_left", false)!;
    let checked = 0;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const a = (y * N + x) * 4;
        const b = (y * N + (N - 1 - x)) * 4;
        if (fr.a[b + 3] === KIND_SHADED && fr.b[b + 3] !== 0) {
          expect(fl.a[a]).toBe(255 - fr.a[b]);
          expect(fl.a[a + 1]).toBe(fr.a[b + 1]);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(200);
    expect(prov.rampRows).toBe(prov.set.ramps.height);
    expect(prov.set.missing).toBe(0);
  });

  it("is cached per look", () => {
    expect(getPetLitProvider(genome("panda"), W)).toBe(prov);
    expect(getPetLitProvider(genome("koala"), W)).not.toBe(prov);
  });
});
