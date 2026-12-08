import { afterAll, beforeAll, describe, it, expect, vi } from "vitest";
import * as THREE from "three";
import { DIAGONAL_SPECIES, type PetGenome, type SpeciesId } from "@respec/pixel-engine";
import {
  computeBondGlow,
  idleBreathSquash,
  landingBounceAt,
  motionDeform,
  NO_DEFORM,
  sleepChestRise,
} from "@/scene/petMotion";
import { PetActor, type WanderBounds } from "@/scene/petBillboard";
import { VillagePets } from "@/scene/village/villagePets";
import { buildVillageLayout } from "@/scene/village/layout";
import { stairDir, tileToWorld } from "@/scene/village/terrain";
import {
  buildContextPropMesh,
  furnitureLandingScaleAt,
  resolveContextProps,
  seatSpecForItem,
} from "@/scene/furniture3d";
import { findDecorWaitTile, RoomWorld } from "@/scene/village/rooms";
import { resolveLightingState } from "@/scene/clock";
import type { Bursts } from "@/scene/village/effects";
import type { TextureRegistry } from "@/scene/textures";
import type { VillagePetInput } from "@/lib/contracts";

const gAny = globalThis as { document?: unknown };
const hadDoc = "document" in gAny;
const prevDoc = gAny.document;

beforeAll(() => {
  if (typeof gAny.document === "undefined") {
    gAny.document = {
      createElement: () => {
        const cv: {
          width: number;
          height: number;
          getContext: () => Record<string, unknown>;
        } = {
          width: 64,
          height: 64,
          getContext: () => ({
            imageSmoothingEnabled: false,
            font: "",
            textAlign: "center",
            textBaseline: "middle",
            fillStyle: "#000000",
            fillRect: () => {},
            fillText: () => {},
            clearRect: () => {},
            drawImage: () => {},
            measureText: (txt: string) => ({ width: txt.length * 8 }),
            createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
            getImageData: (_x: number, _y: number, w: number, h: number) => ({
              data: new Uint8ClampedArray(w * h * 4),
              width: w,
              height: h,
            }),
            putImageData: () => {},
          }),
        };
        return cv;
      },
    };
  }
});

afterAll(() => {
  if (hadDoc) gAny.document = prevDoc;
  else delete gAny.document;
});

const MOCK_TEXTURES = {
  getMaterialTexture: () => new THREE.Texture(),
  getFloorTexture: () => new THREE.Texture(),
  getWallTexture: () => new THREE.Texture(),
  getSkyWindowTexture: () => new THREE.CanvasTexture({ width: 16, height: 16 } as unknown as HTMLCanvasElement),
  updateSkyWindowTexture: () => {},
} as unknown as TextureRegistry;

const DAY_LIGHT = resolveLightingState(new Date(2026, 5, 1, 13, 0, 0), "day");

const ALL_SPECIES: readonly SpeciesId[] = [
  "panda",
  "deer",
  "penguin",
  "koala",
  "axolotl",
  "fox",
  "cat",
  "redpanda",
  "tiger",
  "puppy",
  "spirit",
  "owl",
  "dragon",
  "shiba",
];

function makeGenome(species: SpeciesId): PetGenome {
  return {
    species,
    formStage: 2,
    paletteId: "default",
    rarity: "common",
    traits: { headGear: "none", tailBack: "tail_1", auraWing: "none", eyes: "default", effect: "none" },
    archetype: "default",
  };
}

describe("Wave 2 motion juice, bond glow 7+, and reduced motion", () => {
  it("enables all 14 species for 3/4 diagonal facings", () => {
    expect(DIAGONAL_SPECIES).toHaveLength(14);
    for (const sp of ALL_SPECIES) expect(DIAGONAL_SPECIES).toContain(sp);
  });

  it("drives squash/stretch idle breath, sleep chest-rise, tap tilt, and stair landing bounce in whole pixels", () => {
    expect(idleBreathSquash(0)).toBe(0);
    expect(idleBreathSquash(0.35)).toBe(-1);
    expect(idleBreathSquash(1.4)).toBe(1);

    expect(sleepChestRise(0)).toEqual({ squash: 0, wobY: 0 });
    expect(sleepChestRise(2.0)).toEqual({ squash: 1, wobY: 0 });
    expect(sleepChestRise(2.9)).toEqual({ squash: 0, wobY: 1 });

    expect(landingBounceAt(0.05).squash).toBe(-1);
    expect(landingBounceAt(0.12).liftPx).toBe(2);
    expect(landingBounceAt(0.3)).toMatchObject({ liftPx: 0, squash: 0, wobY: 0, done: true });

    const tapTilt = motionDeform({
      state: "idle",
      frameIndex: 0,
      hopPhase: 0,
      rel: 0,
      t: 0.8,
      reducedMotion: false,
      tilt: 1,
    });
    expect(tapTilt.shear).toBe(1);
    expect(tapTilt.wobX).toBe(1);
    expect(tapTilt.wobY).toBe(-1);

    const suppressed = motionDeform({
      state: "happy",
      frameIndex: 1,
      hopPhase: 1.5,
      rel: 1,
      t: 1.4,
      reducedMotion: true,
      tilt: 1,
      landSquash: -1,
    });
    expect(suppressed).toEqual(NO_DEFORM);
  });

  it("keeps bond glow subtle at bond 7+ and 0 below bond 7", () => {
    expect(computeBondGlow(6, 1.0, false, false)).toBe(0);
    const b7 = computeBondGlow(7, 1.0, false, false);
    const b10 = computeBondGlow(10, 1.0, false, false);
    expect(b7).toBeGreaterThan(0.05);
    expect(b7).toBeLessThan(0.25);
    expect(b10).toBeGreaterThan(b7);
    expect(b10).toBeLessThan(0.3);
    expect(computeBondGlow(9, 0.2, false, true)).toBe(computeBondGlow(9, 2.2, true, true));
  });

  it("PetActor honors tap tilt, stair bounce, reduced motion setter, and facings8 default", () => {
    const bounds: WanderBounds = { mode: "room", minX: -3, maxX: 3, minZ: -3, maxZ: 3, blockedTiles: new Set() };
    const actor = new PetActor(
      { id: 1, name: "별이", genome: makeGenome("fox"), wearables: { head: null, face: null, back: null }, bondLevel: 8 },
      MOCK_TEXTURES,
      0,
      1,
      bounds
    );
    expect(actor.facings8).toBe(true);

    actor.triggerTap(0.5);
    actor.update(0.05, 0, bounds, "day", [actor]);
    const deform = (actor.hitMesh.material as THREE.ShaderMaterial).uniforms.uDeform.value as THREE.Vector4;
    expect(Math.abs(deform.x)).toBe(1);

    actor.triggerLandingBounce();
    actor.update(0.05, 0, bounds, "day", [actor]);
    actor.update(0.05, 0, bounds, "day", [actor]);
    actor.update(0.01, 0, bounds, "day", [actor]);
    expect(actor.hitMesh.position.y).toBeGreaterThan(0);

    // Reduced motion immediately zeroes hop and deform
    actor.triggerHappy(2.0);
    actor.setReducedMotion(true);
    actor.update(0.1, 0, bounds, "day", [actor]);
    expect((actor.hitMesh.material as THREE.ShaderMaterial).uniforms.uDeform.value).toEqual(
      new THREE.Vector4(0, 0, 0, 0)
    );
    expect(actor.hitMesh.position.y).toBe(0);
    actor.dispose();
  });

  it("VillagePets defaults to facings8, exposes setReducedMotion + tapPet, and bounces after stair descent", () => {
    const petInput: VillagePetInput = {
      id: 11,
      name: "별이",
      species: "fox",
      formStage: 2,
      category: "saju",
      location: "plaza",
      routineSlot: "evening",
      hasUnread: false,
    };
    const layout = buildVillageLayout([petInput]);
    const vp = new VillagePets(
      MOCK_TEXTURES,
      { doorOf: () => ({ x: 5, z: 5 }), kindOf: () => "observatory" },
      32
    );
    expect(vp.facings8).toBe(true);
    vp.setLayout(layout);
    vp.setPets([petInput], false);

    const actor = vp.get(11)!;
    const bounceSpy = vi.spyOn(actor, "triggerLandingBounce");
    vp.tapPet(11);
    vp.update(0.05, 0, "day", false);
    const deform = (actor.hitMesh.material as THREE.ShaderMaterial).uniforms.uDeform.value as THREE.Vector4;
    expect(Math.abs(deform.x)).toBe(1);

    // Locate an actual stair tile on the island and walk down from height 1 -> stair -> flat height 0
    let stairPos: { x: number; z: number; dx: number; dz: number } | null = null;
    for (let z = 0; z < layout.size && !stairPos; z++) {
      for (let x = 0; x < layout.size && !stairPos; x++) {
        const sd = stairDir(layout, x, z);
        if (sd) stairPos = { ...tileToWorld(x, z), dx: sd[0], dz: sd[1] };
      }
    }
    expect(stairPos).not.toBeNull();
    const s = stairPos!;
    // Step smoothly down from upper edge to flat lower tile
    actor.group.position.set(s.x + s.dx * 0.6, 1, s.z + s.dz * 0.6);
    vp.update(0.05, 0, "day", false);
    actor.group.position.set(s.x, 0.5, s.z);
    vp.update(0.05, 0, "day", false);
    actor.group.position.set(s.x - s.dx * 0.35, 0.15, s.z - s.dz * 0.35);
    vp.update(0.05, 0, "day", false);
    actor.group.position.set(s.x - s.dx * 0.65, 0, s.z - s.dz * 0.65);
    vp.update(0.05, 0, "day", false);
    actor.group.position.set(s.x - s.dx * 0.75, 0, s.z - s.dz * 0.75);
    vp.update(0.05, 0, "day", false);
    expect(bounceSpy).toHaveBeenCalledTimes(1);

    vp.setReducedMotion(true);
    expect(actor.reducedMotion).toBe(true);
    bounceSpy.mockRestore();
  });
});

describe("Wave 2 tactile room decorating, context props, sitting & corner wait", () => {
  it("resolves Townscaper context props for desk+lamp and bedside table and builds 3D groups", () => {
    const props = resolveContextProps([
      { key: "k1", itemId: "desk_oak", gx: 5, gz: 0 },
      { key: "k2", itemId: "lamp_desk", gx: 6, gz: 0 },
      { key: "k3", itemId: "bed_cozy", gx: 0, gz: 1 },
      { key: "k4", itemId: "tea_table", gx: 1, gz: 1 },
    ]);
    expect(props).toEqual([
      { targetKey: "k1", kind: "desk_mug_notes", surfaceY: 0.58 },
      { targetKey: "k4", kind: "bedside_book", surfaceY: 0.28 },
    ]);

    const deskProp = buildContextPropMesh("desk_mug_notes", 0.58, MOCK_TEXTURES);
    const bookProp = buildContextPropMesh("bedside_book", 0.28, MOCK_TEXTURES);
    expect(deskProp.children.length).toBeGreaterThan(3);
    expect(bookProp.children.length).toBe(3);

    const curve0 = furnitureLandingScaleAt(0.1);
    const curveEnd = furnitureLandingScaleAt(0.3);
    expect(curve0.sy).toBeLessThan(1);
    expect(curveEnd).toEqual({ sx: 1, sy: 1, sz: 1, yOffset: 0, done: true });

    expect(seatSpecForItem("chair_wood")?.kind).toBe("chair");
    expect(seatSpecForItem("bed_cozy")?.kind).toBe("bed");
    expect(seatSpecForItem("rug_woven")?.kind).toBe("rug");
    expect(seatSpecForItem("bookshelf_tall")).toBeNull();
  });

  it("finds unblocked corner wait tiles while avoiding ghost tiles", () => {
    expect(findDecorWaitTile(new Set(["7,7"]))).toEqual([0, 7]);
    expect(findDecorWaitTile(new Set(["7,7", "0,7"]), [7, 0])).toEqual([0, 0]);
  });

  it("RoomWorld snaps tinted ghosts, spawns dust + squash + context props, relocates pet to corner, and seats pet on furniture", () => {
    const input: VillagePetInput = {
      id: 21,
      name: "별이",
      species: "cat",
      formStage: 2,
      category: "saju",
      location: "home",
      routineSlot: "morning",
      hasUnread: false,
      bondLevel: 7,
    };
    const spawnCalls: { origin: THREE.Vector3; kind: string }[] = [];
    const mockBursts = {
      spawn: (origin: THREE.Vector3, kind: string) => {
        spawnCalls.push({ origin: origin.clone(), kind });
      },
    } as unknown as Bursts;

    const room = new RoomWorld(input, { textures: MOCK_TEXTURES, reducedMotion: false }, "#4f8a6b");
    expect(room.facings8).toBe(true);
    room.setBursts(mockBursts);
    room.update(0.016, 0.3, DAY_LIGHT);

    // Default saju desk_oak (6,0) adjacent to lamp_desk (7,0) should carry desk_mug_notes context prop
    let hasDeskProp = false;
    room.scene.traverse((o) => {
      if (o.userData.contextProp === "desk_mug_notes") hasDeskProp = true;
    });
    expect(hasDeskProp).toBe(true);

    // Enter decor mode -> pet navigates toward clear corner [7,7]
    room.setDecorMode(true);
    for (let i = 0; i < 40; i++) room.update(0.1, 0, DAY_LIGHT);
    expect(Math.round(room.actor!.group.position.x + 3.5)).toBe(7);
    expect(Math.round(room.actor!.group.position.z + 3.5)).toBe(7);

    // Ghost on [7,7] should have invalid coral tint AND trigger pet relocation to [0,7]
    room.setGhost({ itemId: "chair_wood", x: 7, y: 7, rotation: 90, valid: false });
    room.update(0.05, 0, DAY_LIGHT);
    let ghostFound = false;
    room.scene.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial && o.material.transparent && o.material.emissiveIntensity === 0.55) {
        ghostFound = true;
      }
    });
    expect(ghostFound).toBe(true);
    for (let i = 0; i < 40; i++) room.update(0.1, 0, DAY_LIGHT);
    expect(Math.round(room.actor!.group.position.x + 3.5)).toBe(0);
    expect(Math.round(room.actor!.group.position.z + 3.5)).toBe(7);

    // Placing a bedside table next to bed_cozy spawns dust puff + squash + bedside_book prop
    room.setDraft({
      themeId: null,
      items: [
        { key: "bed", itemId: "bed_cozy", x: 0, y: 1, rotation: 0 },
        { key: "table", itemId: "tea_table", x: 1, y: 1, rotation: 0 },
        { key: "chair", itemId: "chair_wood", x: 4, y: 4, rotation: 90 },
      ],
    });
    expect(spawnCalls.some((c) => c.kind === "dust")).toBe(true);
    let hasBookProp = false;
    room.scene.traverse((o) => {
      if (o.userData.contextProp === "bedside_book") hasBookProp = true;
    });
    expect(hasBookProp).toBe(true);

    // Exit decor mode and seat pet onto chair via useFurniture
    room.setDecorMode(false);
    room.useFurniture("chair");
    for (let i = 0; i < 60; i++) room.update(0.1, 0.3, DAY_LIGHT);
    expect(room.seatedItemKey).toBe("chair");
    expect(room.actor!.isSeated).toBe(true);
    expect(room.actor!.group.position.y).toBeCloseTo(0.3, 2);

    // Reduced motion setter disables animations cleanly
    room.setReducedMotion(true);
    expect(room.actor!.reducedMotion).toBe(true);

    room.dispose();
  });
});
