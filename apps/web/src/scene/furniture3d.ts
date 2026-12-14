import * as THREE from "three";
import { getCatalogItem } from "../lib/catalog";
import { getOccupiedTiles } from "../lib/decor/footprint";
import type { LightingState } from "./clock";
import type { FurnitureTexKind, TextureRegistry } from "./textures";
import { patchRoomMaterial, type WorldUniforms } from "./village/worldShader";

export interface LampHandle {
  light: THREE.PointLight;
  emissiveMaterial: THREE.MeshStandardMaterial;
  baseIntensity: number;
  baseEmissive: number;
  colorHex?: string;
}

export type ContextPropKind = "desk_mug_notes" | "bedside_book";

export interface ContextPropPlacement {
  targetKey: string;
  kind: ContextPropKind;
  surfaceY: number;
}

export type SeatKind = "chair" | "bed" | "rug";

export interface SeatSpec {
  kind: SeatKind;
  seatY: number;
  pose: "idle" | "rest";
}

const LAMP_ITEMS = new Set(["lamp_desk", "lantern_paper", "yard_lantern"]);
const TABLE_SURFACE_Y: Record<string, number> = {
  tea_table: 0.28,
  dining_table_wood: 0.515,
  desk_oak: 0.58,
};

const SEAT_SPECS: Record<string, SeatSpec> = {
  chair_wood: { kind: "chair", seatY: 0.3, pose: "idle" },
  camp_chair: { kind: "chair", seatY: 0.28, pose: "idle" },
  yard_bench: { kind: "chair", seatY: 0.28, pose: "idle" },
  cushion_cat: { kind: "chair", seatY: 0.14, pose: "rest" },
  bed_cozy: { kind: "bed", seatY: 0.24, pose: "rest" },
  rug_woven: { kind: "rug", seatY: 0.02, pose: "idle" },
  yoga_mat: { kind: "rug", seatY: 0.02, pose: "rest" },
};

/** Returns seat metadata when pets can sit/rest on this furniture item while walking past. */
export function seatSpecForItem(itemId: string): SeatSpec | null {
  return SEAT_SPECS[itemId] ?? null;
}

/** Tactile 260 ms landing squash/rebound curve for newly placed room furniture. */
export function furnitureLandingScaleAt(t: number): {
  sx: number;
  sy: number;
  sz: number;
  yOffset: number;
  done: boolean;
} {
  if (t < 0) return { sx: 1, sy: 1, sz: 1, yOffset: 0, done: false };
  if (t < 0.07) {
    const k = t / 0.07;
    const xz = 0.94 + 0.06 * k;
    return { sx: xz, sy: 1.12 - 0.12 * k, sz: xz, yOffset: 0.18 * (1 - k), done: false };
  }
  if (t < 0.14) {
    const k = (t - 0.07) / 0.07;
    const xz = 1.0 + 0.16 * k;
    return { sx: xz, sy: 1.0 - 0.22 * k, sz: xz, yOffset: 0, done: false };
  }
  if (t < 0.21) {
    const k = (t - 0.14) / 0.07;
    const xz = 1.16 - 0.19 * k;
    return { sx: xz, sy: 0.78 + 0.28 * k, sz: xz, yOffset: 0, done: false };
  }
  if (t < 0.26) {
    const k = (t - 0.21) / 0.05;
    const xz = 0.97 + 0.03 * k;
    return { sx: xz, sy: 1.06 - 0.06 * k, sz: xz, yOffset: 0, done: false };
  }
  return { sx: 1, sy: 1, sz: 1, yOffset: 0, done: true };
}

/**
 * Townscaper-style adjacency context props:
 *  - desk_oak adjacent to any lamp gains a ceramic mug + stacked notes
 *  - tables adjacent to bed_cozy gain a bedside book
 */
export function resolveContextProps(
  items: readonly { key: string; itemId: string; gx: number; gz: number; rotation?: number }[]
): ContextPropPlacement[] {
  const out: ContextPropPlacement[] = [];
  const tilesByKey = new Map<string, { x: number; y: number }[]>();
  for (const it of items) {
    tilesByKey.set(it.key, getOccupiedTiles(it.itemId, it.gx, it.gz, it.rotation ?? 0));
  }
  const adjacent = (keyA: string, keyB: string) => {
    const aTiles = tilesByKey.get(keyA) ?? [];
    const bTiles = tilesByKey.get(keyB) ?? [];
    for (const ta of aTiles) {
      for (const tb of bTiles) {
        if (Math.abs(ta.x - tb.x) + Math.abs(ta.y - tb.y) === 1) return true;
      }
    }
    return false;
  };

  for (const it of items) {
    if (it.itemId === "desk_oak" && items.some((other) => other.key !== it.key && LAMP_ITEMS.has(other.itemId) && adjacent(it.key, other.key))) {
      out.push({ targetKey: it.key, kind: "desk_mug_notes", surfaceY: 0.58 });
    }
    const surf = TABLE_SURFACE_Y[it.itemId];
    if (surf !== undefined && items.some((other) => other.key !== it.key && other.itemId === "bed_cozy" && adjacent(it.key, other.key))) {
      out.push({ targetKey: it.key, kind: "bedside_book", surfaceY: surf });
    }
  }
  return out;
}

/** Builds a toon-shaded context prop mesh anchored in local space on top of a piece of furniture. */
export function buildContextPropMesh(
  kind: ContextPropKind,
  surfaceY: number,
  textures: TextureRegistry,
  uniforms?: WorldUniforms
): THREE.Group {
  const group = new THREE.Group();
  group.userData.contextProp = kind;

  if (kind === "desk_mug_notes") {
    const mugMat = makeMat(textures, "fabric_cream", "#f4efe4", { uniforms });
    const coffeeMat = makeMat(textures, null, "#543828", { uniforms });
    const noteMat = makeMat(textures, null, "#f6d978", { uniforms });
    const sageNoteMat = makeMat(textures, null, "#b8dcc4", { uniforms });

    // Ceramic mug with dark coffee & handle on the front-right corner of the desk
    addCylinder(group, 0.05, 0.045, 0.095, 8, 0.24, surfaceY + 0.048, 0.1, mugMat);
    addCylinder(group, 0.042, 0.042, 0.01, 8, 0.24, surfaceY + 0.092, 0.1, coffeeMat, false);
    addBox(group, 0.035, 0.055, 0.022, 0.295, surfaceY + 0.05, 0.1, mugMat, false);

    // Sticky notes pad + angled top slip on back-left corner
    addBox(group, 0.12, 0.024, 0.12, -0.27, surfaceY + 0.012, -0.14, noteMat, false);
    const slip = addBox(group, 0.1, 0.01, 0.1, -0.25, surfaceY + 0.028, -0.12, sageNoteMat, false);
    slip.rotation.y = 0.24;
  } else {
    const coverMat = makeMat(textures, null, "#4b7b8f", { uniforms });
    const pagesMat = makeMat(textures, "fabric_cream", "#f5efe2", { uniforms });
    const ribbonMat = makeMat(textures, null, "#d96b52", { uniforms });

    // Bedside hardcover book with pages and ribbon bookmark
    addBox(group, 0.19, 0.042, 0.15, -0.18, surfaceY + 0.021, 0.14, coverMat);
    addBox(group, 0.165, 0.026, 0.135, -0.175, surfaceY + 0.022, 0.145, pagesMat, false);
    addBox(group, 0.025, 0.008, 0.06, -0.14, surfaceY + 0.014, 0.225, ribbonMat, false);
  }
  return group;
}

export interface BuiltFurniture {
  group: THREE.Group;
  isWalkableSurface: boolean;
  lamps: LampHandle[];
  animateTargets: { mesh: THREE.Object3D; baseY: number; speed: number; amp: number }[];
}

function makeMat(
  textures: TextureRegistry,
  texKind: FurnitureTexKind | null,
  colorHex: string,
  opts: {
    roughness?: number;
    metalness?: number;
    emissiveHex?: string;
    emissiveIntensity?: number;
    transparent?: boolean;
    opacity?: number;
    side?: THREE.Side;
    uniforms?: WorldUniforms;
  } = {}
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: texKind ? "#ffffff" : colorHex,
    map: texKind ? textures.getMaterialTexture(texKind) : null,
    roughness: opts.roughness ?? 0.85,
    metalness: opts.metalness ?? 0.05,
    emissive: opts.emissiveHex ? new THREE.Color(opts.emissiveHex) : new THREE.Color(0x000000),
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
  });
  if (opts.uniforms) {
    patchRoomMaterial(mat, opts.uniforms);
  }
  return mat;
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  castShadow = true,
  receiveShadow = true
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

function addCylinder(
  parent: THREE.Object3D,
  rt: number,
  rb: number,
  h: number,
  seg: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  castShadow = true
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function attachWarmLight(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  colorHex: string,
  emissiveMaterial: THREE.MeshStandardMaterial,
  lamps: LampHandle[],
  baseIntensity = 2.4,
  baseEmissive = 1.25
): void {
  const light = new THREE.PointLight(colorHex, 0, 5.2, 1.7);
  light.position.set(x, y, z);
  light.castShadow = false;
  parent.add(light);
  lamps.push({
    light,
    emissiveMaterial,
    baseIntensity,
    baseEmissive,
    colorHex,
  });
}

export function normalizeQuarterRotation(rotation: number): 0 | 90 | 180 | 270 {
  if (!Number.isFinite(rotation)) return 0;
  const snapped = (((Math.round(rotation / 90) * 90) % 360) + 360) % 360;
  return snapped as 0 | 90 | 180 | 270;
}

/**
 * Updates emissive brightness and PointLight output on placed lighting furniture
 * according to the current time-of-day lighting state.
 */
export function applyFurnitureLighting(
  lamps: readonly LampHandle[],
  lighting: LightingState
): void {
  const factor = lighting.lightsOn
    ? 1.0
    : lighting.period === "sunset"
      ? 0.35
      : 0.0;

  for (const lamp of lamps) {
    lamp.light.intensity = lamp.baseIntensity * factor;
    lamp.emissiveMaterial.emissiveIntensity =
      factor > 0 ? lamp.baseEmissive * factor : 0;
  }
}

/**
 * Procedurally constructs a tailored low-poly / voxel 3D furniture group for any
 * catalog furniture ID, centered on an 8x8 tile at y=0 and rotated in 90° steps.
 */
export function buildFurnitureMesh(
  itemId: string,
  rotation: number,
  textures: TextureRegistry,
  uniforms?: WorldUniforms,
  bookColors?: string[]
): BuiltFurniture {
  const group = new THREE.Group();
  group.userData.itemId = itemId;
  const lamps: LampHandle[] = [];
  const animateTargets: BuiltFurniture["animateTargets"] = [];
  let isWalkableSurface = false;

  const deg = normalizeQuarterRotation(rotation);
  group.rotation.y = (deg * Math.PI) / 180;

  const makeItemMat = (
    texKind: FurnitureTexKind | null,
    colorHex: string,
    opts?: Omit<Parameters<typeof makeMat>[3], "uniforms">
  ) => makeMat(textures, texKind, colorHex, { ...opts, uniforms });

  const matCache = new Map<string, THREE.MeshStandardMaterial>();
  const getMat = (
    key: string,
    texKind: FurnitureTexKind | null,
    colorHex: string,
    opts?: Omit<Parameters<typeof makeMat>[3], "uniforms">
  ): THREE.MeshStandardMaterial => {
    const existing = matCache.get(key);
    if (existing) return existing;
    const created = makeItemMat(texKind, colorHex, opts);
    matCache.set(key, created);
    return created;
  };

  const oakMat = () => getMat("oak", "wood_oak", "#9e6b43");
  const darkWoodMat = () => getMat("darkWood", "wood_dark", "#66432b");
  const cedarMat = () => getMat("cedar", "wood_cedar", "#7d4f32");
  const brassMat = () =>
    getMat("brass", "brass", "#cfa246", { metalness: 0.45, roughness: 0.4 });
  const steelMat = () =>
    getMat("steel", "metal_steel", "#8894a0", { metalness: 0.4, roughness: 0.45 });
  const slateMat = () =>
    getMat("slate", "stone_slate", "#55606e", { metalness: 0.2, roughness: 0.65 });

  switch (itemId) {
    case "desk_oak": {
      // Tabletop
      addBox(group, 0.88, 0.08, 0.56, 0, 0.54, 0, oakMat());
      // Four sturdy legs
      for (const lx of [-0.36, 0.36]) {
        for (const lz of [-0.21, 0.21]) {
          addBox(group, 0.07, 0.5, 0.07, lx, 0.25, lz, darkWoodMat());
        }
      }
      // Side drawer cabinet + brass handle
      addBox(group, 0.28, 0.24, 0.48, 0.23, 0.38, 0, oakMat());
      addBox(group, 0.1, 0.03, 0.03, 0.23, 0.4, 0.25, brassMat(), false);
      // Open notebook & pencil on top
      const pageMat = makeItemMat("fabric_cream", "#f4efe4");
      addBox(group, 0.24, 0.025, 0.18, -0.14, 0.595, 0.04, pageMat, false);
      addBox(group, 0.02, 0.02, 0.14, 0.04, 0.59, 0.05, brassMat(), false);
      break;
    }

    case "lamp_desk": {
      // Weighted brass base + angled stem + pleated lamp shade + bulb light
      addCylinder(group, 0.14, 0.17, 0.05, 8, 0, 0.025, 0, brassMat());
      addBox(group, 0.05, 0.36, 0.05, 0, 0.22, -0.02, brassMat());
      addBox(group, 0.04, 0.04, 0.14, 0, 0.39, 0.03, brassMat());
      const shadeMat = makeItemMat("lamp_shade", "#f3c15a", {
        emissiveHex: "#f3c15a",
        emissiveIntensity: 0.05,
        roughness: 0.6,
      });
      addCylinder(group, 0.11, 0.2, 0.22, 8, 0, 0.49, 0.06, shadeMat);
      const bulbMat = makeItemMat(null, "#fff2bd", {
        emissiveHex: "#f3c15a",
        emissiveIntensity: 0.05,
      });
      addBox(group, 0.08, 0.06, 0.08, 0, 0.39, 0.06, bulbMat, false);
      attachWarmLight(group, 0, 0.46, 0.08, "#f3c15a", shadeMat, lamps, 2.5, 1.15);
      break;
    }

    case "bookshelf_tall": {
      // Back + side walls + 4 shelf planks + voxel book rows
      addBox(group, 0.86, 1.32, 0.05, 0, 0.66, -0.18, darkWoodMat());
      addBox(group, 0.06, 1.32, 0.4, -0.4, 0.66, 0, oakMat());
      addBox(group, 0.06, 1.32, 0.4, 0.4, 0.66, 0, oakMat());
      for (const sy of [0.06, 0.46, 0.86, 1.28]) {
        addBox(group, 0.82, 0.05, 0.38, 0, sy, 0, oakMat());
      }
      // The reading room shows the last 24 shelved books. Other rooms keep the stocked fixture.
      if (bookColors) {
        bookColors.slice(-24).forEach((color, i) => {
          const height = 0.26 + ((i * 7) % 4) * 0.02;
          const x = -0.31 + (i % 8) * 0.088;
          const base = 0.085 + Math.floor(i / 8) * 0.4;
          addBox(group, 0.081, height, 0.26, x, base + height / 2, 0.025, getMat(color, null, color));
          addBox(group, 0.066, 0.018, 0.008, x, base + height - 0.065, 0.157, getMat("paper", null, "#ffe4ac"));
        });
        break;
      }
      const booksMat = makeItemMat("books_row", "#8f6b4e");
      addBox(group, 0.68, 0.3, 0.26, 0, 0.24, 0.01, booksMat);
      addBox(group, 0.56, 0.28, 0.26, -0.05, 0.63, 0.01, booksMat);
      addBox(group, 0.62, 0.26, 0.26, 0.03, 1.02, 0.01, booksMat);
      break;
    }

    case "chair_wood": {
      for (const lx of [-0.18, 0.18]) {
        for (const lz of [-0.18, 0.18]) {
          addBox(group, 0.05, 0.32, 0.05, lx, 0.16, lz, darkWoodMat());
        }
      }
      addBox(group, 0.44, 0.05, 0.44, 0, 0.34, 0, oakMat());
      const padMat = makeItemMat("fabric_blue", "#7b8fa8");
      addBox(group, 0.38, 0.04, 0.38, 0, 0.38, 0.01, padMat);
      // Slatted backrest
      addBox(group, 0.05, 0.4, 0.05, -0.18, 0.56, -0.19, darkWoodMat());
      addBox(group, 0.05, 0.4, 0.05, 0.18, 0.56, -0.19, darkWoodMat());
      addBox(group, 0.42, 0.1, 0.05, 0, 0.72, -0.19, oakMat());
      addBox(group, 0.32, 0.07, 0.04, 0, 0.56, -0.19, oakMat());
      break;
    }

    case "books_stack": {
      const colors = ["#5f7e94", "#c95f4e", "#5b9468", "#d6a449"];
      const offsets: [number, number, number][] = [
        [0, 0, 0],
        [0.02, 0.09, -0.02],
        [-0.02, 0.18, 0.01],
        [0.01, 0.26, 0],
      ];
      const pageMat = makeItemMat("fabric_cream", "#f2eadb");
      offsets.forEach(([ox, oy, oz], idx) => {
        const w = 0.42 - idx * 0.03;
        const d = 0.32 - idx * 0.02;
        const coverMat = makeItemMat(null, colors[idx % colors.length]);
        addBox(group, w, 0.075, d, ox, oy + 0.04, oz, coverMat);
        addBox(group, w - 0.03, 0.05, d - 0.03, ox + 0.01, oy + 0.04, oz + 0.01, pageMat, false);
      });
      break;
    }

    case "bed_cozy": {
      // Full 1x2 wooden bed frame + headboard + footboard + plush duvet & pillow
      addBox(group, 0.86, 0.16, 1.84, 0, 0.14, 0, oakMat());
      addBox(group, 0.88, 0.58, 0.09, 0, 0.32, -0.88, darkWoodMat());
      addBox(group, 0.86, 0.24, 0.07, 0, 0.19, 0.89, darkWoodMat());
      for (const lx of [-0.37, 0.37]) {
        for (const lz of [-0.86, 0.86]) {
          addBox(group, 0.06, 0.08, 0.06, lx, 0.04, lz, darkWoodMat());
        }
      }
      // Mattress + folded duvet + cuff + pillow
      const sheetMat = makeItemMat("fabric_cream", "#eee8da");
      const duvetMat = makeItemMat("fabric_blue", "#8597b0");
      addBox(group, 0.78, 0.13, 1.72, 0, 0.27, 0.01, sheetMat);
      addBox(group, 0.8, 0.11, 1.12, 0, 0.31, 0.28, duvetMat);
      addBox(group, 0.8, 0.045, 0.14, 0, 0.35, -0.24, sheetMat);
      addBox(group, 0.5, 0.1, 0.28, 0, 0.37, -0.62, sheetMat);
      break;
    }

    case "rug_woven": {
      isWalkableSurface = true;
      const rugMat = makeItemMat("rug_check", "#c96f53", { roughness: 0.95 });
      const fringeMat = makeItemMat("fabric_cream", "#eadcc4", { roughness: 0.95 });
      addBox(group, 0.9, 0.025, 0.82, 0, 0.013, 0, rugMat, false, true);
      addBox(group, 0.94, 0.015, 0.05, 0, 0.008, -0.43, fringeMat, false, true);
      addBox(group, 0.94, 0.015, 0.05, 0, 0.008, 0.43, fringeMat, false, true);
      break;
    }

    case "plant_monstera": {
      const potMat = makeItemMat("terracotta", "#b86342");
      const soilMat = makeItemMat(null, "#3b2a1e");
      const leafMat = makeItemMat("leaf_monstera", "#4e8f58", { side: THREE.DoubleSide });
      addCylinder(group, 0.18, 0.14, 0.26, 8, 0, 0.13, 0, potMat);
      addCylinder(group, 0.2, 0.19, 0.05, 8, 0, 0.26, 0, potMat);
      addCylinder(group, 0.16, 0.16, 0.02, 8, 0, 0.25, 0, soilMat);
      // Stems & angled pixel monstera leaves
      const leafAngles = [0, 1.25, 2.5, 3.8, 5.1];
      leafAngles.forEach((ang, idx) => {
        const stem = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.34, 0.03), leafMat);
        stem.position.set(Math.cos(ang) * 0.08, 0.38 + (idx % 2) * 0.07, Math.sin(ang) * 0.08);
        stem.rotation.z = -Math.cos(ang) * 0.35;
        stem.rotation.x = Math.sin(ang) * 0.35;
        stem.castShadow = true;
        group.add(stem);

        const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.22), leafMat);
        leaf.position.set(Math.cos(ang) * 0.2, 0.54 + (idx % 2) * 0.09, Math.sin(ang) * 0.2);
        leaf.rotation.y = ang;
        leaf.rotation.z = -0.28;
        leaf.castShadow = true;
        leaf.receiveShadow = true;
        group.add(leaf);
      });
      break;
    }

    case "dumbbell_rack": {
      // A-frame rack + 3 tiers of weights
      for (const sx of [-0.28, 0.28]) {
        addBox(group, 0.06, 0.62, 0.12, sx, 0.31, -0.06, slateMat());
        addBox(group, 0.08, 0.06, 0.36, sx, 0.03, 0, slateMat());
      }
      addBox(group, 0.62, 0.04, 0.2, 0, 0.24, 0.03, slateMat());
      addBox(group, 0.62, 0.04, 0.18, 0, 0.48, -0.02, slateMat());
      // Dumbbells
      for (const [dy, dz, r] of [
        [0.29, 0.03, 0.065],
        [0.53, -0.02, 0.055],
      ] as [number, number, number][]) {
        for (const dx of [-0.16, 0.16]) {
          addBox(group, 0.18, 0.03, 0.03, dx, dy, dz, steelMat());
          addBox(group, 0.045, r * 2, r * 2, dx - 0.07, dy, dz, slateMat());
          addBox(group, 0.045, r * 2, r * 2, dx + 0.07, dy, dz, slateMat());
        }
      }
      break;
    }

    case "yoga_mat": {
      isWalkableSurface = true;
      const matMat = makeItemMat("yoga_teal", "#4ca393", { roughness: 0.9 });
      const stripeMat = makeItemMat("fabric_cream", "#dcece7", { roughness: 0.92 });
      addBox(group, 0.66, 0.025, 1.82, 0, 0.013, 0.04, matMat, false, true);
      addBox(group, 0.04, 0.027, 1.56, 0, 0.014, 0.09, stripeMat, false, true);
      // Rolled cushion end
      const roll = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 0.66, 8),
        matMat
      );
      roll.rotation.z = Math.PI / 2;
      roll.position.set(0, 0.06, -0.82);
      roll.castShadow = true;
      roll.receiveShadow = true;
      group.add(roll);
      break;
    }

    case "water_station": {
      const bodyMat = makeItemMat("fabric_cream", "#e6edf2");
      const jugMat = makeItemMat("water_cyan", "#68b5d6", {
        transparent: true,
        opacity: 0.88,
        roughness: 0.25,
      });
      const redTap = makeItemMat(null, "#d9574a");
      const blueTap = makeItemMat(null, "#4a90d9");
      addBox(group, 0.42, 0.68, 0.4, 0, 0.34, 0, bodyMat);
      addBox(group, 0.32, 0.04, 0.14, 0, 0.44, 0.19, slateMat());
      addBox(group, 0.04, 0.05, 0.06, -0.08, 0.56, 0.21, redTap, false);
      addBox(group, 0.04, 0.05, 0.06, 0.08, 0.56, 0.21, blueTap, false);
      addCylinder(group, 0.16, 0.17, 0.38, 8, 0, 0.87, 0, jugMat);
      addCylinder(group, 0.07, 0.07, 0.06, 8, 0, 1.08, 0, blueTap);
      break;
    }

    case "crystal_orb": {
      addCylinder(group, 0.2, 0.24, 0.12, 6, 0, 0.06, 0, darkWoodMat());
      addCylinder(group, 0.16, 0.18, 0.36, 6, 0, 0.3, 0, slateMat());
      addCylinder(group, 0.2, 0.16, 0.06, 6, 0, 0.5, 0, brassMat());
      const orbMat = makeItemMat("crystal_facet", "#7b9be6", {
        emissiveHex: "#7b9be6",
        emissiveIntensity: 0.1,
        roughness: 0.2,
        metalness: 0.1,
      });
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 1), orbMat);
      orb.position.set(0, 0.74, 0);
      orb.castShadow = true;
      orb.userData.sajuCrystal = true;
      group.add(orb);
      animateTargets.push({ mesh: orb, baseY: 0.74, speed: 2.1, amp: 0.035 });
      attachWarmLight(group, 0, 0.78, 0.05, "#7b9be6", orbMat, lamps, 2.3, 1.35);
      break;
    }

    case "folding_screen": {
      const artMat = makeItemMat("screen_art", "#d5c7a9");
      // 4 full 2x1 angled traditional panels
      const panelXs = [-0.66, -0.22, 0.22, 0.66];
      panelXs.forEach((pxPos, idx) => {
        const panelGroup = new THREE.Group();
        panelGroup.position.set(pxPos, 0, idx % 2 === 0 ? 0.05 : -0.05);
        panelGroup.rotation.y = idx % 2 === 0 ? 0.22 : -0.22;
        addBox(panelGroup, 0.44, 1.12, 0.04, 0, 0.56, 0, cedarMat());
        addBox(panelGroup, 0.35, 0.94, 0.046, 0, 0.58, 0, artMat, false);
        group.add(panelGroup);
      });
      break;
    }

    case "tea_table": {
      addBox(group, 0.76, 0.06, 0.54, 0, 0.25, 0, cedarMat());
      for (const lx of [-0.3, 0.3]) {
        for (const lz of [-0.2, 0.2]) {
          addBox(group, 0.06, 0.22, 0.06, lx, 0.11, lz, darkWoodMat());
        }
      }
      // Teapot + two ceramic teacups
      const potMat = makeItemMat("terracotta", "#7d4f3d");
      const cupMat = makeItemMat("fabric_cream", "#ece6d8");
      addCylinder(group, 0.08, 0.1, 0.12, 8, -0.1, 0.34, 0, potMat);
      addCylinder(group, 0.04, 0.03, 0.06, 6, 0.14, 0.31, -0.08, cupMat);
      addCylinder(group, 0.04, 0.03, 0.06, 6, 0.14, 0.31, 0.1, cupMat);
      break;
    }

    case "lantern_paper": {
      // Wooden corner posts + warm glowing hanji box + peaked cap
      for (const lx of [-0.14, 0.14]) {
        for (const lz of [-0.14, 0.14]) {
          addBox(group, 0.04, 0.62, 0.04, lx, 0.31, lz, darkWoodMat());
        }
      }
      addBox(group, 0.34, 0.05, 0.34, 0, 0.025, 0, darkWoodMat());
      addBox(group, 0.36, 0.05, 0.36, 0, 0.61, 0, darkWoodMat());
      addBox(group, 0.14, 0.06, 0.14, 0, 0.66, 0, darkWoodMat());
      const hanjiMat = makeItemMat("paper_hanji", "#f0c975", {
        emissiveHex: "#f0c975",
        emissiveIntensity: 0.06,
        roughness: 0.75,
      });
      addBox(group, 0.26, 0.5, 0.26, 0, 0.32, 0, hanjiMat);
      attachWarmLight(group, 0, 0.35, 0, "#f0c975", hanjiMat, lamps, 2.4, 1.2);
      break;
    }

    case "coffee_machine": {
      const redMat = makeItemMat("coffee_red", "#c95348", { roughness: 0.45 });
      const cupMat = makeItemMat("fabric_cream", "#f4f1ea");
      addBox(group, 0.48, 0.08, 0.46, 0, 0.04, 0, steelMat());
      addBox(group, 0.46, 0.52, 0.34, 0, 0.34, -0.06, redMat);
      addBox(group, 0.38, 0.04, 0.18, 0, 0.42, 0.14, steelMat());
      addBox(group, 0.04, 0.04, 0.16, 0, 0.36, 0.2, darkWoodMat());
      addCylinder(group, 0.065, 0.055, 0.11, 8, 0, 0.135, 0.14, cupMat);
      break;
    }

    case "camp_chair": {
      const canvasMat = makeItemMat("fabric_camp", "#c78f4a");
      // Crossed steel frame legs
      for (const lx of [-0.24, 0.24]) {
        const legA = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.44, 0.04), steelMat());
        legA.position.set(lx, 0.2, 0);
        legA.rotation.x = 0.45;
        legA.castShadow = true;
        group.add(legA);

        const legB = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.44, 0.04), steelMat());
        legB.position.set(lx, 0.2, 0);
        legB.rotation.x = -0.45;
        legB.castShadow = true;
        group.add(legB);
      }
      // Seat & angled backrest & wood armrests
      addBox(group, 0.52, 0.05, 0.42, 0, 0.34, 0.02, canvasMat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.44, 0.05), canvasMat);
      back.position.set(0, 0.54, -0.18);
      back.rotation.x = -0.2;
      back.castShadow = true;
      group.add(back);
      addBox(group, 0.06, 0.04, 0.4, -0.26, 0.48, 0, oakMat());
      addBox(group, 0.06, 0.04, 0.4, 0.26, 0.48, 0, oakMat());
      break;
    }

    case "globe_antique": {
      addCylinder(group, 0.16, 0.2, 0.07, 8, 0, 0.035, 0, darkWoodMat());
      addCylinder(group, 0.045, 0.055, 0.24, 8, 0, 0.18, 0, brassMat());
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.24, 0.022, 6, 16, Math.PI * 1.15),
        brassMat()
      );
      ring.position.set(0, 0.52, 0);
      ring.rotation.z = -Math.PI * 0.55;
      ring.castShadow = true;
      group.add(ring);

      const globeMat = makeItemMat("globe_map", "#5b89a6", { roughness: 0.6 });
      const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), globeMat);
      sphere.position.set(0, 0.52, 0);
      sphere.rotation.z = 0.22;
      sphere.castShadow = true;
      sphere.receiveShadow = true;
      group.add(sphere);
      break;
    }

    case "neon_sign": {
      // Wall-backed neon sign frame + mounting brackets + bright glowing front face
      addBox(group, 0.44, 0.06, 0.18, 0, 0.03, -0.04, slateMat());
      addBox(group, 0.06, 0.28, 0.06, -0.18, 0.2, -0.06, slateMat());
      addBox(group, 0.06, 0.28, 0.06, 0.18, 0.2, -0.06, slateMat());
      addBox(group, 0.78, 0.5, 0.08, 0, 0.54, -0.04, slateMat());
      addBox(group, 0.06, 0.06, 0.08, -0.26, 0.54, -0.1, brassMat(), false);
      addBox(group, 0.06, 0.06, 0.08, 0.26, 0.54, -0.1, brassMat(), false);
      const neonMat = makeItemMat("neon_face", "#62d2c8", {
        emissiveHex: "#62d2c8",
        emissiveIntensity: 0.12,
        roughness: 0.3,
      });
      addBox(group, 0.68, 0.4, 0.035, 0, 0.54, 0.015, neonMat, false);
      attachWarmLight(group, 0, 0.56, 0.12, "#62d2c8", neonMat, lamps, 2.5, 1.45);
      break;
    }

    case "cushion_cat": {
      const roseMat = makeItemMat("fabric_rose", "#d47d8c", { roughness: 0.92 });
      addBox(group, 0.56, 0.16, 0.54, 0, 0.08, 0, roseMat);
      addBox(group, 0.46, 0.06, 0.44, 0, 0.17, 0, roseMat);
      // Cute cat ear tufts on corners
      addBox(group, 0.11, 0.1, 0.1, -0.19, 0.19, -0.18, roseMat);
      addBox(group, 0.11, 0.1, 0.1, 0.19, 0.19, -0.18, roseMat);
      break;
    }

    case "herb_rack": {
      for (const sx of [-0.34, 0.34]) {
        addBox(group, 0.05, 0.92, 0.34, sx, 0.46, 0, cedarMat());
      }
      addBox(group, 0.72, 0.04, 0.32, 0, 0.34, 0, oakMat());
      addBox(group, 0.72, 0.04, 0.32, 0, 0.72, 0, oakMat());
      const potMat = makeItemMat("terracotta", "#b86342");
      const herbMat = makeItemMat("leaf_monstera", "#5d9e64");
      for (const [px, py] of [
        [-0.18, 0.36],
        [0.16, 0.36],
        [-0.14, 0.74],
        [0.14, 0.74],
      ] as [number, number][]) {
        addCylinder(group, 0.085, 0.065, 0.12, 8, px, py + 0.06, 0.02, potMat);
        addBox(group, 0.16, 0.12, 0.16, px, py + 0.16, 0.02, herbMat);
      }
      break;
    }

    case "dining_table_wood": {
      // Full 2x1 dining table with cross stretcher, table runner, and tableware
      addBox(group, 1.82, 0.08, 0.76, 0, 0.5, 0, oakMat());
      for (const lx of [-0.78, 0.78]) {
        for (const lz of [-0.29, 0.29]) {
          addBox(group, 0.08, 0.47, 0.08, lx, 0.235, lz, darkWoodMat());
        }
      }
      addBox(group, 1.56, 0.04, 0.07, 0, 0.14, 0, darkWoodMat());
      const runnerMat = makeItemMat("fabric_cream", "#f4efe4");
      addBox(group, 0.44, 0.016, 0.78, 0, 0.548, 0, runnerMat, false);
      const dishMat = makeItemMat(null, "#f4f1ea");
      addCylinder(group, 0.13, 0.09, 0.04, 8, -0.52, 0.56, 0.08, dishMat, false);
      addCylinder(group, 0.13, 0.09, 0.04, 8, 0.52, 0.56, -0.08, dishMat, false);
      addCylinder(group, 0.09, 0.07, 0.07, 8, 0, 0.585, 0, makeItemMat("terracotta", "#b86342"), false);
      break;
    }

    case "weather_vane": {
      addCylinder(group, 0.18, 0.22, 0.08, 8, 0, 0.04, 0, slateMat());
      addCylinder(group, 0.04, 0.04, 0.84, 8, 0, 0.46, 0, steelMat());
      addBox(group, 0.38, 0.03, 0.03, 0, 0.68, 0, brassMat());
      addBox(group, 0.03, 0.03, 0.38, 0, 0.68, 0, brassMat());
      // Weather vane arrow & star fin
      addBox(group, 0.46, 0.035, 0.035, 0, 0.86, 0, brassMat());
      addBox(group, 0.12, 0.14, 0.03, -0.19, 0.91, 0, makeItemMat(null, "#6f98b8"));
      addBox(group, 0.09, 0.08, 0.03, 0.21, 0.89, 0, brassMat());
      break;
    }

    case "rain_gauge": {
      addCylinder(group, 0.17, 0.2, 0.07, 8, 0, 0.035, 0, darkWoodMat());
      addBox(group, 0.05, 0.68, 0.05, -0.12, 0.36, 0, oakMat());
      const glassMat = makeItemMat("water_cyan", "#7abfe0", {
        transparent: true,
        opacity: 0.78,
        roughness: 0.2,
      });
      addCylinder(group, 0.1, 0.1, 0.56, 10, 0.03, 0.36, 0, glassMat);
      addCylinder(group, 0.12, 0.11, 0.04, 10, 0.03, 0.65, 0, brassMat());
      addCylinder(group, 0.12, 0.12, 0.03, 10, 0.03, 0.22, 0, brassMat());
      break;
    }

    case "shelf_keepsake": {
      addBox(group, 0.84, 1.18, 0.05, 0, 0.59, -0.17, darkWoodMat());
      addBox(group, 0.06, 1.18, 0.36, -0.39, 0.59, 0, cedarMat());
      addBox(group, 0.06, 1.18, 0.36, 0.39, 0.59, 0, cedarMat());
      for (const sy of [0.06, 0.44, 0.82, 1.16]) {
        addBox(group, 0.78, 0.045, 0.34, 0, sy, 0, oakMat());
      }
      addBox(group, 0.18, 0.18, 0.16, -0.16, 0.55, 0.02, makeItemMat("crystal_facet", "#7b9be6"), false);
      addBox(group, 0.16, 0.14, 0.14, 0.18, 0.53, 0.02, brassMat(), false);
      addCylinder(group, 0.1, 0.1, 0.18, 8, -0.12, 0.93, 0.02, makeItemMat("globe_map", "#5b89a6"), false);
      addBox(group, 0.18, 0.2, 0.14, 0.18, 0.94, 0.02, makeItemMat("terracotta", "#b86342"), false);
      break;
    }

    case "yard_bench": {
      for (const lx of [-0.36, 0.36]) {
        for (const lz of [-0.17, 0.17]) {
          addBox(group, 0.06, 0.3, 0.06, lx, 0.15, lz, slateMat());
        }
        addBox(group, 0.06, 0.42, 0.05, lx, 0.5, -0.19, slateMat());
      }
      addBox(group, 0.86, 0.05, 0.4, 0, 0.32, 0.01, oakMat());
      addBox(group, 0.86, 0.08, 0.05, 0, 0.52, -0.19, oakMat());
      addBox(group, 0.86, 0.08, 0.05, 0, 0.65, -0.19, oakMat());
      break;
    }

    case "yard_lantern": {
      addBox(group, 0.44, 0.1, 0.44, 0, 0.05, 0, slateMat());
      addCylinder(group, 0.12, 0.15, 0.36, 6, 0, 0.28, 0, slateMat());
      addBox(group, 0.32, 0.06, 0.32, 0, 0.49, 0, slateMat());
      const glowMat = makeItemMat("paper_hanji", "#e6be6a", {
        emissiveHex: "#f3c15a",
        emissiveIntensity: 0.08,
        roughness: 0.7,
      });
      addBox(group, 0.22, 0.24, 0.22, 0, 0.64, 0, glowMat);
      addBox(group, 0.46, 0.08, 0.46, 0, 0.8, 0, slateMat());
      addBox(group, 0.14, 0.08, 0.14, 0, 0.88, 0, slateMat());
      attachWarmLight(group, 0, 0.66, 0.06, "#f3c15a", glowMat, lamps, 2.5, 1.3);
      break;
    }

    case "yard_mailbox": {
      const boxMat = makeItemMat(null, "#4b6982");
      const flagMat = makeItemMat(null, "#e05848");
      const mailMat = makeItemMat("fabric_cream", "#f5efe2");
      addBox(group, 0.1, 0.56, 0.1, 0, 0.28, 0, cedarMat());
      addBox(group, 0.34, 0.04, 0.4, 0, 0.57, 0.02, oakMat());
      addBox(group, 0.3, 0.22, 0.38, 0, 0.7, 0.02, boxMat);
      addCylinder(group, 0.15, 0.15, 0.38, 8, 0, 0.81, 0.02, boxMat);
      addBox(group, 0.22, 0.14, 0.03, 0, 0.68, 0.21, steelMat());
      addBox(group, 0.03, 0.18, 0.03, 0.17, 0.76, -0.02, flagMat);
      addBox(group, 0.03, 0.07, 0.09, 0.17, 0.84, 0.03, flagMat);
      addBox(group, 0.16, 0.04, 0.12, 0, 0.66, 0.22, mailMat, false);
      break;
    }

    case "yard_pinwheel": {
      addBox(group, 0.08, 0.06, 0.08, 0, 0.03, 0, darkWoodMat());
      addBox(group, 0.05, 0.78, 0.05, 0, 0.42, 0, cedarMat());
      addCylinder(group, 0.04, 0.04, 0.08, 8, 0, 0.78, 0.05, brassMat());
      const bladeColors = ["#e86f68", "#f2b955", "#5fb573", "#6ba4d4"];
      const hub = new THREE.Group();
      hub.position.set(0, 0.78, 0.08);
      hub.rotation.z = 0.25;
      for (let i = 0; i < 4; i++) {
        const arm = new THREE.Group();
        arm.rotation.z = (i * Math.PI) / 2;
        const vaneMat = makeItemMat(null, bladeColors[i], { side: THREE.DoubleSide });
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.025), vaneMat);
        blade.position.set(0.06, 0.14, 0);
        blade.rotation.y = 0.25;
        blade.castShadow = true;
        arm.add(blade);
        hub.add(arm);
      }
      group.add(hub);
      break;
    }

    case "yard_flower_arch": {
      for (const sx of [-0.39, 0.39]) {
        addBox(group, 0.08, 1.06, 0.08, sx, 0.53, -0.14, cedarMat());
        addBox(group, 0.08, 1.06, 0.08, sx, 0.53, 0.14, cedarMat());
      }
      addBox(group, 0.9, 0.1, 0.38, 0, 1.08, 0, cedarMat());
      const vineMat = makeItemMat("leaf_monstera", "#5da978");
      const bloomMat = makeItemMat("fabric_rose", "#e0849c");
      addBox(group, 0.14, 0.46, 0.24, -0.37, 0.72, 0, vineMat, false);
      addBox(group, 0.14, 0.46, 0.24, 0.37, 0.72, 0, vineMat, false);
      addBox(group, 0.72, 0.1, 0.32, 0, 1.15, 0, vineMat, false);
      for (const [bx, by, bz] of [
        [-0.24, 1.18, 0.14],
        [0.05, 1.2, -0.1],
        [0.28, 1.16, 0.12],
        [-0.36, 0.82, 0.12],
        [0.36, 0.76, -0.12],
      ] as [number, number, number][]) {
        addBox(group, 0.1, 0.08, 0.08, bx, by, bz, bloomMat, false);
      }
      break;
    }

    case "clover_star_globe": {
      addCylinder(group, 0.22, 0.26, 0.1, 8, 0, 0.05, 0, darkWoodMat());
      addCylinder(group, 0.14, 0.18, 0.32, 8, 0, 0.26, 0, slateMat());
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.025, 6, 18), brassMat());
      ring.position.set(0, 0.74, 0);
      ring.rotation.x = 0.42;
      ring.castShadow = true;
      group.add(ring);

      const starMat = makeItemMat("crystal_facet", "#738ce8", {
        emissiveHex: "#738ce8",
        emissiveIntensity: 0.12,
        roughness: 0.2,
        metalness: 0.15,
      });
      const starCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 1), starMat);
      starCore.position.set(0, 0.74, 0);
      starCore.castShadow = true;
      starCore.userData.sajuCrystal = true;
      group.add(starCore);
      animateTargets.push({ mesh: starCore, baseY: 0.74, speed: 2.3, amp: 0.04 });
      attachWarmLight(group, 0, 0.78, 0.06, "#738ce8", starMat, lamps, 2.5, 1.4);
      break;
    }

    default: {
      const meta = getCatalogItem(itemId);
      const fallbackMat = makeItemMat(null, meta?.paletteHex ?? "#8d7b68");
      addBox(group, 0.52, 0.44, 0.52, 0, 0.22, 0, fallbackMat);
      break;
    }
  }

  return {
    group,
    isWalkableSurface,
    lamps,
    animateTargets,
  };
}
