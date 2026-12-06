import { describe, it, expect, beforeEach } from "vitest";
import * as THREE from "three";
import type { AnimState, PetGenome, PetWearables } from "@respec/pixel-engine";
import {
  ATLAS_CELL_COUNT,
  ATLAS_H,
  ATLAS_W,
  atlasCellIndex,
  atlasCellRect,
  getPetLitPerfStats,
  packPetLitAtlasData,
  resetPetLitPerfStats,
} from "@/scene/petLit";
import {
  createUnlitPetMaterial,
  MAX_PET_LAMPS,
  PetActor,
  type WanderBounds,
} from "@/scene/petBillboard";
import type { TextureRegistry } from "@/scene/textures";

const SAMPLE_GENOME: PetGenome = {
  species: "fox",
  formStage: 2,
  paletteId: "aurora",
  rarity: "rare",
  traits: {
    headGear: "halo_crown",
    tailBack: "tail_2",
    auraWing: "wing_1",
    eyes: "mystic",
    effect: "starlight",
  },
  archetype: "test",
};

const SAMPLE_WEARABLES: PetWearables = {
  head: "hat_beret",
  face: "glasses_round",
  back: "cape_star",
};

const MOCK_TEXTURES = {
  getMaterialTexture: () => new THREE.Texture(),
} as unknown as TextureRegistry;

describe("per-pet lit atlas and single-pass unlit shader", () => {
  beforeEach(() => {
    resetPetLitPerfStats();
  });

  it("assigns 80 distinct, non-overlapping normalized UV rects across all states and 5 unmirrored facings", () => {
    const seen = new Set<number>();
    const rects = new Set<string>();
    const defs: [AnimState, number, boolean][] = [
      ["idle", 0, false],
      ["idle", 1, false],
      ["idle", 0, true],
      ["idle", 1, true],
      ["walk", 0, false],
      ["walk", 1, false],
      ["walk", 2, false],
      ["walk", 3, false],
      ["talk", 0, false],
      ["talk", 1, false],
      ["happy", 0, false],
      ["happy", 1, false],
      ["happy", 2, false],
      ["happy", 3, false],
      ["rest", 0, false],
      ["rest", 1, false],
    ];
    for (const facing of ["front", "back", "right", "front_right", "back_right"] as const) {
      for (const [state, idx, blink] of defs) {
        const cell = atlasCellIndex(state, idx, facing, blink);
        expect(cell).toBeGreaterThanOrEqual(0);
        expect(cell).toBeLessThan(ATLAS_CELL_COUNT);
        seen.add(cell);
        const r = atlasCellRect(cell);
        expect(r[0]).toBeGreaterThanOrEqual(0);
        expect(r[1]).toBeGreaterThanOrEqual(0);
        expect(r[0] + r[2]).toBeLessThanOrEqual(1.0001);
        expect(r[1] + r[3]).toBeLessThanOrEqual(1.0001);
        rects.add(r.map((v) => v.toFixed(4)).join(","));
      }
    }
    expect(seen.size).toBe(ATLAS_CELL_COUNT);
    expect(rects.size).toBe(ATLAS_CELL_COUNT);
  });

  it("packs all 80 lit frames into 512x640 RGBA/litA/litB buffers + ramp LUT", () => {
    const packed = packPetLitAtlasData(SAMPLE_GENOME, SAMPLE_WEARABLES);
    expect(packed.width).toBe(ATLAS_W);
    expect(packed.height).toBe(ATLAS_H);
    expect(ATLAS_CELL_COUNT).toBe(80);
    expect(packed.color.length).toBe(ATLAS_W * ATLAS_H * 4);
    expect(packed.litA.length).toBe(ATLAS_W * ATLAS_H * 4);
    expect(packed.litB.length).toBe(ATLAS_W * ATLAS_H * 4);
    expect(packed.rampRows).toBeGreaterThanOrEqual(4);
    expect(packed.topRatios.length).toBe(ATLAS_CELL_COUNT);
    for (let i = 0; i < ATLAS_CELL_COUNT; i++) {
      expect(packed.topRatios[i]).toBeGreaterThan(0.4);
      expect(packed.widthRatios[i]).toBeGreaterThan(0.1);
    }
  });

  it("uses single-pass unlit ShaderMaterial supporting 4 lamp lights with no PBR double lighting", () => {
    const tex = new THREE.DataTexture(new Uint8Array(64 * 64 * 4), 64, 64);
    const mat = createUnlitPetMaterial(tex);
    expect(mat).toBeInstanceOf(THREE.ShaderMaterial);
    expect(mat).not.toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(mat.uniforms.uLampDir.value).toHaveLength(MAX_PET_LAMPS);
    expect(mat.uniforms.uLampCol.value).toHaveLength(MAX_PET_LAMPS);
    expect(mat.fragmentShader).toContain("#include <colorspace_fragment>");
    expect(mat.fragmentShader).toContain("uMirror");
    expect(mat.fragmentShader).toContain("uFrameRect");
    mat.dispose();
    tex.dispose();
  });

  it("uploads 0 textures when switching animation frames across all 8 facings via PetLitAtlas", () => {
    const bounds: WanderBounds = {
      mode: "room",
      minX: -3,
      maxX: 3,
      minZ: -3,
      maxZ: 3,
      blockedTiles: new Set(),
    };
    const actor = new PetActor(
      { id: 77, name: "아틀라스", genome: SAMPLE_GENOME, wearables: SAMPLE_WEARABLES, bondLevel: 9 },
      MOCK_TEXTURES,
      0,
      1,
      bounds
    );
    expect(actor.facings8).toBe(true);
    expect(actor.hitMesh.material).toBeInstanceOf(THREE.ShaderMaterial);
    expect(actor.hitMesh.customDepthMaterial).toBeInstanceOf(THREE.MeshDepthMaterial);

    actor.buildLitAtlasNow();
    actor.setLit(true);
    resetPetLitPerfStats();

    // Exercise walk + happy + talk across all 8 facings (cardinals + 3/4 diagonals, including mirrors)
    const states: AnimState[] = ["idle", "walk", "happy", "talk", "rest"];
    const yaws = [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4, Math.PI, -(3 * Math.PI) / 4, -Math.PI / 2, -Math.PI / 4];
    for (const s of states) {
      actor.setPose(s);
      for (const y of yaws) {
        actor.faceToward(Math.sin(y) * 3, Math.cos(y) * 3);
        for (let step = 0; step < 5; step++) {
          actor.update(0.18, 0, bounds, "night", [actor]);
        }
      }
    }

    const stats = getPetLitPerfStats();
    expect(stats.frameSwitches).toBeGreaterThan(5);
    expect(stats.texUploads).toBe(0);

    actor.dispose();
  });
});
