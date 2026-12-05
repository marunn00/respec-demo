import { describe, it, expect } from "vitest";
import { breathOffset, motionDeform, NO_DEFORM, pixelAlignOffset } from "@/scene/petMotion";

const base = { frameIndex: 0, hopPhase: 0, rel: 0, t: 0, reducedMotion: false };

describe("motion volume (whole-pixel deformations)", () => {
  it("walk leans one pixel into the screen direction of travel, not when walking toward the camera", () => {
    expect(motionDeform({ ...base, state: "walk", rel: Math.PI / 2 }).shear).toBe(1);
    expect(motionDeform({ ...base, state: "walk", rel: -Math.PI / 2 }).shear).toBe(-1);
    expect(motionDeform({ ...base, state: "walk", rel: 0 }).shear).toBe(0);
    expect(motionDeform({ ...base, state: "walk", rel: Math.PI }).shear).toBe(0);
  });

  it("walk squashes a pixel on contact frames only, with ears trailing the lean", () => {
    const contact = motionDeform({ ...base, state: "walk", rel: Math.PI / 2, frameIndex: 2 });
    const pass = motionDeform({ ...base, state: "walk", rel: Math.PI / 2, frameIndex: 1 });
    expect(contact.squash).toBe(-1);
    expect(contact.wobX).toBe(-1);
    expect(pass.squash).toBe(0);
    expect(pass.wobX).toBe(0);
  });

  it("hops squash before take-off and on landing, stretch at the apex, ears lag in between", () => {
    expect(motionDeform({ ...base, state: "happy", hopPhase: 0.05 }).squash).toBe(-1); // anticipation
    expect(motionDeform({ ...base, state: "happy", hopPhase: Math.PI / 2 }).squash).toBe(1); // apex
    expect(motionDeform({ ...base, state: "happy", hopPhase: Math.PI - 0.05 }).squash).toBe(-1); // landing
    const rising = motionDeform({ ...base, state: "happy", hopPhase: 0.5 });
    const falling = motionDeform({ ...base, state: "happy", hopPhase: Math.PI - 0.5 });
    expect(rising.wobY).toBe(-1);
    expect(falling.wobY).toBe(1);
  });

  it("idle ears follow the breath half a beat late, one pixel at most", () => {
    const values = new Set<number>();
    for (let t = 0; t < 4.8; t += 0.05) values.add(motionDeform({ ...base, state: "idle", t }).wobY);
    expect([...values].every((v) => Math.abs(v) <= 1)).toBe(true);
    expect(values.has(-1) || values.has(1)).toBe(true);
    // breath moves the whole body in integer pixels
    expect(breathOffset(-0.1)).toBe(1);
  });

  it("reduced motion disables every deformation; rest has none", () => {
    expect(motionDeform({ ...base, state: "walk", rel: 1.5, reducedMotion: true })).toEqual(NO_DEFORM);
    expect(motionDeform({ ...base, state: "rest" })).toEqual(NO_DEFORM);
  });

  it("all deformations are whole pixels", () => {
    for (const state of ["idle", "walk", "talk", "happy", "rest"] as const)
      for (let i = 0; i < 40; i++) {
        const d = motionDeform({ ...base, state, frameIndex: i, hopPhase: i * 0.3, rel: i * 0.4 - 3, t: i * 0.17 });
        for (const v of [d.shear, d.squash, d.wobX, d.wobY]) expect(Number.isInteger(v)).toBe(true);
      }
  });
});

describe("pixel alignment", () => {
  const texel = 1 / 32;
  it("moves a coordinate onto the nearest RT pixel boundary (even RT)", () => {
    for (const c of [0.013, 1.234, -2.718, 5]) {
      const o = pixelAlignOffset(c, texel, false);
      expect(Math.abs(o)).toBeLessThanOrEqual(texel / 2 + 1e-12);
      const k = (c + o) / texel;
      expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-9);
    }
  });

  it("uses half-texel boundaries for an odd RT size", () => {
    const o = pixelAlignOffset(0.3, texel, true);
    const k = (0.3 + o) / texel - 0.5;
    expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-9);
  });
});
