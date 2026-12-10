import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { insetShift, panTargetFor } from "@/scene/village/pixelPipeline";
import { petScaleFor } from "@/scene/village/villagePets";
import { ROOM_DENSITY, VILLAGE_DENSITY, worldUnitsPerPixel } from "@/scene/village/density";
import { scale2x } from "@/scene/village/pixelArt";

describe("village pixel density", () => {
  it("is 32 RT px per tile in the village and rooms; one RT px = 1/32 world unit", () => {
    expect(VILLAGE_DENSITY).toBe(32);
    expect(ROOM_DENSITY).toBe(32);
    expect(worldUnitsPerPixel(VILLAGE_DENSITY)).toBeCloseTo(1 / 32);
  });

  it("pet group scale: 1 sprite px = 1.25 RT px (64-px sprite = 2.5 tiles at 32 px/tile)", () => {
    const SPRITE_WORLD_SIZE = 1.66;
    expect(SPRITE_WORLD_SIZE * petScaleFor(32)).toBeCloseTo(2.5);
    expect(SPRITE_WORLD_SIZE * petScaleFor(16)).toBeCloseTo(5);
    // typical body is ~42 px tall → ≈1.3 tiles at 32 px/tile
    expect(42 / VILLAGE_DENSITY).toBeGreaterThan(1.25);
    expect(42 / VILLAGE_DENSITY).toBeLessThan(1.5);
  });

  it("Scale2x doubles size, keeps flat areas flat and rounds a diagonal step", () => {
    const W = 0xff0000ff;
    const K = 0xff000000;
    // 3x3: K in the top-left L shape, W elsewhere
    const px = [K, K, W, K, W, W, W, W, W];
    const data = new Uint8ClampedArray(new Uint32Array(px).buffer);
    const out = new Uint32Array(scale2x(data, 3, 3).buffer);
    expect(out.length).toBe(36);
    // centre pixel (W) whose up and left neighbours are K gets its top-left sub-pixel filled with K
    expect(out[2 * 6 + 2]).toBe(K);
    expect(out[2 * 6 + 3]).toBe(W);
    // bottom-right corner stays W
    expect(out[5 * 6 + 5]).toBe(W);
  });
});

describe("viewport insets (full-bleed canvas under floating panels)", () => {
  it("shifts the view so the target lands at the centre of the visible area", () => {
    const pitch = (54 * Math.PI) / 180;
    const W = 1440;
    const H = 900;
    const insets = { top: 60, right: 400, bottom: 90, left: 72 };
    const upp = 0.03; // world units per CSS px
    const s = insetShift(insets, upp);
    const viewH = H * upp;
    const c = new THREE.OrthographicCamera((-viewH * (W / H)) / 2, (viewH * (W / H)) / 2, viewH / 2, -viewH / 2, 0.1, 200);
    const target = new THREE.Vector3(2, 0, -1);
    c.position.set(target.x, Math.sin(pitch) * 40, target.z + Math.cos(pitch) * 40);
    c.lookAt(target);
    c.updateMatrixWorld();
    const e = c.matrixWorld.elements;
    c.position.x -= e[0] * s.right + e[4] * s.up;
    c.position.y -= e[1] * s.right + e[5] * s.up;
    c.position.z -= e[2] * s.right + e[6] * s.up;
    c.updateMatrixWorld();
    const ndc = target.clone().project(c);
    const px = ((ndc.x + 1) / 2) * W;
    const py = ((1 - ndc.y) / 2) * H;
    expect(px).toBeCloseTo(insets.left + (W - insets.left - insets.right) / 2, 4);
    expect(py).toBeCloseTo(insets.top + (H - insets.top - insets.bottom) / 2, 4);
  });
});

describe("panToPet framing (orthographic)", () => {
  it("places the body centre at the requested screen height and horizontally centred", () => {
    const pitch = (54 * Math.PI) / 180;
    const cam = { x: 1.5, y: 0, z: -2, yaw: 0.2, dist: 40 };
    const viewH = 20; // world units visible vertically
    const aspect = 390 / 844;
    const p = { x: -4.2, y: 1.1, z: 3.3 }; // pet body centre (above the ground)
    for (const ratio of [0.45, 0.3, 0.6]) {
      const t = panTargetFor(cam, p, ratio, pitch, viewH);
      const c = new THREE.OrthographicCamera((-viewH * aspect) / 2, (viewH * aspect) / 2, viewH / 2, -viewH / 2, 0.1, 200);
      const cp = Math.cos(pitch);
      c.position.set(t.x + Math.sin(cam.yaw) * cp * cam.dist, cam.y + Math.sin(pitch) * cam.dist, t.z + Math.cos(cam.yaw) * cp * cam.dist);
      c.lookAt(t.x, cam.y, t.z);
      c.updateMatrixWorld();
      c.updateProjectionMatrix();
      const ndc = new THREE.Vector3(p.x, p.y, p.z).project(c);
      expect(ndc.x).toBeCloseTo(0, 6);
      // screen y ratio from the top = (1 - ndc.y) / 2
      expect((1 - ndc.y) / 2).toBeCloseTo(ratio, 6);
    }
  });
});
