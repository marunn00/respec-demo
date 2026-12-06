/**
 * Houses (observatory cottage, kitchen cottage, plain cottage), empty lots with the
 * "새 펫 입양" sign, plaza furniture and small props. Static parts are batched per
 * material; animated bits (windows, lantern glow, smoke, flags, fountain) are returned.
 */
import * as THREE from "three";
import type { DecorRotation, Season } from "../../lib/contracts";
import { hash2, HOUSE_D, HOUSE_W, VILLAGE_SIZE, type DecorItem, type VillageLayout, type VillageLot } from "./layout";
import { getBuildTexture, getWindowGlowMask, paintIcon, pixelTexture, type BuildTex } from "./pixelArt";
import { gableEnd, gableRoof, MeshBatcher, scaleUv, worldBox, type Tint } from "./batch";
import { patchWorldMaterial, type WorldUniforms } from "./worldShader";
import { surfaceY, tileToWorld, WATER_Y } from "./terrain";
import { PixelQuadParticles } from "./effects";

export const YARD_COLS = 3;
export const YARD_ROWS = 2;

export const HOUSE_SKIN_IDS = [
  "skin_default",
  "skin_starlight_roof",
  "skin_herb_cottage",
  "skin_raindrop_glass",
  "skin_hanok_tile",
] as const;

export type HouseSkinId = (typeof HOUSE_SKIN_IDS)[number];

export interface HouseSkinSpec {
  id: HouseSkinId;
  roofTex: BuildTex | null;
  domeTex: BuildTex | null;
  wallTex: BuildTex | null;
  wallTint: string | null;
  trimTint: string | null;
  ridgeTint: string | null;
  doorTex: "doorStarlight" | "doorHerb" | "doorGlass" | "doorHanok" | null;
}

const HOUSE_SKIN_SPECS: Record<HouseSkinId, HouseSkinSpec> = {
  skin_default: {
    id: "skin_default",
    roofTex: null,
    domeTex: null,
    wallTex: null,
    wallTint: null,
    trimTint: null,
    ridgeTint: null,
    doorTex: null,
  },
  skin_starlight_roof: {
    id: "skin_starlight_roof",
    roofTex: "roofStarlight",
    domeTex: "domeNavy",
    wallTex: "wallStarlight",
    wallTint: "#e2e1f4",
    trimTint: "#46578c",
    ridgeTint: "#2b396b",
    doorTex: "doorStarlight",
  },
  skin_herb_cottage: {
    id: "skin_herb_cottage",
    roofTex: "roofHerb",
    domeTex: "roofHerb",
    wallTex: "wallHerb",
    wallTint: "#f2e2c8",
    trimTint: "#6c4b37",
    ridgeTint: "#7e3b28",
    doorTex: "doorHerb",
  },
  skin_raindrop_glass: {
    id: "skin_raindrop_glass",
    roofTex: "roofGlass",
    domeTex: "roofGlass",
    wallTex: "wallGlass",
    wallTint: "#d5efec",
    trimTint: "#466d69",
    ridgeTint: "#3e6662",
    doorTex: "doorGlass",
  },
  skin_hanok_tile: {
    id: "skin_hanok_tile",
    roofTex: "roofHanok",
    domeTex: "roofHanok",
    wallTex: "wallHanok",
    wallTint: "#efe5d2",
    trimTint: "#6d4c37",
    ridgeTint: "#2f333d",
    doorTex: "doorHanok",
  },
};

/** Resolve BE-2 house skin ID into roof/wall/door material overrides (falls back cleanly to default). */
export function resolveHouseSkin(skinId: string | null | undefined): HouseSkinSpec {
  if (skinId && skinId in HOUSE_SKIN_SPECS) return HOUSE_SKIN_SPECS[skinId as HouseSkinId];
  return HOUSE_SKIN_SPECS.skin_default;
}

/** World coordinates for a 3×2 front-yard grid cell (x ∈ 0..2, z ∈ 0..1) on a lot. */
export function yardTileToWorld(
  layout: VillageLayout,
  lot: VillageLot,
  x: number,
  z: number
): { x: number; y: number; z: number } {
  const cx = Math.max(0, Math.min(YARD_COLS - 1, Math.round(x)));
  const cz = Math.max(0, Math.min(YARD_ROWS - 1, Math.round(z)));
  const w = tileToWorld(lot.x + cx, lot.z + HOUSE_D + cz);
  const y = Math.max(0, surfaceY(layout, w.x, w.z));
  return { x: w.x, y, z: w.z };
}

/** Inverse of yardTileToWorld: returns 3×2 yard cell coords or null if outside this lot's yard. */
export function worldToYardTile(lot: VillageLot, wx: number, wz: number): { x: number; z: number } | null {
  const half = VILLAGE_SIZE / 2;
  const tx = Math.floor(wx + half) - lot.x;
  const tz = Math.floor(wz + half) - (lot.z + HOUSE_D);
  if (tx < 0 || tx >= YARD_COLS || tz < 0 || tz >= YARD_ROWS) return null;
  return { x: tx, z: tz };
}

/** Star particles shown in/over the plaza 별숲 한판 jar based on ownerTotal score. */
export function clampStarCount(ownerTotal: number): number {
  const n = Number.isFinite(ownerTotal) ? Math.round(ownerTotal) : 0;
  return Math.max(3, Math.min(24, n));
}

export interface YardFootprint {
  w: number;
  d: number;
}

const YARD_ITEM_FOOTPRINTS: Record<string, YardFootprint> = {
  yard_bench: { w: 1, d: 1 },
  yard_lantern: { w: 1, d: 1 },
  yard_flower_arch: { w: 1, d: 1 },
  yard_mailbox: { w: 1, d: 1 },
  yard_pinwheel: { w: 1, d: 1 },
};

/**
 * Tile footprint of a yard item after rotation.
 * NOTE for merge with fe2a: once `src/lib/decor/footprint.ts` lands, delegate this to `itemFootprint(itemId, rotation)`.
 */
export function yardItemFootprint(itemId: string, rotation: DecorRotation = 0): YardFootprint {
  const base = YARD_ITEM_FOOTPRINTS[itemId] ?? { w: 1, d: 1 };
  return rotation === 90 || rotation === 270 ? { w: base.d, d: base.w } : { w: base.w, d: base.d };
}

/** Cells covered by an item at (x, z) on the 3×2 front yard grid. */
export function yardOccupiedCells(
  itemId: string,
  x: number,
  z: number,
  rotation: DecorRotation
): { x: number; z: number }[] {
  const fp = yardItemFootprint(itemId, rotation);
  const ax = Math.round(x);
  const az = Math.round(z);
  const cells: { x: number; z: number }[] = [];
  for (let dx = 0; dx < fp.w; dx++) {
    for (let dz = 0; dz < fp.d; dz++) {
      cells.push({ x: ax + dx, z: az + dz });
    }
  }
  return cells;
}

/** Validate 3×2 yard bounds and non-overlap against existing draft items (ignoring `ignoreKey` when moving). */
export function isYardPlacementValid(
  items: readonly { key: string; itemId: string; x: number; y: number; rotation: DecorRotation }[],
  candidate: { itemId: string; x: number; y: number; rotation: DecorRotation; ignoreKey?: string | null }
): boolean {
  const cells = yardOccupiedCells(candidate.itemId, candidate.x, candidate.y, candidate.rotation);
  for (const c of cells) {
    if (c.x < 0 || c.x >= YARD_COLS || c.z < 0 || c.z >= YARD_ROWS) return false;
  }
  const taken = new Set<string>();
  for (const it of items) {
    if (candidate.ignoreKey && it.key === candidate.ignoreKey) continue;
    for (const c of yardOccupiedCells(it.itemId, it.x, it.y, it.rotation)) {
      taken.add(`${c.x},${c.z}`);
    }
  }
  return cells.every((c) => !taken.has(`${c.x},${c.z}`));
}

/** Smooth house skin cross-fade weights (respects reducedMotion). */
export function skinCrossFadeWeights(
  t: number,
  dur: number,
  reducedMotion: boolean
): { outOpacity: number; inOpacity: number; done: boolean } {
  if (reducedMotion || dur <= 0 || t >= dur) return { outOpacity: 0, inOpacity: 1, done: true };
  const k = Math.max(0, Math.min(1, t / dur));
  const s = k * k * (3 - 2 * k);
  return { outOpacity: 1 - s, inOpacity: s, done: false };
}

/** Smooth ease-back arc for invalid drops returning to origin (or fading out to drawer). */
export function evalInvalidReturn(
  k: number,
  from: { x: number; y: number; z: number },
  to: { x: number; y: number; z: number } | null
): { x: number; y: number; z: number; scale: number; opacity: number } {
  const c = Math.max(0, Math.min(1, k));
  const e = 1 - Math.pow(1 - c, 3);
  if (!to) {
    return {
      x: from.x,
      y: from.y + Math.sin(c * Math.PI) * 0.14,
      z: from.z,
      scale: 1 - 0.65 * e,
      opacity: 0.72 * (1 - e),
    };
  }
  return {
    x: from.x + (to.x - from.x) * e,
    y: from.y + (to.y - from.y) * e + Math.sin(c * Math.PI) * 0.24,
    z: from.z + (to.z - from.z) * e,
    scale: 1 + Math.sin(c * Math.PI) * 0.08,
    opacity: 0.85 + 0.15 * e,
  };
}

export interface HouseYardItem {
  key?: string;
  itemId: string;
  x: number;
  z: number;
  rotation: number;
}

export interface HouseDecorInput {
  skinId: string;
  yard?: HouseYardItem[];
}

export interface YardGhostInput {
  itemId: string;
  x: number;
  z: number;
  rotation: 0 | 90 | 180 | 270;
  valid: boolean;
}

export type YardPickResult =
  | { kind: "item"; key: string; itemId: string; x: number; z: number; rotation: DecorRotation }
  | { kind: "tile"; x: number; z: number; world: THREE.Vector3 };

export interface YardFocusFrame {
  center: THREE.Vector3;
  houseCenter: THREE.Vector3;
  yardCenter: THREE.Vector3;
  radiusWorld: number;
}

export interface PlazaClashVisual {
  ownerTotal: number;
  outcome: "ahead" | "tied" | "behind";
}

export interface HouseHit {
  lotId: number;
  petId: number | null;
  /** world position in front of the door (for camera focus / pets) */
  door: THREE.Vector3;
  center: THREE.Vector3;
  kind: VillageLot["houseKind"];
}

export interface PropsBuild {
  group: THREE.Group;
  /** warm light sources (lanterns, hearth, crystal) — world positions, for lit pet sprites */
  lights: THREE.Vector3[];
  /** world origins of chimneys/hearths (for avoiding smoke overlap on bubbles) */
  chimneys: THREE.Vector3[];
  /** hit proxy for the plaza notice board */
  boardTarget: THREE.Object3D | null;
  /** base world position of the plaza notice board & star jar */
  boardPos: THREE.Vector3 | null;
  boardJarPos: THREE.Vector3 | null;
  /** hit proxies for 3×2 yard tiles when yard edit mode is active */
  yardHitTargets: THREE.Object3D[];
  /** hit proxies for placed yard props when yard edit mode is active */
  yardItemHitTargets: THREE.Object3D[];
  playBuild(lotId: number, reducedMotion: boolean): Promise<void>;
  /** wind (km/h) for anemometers, weather vanes, windsocks and yard pinwheels */
  setWind(kmh: number): void;
  /** Seasonal & Korean festival props in the plaza */
  setSeason(season: Season, festivalId: string | null): void;
  /** Apply house skin + 3×2 front yard decor for a pet's house */
  setHouseDecor(
    petId: number,
    decor: HouseDecorInput,
    opts?: {
      animate?: boolean;
      crossFade?: boolean;
      reducedMotion?: boolean;
      onLand?: (worldPos: THREE.Vector3, itemId: string) => void;
    }
  ): void;
  /** Highlight 3×2 yard tiles in front of a pet's house for placement editing (null exits) */
  setYardEditMode(petId: number | null): { center: THREE.Vector3 } | null;
  /** Preview ghost yard item with valid/invalid tint and smooth tile snap */
  setYardGhost(g: YardGhostInput | null, reducedMotion?: boolean): void;
  /** Hide/unhide one placed prop while the user drags it */
  setYardHiddenKey(key: string | null): void;
  /** Highlight a placed yard prop with a selection ring (null clears) */
  setYardSelection(key: string | null): void;
  /** Preview a 90° rotation on an already placed yard prop */
  rotateYardItemPreview(key: string, rotation: DecorRotation): void;
  /** Ease an invalid drop back to its origin tile (or fade out if returning to drawer) */
  playYardInvalidReturn(opts: {
    itemId: string;
    fromWorld: THREE.Vector3;
    toWorld: THREE.Vector3 | null;
    rotation: DecorRotation;
    restoreKey?: string | null;
    reducedMotion?: boolean;
  }): void;
  /** Raycast placed yard props or 3×2 tiles for the active edit lot */
  pickYard(ray: THREE.Ray): YardPickResult | null;
  /** Raycast only the 3×2 yard tile plane for the active edit lot (ignores placed props) */
  pickYardTile(ray: THREE.Ray): { x: number; z: number; world: THREE.Vector3 } | null;
  /** World center of one 3×2 yard tile for a pet */
  getYardTileWorld(petId: number, x: number, z: number): THREE.Vector3 | null;
  /** Top-center world anchor for floating toolbar controls over a selected yard prop */
  getYardItemAnchorWorld(key: string): THREE.Vector3 | null;
  /** House + front yard focus geometry for studio camera framing and spotlight dimming */
  getYardFocusFrame(petId: number): YardFocusFrame | null;
  /** Mount or update plaza notice-board star jar & pennant from today's 별숲 한판 result */
  setPlazaClash(state: PlazaClashVisual | null): void;
  skipBuild(): void;
  readonly building: boolean;
  hitTargets: THREE.Object3D[];
  houses: Map<number, HouseHit>; // by lotId
  veggies: { x: number; z: number; v: number }[];
  update(dt: number, t: number, glow: number, night: number, reducedMotion: boolean, px?: number): void;
  dispose(): void;
}

type Key =
  | BuildTex
  | "flat"
  | "glass"
  | "doorTex"
  | "doorArchTex"
  | "doorStarlight"
  | "doorHerb"
  | "doorGlass"
  | "doorHanok"
  | "emissive";

const TEX_KEYS = new Set<string>([
  "plaster",
  "timber",
  "planks",
  "plankWall",
  "stoneWall",
  "roofRed",
  "roofNavy",
  "roofGreen",
  "roofSky",
  "roofStarlight",
  "roofHerb",
  "roofGlass",
  "roofHanok",
  "wallStarlight",
  "wallHerb",
  "wallGlass",
  "wallHanok",
  "domeNavy",
  "brass",
  "brick",
  "thatch",
  "notice",
  "soil",
  "awning",
]);

export function buildProps(layout: VillageLayout, uniforms: WorldUniforms): PropsBuild {
  const group = new THREE.Group();
  group.name = "props";
  const disposables: { dispose(): void }[] = [];

  const windowMat = new THREE.MeshLambertMaterial({
    map: getBuildTexture("window"),
    emissiveMap: getWindowGlowMask(false),
    emissive: new THREE.Color("#ffc36b"),
    emissiveIntensity: 0,
    alphaTest: 0.5,
  });
  const windowRoundMat = new THREE.MeshLambertMaterial({
    map: getBuildTexture("windowRound"),
    emissiveMap: getWindowGlowMask(true),
    emissive: new THREE.Color("#ffd98a"),
    emissiveIntensity: 0,
    alphaTest: 0.5,
  });
  const bulbMat = new THREE.MeshBasicMaterial({ color: "#5a4a3a" });
  disposables.push(windowMat, windowRoundMat, bulbMat);

  const matCache = new Map<string, THREE.Material>();
  const makeMat = (key: string): THREE.Material => {
    const hit = matCache.get(key);
    if (hit) return hit;
    const m = makeMatRaw(key);
    matCache.set(key, m);
    return m;
  };
  const makeMatRaw = (key: string): THREE.Material => {
    if (key === "flat") return patchWorldMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), uniforms, { cloud: true });
    if (
      key === "doorTex" ||
      key === "doorArchTex" ||
      key === "doorStarlight" ||
      key === "doorHerb" ||
      key === "doorGlass" ||
      key === "doorHanok"
    ) {
      const texKey: BuildTex = key === "doorTex" ? "door" : key === "doorArchTex" ? "doorArch" : (key as BuildTex);
      return new THREE.MeshLambertMaterial({ map: getBuildTexture(texKey), alphaTest: 0.5, vertexColors: true });
    }
    if (key === "signAdopt") return new THREE.MeshLambertMaterial({ map: getBuildTexture("signAdopt"), vertexColors: true });
    if (TEX_KEYS.has(key))
      return patchWorldMaterial(new THREE.MeshLambertMaterial({ map: getBuildTexture(key as BuildTex), vertexColors: true }), uniforms, { cloud: true });
    if (key === "emissive") return new THREE.MeshBasicMaterial({ vertexColors: true });
    return new THREE.MeshLambertMaterial({ vertexColors: true });
  };
  const sharedBatch = new MeshBatcher(makeMat);
  let batch = sharedBatch;
  /** parent for sprites/flags created while building (house group during a house build) */
  let parent: THREE.Object3D = group;

  const box = (
    key: Key,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    opts: { rotY?: number; tint?: Tint; shade?: number; rot?: [number, number, number] } = {}
  ) =>
    batch.add(worldBox(w, h, d), key, {
      position: [x, y, z],
      rotation: opts.rot ?? [0, opts.rotY ?? 0, 0],
      tint: opts.tint,
      shadeBottom: opts.shade,
    });

  const cyl = (
    key: Key,
    rt: number,
    rb: number,
    h: number,
    seg: number,
    x: number,
    y: number,
    z: number,
    opts: { tint?: Tint; rot?: [number, number, number]; uv?: [number, number]; shade?: number } = {}
  ) => {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, false);
    scaleUv(g, opts.uv?.[0] ?? Math.PI * 2 * Math.max(rt, rb), opts.uv?.[1] ?? h);
    batch.add(g, key, { position: [x, y, z], rotation: opts.rot, tint: opts.tint, shadeBottom: opts.shade });
  };

  /** Plane facing +z rotated by rotY, in its own mesh list (windows/doors/signs). */
  const facade: { geom: THREE.BufferGeometry; mat: THREE.Material }[] = [];
  const flushFacade = (target: THREE.Object3D) => {
    for (const f of facade.splice(0)) {
      const m = new THREE.Mesh(f.geom, f.mat);
      m.receiveShadow = true;
      target.add(m);
      disposables.push(f.geom);
    }
  };
  const windowPlane = (round: boolean, x: number, y: number, z: number, rotY: number, size = 0.62) => {
    const g = new THREE.PlaneGeometry(size, size);
    g.rotateY(rotY);
    g.translate(x, y, z);
    facade.push({ geom: g, mat: round ? windowRoundMat : windowMat });
  };

  const sharedMatSet = new Set<THREE.Material>([
    windowMat,
    windowRoundMat,
  ]);
  const clearGroupOwned = (root: THREE.Object3D) => {
    root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        if (!o.name.startsWith("batch:")) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const mm of mats) {
            if (!sharedMatSet.has(mm)) mm.dispose();
          }
        }
      } else if (o instanceof THREE.LineSegments) {
        o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const mm of mats) {
          if (!sharedMatSet.has(mm)) mm.dispose();
        }
      } else if (o instanceof THREE.Sprite) {
        (o.material as THREE.Material).dispose();
      }
    });
  };

  let currentLotId: number | null = null;
  let recordVeggies = true;
  const lotGlowPositions = new Map<number, THREE.Vector3[]>();
  const yardLights = new Map<number, THREE.Vector3[]>();
  const baseLightPositions: THREE.Vector3[] = [];
  const lotChimneys = new Map<number, THREE.Vector3[]>();
  const baseChimneys: THREE.Vector3[] = [];
  let clashLightPos: THREE.Vector3 | null = null;

  const glows: { sprite: THREE.Sprite; pool: THREE.Mesh | null; base: number; ph: number; lotId: number | null; yardLotId: number | null }[] = [];
  const glowTex = getBuildTexture("lanternGlow");
  const poolTex = getBuildTexture("glowPool");
  const poolGeom = new THREE.PlaneGeometry(1, 1);
  poolGeom.rotateX(-Math.PI / 2);
  disposables.push(poolGeom);
  const addGlow = (x: number, y: number, z: number, size: number, color: string, pool = true, yardLotId: number | null = null) => {
    const mat = new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.set(size, size, 1);
    parent.add(sprite);
    let poolMesh: THREE.Mesh | null = null;
    if (pool) {
      const pm = new THREE.MeshBasicMaterial({ map: poolTex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 });
      poolMesh = new THREE.Mesh(poolGeom, pm);
      const gy = surfaceY(layout, x, z) + 0.02;
      poolMesh.position.set(x, gy, z);
      poolMesh.scale.set(size * 2.2, 1, size * 2.2);
      poolMesh.renderOrder = 2;
      parent.add(poolMesh);
    }
    const ownerLot = yardLotId !== null ? null : currentLotId;
    glows.push({ sprite, pool: poolMesh, base: 1, ph: (x * 3.1 + z * 1.7) % 6.28, lotId: ownerLot, yardLotId });
    if (yardLotId !== null) {
      const arr = yardLights.get(yardLotId) ?? [];
      arr.push(new THREE.Vector3(x, y, z));
      yardLights.set(yardLotId, arr);
    } else if (ownerLot !== null) {
      const arr = lotGlowPositions.get(ownerLot) ?? [];
      arr.push(new THREE.Vector3(x, y, z));
      lotGlowPositions.set(ownerLot, arr);
    } else {
      baseLightPositions.push(new THREE.Vector3(x, y, z));
    }
  };

  /* ───────── smoke ───────── */
  const smokeTex = pixelTexture(paintIcon("smoke"));
  disposables.push(smokeTex);
  const smoke: { sprite: THREE.Sprite; origin: THREE.Vector3; age: number; life: number; lotId: number | null }[] = [];
  const chimneys: THREE.Vector3[] = [];
  const syncChimneys = () => {
    chimneys.length = 0;
    chimneys.push(...baseChimneys);
    for (const arr of lotChimneys.values()) chimneys.push(...arr);
  };
  const addChimney = (x: number, y: number, z: number) => {
    const pt = new THREE.Vector3(x, y, z);
    if (currentLotId !== null) {
      const arr = lotChimneys.get(currentLotId) ?? [];
      arr.push(pt);
      lotChimneys.set(currentLotId, arr);
    } else {
      baseChimneys.push(pt);
    }
    for (let i = 0; i < 7; i++) {
      const mat = new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0.0, color: "#f4f1ea" });
      const s = new THREE.Sprite(mat);
      s.scale.set(0.3, 0.3, 1);
      parent.add(s);
      smoke.push({ sprite: s, origin: new THREE.Vector3(x, y, z), age: (i / 7) * 3.2, life: 3.2, lotId: currentLotId });
    }
  };

  /* ───────── flags ───────── */
  const flags: { mesh: THREE.Mesh; ph: number; lotId: number | null }[] = [];
  const flagMat = patchWorldMaterial(
    new THREE.MeshLambertMaterial({ map: getBuildTexture("starFlag"), side: THREE.DoubleSide, alphaTest: 0.5 }),
    uniforms,
    { cloud: true }
  );
  disposables.push(flagMat);
  sharedMatSet.add(flagMat);

  /* ───────── badges (+ over empty lots) ───────── */
  const plusTex = pixelTexture(paintIcon("plus"));
  disposables.push(plusTex);
  const badges: { sprite: THREE.Sprite; y: number; ph: number; lotId: number | null }[] = [];

  const hitTargets: THREE.Object3D[] = [];
  const yardHitTargets: THREE.Object3D[] = [];
  const yardItemHitTargets: THREE.Object3D[] = [];
  let boardTarget: THREE.Object3D | null = null;
  let boardPos: THREE.Vector3 | null = null;
  let boardJarPos: THREE.Vector3 | null = null;
  const houseGroups = new Map<number, THREE.Group>();
  const lotSkinIds = new Map<number, HouseSkinId>();
  let windKmh = 8;
  let curSeason: Season = "spring";
  const houses = new Map<number, HouseHit>();
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  disposables.push(hitMat);
  sharedMatSet.add(hitMat);
  const veggies: { x: number; z: number; v: number }[] = [];

  const lantern = (x: number, z: number, h = 1.15, trimTint?: string | null) => {
    const y0 = surfaceY(layout, x, z);
    box("plankWall", 0.12, h, 0.12, x, y0 + h / 2, z, { tint: trimTint ?? "#a08a78", shade: 0.4 });
    box("flat", 0.3, 0.06, 0.3, x, y0 + h + 0.03, z, { tint: "#4a3a32" });
    box("emissive", 0.2, 0.22, 0.2, x, y0 + h + 0.17, z, { tint: "#ffe2a0" });
    box("flat", 0.32, 0.06, 0.32, x, y0 + h + 0.31, z, { tint: "#4a3a32" });
    box("flat", 0.12, 0.08, 0.12, x, y0 + h + 0.38, z, { tint: "#4a3a32" });
    addGlow(x, y0 + h + 0.17, z, 1.0, "#ffcf7a");
  };

  /* ───────── weather station cottage (weather pet) ───────── */
  const spinners: { obj: THREE.Object3D; kind: "anemo" | "vane" | "sock"; base: number; lotId: number | null }[] = [];
  const stationMats = {
    metal: patchWorldMaterial(new THREE.MeshLambertMaterial({ color: "#c7ccd2" }), uniforms, { cloud: true }),
    dark: patchWorldMaterial(new THREE.MeshLambertMaterial({ color: "#4a4f5a" }), uniforms, { cloud: true }),
    cup: patchWorldMaterial(new THREE.MeshLambertMaterial({ color: "#f2f4f7" }), uniforms, { cloud: true }),
    sockA: patchWorldMaterial(new THREE.MeshLambertMaterial({ color: "#f08a3c", side: THREE.DoubleSide }), uniforms, { cloud: true }),
    sockB: patchWorldMaterial(new THREE.MeshLambertMaterial({ color: "#fbf6ec", side: THREE.DoubleSide }), uniforms, { cloud: true }),
    vane: patchWorldMaterial(new THREE.MeshLambertMaterial({ color: "#d1a645" }), uniforms, { cloud: true }),
  };
  Object.values(stationMats).forEach((m) => disposables.push(m));
  sharedMatSet.add(stationMats.metal);
  sharedMatSet.add(stationMats.dark);
  sharedMatSet.add(stationMats.cup);
  sharedMatSet.add(stationMats.sockA);
  sharedMatSet.add(stationMats.sockB);
  sharedMatSet.add(stationMats.vane);
  const liveBox = (parentObj: THREE.Object3D, mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const g = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parentObj.add(m);
    return m;
  };

  function purgeLotOwned(lotId: number): void {
    for (let i = glows.length - 1; i >= 0; i--) {
      if (glows[i].lotId === lotId) {
        (glows[i].sprite.material as THREE.Material).dispose();
        if (glows[i].pool) (glows[i].pool!.material as THREE.Material).dispose();
        glows.splice(i, 1);
      }
    }
    for (let i = smoke.length - 1; i >= 0; i--) {
      if (smoke[i].lotId === lotId) {
        (smoke[i].sprite.material as THREE.Material).dispose();
        smoke.splice(i, 1);
      }
    }
    for (let i = flags.length - 1; i >= 0; i--) {
      if (flags[i].lotId === lotId) flags.splice(i, 1);
    }
    for (let i = spinners.length - 1; i >= 0; i--) {
      if (spinners[i].lotId === lotId) spinners.splice(i, 1);
    }
    for (let i = badges.length - 1; i >= 0; i--) {
      if (badges[i].lotId === lotId) {
        (badges[i].sprite.material as THREE.Material).dispose();
        badges.splice(i, 1);
      }
    }
    lotGlowPositions.delete(lotId);
    lotChimneys.delete(lotId);
  }

  function rebuildHouseLot(lot: VillageLot, skin: HouseSkinSpec, initial: boolean): void {
    const c = tileToWorld(lot.x + 1, lot.z + 1);
    const base = Math.max(0, surfaceY(layout, c.x, c.z));
    const side = lot.x >= 12 ? -1 : 1;
    const houseGroup = houseGroups.get(lot.lotId)!;
    if (!initial) {
      clearGroupOwned(houseGroup);
      purgeLotOwned(lot.lotId);
      houseGroup.clear();
    }
    lotSkinIds.set(lot.lotId, skin.id);
    currentLotId = lot.lotId;
    recordVeggies = initial;
    batch = new MeshBatcher(makeMat);
    parent = houseGroup;
    if (lot.houseKind === "kitchen") buildKitchen(c.x, base, c.z, side, skin);
    else if (lot.houseKind === "weather") buildWeatherStation(c.x, base, c.z, skin);
    else if (lot.houseKind === "observatory") buildObservatory(c.x, base, c.z, skin);
    else if (lot.houseKind === "cottage") buildCottage(c.x, base, c.z, lot, skin);
    else buildEmptyLot(c.x, base, c.z);
    if (lot.houseKind !== "empty") {
      // mailbox beside the doorstep
      const mx = c.x + 1.15;
      const mz = c.z + 1.32;
      box("plankWall", 0.08, 0.6, 0.08, mx, base + 0.3, mz, { tint: skin.trimTint ?? undefined });
      box("flat", 0.26, 0.2, 0.34, mx, base + 0.68, mz, {
        tint: skin.ridgeTint ?? (lot.houseKind === "observatory" ? "#4b5bb0" : "#d8553f"),
      });
      box("flat", 0.04, 0.12, 0.03, mx + 0.15, base + 0.72, mz - 0.08, { tint: "#ffd85a" });
    }
    flushFacade(houseGroup);
    batch.build(houseGroup, { castShadow: (k) => k !== "emissive" && k !== "signAdopt" });
    batch = sharedBatch;
    parent = group;
    currentLotId = null;
    recordVeggies = true;
    if (!initial) {
      syncChimneys();
      syncLights();
    }
  }

  /* ───────── houses ───────── */
  for (const lot of layout.lots) {
    const c = tileToWorld(lot.x + 1, lot.z + 1); // centre tile of 3×3
    const base = Math.max(0, surfaceY(layout, c.x, c.z));
    const doorW = tileToWorld(lot.door.x, lot.door.z);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(HOUSE_W, 3.2, HOUSE_D + 0.6), hitMat);
    hit.position.set(c.x, base + 1.6, c.z + 0.2);
    hit.userData = { lotId: lot.lotId, petId: lot.petId, kind: lot.houseKind };
    group.add(hit);
    hitTargets.push(hit);
    houses.set(lot.lotId, {
      lotId: lot.lotId,
      petId: lot.petId,
      door: new THREE.Vector3(doorW.x, base, doorW.z),
      center: new THREE.Vector3(c.x, base, c.z),
      kind: lot.houseKind,
    });

    const houseGroup = new THREE.Group();
    houseGroup.name = `house:${lot.lotId}`;
    houseGroup.userData = { lotId: lot.lotId, petId: lot.petId, pivot: new THREE.Vector3(c.x, base, c.z) };
    group.add(houseGroup);
    houseGroups.set(lot.lotId, houseGroup);
    rebuildHouseLot(lot, HOUSE_SKIN_SPECS.skin_default, true);
  }

  function windowsOn(cx: number, y: number, cz: number, w: number, d: number, round = false, skipFront = false) {
    if (!skipFront) {
      windowPlane(round, cx - w * 0.3, y, cz + d / 2 + 0.012, 0);
      windowPlane(round, cx + w * 0.3, y, cz + d / 2 + 0.012, 0);
    }
    windowPlane(round, cx + w / 2 + 0.012, y, cz, Math.PI / 2);
    windowPlane(round, cx - w / 2 - 0.012, y, cz, -Math.PI / 2);
  }

  function door(cx: number, y: number, z: number, arch = false, doorKey: Key | null = null) {
    const g = new THREE.PlaneGeometry(0.62, 0.9);
    batch.add(g, doorKey ?? (arch ? "doorArchTex" : "doorTex"), { position: [cx, y + 0.45, z + 0.013] });
    // doorstep
    box("stoneWall", 0.8, 0.08, 0.3, cx, y + 0.04, z + 0.15, { tint: "#d8d4cc" });
  }

  function buildKitchen(cx: number, y: number, cz: number, side: number, skin: HouseSkinSpec) {
    // House sits right of centre; the left strip of the lot is a vegetable garden with a well.
    const W = 2.0;
    const D = 2.0;
    const hx = cx + 0.38;
    const wallK: Key = skin.wallTex ?? "timber";
    const roofK: Key = skin.roofTex ?? "roofRed";
    const trimCol = skin.trimTint ?? "#8a6a50";
    box("stoneWall", W + 0.2, 0.26, D + 0.2, hx, y + 0.13, cz, { shade: 0.3 });
    box(wallK, W, 1.45, D, hx, y + 0.26 + 0.725, cz, { tint: skin.wallTint ?? undefined });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box("plankWall", 0.14, 1.45, 0.14, hx + (sx * W) / 2, y + 0.26 + 0.725, cz + (sz * D) / 2, { tint: trimCol });
    const eave = y + 0.26 + 1.45;
    batch.add(gableRoof(W, D, 1.0, 0.24), roofK, { position: [hx, eave, cz] });
    for (const sx of [-1, 1]) batch.add(gableEnd(D, 1.0), wallK, { position: [hx + (sx * W) / 2, eave, cz], rotation: [0, sx > 0 ? 0 : Math.PI, 0], tint: skin.wallTint ?? undefined });
    box("flat", W + 0.56, 0.1, 0.16, hx, eave + 1.03, cz, { tint: skin.ridgeTint ?? "#7d2f2b" });
    // chimney with smoke
    const chx = hx + 0.55;
    box("brick", 0.4, 1.3, 0.4, chx, eave + 0.55, cz - 0.45);
    box("stoneWall", 0.5, 0.12, 0.5, chx, eave + 1.24, cz - 0.45, { tint: "#a7a39a" });
    addChimney(chx, eave + 1.35, cz - 0.45);
    // door (aligned with the lot doorstep), striped awning, windows
    door(cx, y + 0.26, cz + D / 2, false, skin.doorTex);
    batch.add(worldBox(0.95, 0.06, 0.5), "awning", { position: [cx, y + 1.38, cz + D / 2 + 0.22], rotation: [0.35, 0, 0] });
    windowPlane(false, hx + 0.6, y + 1.0, cz + D / 2 + 0.012, 0);
    windowPlane(false, hx + W / 2 + 0.012, y + 1.0, cz, Math.PI / 2);
    windowPlane(false, hx - W / 2 - 0.012, y + 1.0, cz - 0.3, -Math.PI / 2);
    // crate of greens + sack by the wall
    box("planks", 0.34, 0.3, 0.34, hx + 0.6, y + 0.15, cz + D / 2 + 0.32, { tint: "#e8d2b6" });
    box("flat", 0.28, 0.06, 0.28, hx + 0.6, y + 0.33, cz + D / 2 + 0.32, { tint: "#7fbf5a" });
    // vegetable beds (left strip)
    const gx = cx - 1.05;
    for (let i = 0; i < 3; i++) {
      const bz = cz - 1.1 + i * 0.62;
      box("soil", 0.78, 0.16, 0.46, gx, y + 0.08, bz);
      box("plankWall", 0.82, 0.06, 0.05, gx, y + 0.17, bz + 0.24, { tint: "#9a7a5a" });
      if (recordVeggies) for (let k = 0; k < 3; k++) veggies.push({ x: gx - 0.25 + k * 0.25, z: bz + 0.06, v: i + side + 1 });
    }
    // picket fence on the outer edge
    const fx = cx - 1.47;
    for (let k = 0; k < 6; k++) box("plankWall", 0.07, 0.42, 0.07, fx, y + 0.21, cz - 1.35 + k * 0.36, { tint: "#efe6d6", shade: 0.3 });
    box("plankWall", 0.05, 0.05, 1.9, fx, y + 0.32, cz - 0.45, { tint: "#efe6d6" });
    box("plankWall", 0.05, 0.05, 1.9, fx, y + 0.14, cz - 0.45, { tint: "#efe6d6" });
    // well at the front-left corner
    const wx = cx - 1.02;
    const wz = cz + 1.0;
    cyl("stoneWall", 0.34, 0.38, 0.48, 8, wx, y + 0.24, wz);
    cyl("flat", 0.27, 0.27, 0.04, 8, wx, y + 0.45, wz, { tint: "#2f6f98" });
    box("plankWall", 0.07, 0.8, 0.07, wx - 0.32, y + 0.62, wz);
    box("plankWall", 0.07, 0.8, 0.07, wx + 0.32, y + 0.62, wz);
    batch.add(gableRoof(0.66, 0.5, 0.28, 0.06), roofK, { position: [wx, y + 1.02, wz] });
    box("flat", 0.58, 0.05, 0.05, wx, y + 0.86, wz, { tint: trimCol });
    cyl("planks", 0.08, 0.065, 0.13, 6, wx + 0.05, y + 0.7, wz, { tint: "#c8a070" });
  }

  function buildObservatory(cx: number, y: number, cz: number, skin: HouseSkinSpec) {
    const R = 1.05;
    const wallK: Key = skin.wallTex ?? "plaster";
    const annexWallK: Key = skin.wallTex ?? "plankWall";
    const roofK: Key = skin.roofTex ?? "roofNavy";
    const domeK: Key = skin.domeTex ?? "domeNavy";
    const trimCol = skin.trimTint ?? "#7a5a46";
    cyl("stoneWall", R + 0.18, R + 0.25, 0.3, 8, cx, y + 0.15, cz, { shade: 0.3 });
    cyl(wallK, R, R, 1.55, 8, cx, y + 0.3 + 0.775, cz, { tint: skin.wallTint ?? "#dcd8f2" });
    cyl("plankWall", R + 0.07, R + 0.07, 0.14, 8, cx, y + 1.85, cz, { tint: trimCol });
    // dome
    const dome = new THREE.SphereGeometry(R + 0.04, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
    scaleUv(dome, 6, 2);
    batch.add(dome, domeK, { position: [cx, y + 1.92, cz], rotation: [0, Math.PI / 8, 0] });
    // slit (dark band facing north-west, visible from above) + telescope poking out
    box("flat", 0.3, 0.06, 1.0, cx - 0.18, y + 2.72, cz - 0.42, { tint: "#151a36", rot: [0.55, 0.25, 0] });
    cyl("brass", 0.1, 0.13, 1.15, 8, cx - 0.32, y + 2.95, cz - 0.6, { rot: [-0.75, 0, 0.35] });
    cyl("flat", 0.14, 0.14, 0.08, 8, cx - 0.52, y + 3.33, cz - 0.98, { tint: "#2a2230", rot: [-0.75, 0, 0.35] });
    // finial + flag
    box("brass", 0.06, 0.9, 0.06, cx + 0.15, y + 3.25, cz + 0.05);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.39).translate(0.31, 0, 0), flagMat);
    flag.position.set(cx + 0.18, y + 3.5, cz + 0.05);
    flag.castShadow = true;
    parent.add(flag);
    flags.push({ mesh: flag, ph: cx, lotId: currentLotId });
    // annex with arched door, facing the camera
    const az = cz + R + 0.12;
    box(annexWallK, 1.0, 1.05, 0.62, cx, y + 0.3 + 0.525, az - 0.1, { tint: skin.wallTint ?? "#a99ad6" });
    batch.add(gableRoof(0.62, 1.0, 0.42, 0.12), roofK, { position: [cx, y + 1.35, az - 0.1], rotation: [0, Math.PI / 2, 0] });
    for (const sz of [-1, 1]) batch.add(gableEnd(1.0, 0.42), annexWallK, { position: [cx, y + 1.35, az - 0.1 + sz * 0.31], rotation: [0, sz > 0 ? -Math.PI / 2 : Math.PI / 2, 0], tint: skin.wallTint ?? "#a99ad6" });
    door(cx, y + 0.3, az + 0.21, true, skin.doorTex);
    // round windows around the tower
    for (const a of [-0.9, 0.9, Math.PI - 0.6, -Math.PI / 2 - 0.2, Math.PI / 2 + 0.2]) {
      const wx = cx + Math.sin(a) * (R + 0.012);
      const wz = cz + Math.cos(a) * (R + 0.012);
      windowPlane(true, wx, y + 1.25, wz, a, 0.5);
    }
    // star lamp + crystal planter
    lantern(cx - 1.2, cz + 1.25, 0.85, skin.trimTint);
    box("stoneWall", 0.34, 0.24, 0.34, cx - 1.25, y + 0.12, cz + 0.45, { tint: "#d8d4f0" });
    box("emissive", 0.11, 0.3, 0.11, cx - 1.25, y + 0.38, cz + 0.45, { tint: "#c4b0ff", rot: [0, 0.6, 0.15] });
    addGlow(cx - 1.25, y + 0.42, cz + 0.45, 0.6, "#b49bff", false);
  }

  function buildWeatherStation(cx: number, y: number, cz: number, skin: HouseSkinSpec) {
    const W = 2.0;
    const D = 1.9;
    const hx = cx + 0.3;
    const wallK: Key = skin.wallTex ?? "plaster";
    const roofK: Key = skin.roofTex ?? "roofSky";
    const trimCol = skin.trimTint ?? "#6f8fa8";
    const wallTint = skin.wallTint ?? "#e6f0f8";
    box("stoneWall", W + 0.2, 0.24, D + 0.2, hx, y + 0.12, cz, { shade: 0.3 });
    box(wallK, W, 1.4, D, hx, y + 0.24 + 0.7, cz, { tint: wallTint });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box("plankWall", 0.12, 1.4, 0.12, hx + (sx * W) / 2, y + 0.24 + 0.7, cz + (sz * D) / 2, { tint: trimCol });
    const eave = y + 0.24 + 1.4;
    batch.add(gableRoof(W, D, 0.95, 0.24), roofK, { position: [hx, eave, cz] });
    for (const sx of [-1, 1]) batch.add(gableEnd(D, 0.95), wallK, { position: [hx + (sx * W) / 2, eave, cz], rotation: [0, sx > 0 ? 0 : Math.PI, 0], tint: wallTint });
    if (skin.ridgeTint) box("flat", W + 0.48, 0.08, 0.14, hx, eave + 0.98, cz, { tint: skin.ridgeTint });
    door(cx, y + 0.24, cz + D / 2, false, skin.doorTex);
    windowPlane(true, hx + 0.6, y + 1.05, cz + D / 2 + 0.012, 0, 0.5);
    windowPlane(true, hx + W / 2 + 0.012, y + 1.05, cz, Math.PI / 2, 0.5);
    // weather vane on the ridge (turns with the wind)
    const vane = new THREE.Group();
    vane.position.set(hx + 0.5, eave + 0.95, cz);
    liveBox(vane, stationMats.dark, 0.04, 0.5, 0.04, 0, 0.25, 0);
    liveBox(vane, stationMats.vane, 0.55, 0.05, 0.05, 0, 0.45, 0);
    liveBox(vane, stationMats.vane, 0.12, 0.16, 0.03, -0.27, 0.45, 0); // tail fin
    liveBox(vane, stationMats.vane, 0.08, 0.08, 0.08, 0.28, 0.45, 0); // arrow head
    parent.add(vane);
    spinners.push({ obj: vane, kind: "vane", base: 0.6, lotId: currentLotId });
    // lattice mast with a spinning anemometer (left of the house)
    const mx = cx - 1.08;
    const mz = cz - 0.35;
    const H = 2.7;
    for (const [dx, dz] of [
      [-0.16, -0.16],
      [0.16, -0.16],
      [0.16, 0.16],
      [-0.16, 0.16],
    ])
      box("flat", 0.05, H, 0.05, mx + dx * 0.6, y + H / 2, mz + dz * 0.6, { tint: "#9aa3ad", rot: [dz * 0.12, 0, -dx * 0.12] });
    for (let k = 1; k < 5; k++) box("flat", 0.22, 0.03, 0.22, mx, y + (k * H) / 5, mz, { tint: "#9aa3ad" });
    const anemo = new THREE.Group();
    anemo.position.set(mx, y + H + 0.05, mz);
    liveBox(anemo, stationMats.metal, 0.05, 0.3, 0.05, 0, 0.15, 0);
    for (let k = 0; k < 3; k++) {
      const arm = new THREE.Group();
      arm.rotation.y = (k / 3) * Math.PI * 2;
      liveBox(arm, stationMats.metal, 0.4, 0.03, 0.03, 0.2, 0.3, 0);
      liveBox(arm, stationMats.cup, 0.1, 0.1, 0.1, 0.4, 0.3, 0.04);
      anemo.add(arm);
    }
    parent.add(anemo);
    spinners.push({ obj: anemo, kind: "anemo", base: 0, lotId: currentLotId });
    // windsock on a pole at the front-right corner
    const sx = cx + 1.25;
    const sz = cz + 1.05;
    box("plankWall", 0.06, 1.35, 0.06, sx, y + 0.68, sz, { tint: "#c7ccd2" });
    const sock = new THREE.Group();
    sock.position.set(sx, y + 1.3, sz);
    for (let k = 0; k < 4; k++) {
      const r0 = 0.12 - k * 0.022;
      const g = new THREE.CylinderGeometry(r0 - 0.02, r0, 0.16, 6, 1, true);
      g.rotateZ(Math.PI / 2);
      const m = new THREE.Mesh(g, k % 2 ? stationMats.sockB : stationMats.sockA);
      m.position.set(0.09 + k * 0.16, 0, 0);
      m.castShadow = true;
      sock.add(m);
    }
    parent.add(sock);
    spinners.push({ obj: sock, kind: "sock", base: -0.4, lotId: currentLotId });
    // rain gauge on a post (front-left)
    const gx = cx - 1.15;
    const gz = cz + 1.15;
    box("plankWall", 0.06, 0.55, 0.06, gx, y + 0.28, gz, { tint: "#8a6a50" });
    cyl("flat", 0.08, 0.08, 0.24, 8, gx, y + 0.66, gz, { tint: "#dff1ff" });
    cyl("flat", 0.065, 0.065, 0.1, 8, gx, y + 0.6, gz, { tint: "#6cb4ee" });
    lantern(cx - 0.55, cz + 1.3, 0.85, skin.trimTint);
  }

  function buildCottage(cx: number, y: number, cz: number, lot: VillageLot, skin: HouseSkinSpec) {
    const W = 2.2;
    const D = 1.9;
    const wallK: Key = skin.wallTex ?? "plankWall";
    const roofK: Key = skin.roofTex ?? "roofGreen";
    const wallTint = skin.wallTint ?? (hash2(lot.x, lot.z, 1) < 0.5 ? "#f2e6d0" : "#e6f0dc");
    box("stoneWall", W + 0.2, 0.24, D + 0.2, cx, y + 0.12, cz, { shade: 0.3 });
    box(wallK, W, 1.35, D, cx, y + 0.24 + 0.675, cz, { tint: wallTint });
    if (skin.trimTint) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) box("plankWall", 0.12, 1.35, 0.12, cx + (sx * W) / 2, y + 0.24 + 0.675, cz + (sz * D) / 2, { tint: skin.trimTint });
    }
    const eave = y + 0.24 + 1.35;
    batch.add(gableRoof(W, D, 0.95, 0.24), roofK, { position: [cx, eave, cz] });
    for (const sx of [-1, 1]) batch.add(gableEnd(D, 0.95), wallK, { position: [cx + (sx * W) / 2, eave, cz], rotation: [0, sx > 0 ? 0 : Math.PI, 0], tint: wallTint });
    if (skin.ridgeTint) box("flat", W + 0.48, 0.08, 0.14, cx, eave + 0.98, cz, { tint: skin.ridgeTint });
    door(cx, y + 0.24, cz + D / 2, false, skin.doorTex);
    windowsOn(cx, y + 0.95, cz, W, D);
    lantern(cx - 1.3, cz + 1.25, 0.9, skin.trimTint);
  }

  function buildEmptyLot(cx: number, y: number, cz: number) {
    // stakes + rope marking the plot
    const h = 1.45;
    const corners: [number, number][] = [
      [-h, -h],
      [h, -h],
      [h, h],
      [-h, h],
    ];
    for (const [sx, sz] of corners) box("plankWall", 0.1, 0.42, 0.1, cx + sx, y + 0.21, cz + sz, { tint: "#c8a882", shade: 0.3 });
    for (let i = 0; i < 4; i++) {
      const [ax, az] = corners[i];
      const [bx, bz] = corners[(i + 1) % 4];
      const len = Math.hypot(bx - ax, bz - az);
      box("flat", ax === bx ? 0.03 : len, 0.03, ax === bx ? len : 0.03, cx + (ax + bx) / 2, y + 0.33, cz + (az + bz) / 2, { tint: "#f3e7c9" });
    }
    // signboard at the front-left
    const sx = cx - 0.55;
    const sz = cz + 1.05;
    box("plankWall", 0.09, 0.9, 0.09, sx - 0.62, y + 0.45, sz, { tint: "#b08a62" });
    box("plankWall", 0.09, 0.9, 0.09, sx + 0.62, y + 0.45, sz, { tint: "#b08a62" });
    const g = new THREE.PlaneGeometry(1.5, 0.625);
    batch.add(g, "signAdopt", { position: [sx, y + 0.78, sz + 0.06] });
    box("plankWall", 1.56, 0.66, 0.05, sx, y + 0.78, sz + 0.02, { tint: "#7a5236" });
    // a few building materials waiting for a new friend
    box("planks", 0.9, 0.12, 0.34, cx + 0.6, y + 0.06, cz + 0.1, { tint: "#e8c89a", rotY: 0.2 });
    box("planks", 0.9, 0.12, 0.34, cx + 0.62, y + 0.18, cz + 0.12, { tint: "#d8b88a", rotY: 0.26 });
    box("stoneWall", 0.36, 0.3, 0.36, cx + 0.3, y + 0.15, cz - 0.7, { tint: "#d0ccc4" });
    // floating "+" badge
    const mat = new THREE.SpriteMaterial({ map: plusTex, alphaTest: 0.5, depthTest: true });
    const s = new THREE.Sprite(mat);
    s.scale.set(0.55, 0.55, 1);
    s.position.set(sx, y + 1.65, sz);
    parent.add(s);
    badges.push({ sprite: s, y: y + 1.65, ph: cx, lotId: currentLotId });
  }

  /* ───────── plaza + decor props ───────── */
  let fountainSpray: PixelQuadParticles | null = null;
  const sprayData: { ph: number; sp: number; a: number }[] = [];
  let fountainWater: THREE.Mesh | null = null;
  const w0 = tileToWorld(0, 0);
  const toWorld = (d: DecorItem) => ({ x: d.x - 0.5 + w0.x, z: d.z - 0.5 + w0.z });

  for (const d of layout.decor) {
    const { x, z } = toWorld(d);
    const y = surfaceY(layout, x, z);
    switch (d.kind) {
      case "fountain": {
        cyl("stoneWall", 1.0, 1.08, 0.42, 8, x, y + 0.21, z, { tint: "#e2ddd2" });
        cyl("stoneWall", 0.2, 0.26, 1.0, 8, x, y + 0.7, z, { tint: "#e2ddd2" });
        cyl("stoneWall", 0.46, 0.3, 0.16, 8, x, y + 1.15, z, { tint: "#f2eee6" });
        cyl("brass", 0.06, 0.08, 0.2, 6, x, y + 1.32, z);
        const fwMat = new THREE.MeshBasicMaterial({ color: "#7fd6e6" });
        fountainWater = new THREE.Mesh(new THREE.CircleGeometry(0.86, 8).rotateX(-Math.PI / 2).rotateY(Math.PI / 8), fwMat);
        fountainWater.position.set(x, y + 0.425, z);
        group.add(fountainWater);
        disposables.push(fwMat, fountainWater.geometry);
        const n = 40;
        for (let i = 0; i < n; i++) sprayData.push({ ph: i / n, sp: 0.8 + hash2(i, 1, 1) * 0.5, a: hash2(i, 2, 2) * Math.PI * 2 });
        fountainSpray = new PixelQuadParticles(n, { renderOrder: 7 });
        fountainSpray.mesh.position.set(x, y, z);
        group.add(fountainSpray.mesh);
        disposables.push(fountainSpray);
        break;
      }
      case "notice": {
        box("plankWall", 0.1, 1.5, 0.1, x - 0.55, y + 0.75, z, { tint: "#9a7656" });
        box("plankWall", 0.1, 1.5, 0.1, x + 0.55, y + 0.75, z, { tint: "#9a7656" });
        batch.add(worldBox(1.2, 0.85, 0.06), "notice", { position: [x, y + 0.95, z] });
        // overwrite front with a scaled notice texture plane
        const g = new THREE.PlaneGeometry(1.16, 0.8);
        scaleUv(g, 1, 1);
        batch.add(g, "notice", { position: [x, y + 0.95, z + 0.035] });
        batch.add(gableRoof(1.3, 0.3, 0.22, 0.06), "roofRed", { position: [x, y + 1.5, z] });
        const bHitGeom = new THREE.BoxGeometry(1.5, 1.75, 0.7);
        const bHit = new THREE.Mesh(bHitGeom, hitMat);
        bHit.position.set(x, y + 0.88, z);
        bHit.userData = { kind: "notice_board" };
        group.add(bHit);
        boardTarget = bHit;
        boardPos = new THREE.Vector3(x, y, z);
        boardJarPos = new THREE.Vector3(x + 0.84, y + 0.56, z + 0.24);
        disposables.push(bHitGeom);
        break;
      }
      case "bench": {
        const rot = d.variant ? Math.PI / 2 : 0;
        const ca = Math.cos(rot);
        const sa = Math.sin(rot);
        box("planks", 0.95, 0.07, 0.34, x, y + 0.34, z, { rotY: rot, tint: "#e8c89a" });
        box("planks", 0.95, 0.24, 0.06, x - sa * 0.16, y + 0.52, z - ca * 0.16, { rotY: rot, tint: "#e8c89a" });
        for (const k of [-0.4, 0.4]) box("flat", 0.07, 0.34, 0.3, x + ca * k, y + 0.17, z - sa * k, { rotY: rot, tint: "#4a3a32" });
        break;
      }
      case "signpost": {
        box("plankWall", 0.1, 1.3, 0.1, x, y + 0.65, z, { tint: "#a08060" });
        box("planks", 0.7, 0.18, 0.05, x + 0.25, y + 1.1, z, { tint: "#f0d8b0", rotY: 0.2 });
        box("planks", 0.6, 0.18, 0.05, x - 0.2, y + 0.82, z, { tint: "#e8c89a", rotY: -0.4 });
        box("flat", 0.15, 0.15, 0.15, x, y + 1.32, z, { tint: "#d8553f" });
        break;
      }
      case "telescope": {
        // little wooden star deck + tripod telescope pointing at the sky
        box("planks", 1.0, 0.08, 1.4, x, y + 0.04, z + 0.25, { tint: "#e0c098" });
        for (const k of [-1, 1]) box("plankWall", 0.06, 0.5, 0.06, x + k * 0.5, y + 0.3, z - 0.4);
        box("plankWall", 1.06, 0.05, 0.05, x, y + 0.5, z - 0.42);
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2;
          box("plankWall", 0.05, 0.75, 0.05, x + Math.sin(a) * 0.14, y + 0.4, z + 0.2 + Math.cos(a) * 0.14, { rot: [Math.cos(a) * 0.25, 0, -Math.sin(a) * 0.25] });
        }
        cyl("brass", 0.07, 0.1, 0.85, 8, x, y + 0.92, z + 0.12, { rot: [-0.9, 0, 0] });
        cyl("flat", 0.11, 0.11, 0.06, 8, x, y + 1.2, z - 0.2, { tint: "#2a2230", rot: [-0.9, 0, 0] });
        break;
      }
      case "picnic": {
        box("planks", 1.1, 0.08, 0.62, x, y + 0.5, z, { tint: "#e8c89a" });
        batch.add(worldBox(0.9, 0.02, 0.5), "awning", { position: [x, y + 0.55, z] });
        for (const k of [-0.45, 0.45]) box("flat", 0.08, 0.5, 0.5, x + k, y + 0.25, z, { tint: "#6a4a32" });
        for (const k of [-0.5, 0.5]) box("planks", 1.1, 0.06, 0.22, x, y + 0.3, z + k, { tint: "#d8b88a" });
        // pie + jug on the table
        cyl("flat", 0.14, 0.12, 0.06, 8, x - 0.2, y + 0.59, z, { tint: "#e8a040" });
        cyl("flat", 0.06, 0.07, 0.16, 6, x + 0.25, y + 0.62, z - 0.05, { tint: "#7fb6e0" });
        break;
      }
      case "hearth": {
        cyl("stoneWall", 0.36, 0.4, 0.2, 8, x, y + 0.1, z, { tint: "#a7a39a" });
        box("plankWall", 0.06, 0.9, 0.06, x - 0.38, y + 0.45, z);
        box("plankWall", 0.06, 0.9, 0.06, x + 0.38, y + 0.45, z);
        box("flat", 0.82, 0.05, 0.05, x, y + 0.88, z, { tint: "#4a3a32" });
        cyl("flat", 0.2, 0.15, 0.24, 8, x, y + 0.55, z, { tint: "#3a3a44" });
        box("emissive", 0.2, 0.12, 0.2, x, y + 0.24, z, { tint: "#ff9a3c" });
        addGlow(x, y + 0.32, z, 0.9, "#ff9a4a");
        addChimney(x, y + 0.75, z);
        break;
      }
      case "crate":
        box("planks", 0.42, 0.42, 0.42, x, y + 0.21, z, { tint: "#e8c89a", rotY: 0.15 });
        box("planks", 0.34, 0.34, 0.34, x + 0.05, y + 0.59, z - 0.03, { tint: "#d8b88a", rotY: -0.2 });
        break;
      case "barrel":
        cyl("plankWall", 0.2, 0.2, 0.5, 8, x, y + 0.25, z, { tint: "#c89a6a" });
        cyl("flat", 0.205, 0.205, 0.05, 8, x, y + 0.12, z, { tint: "#5a5a60" });
        cyl("flat", 0.205, 0.205, 0.05, 8, x, y + 0.38, z, { tint: "#5a5a60" });
        break;
      case "lantern":
        lantern(x, z);
        break;
      case "well": {
        cyl("stoneWall", 0.36, 0.4, 0.5, 8, x, y + 0.25, z);
        cyl("flat", 0.28, 0.28, 0.04, 8, x, y + 0.47, z, { tint: "#2f6f98" });
        box("plankWall", 0.07, 0.85, 0.07, x - 0.33, y + 0.65, z);
        box("plankWall", 0.07, 0.85, 0.07, x + 0.33, y + 0.65, z);
        batch.add(gableRoof(0.68, 0.52, 0.3, 0.06), "roofGreen", { position: [x, y + 1.08, z] });
        box("flat", 0.6, 0.05, 0.05, x, y + 0.9, z, { tint: "#6a4a32" });
        cyl("planks", 0.08, 0.065, 0.13, 6, x + 0.05, y + 0.72, z, { tint: "#c8a070" });
        break;
      }
      case "gardenbed": {
        // raised community vegetable bed with a little wooden frame
        box("soil", 0.9, 0.18, 0.7, x, y + 0.09, z);
        for (const [w, d, ox, oz] of [
          [0.96, 0.06, 0, 0.36],
          [0.96, 0.06, 0, -0.36],
          [0.06, 0.76, 0.46, 0],
          [0.06, 0.76, -0.46, 0],
        ] as const)
          box("plankWall", w, 0.22, d, x + ox, y + 0.11, z + oz, { tint: "#a8825e" });
        for (let k = 0; k < 6; k++) veggies.push({ x: x - 0.3 + (k % 3) * 0.3, z: z - 0.15 + Math.floor(k / 3) * 0.32, v: k });
        break;
      }
      default:
        break;
    }
  }

  // Beach umbrella + towel (pure decoration near the pier)
  {
    const p = tileToWorld(9, 20);
    const y = surfaceY(layout, p.x, p.z);
    box("plankWall", 0.06, 1.2, 0.06, p.x, y + 0.6, p.z, { tint: "#f0f0f0" });
    const cone = new THREE.ConeGeometry(0.6, 0.26, 8, 1, true);
    scaleUv(cone, 4, 1);
    batch.add(cone, "awning", { position: [p.x, y + 1.25, p.z] });
    box("flat", 0.7, 0.02, 1.0, p.x + 0.55, y + 0.01, p.z + 0.1, { tint: "#7fc8e8" });
    box("flat", 0.7, 0.021, 0.2, p.x + 0.55, y + 0.012, p.z + 0.1, { tint: "#ffffff" });
  }

  // Bake shared batches (plaza + props) and remaining facade planes.
  batch.build(group, { castShadow: (k) => k !== "emissive" && k !== "signAdopt" });
  flushFacade(group);
  void bulbMat;
  void WATER_Y;

  /* ───────── house build animation ───────── */
  let build: { group: THREE.Group; parts: { obj: THREE.Object3D; delay: number }[]; t: number; dur: number; done: () => void; dusted: boolean } | null = null;
  const pivotOf = (g: THREE.Group) => g.userData.pivot as THREE.Vector3;
  const setPartScale = (obj: THREE.Object3D, pivot: THREE.Vector3, s: number) => {
    obj.scale.setScalar(Math.max(0.0001, s));
    obj.position.set(pivot.x * (1 - s), pivot.y * (1 - s), pivot.z * (1 - s));
  };
  const finishBuild = () => {
    if (!build) return;
    const b = build;
    build = null;
    const pv = pivotOf(b.group);
    for (const p of b.parts) {
      if (p.obj instanceof THREE.Mesh) setPartScale(p.obj, pv, 1);
      p.obj.visible = true;
    }
    b.done();
  };

  /* ───────── seasonal & festival plaza props ───────── */
  /* ───────── 3x2 yard props, edit grid & plaza clash jar/pennant ───────── */
  const yardMatCache = new Map<string, THREE.MeshLambertMaterial>();
  const yardMat = (hex: string): THREE.MeshLambertMaterial => {
    const hit = yardMatCache.get(hex);
    if (hit) return hit;
    const m = patchWorldMaterial(new THREE.MeshLambertMaterial({ color: hex }), uniforms, { cloud: true });
    yardMatCache.set(hex, m);
    disposables.push(m);
    sharedMatSet.add(m);
    return m;
  };
  const yardFlowerCol: Record<Season, string> = {
    spring: "#f59bbd",
    summer: "#78a2ff",
    autumn: "#f08a3c",
    winter: "#e2edf8",
  };
  const yardFlowerMat = patchWorldMaterial(new THREE.MeshLambertMaterial({ color: yardFlowerCol[curSeason] }), uniforms, { cloud: true });
  const yardLanternCoreMat = new THREE.MeshBasicMaterial({ color: "#ffe4a8" });
  const clashJarGlassMat = new THREE.MeshBasicMaterial({
    color: "#bce7f7",
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  disposables.push(yardFlowerMat, yardLanternCoreMat, clashJarGlassMat);
  sharedMatSet.add(yardFlowerMat);
  sharedMatSet.add(yardLanternCoreMat);
  sharedMatSet.add(clashJarGlassMat);

  interface PlacedYardProp {
    key: string;
    itemId: string;
    x: number;
    z: number;
    rotation: DecorRotation;
    group: THREE.Group;
    hitMesh: THREE.Mesh;
    worldPos: THREE.Vector3;
    height: number;
  }

  interface SkinFadeAnim {
    outGroup: THREE.Group;
    outMats: THREE.Material[];
    inEntries: { mesh: THREE.Mesh; origMat: THREE.Material; fadeMat: THREE.Material }[];
    t: number;
    dur: number;
  }

  interface InvalidReturnAnim {
    group: THREE.Group;
    from: THREE.Vector3;
    to: THREE.Vector3 | null;
    restoreKey: string | null;
    t: number;
    dur: number;
  }

  const yardGroups = new Map<number, THREE.Group>();
  const yardPlaced = new Map<number, Map<string, PlacedYardProp>>();
  const lotYardSigs = new Map<number, Map<string, string>>();
  const lotYardCoords = new Map<number, Map<string, string>>();
  const yardSpinners: { obj: THREE.Object3D; lotId: number }[] = [];
  const landingAnims: { obj: THREE.Object3D; baseY: number; t: number; dur: number }[] = [];
  const skinFades = new Map<number, SkinFadeAnim>();
  const invalidReturns: InvalidReturnAnim[] = [];
  const yardEditGroup = new THREE.Group();
  yardEditGroup.name = "yard-edit";
  group.add(yardEditGroup);
  const ghostGroup = new THREE.Group();
  ghostGroup.name = "yard-ghost";
  group.add(ghostGroup);
  const yardSelectionGroup = new THREE.Group();
  yardSelectionGroup.name = "yard-selection";
  yardSelectionGroup.visible = false;
  group.add(yardSelectionGroup);

  const tileHiMat = new THREE.MeshBasicMaterial({
    color: "#ffd85a",
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const tileHiMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2), tileHiMat);
  tileHiMesh.visible = false;
  tileHiMesh.renderOrder = 4;
  group.add(tileHiMesh);
  disposables.push(tileHiMat, tileHiMesh.geometry);
  sharedMatSet.add(tileHiMat);

  {
    const ringMat = new THREE.MeshBasicMaterial({
      color: "#ffe07a",
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ringMesh = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.46, 24).rotateX(-Math.PI / 2), ringMat);
    ringMesh.renderOrder = 5;
    const framePlane = new THREE.PlaneGeometry(0.94, 0.94);
    const frameEdges = new THREE.EdgesGeometry(framePlane);
    framePlane.dispose();
    frameEdges.rotateX(-Math.PI / 2);
    const frameMat = new THREE.LineBasicMaterial({
      color: "#ffd24a",
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const frame = new THREE.LineSegments(frameEdges, frameMat);
    frame.position.y = 0.004;
    frame.renderOrder = 6;
    yardSelectionGroup.add(ringMesh, frame);
    disposables.push(ringMat, ringMesh.geometry, frameMat, frameEdges);
    sharedMatSet.add(ringMat);
    sharedMatSet.add(frameMat);
  }

  let ghostSig = "";
  let ghostTile: [number, number] | null = null;
  let ghostShake = 0;
  let ghostSnapT = 0;
  const ghostSnapFrom = new THREE.Vector3();
  const ghostTargetPos = new THREE.Vector3();
  let ghostHasPos = false;
  let hiddenYardKey: string | null = null;
  let selectedYardKey: string | null = null;
  const yardRaycaster = new THREE.Raycaster();
  const yardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const yardHitVec = new THREE.Vector3();

  const clashGroup = new THREE.Group();
  clashGroup.name = "plaza-clash";
  group.add(clashGroup);
  let clashPennant: THREE.Mesh | null = null;
  let clashStars: PixelQuadParticles | null = null;
  let clashGlowSprite: THREE.Sprite | null = null;
  let clashStarCount = 0;
  let clashElapsed = 0;

  const syncLights = () => {
    apiLights.length = 0;
    apiLights.push(...baseLightPositions);
    for (const arr of lotGlowPositions.values()) apiLights.push(...arr);
    for (const arr of yardLights.values()) apiLights.push(...arr);
    for (const g of festivalGlows) apiLights.push(g.sprite.position.clone());
    if (clashLightPos) apiLights.push(clashLightPos.clone());
  };

  function buildYardItemMesh(
    itemId: string,
    overrideMat: THREE.Material | null,
    opts: { lotId?: number; worldPos?: THREE.Vector3; forGhost?: boolean } = {}
  ): THREE.Group {
    const root = new THREE.Group();
    const boxPart = (w: number, h: number, d: number, x: number, y: number, z: number, col: string) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), overrideMat ?? yardMat(col));
      m.position.set(x, y, z);
      m.castShadow = !opts.forGhost;
      m.receiveShadow = !opts.forGhost;
      root.add(m);
      return m;
    };
    const cylPart = (rt: number, rb: number, h: number, seg: number, x: number, y: number, z: number, col: string) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), overrideMat ?? yardMat(col));
      m.position.set(x, y, z);
      m.castShadow = !opts.forGhost;
      root.add(m);
      return m;
    };

    switch (itemId) {
      case "yard_bench": {
        for (const lx of [-0.28, 0.28]) {
          for (const lz of [-0.14, 0.14]) boxPart(0.06, 0.24, 0.06, lx, 0.12, lz, "#4a4f5a");
          boxPart(0.06, 0.32, 0.05, lx, 0.36, -0.15, "#4a4f5a");
        }
        boxPart(0.72, 0.06, 0.34, 0, 0.26, 0.01, "#d8a872");
        boxPart(0.72, 0.07, 0.05, 0, 0.38, -0.15, "#c8965e");
        boxPart(0.72, 0.07, 0.05, 0, 0.48, -0.15, "#d8a872");
        break;
      }
      case "yard_lantern": {
        boxPart(0.36, 0.08, 0.36, 0, 0.04, 0, "#9ea4ad");
        cylPart(0.1, 0.13, 0.28, 6, 0, 0.22, 0, "#8d939c");
        boxPart(0.28, 0.05, 0.28, 0, 0.38, 0, "#9ea4ad");
        const core = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 0.18), overrideMat ?? yardLanternCoreMat);
        core.position.set(0, 0.5, 0);
        root.add(core);
        boxPart(0.38, 0.07, 0.38, 0, 0.63, 0, "#686e78");
        boxPart(0.12, 0.07, 0.12, 0, 0.7, 0, "#9ea4ad");
        if (!opts.forGhost && opts.worldPos && opts.lotId !== undefined) {
          const prevParent = parent;
          parent = root;
          // Local 0, 0.5, 0 inside root + register exact world position for pet rim lighting
          const gMat = new THREE.SpriteMaterial({
            map: glowTex,
            color: "#ffd98a",
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            opacity: 0,
          });
          const sp = new THREE.Sprite(gMat);
          sp.position.set(0, 0.5, 0);
          sp.scale.set(0.9, 0.9, 1);
          root.add(sp);
          glows.push({
            sprite: sp,
            pool: null,
            base: 1,
            ph: (opts.worldPos.x * 2.3 + opts.worldPos.z) % 6.28,
            lotId: null,
            yardLotId: opts.lotId,
          });
          const arr = yardLights.get(opts.lotId) ?? [];
          arr.push(new THREE.Vector3(opts.worldPos.x, opts.worldPos.y + 0.5, opts.worldPos.z));
          yardLights.set(opts.lotId, arr);
          parent = prevParent;
        }
        break;
      }
      case "yard_flower_arch": {
        for (const sx of [-0.36, 0.36]) {
          boxPart(0.08, 0.88, 0.08, sx, 0.44, -0.1, "#9c6d49");
          boxPart(0.08, 0.88, 0.08, sx, 0.44, 0.1, "#9c6d49");
          boxPart(0.13, 0.42, 0.22, sx, 0.62, 0, "#5c9e56");
        }
        boxPart(0.84, 0.09, 0.3, 0, 0.9, 0, "#875c3c");
        boxPart(0.7, 0.09, 0.26, 0, 0.97, 0, "#5c9e56");
        for (const [bx, by, bz] of [
          [-0.22, 1.0, 0.11],
          [0.04, 1.02, -0.09],
          [0.24, 0.99, 0.1],
          [-0.36, 0.72, 0.1],
          [0.36, 0.66, -0.1],
        ] as const) {
          const fm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.08), overrideMat ?? yardFlowerMat);
          fm.position.set(bx, by, bz);
          root.add(fm);
        }
        break;
      }
      case "yard_mailbox": {
        boxPart(0.08, 0.48, 0.08, 0, 0.24, 0, "#875f44");
        boxPart(0.24, 0.18, 0.3, 0, 0.54, 0, "#cf5b4e");
        boxPart(0.2, 0.05, 0.28, 0, 0.64, 0, "#e37466");
        boxPart(0.04, 0.12, 0.03, 0.13, 0.58, -0.06, "#ffd85a");
        boxPart(0.18, 0.05, 0.03, 0, 0.56, 0.16, "#fbf6ec");
        break;
      }
      case "yard_pinwheel": {
        boxPart(0.56, 0.12, 0.42, 0, 0.06, 0, "#b8b2a6");
        boxPart(0.46, 0.04, 0.32, 0, 0.13, 0, "#5c9e56");
        boxPart(0.05, 0.55, 0.05, 0, 0.4, 0, "#9c6d49");
        const rotor = new THREE.Group();
        rotor.position.set(0, 0.66, 0.04);
        for (let k = 0; k < 4; k++) {
          const blade = new THREE.Mesh(
            new THREE.BoxGeometry(0.18, 0.07, 0.025).translate(0.09, 0, 0),
            overrideMat ?? yardMat(k % 2 ? "#69b8d4" : "#fbf6ec")
          );
          blade.rotation.z = (k * Math.PI) / 2;
          blade.castShadow = !opts.forGhost;
          rotor.add(blade);
        }
        boxPart(0.05, 0.05, 0.05, 0, 0.66, 0.05, "#ffd85a");
        root.add(rotor);
        if (!opts.forGhost && opts.lotId !== undefined) yardSpinners.push({ obj: rotor, lotId: opts.lotId });
        break;
      }
      default: {
        boxPart(0.44, 0.18, 0.44, 0, 0.09, 0, "#a8764c");
        boxPart(0.36, 0.08, 0.36, 0, 0.21, 0, "#5c9e56");
        const fm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.14), overrideMat ?? yardFlowerMat);
        fm.position.set(0, 0.27, 0);
        root.add(fm);
        break;
      }
    }
    return root;
  }

  function rebuildActiveYardItemHits(): void {
    yardItemHitTargets.length = 0;
    if (activeEditPetId === null) return;
    const lot = layout.lots.find((l) => l.petId === activeEditPetId && l.houseKind !== "empty");
    if (!lot) return;
    const placed = yardPlaced.get(lot.lotId);
    if (!placed) return;
    for (const p of placed.values()) {
      yardItemHitTargets.push(p.hitMesh);
    }
  }

  function finishSkinFade(lotId: number): void {
    const sf = skinFades.get(lotId);
    if (!sf) return;
    skinFades.delete(lotId);
    for (const entry of sf.inEntries) {
      entry.mesh.material = entry.origMat;
      entry.fadeMat.dispose();
    }
    group.remove(sf.outGroup);
    clearGroupOwned(sf.outGroup);
    sf.outGroup.clear();
  }

  function cloneFadeMaterial(src: THREE.Material, initialOpacity: number): THREE.Material {
    const m = src.clone();
    m.transparent = true;
    m.depthWrite = false;
    m.opacity = initialOpacity;
    m.onBeforeCompile = src.onBeforeCompile;
    m.customProgramCacheKey = src.customProgramCacheKey;
    return m;
  }

  function cloneHouseGroupForFade(src: THREE.Group): { outGroup: THREE.Group; outMats: THREE.Material[] } {
    const outGroup = new THREE.Group();
    outGroup.name = "house-fade-out";
    const outMats: THREE.Material[] = [];
    const copyTree = (node: THREE.Object3D, dstParent: THREE.Object3D) => {
      if (node instanceof THREE.Mesh && node.material !== hitMat && !Array.isArray(node.material)) {
        const m = cloneFadeMaterial(node.material, 1);
        const clone = new THREE.Mesh(node.geometry.clone(), m);
        clone.name = "fade-mesh";
        clone.position.copy(node.position);
        clone.rotation.copy(node.rotation);
        clone.scale.copy(node.scale);
        clone.castShadow = false;
        clone.receiveShadow = false;
        clone.raycast = () => {};
        dstParent.add(clone);
        outMats.push(m);
        return;
      }
      if (node instanceof THREE.Group) {
        const g = new THREE.Group();
        g.position.copy(node.position);
        g.rotation.copy(node.rotation);
        g.scale.copy(node.scale);
        dstParent.add(g);
        for (const ch of node.children) copyTree(ch, g);
      }
    };
    for (const ch of src.children) copyTree(ch, outGroup);
    return { outGroup, outMats };
  }

  function startSkinCrossFade(lot: VillageLot, skin: HouseSkinSpec, dur = 0.36): void {
    finishSkinFade(lot.lotId);
    const houseGroup = houseGroups.get(lot.lotId);
    if (!houseGroup) return;
    const { outGroup, outMats } = cloneHouseGroupForFade(houseGroup);
    group.add(outGroup);
    rebuildHouseLot(lot, skin, false);
    const inEntries: SkinFadeAnim["inEntries"] = [];
    houseGroup.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material !== hitMat && !Array.isArray(o.material)) {
        const origMat = o.material;
        const fadeMat = cloneFadeMaterial(origMat, 0);
        o.material = fadeMat;
        inEntries.push({ mesh: o, origMat, fadeMat });
      }
    });
    skinFades.set(lot.lotId, { outGroup, outMats, inEntries, t: 0, dur });
  }

  function clearInvalidReturns(): void {
    for (const ir of invalidReturns.splice(0)) {
      group.remove(ir.group);
      clearGroupOwned(ir.group);
      ir.group.clear();
    }
  }

  function findActiveLotAndBaseY(): { lot: VillageLot; baseY: number } | null {
    if (activeEditPetId === null) return null;
    const lot = layout.lots.find((l) => l.petId === activeEditPetId && l.houseKind !== "empty");
    if (!lot) return null;
    const center = yardTileToWorld(layout, lot, 1, 0);
    return { lot, baseY: center.y };
  }

  function syncSelectionVisual(): void {
    if (activeEditPetId === null || !selectedYardKey) {
      yardSelectionGroup.visible = false;
      if (ghostTile === null) tileHiMesh.visible = false;
      return;
    }
    const lot = layout.lots.find((l) => l.petId === activeEditPetId && l.houseKind !== "empty");
    const prop = lot ? yardPlaced.get(lot.lotId)?.get(selectedYardKey) ?? null : null;
    if (!prop || !prop.group.visible) {
      yardSelectionGroup.visible = false;
      if (ghostTile === null) tileHiMesh.visible = false;
      return;
    }
    yardSelectionGroup.position.set(prop.worldPos.x, prop.worldPos.y + 0.044, prop.worldPos.z);
    yardSelectionGroup.visible = true;
    if (ghostTile === null) {
      tileHiMat.color.set("#ffd85a");
      tileHiMat.opacity = 0.36;
      tileHiMesh.position.set(prop.worldPos.x, prop.worldPos.y + 0.035, prop.worldPos.z);
      tileHiMesh.visible = true;
    }
  }

  function clearLotYard(lotId: number): void {
    const yg = yardGroups.get(lotId);
    if (yg) {
      clearGroupOwned(yg);
      yg.clear();
    }
    yardPlaced.delete(lotId);
    for (let i = glows.length - 1; i >= 0; i--) {
      if (glows[i].yardLotId === lotId) {
        (glows[i].sprite.material as THREE.Material).dispose();
        glows.splice(i, 1);
      }
    }
    for (let i = yardSpinners.length - 1; i >= 0; i--) {
      if (yardSpinners[i].lotId === lotId) yardSpinners.splice(i, 1);
    }
    for (let i = landingAnims.length - 1; i >= 0; i--) {
      if (landingAnims[i].obj.userData.lotId === lotId) landingAnims.splice(i, 1);
    }
    yardLights.delete(lotId);
    rebuildActiveYardItemHits();
  }

  function clearYardEdit(): void {
    clearGroupOwned(yardEditGroup);
    yardEditGroup.clear();
    yardHitTargets.length = 0;
    yardItemHitTargets.length = 0;
    yardSelectionGroup.visible = false;
    tileHiMesh.visible = false;
  }

  function clearGhost(): void {
    clearGroupOwned(ghostGroup);
    ghostGroup.clear();
    ghostGroup.position.set(0, 0, 0);
    ghostGroup.scale.set(1, 1, 1);
    ghostSig = "";
    ghostTile = null;
    ghostShake = 0;
    ghostSnapT = 0;
    ghostHasPos = false;
  }

  let activeEditPetId: number | null = null;

  function clearClash(): void {
    clearGroupOwned(clashGroup);
    if (clashStars) {
      clashStars.dispose();
      clashStars = null;
    }
    clashGroup.clear();
    clashPennant = null;
    clashGlowSprite = null;
    clashStarCount = 0;
    clashLightPos = null;
    syncLights();
  }

  /* ───────── seasonal & festival plaza props ───────── */
  const festivalGroup = new THREE.Group();
  festivalGroup.name = "festival-props";
  group.add(festivalGroup);
  const festivalDisposables: { dispose(): void }[] = [];
  const festivalGlows: { sprite: THREE.Sprite; pool: THREE.Mesh | null; ph: number }[] = [];
  const festivalFloaters: { obj: THREE.Object3D; baseY: number; ph: number }[] = [];
  const festivalSteam: { sprite: THREE.Sprite; origin: THREE.Vector3; age: number; life: number }[] = [];
  let festivalKey = "";

  const clearFestival = () => {
    clearGroupOwned(festivalGroup);
    festivalGroup.clear();
    for (const d of festivalDisposables.splice(0)) d.dispose();
    festivalGlows.length = 0;
    festivalFloaters.length = 0;
    festivalSteam.length = 0;
  };

  const buildFestival = (season: Season, festivalId: string | null) => {
    curSeason = season;
    yardFlowerMat.color.set(yardFlowerCol[season]);
    const key = `${season}|${festivalId ?? ""}`;
    if (key === festivalKey) return;
    festivalKey = key;
    clearFestival();

    const fBatch = new MeshBatcher(makeMat);
    const fBox = (
      matKey: Key,
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      opts: { rotY?: number; tint?: Tint; shade?: number; rot?: [number, number, number] } = {}
    ) =>
      fBatch.add(worldBox(w, h, d), matKey, {
        position: [x, y, z],
        rotation: opts.rot ?? [0, opts.rotY ?? 0, 0],
        tint: opts.tint,
        shadeBottom: opts.shade,
      });

    const fGlow = (x: number, y: number, z: number, size: number, color: string, pool = true) => {
      const mat = new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(x, y, z);
      sprite.scale.set(size, size, 1);
      festivalGroup.add(sprite);
      festivalDisposables.push(mat);
      let poolMesh: THREE.Mesh | null = null;
      if (pool) {
        const pm = new THREE.MeshBasicMaterial({ map: poolTex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 });
        poolMesh = new THREE.Mesh(poolGeom, pm);
        poolMesh.position.set(x, surfaceY(layout, x, z) + 0.025, z);
        poolMesh.scale.set(size * 2.0, 1, size * 2.0);
        poolMesh.renderOrder = 2;
        festivalGroup.add(poolMesh);
        festivalDisposables.push(pm);
      }
      festivalGlows.push({ sprite, pool: poolMesh, ph: (x * 2.7 + z * 1.9) % 6.28 });
    };

    const addSnowman = (x: number, z: number, scarfHex: string, rotY: number) => {
      const y = surfaceY(layout, x, z);
      fBox("flat", 0.5, 0.4, 0.5, x, y + 0.2, z, { tint: "#f2f7fc", shade: 0.15, rotY });
      fBox("flat", 0.36, 0.3, 0.36, x, y + 0.52, z, { tint: "#fbfdff", shade: 0.1, rotY });
      fBox("flat", 0.38, 0.08, 0.38, x, y + 0.39, z, { tint: scarfHex, rotY });
      fBox("flat", 0.1, 0.18, 0.06, x + 0.14, y + 0.3, z + 0.16, { tint: scarfHex, rotY });
      // Carrot nose & coal eyes facing camera
      fBox("flat", 0.06, 0.06, 0.16, x, y + 0.52, z + 0.22, { tint: "#f08a3c" });
      fBox("flat", 0.05, 0.05, 0.04, x - 0.08, y + 0.58, z + 0.18, { tint: "#2a2230" });
      fBox("flat", 0.05, 0.05, 0.04, x + 0.08, y + 0.58, z + 0.18, { tint: "#2a2230" });
      // Twig arms
      fBox("flat", 0.26, 0.04, 0.04, x - 0.28, y + 0.28, z, { tint: "#6a4a32", rot: [0, 0, 0.35] });
      fBox("flat", 0.26, 0.04, 0.04, x + 0.28, y + 0.28, z, { tint: "#6a4a32", rot: [0, 0, -0.35] });
      // Cozy knit beanie
      fBox("flat", 0.34, 0.12, 0.34, x, y + 0.72, z, { tint: scarfHex, rotY });
    };

    if (season === "winter") {
      addSnowman(1.85, 1.65, "#d84c3a", -0.25);
      addSnowman(-2.65, 2.25, "#4fa8a8", 0.3);
    }

    if (festivalId === "first_snow") {
      // Glowing winter ice lanterns flanking the plaza fountain
      for (const [lx, lz] of [[-1.35, -0.8], [1.35, -0.8]] as const) {
        const y = surfaceY(layout, lx, lz);
        fBox("stoneWall", 0.32, 0.12, 0.32, lx, y + 0.06, lz, { tint: "#c8d8e6" });
        fBox("flat", 0.26, 0.28, 0.26, lx, y + 0.26, lz, { tint: "#cfefff" });
        fBox("emissive", 0.14, 0.18, 0.14, lx, y + 0.26, lz, { tint: "#ffe6a8" });
        fBox("flat", 0.3, 0.07, 0.3, lx, y + 0.43, lz, { tint: "#b0d4ea" });
        fGlow(lx, y + 0.26, lz, 0.9, "#ffdca0");
      }
    } else if (festivalId === "chuseok_lanterns" || festivalId === "daeboreum_moon" || festivalId === "chilseok_milkyway") {
      // Korean Chuseok lantern arch over north plaza entry + bobbing wish lanterns
      const ax = 0;
      const az = -3.05;
      const ay = surfaceY(layout, ax, az);
      fBox("plankWall", 0.11, 2.0, 0.11, ax - 1.0, ay + 1.0, az, { tint: "#7a4a32" });
      fBox("plankWall", 0.11, 2.0, 0.11, ax + 1.0, ay + 1.0, az, { tint: "#7a4a32" });
      fBox("plankWall", 2.3, 0.1, 0.12, ax, ay + 1.98, az, { tint: "#935a3c" });
      for (const [lx, col] of [[-0.55, "#ff7b54"], [0, "#ffd86b"], [0.55, "#ff7b54"]] as const) {
        fBox("flat", 0.03, 0.22, 0.03, ax + lx, ay + 1.82, az, { tint: "#4a3a32" });
        fBox("emissive", 0.2, 0.26, 0.2, ax + lx, ay + 1.58, az, { tint: col });
        fBox("flat", 0.24, 0.04, 0.24, ax + lx, ay + 1.72, az, { tint: "#3f539c" });
        fGlow(ax + lx, ay + 1.58, az, 1.05, col, false);
      }
      // Three floating wish lanterns gently bobbing
      const lanternSpecs: [number, number, number, string][] = [
        [1.8, 1.65, -1.2, "#ffb36b"],
        [-1.8, 1.85, 0.5, "#ff876b"],
        [2.9, 1.55, -1.7, "#ffe082"],
      ];
      for (let i = 0; i < lanternSpecs.length; i++) {
        const [wx, wy, wz, col] = lanternSpecs[i];
        const g = new THREE.Group();
        g.position.set(wx, wy, wz);
        const body = new THREE.Mesh(worldBox(0.24, 0.3, 0.24), new THREE.MeshBasicMaterial({ color: col }));
        const rim = new THREE.Mesh(worldBox(0.26, 0.05, 0.26), new THREE.MeshBasicMaterial({ color: "#7a3b2a" }));
        rim.position.y = 0.16;
        g.add(body, rim);
        festivalGroup.add(g);
        festivalFloaters.push({ obj: g, baseY: wy, ph: i * 1.9 });
        fGlow(wx, wy, wz, 0.85, col, false);
      }
    } else if (festivalId === "dongji_patjuk") {
      // Cozy Dongji red-bean porridge (팥죽) stall on west plaza margin
      const sx = -2.55;
      const sz = -1.45;
      const sy = surfaceY(layout, sx, sz);
      fBox("plankWall", 1.15, 0.6, 0.6, sx, sy + 0.3, sz, { tint: "#a87e58", shade: 0.25 });
      fBox("planks", 1.25, 0.07, 0.68, sx, sy + 0.62, sz, { tint: "#e6c69c" });
      for (const px of [-0.55, 0.55]) fBox("plankWall", 0.08, 1.5, 0.08, sx + px, sy + 0.75, sz - 0.26, { tint: "#7a5236" });
      fBatch.add(worldBox(1.36, 0.08, 0.85), "awning", { position: [sx, sy + 1.48, sz + 0.02], rotation: [0.22, 0, 0] });
      // Simmering cauldron + dark-red patjuk + white rice-ball dots (새알심)
      const potG = new THREE.CylinderGeometry(0.22, 0.18, 0.22, 8);
      fBatch.add(potG, "flat", { position: [sx - 0.22, sy + 0.76, sz], tint: "#3a3a44" });
      potG.dispose();
      fBox("flat", 0.3, 0.04, 0.3, sx - 0.22, sy + 0.86, sz, { tint: "#7a2626" });
      fBox("flat", 0.06, 0.04, 0.06, sx - 0.26, sy + 0.89, sz - 0.03, { tint: "#fbf6ec" });
      fBox("flat", 0.06, 0.04, 0.06, sx - 0.17, sy + 0.89, sz + 0.04, { tint: "#fbf6ec" });
      // Wooden serving bowls
      for (const bx of [0.22, 0.44]) {
        fBox("flat", 0.14, 0.08, 0.14, sx + bx, sy + 0.69, sz + 0.1, { tint: "#8c5634" });
        fBox("flat", 0.1, 0.03, 0.1, sx + bx, sy + 0.74, sz + 0.1, { tint: "#8a2b2b" });
      }
      // Warm red lantern + glow + rising steam
      fBox("emissive", 0.16, 0.22, 0.16, sx + 0.56, sy + 1.24, sz + 0.22, { tint: "#ff9a52" });
      fGlow(sx + 0.56, sy + 1.24, sz + 0.22, 1.0, "#ff9d5c");
      for (let i = 0; i < 4; i++) {
        const smMat = new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0, color: "#fbf6ec" });
        const sm = new THREE.Sprite(smMat);
        sm.scale.set(0.22, 0.22, 1);
        festivalGroup.add(sm);
        festivalDisposables.push(smMat);
        festivalSteam.push({ sprite: sm, origin: new THREE.Vector3(sx - 0.22, sy + 0.92, sz), age: (i / 4) * 2.2, life: 2.2 });
      }
    } else if (season === "spring" || festivalId === "cherry_blossom" || festivalId === "cherry_blossoms") {
      // Sakura flower boxes flanking north plaza entry
      for (const [fx, fz] of [[-1.05, -2.9], [1.05, -2.9]] as const) {
        const y = surfaceY(layout, fx, fz);
        fBox("plankWall", 0.56, 0.22, 0.3, fx, y + 0.11, fz, { tint: "#b08458" });
        fBox("flat", 0.5, 0.16, 0.24, fx, y + 0.26, fz, { tint: "#e898b2" });
        fBox("flat", 0.2, 0.1, 0.16, fx - 0.1, y + 0.36, fz, { tint: "#ffdfea" });
        fBox("flat", 0.2, 0.1, 0.16, fx + 0.12, y + 0.34, fz + 0.03, { tint: "#f6bed0" });
      }
    } else if (season === "summer" || festivalId === "summer_hydrangea") {
      // 3D hydrangea planters beside plaza benches
      for (const [hx, hz, tintA, tintB] of [
        [1.95, -2.4, "#78a2ff", "#b69cff"],
        [-2.35, 0.55, "#8cb6ff", "#9cd8ff"],
      ] as const) {
        const y = surfaceY(layout, hx, hz);
        fBox("stoneWall", 0.44, 0.24, 0.44, hx, y + 0.12, hz, { tint: "#d6d4cc" });
        fBox("flat", 0.38, 0.14, 0.38, hx, y + 0.3, hz, { tint: "#3f7a42" });
        fBox("flat", 0.24, 0.18, 0.24, hx - 0.07, y + 0.42, hz - 0.05, { tint: tintA });
        fBox("flat", 0.22, 0.16, 0.22, hx + 0.09, y + 0.4, hz + 0.07, { tint: tintB });
      }
    } else if (season === "autumn") {
      // Harvest pumpkins & persimmons near signpost
      for (const [px, pz] of [[2.55, -0.95], [-1.9, -2.35]] as const) {
        const y = surfaceY(layout, px, pz);
        fBox("planks", 0.42, 0.2, 0.34, px, y + 0.1, pz, { tint: "#c89a62" });
        fBox("flat", 0.2, 0.16, 0.2, px - 0.08, y + 0.24, pz, { tint: "#e8782c" });
        fBox("flat", 0.14, 0.12, 0.14, px + 0.1, y + 0.22, pz + 0.04, { tint: "#f2a638" });
        fBox("flat", 0.04, 0.06, 0.04, px - 0.08, y + 0.34, pz, { tint: "#4a6a32" });
      }
    } else if (festivalId === "seollal" || festivalId === "seollal_kite" || festivalId === "new_year_sunrise") {
      // Korean Seollal kite stand & warm festive lanterns at plaza edge
      for (const [lx, lz, col] of [[-1.35, -0.8, "#ff7b54"], [1.35, -0.8, "#ffd86b"]] as const) {
        const y = surfaceY(layout, lx, lz);
        fBox("plankWall", 0.1, 1.4, 0.1, lx, y + 0.7, lz, { tint: "#7a4a32" });
        fBox("emissive", 0.2, 0.26, 0.2, lx, y + 1.32, lz, { tint: col });
        fGlow(lx, y + 1.32, lz, 0.95, col);
      }
    }

    fBatch.build(festivalGroup, { castShadow: (k) => k !== "emissive" });
    syncLights();
  };

  const apiLights: THREE.Vector3[] = [];
  syncLights();
  syncChimneys();

  return {
    group,
    lights: apiLights,
    chimneys,
    boardTarget,
    boardPos,
    boardJarPos,
    yardHitTargets,
    yardItemHitTargets,
    hitTargets,
    houses,
    veggies,
    setSeason(season: Season, festivalId: string | null) {
      buildFestival(season, festivalId);
    },
    setHouseDecor(petId, decor, opts = {}) {
      const lot = layout.lots.find((l) => l.petId === petId && l.houseKind !== "empty");
      if (!lot) return;
      const skin = resolveHouseSkin(decor.skinId);
      if (lotSkinIds.get(lot.lotId) !== skin.id) {
        if (opts.crossFade && !opts.reducedMotion) {
          startSkinCrossFade(lot, skin);
        } else {
          finishSkinFade(lot.lotId);
          rebuildHouseLot(lot, skin, false);
        }
      }
      clearLotYard(lot.lotId);
      let yg = yardGroups.get(lot.lotId);
      if (!yg) {
        yg = new THREE.Group();
        yg.name = `yard:${lot.lotId}`;
        group.add(yg);
        yardGroups.set(lot.lotId, yg);
      }
      const placedMap = new Map<string, PlacedYardProp>();
      yardPlaced.set(lot.lotId, placedMap);

      const prevCoords = lotYardCoords.get(lot.lotId);
      const prevSigs = lotYardSigs.get(lot.lotId);
      const nextCoords = new Map<string, string>();
      const nextSigs = new Map<string, string>();
      const hadBefore = lotYardCoords.has(lot.lotId);
      const coordBox = new THREE.Box3();

      (decor.yard ?? []).forEach((it, idx) => {
        const cx = Math.max(0, Math.min(YARD_COLS - 1, Math.round(it.x)));
        const cz = Math.max(0, Math.min(YARD_ROWS - 1, Math.round(it.z)));
        const rotNorm = ((((Number(it.rotation) || 0) % 360) + 360) % 360) as DecorRotation;
        const rotRad = -(rotNorm * Math.PI) / 180;
        const key = it.key && it.key.length > 0 ? it.key : `legacy:${idx}:${it.itemId}@${cx},${cz}`;
        const coordSig = `${it.itemId}@${cx},${cz}`;
        const fullSig = `${it.itemId}@${cx},${cz},${rotNorm}`;
        nextCoords.set(key, coordSig);
        nextSigs.set(key, fullSig);

        const wp = yardTileToWorld(layout, lot, cx, cz);
        const worldPos = new THREE.Vector3(wp.x, wp.y, wp.z);
        const itemObj = buildYardItemMesh(it.itemId, null, {
          lotId: lot.lotId,
          worldPos,
        });
        itemObj.rotation.y = rotRad;
        itemObj.updateMatrixWorld(true);
        coordBox.setFromObject(itemObj);
        const propHeight = Number.isFinite(coordBox.max.y - coordBox.min.y)
          ? Math.max(0.45, coordBox.max.y - coordBox.min.y)
          : 0.7;

        const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(0.88, Math.max(0.7, propHeight + 0.14), 0.88), hitMat);
        hitMesh.position.y = Math.max(0.35, (propHeight + 0.14) * 0.5);
        hitMesh.userData = {
          lotId: lot.lotId,
          yardItemKey: key,
          yardItemId: it.itemId,
          yardTile: [cx, cz],
        };
        itemObj.add(hitMesh);

        itemObj.position.set(wp.x, wp.y, wp.z);
        itemObj.userData.lotId = lot.lotId;
        itemObj.userData.yardItemKey = key;
        if (hiddenYardKey === key && activeEditPetId === petId) {
          itemObj.visible = false;
        }
        yg.add(itemObj);
        placedMap.set(key, {
          key,
          itemId: it.itemId,
          x: cx,
          z: cz,
          rotation: rotNorm,
          group: itemObj,
          hitMesh,
          worldPos,
          height: propHeight,
        });

        const prevAtKey = prevCoords?.get(key);
        const sameLegacy = !it.key && prevSigs && [...prevSigs.values()].includes(fullSig);
        if (opts.animate && (!hadBefore || (prevAtKey !== coordSig && !sameLegacy))) {
          if (!opts.reducedMotion) landingAnims.push({ obj: itemObj, baseY: wp.y, t: 0, dur: 0.34 });
          opts.onLand?.(worldPos.clone(), it.itemId);
        }
      });

      lotYardCoords.set(lot.lotId, nextCoords);
      lotYardSigs.set(lot.lotId, nextSigs);
      yg.updateMatrixWorld(true);
      rebuildActiveYardItemHits();
      syncSelectionVisual();
      syncLights();
    },
    setYardEditMode(petId) {
      clearYardEdit();
      clearGhost();
      clearInvalidReturns();
      hiddenYardKey = null;
      selectedYardKey = null;
      activeEditPetId = petId;
      if (petId === null) {
        // Restore visibility of any props across lots
        for (const placed of yardPlaced.values()) {
          for (const p of placed.values()) p.group.visible = true;
        }
        return null;
      }
      const lot = layout.lots.find((l) => l.petId === petId && l.houseKind !== "empty");
      if (!lot) {
        activeEditPetId = null;
        return null;
      }
      for (let zx = 0; zx < YARD_COLS; zx++) {
        for (let zz = 0; zz < YARD_ROWS; zz++) {
          const wp = yardTileToWorld(layout, lot, zx, zz);
          const padMat = new THREE.MeshBasicMaterial({
            color: (zx + zz) % 2 === 0 ? "#fbf6ec" : "#e9dfc8",
            transparent: true,
            opacity: 0.32,
            depthWrite: false,
          });
          const pad = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2), padMat);
          pad.position.set(wp.x, wp.y + 0.032, wp.z);
          pad.renderOrder = 3;
          yardEditGroup.add(pad);

          const rimPlane = new THREE.PlaneGeometry(0.92, 0.92);
          const rimEdges = new THREE.EdgesGeometry(rimPlane);
          rimPlane.dispose();
          rimEdges.rotateX(-Math.PI / 2);
          const rimMat = new THREE.LineBasicMaterial({
            color: "#ffd85a",
            transparent: true,
            opacity: 0.85,
            depthWrite: false,
          });
          const rim = new THREE.LineSegments(rimEdges, rimMat);
          rim.position.set(wp.x, wp.y + 0.036, wp.z);
          rim.renderOrder = 4;
          yardEditGroup.add(rim);

          const tHit = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.24, 0.98), hitMat);
          tHit.position.set(wp.x, wp.y + 0.08, wp.z);
          tHit.userData = { yardTile: [zx, zz], lotId: lot.lotId };
          yardEditGroup.add(tHit);
          yardHitTargets.push(tHit);
        }
      }
      yardEditGroup.updateMatrixWorld(true);
      rebuildActiveYardItemHits();
      syncSelectionVisual();
      const center = yardTileToWorld(layout, lot, 1, 0);
      return { center: new THREE.Vector3(center.x, center.y, center.z + 0.5) };
    },
    setYardGhost(g, reducedMotion = false) {
      if (!g || activeEditPetId === null) {
        clearGhost();
        syncSelectionVisual();
        return;
      }
      const lot = layout.lots.find((l) => l.petId === activeEditPetId && l.houseKind !== "empty");
      if (!lot) return;
      const cx = Math.max(0, Math.min(YARD_COLS - 1, Math.round(g.x)));
      const cz = Math.max(0, Math.min(YARD_ROWS - 1, Math.round(g.z)));
      const wp = yardTileToWorld(layout, lot, cx, cz);
      const tileChanged = !ghostTile || ghostTile[0] !== cx || ghostTile[1] !== cz;
      const sig = `${g.itemId}:${g.rotation}:${g.valid}`;

      if (sig !== ghostSig) {
        clearGroupOwned(ghostGroup);
        ghostGroup.clear();
        const tint = g.valid ? "#4cd97b" : "#f05a52";
        const gMat = new THREE.MeshLambertMaterial({
          color: tint,
          emissive: tint,
          emissiveIntensity: 0.4,
          transparent: true,
          opacity: g.valid ? 0.72 : 0.68,
          depthWrite: false,
        });
        const preview = buildYardItemMesh(g.itemId, gMat, { forGhost: true });
        preview.rotation.y = -(g.rotation * Math.PI) / 180;
        ghostGroup.add(preview);
        if (ghostSig && !g.valid && !reducedMotion) ghostShake = 0.24;
        ghostSig = sig;
      }

      if (tileChanged && !reducedMotion && ghostHasPos) {
        ghostSnapFrom.copy(ghostGroup.position);
        ghostSnapT = 0.1;
        if (!g.valid) ghostShake = 0.24;
      } else {
        ghostGroup.position.set(wp.x, wp.y + 0.045, wp.z);
        ghostSnapT = 0;
        if (!g.valid && !reducedMotion && tileChanged) ghostShake = 0.24;
      }
      ghostTargetPos.set(wp.x, wp.y + 0.045, wp.z);
      ghostHasPos = true;
      ghostTile = [cx, cz];

      tileHiMat.color.set(g.valid ? "#4cd97b" : "#f05a52");
      tileHiMat.opacity = g.valid ? 0.44 : 0.52;
      tileHiMesh.position.set(wp.x, wp.y + 0.038, wp.z);
      tileHiMesh.visible = true;
    },
    setYardHiddenKey(key) {
      hiddenYardKey = key;
      if (activeEditPetId === null) return;
      const lot = layout.lots.find((l) => l.petId === activeEditPetId && l.houseKind !== "empty");
      if (!lot) return;
      const placed = yardPlaced.get(lot.lotId);
      if (!placed) return;
      for (const p of placed.values()) {
        p.group.visible = p.key !== key;
      }
      syncSelectionVisual();
    },
    setYardSelection(key) {
      selectedYardKey = key;
      syncSelectionVisual();
    },
    rotateYardItemPreview(key, rotation) {
      if (activeEditPetId === null) return;
      const lot = layout.lots.find((l) => l.petId === activeEditPetId && l.houseKind !== "empty");
      if (!lot) return;
      const prop = yardPlaced.get(lot.lotId)?.get(key);
      if (!prop) return;
      prop.rotation = rotation;
      prop.group.rotation.y = -(rotation * Math.PI) / 180;
    },
    playYardInvalidReturn(opts) {
      if (opts.reducedMotion) {
        if (opts.restoreKey && hiddenYardKey === opts.restoreKey) {
          this.setYardHiddenKey(null);
        }
        return;
      }
      const retGroup = new THREE.Group();
      const matOverride = opts.toWorld
        ? null
        : new THREE.MeshLambertMaterial({
            color: "#f05a52",
            emissive: "#8a2018",
            emissiveIntensity: 0.45,
            transparent: true,
            opacity: 0.72,
            depthWrite: false,
          });
      const built = buildYardItemMesh(opts.itemId, matOverride, { forGhost: true });
      built.rotation.y = -(opts.rotation * Math.PI) / 180;
      retGroup.add(built);
      retGroup.position.copy(opts.fromWorld);
      group.add(retGroup);
      invalidReturns.push({
        group: retGroup,
        from: opts.fromWorld.clone(),
        to: opts.toWorld ? opts.toWorld.clone() : null,
        restoreKey: opts.restoreKey ?? null,
        t: 0,
        dur: opts.toWorld ? 0.26 : 0.2,
      });
    },
    pickYard(ray) {
      const active = findActiveLotAndBaseY();
      if (!active) return null;
      yardRaycaster.ray.copy(ray);
      if (yardItemHitTargets.length > 0) {
        yardGroups.get(active.lot.lotId)?.updateMatrixWorld(true);
        const hits = yardRaycaster.intersectObjects(yardItemHitTargets, false);
        for (const h of hits) {
          const itemKey = h.object.userData.yardItemKey as string | undefined;
          if (!itemKey || itemKey === hiddenYardKey) continue;
          const prop = yardPlaced.get(active.lot.lotId)?.get(itemKey);
          if (!prop || !prop.group.visible) continue;
          return {
            kind: "item",
            key: prop.key,
            itemId: prop.itemId,
            x: prop.x,
            z: prop.z,
            rotation: prop.rotation,
          };
        }
      }
      const tileHit = this.pickYardTile(ray);
      return tileHit ? { kind: "tile", x: tileHit.x, z: tileHit.z, world: tileHit.world } : null;
    },
    pickYardTile(ray) {
      const active = findActiveLotAndBaseY();
      if (!active) return null;
      yardRaycaster.ray.copy(ray);
      if (yardHitTargets.length > 0) {
        yardEditGroup.updateMatrixWorld(true);
        const hits = yardRaycaster.intersectObjects(yardHitTargets, false);
        if (hits.length > 0) {
          const [yx, yz] = hits[0].object.userData.yardTile as [number, number];
          const wp = yardTileToWorld(layout, active.lot, yx, yz);
          return { x: yx, z: yz, world: new THREE.Vector3(wp.x, wp.y, wp.z) };
        }
      }
      yardPlane.set(new THREE.Vector3(0, 1, 0), -active.baseY);
      if (!ray.intersectPlane(yardPlane, yardHitVec)) return null;
      const cell = worldToYardTile(active.lot, yardHitVec.x, yardHitVec.z);
      if (!cell) return null;
      const wp = yardTileToWorld(layout, active.lot, cell.x, cell.z);
      return { x: cell.x, z: cell.z, world: new THREE.Vector3(wp.x, wp.y, wp.z) };
    },
    getYardTileWorld(petId, x, z) {
      const lot = layout.lots.find((l) => l.petId === petId && l.houseKind !== "empty");
      if (!lot) return null;
      const wp = yardTileToWorld(layout, lot, x, z);
      return new THREE.Vector3(wp.x, wp.y, wp.z);
    },
    getYardItemAnchorWorld(key) {
      if (activeEditPetId === null) return null;
      const lot = layout.lots.find((l) => l.petId === activeEditPetId && l.houseKind !== "empty");
      if (!lot) return null;
      const prop = yardPlaced.get(lot.lotId)?.get(key);
      if (!prop || !prop.group.visible) return null;
      return new THREE.Vector3(prop.worldPos.x, prop.worldPos.y + prop.height + 0.18, prop.worldPos.z);
    },
    getYardFocusFrame(petId) {
      const lot = layout.lots.find((l) => l.petId === petId && l.houseKind !== "empty");
      if (!lot) return null;
      const houseHit = houses.get(lot.lotId);
      const yMid = yardTileToWorld(layout, lot, 1, 0);
      const yardCenter = new THREE.Vector3(yMid.x, yMid.y, yMid.z + 0.5);
      const houseCenter = houseHit ? houseHit.center.clone() : yardCenter.clone().add(new THREE.Vector3(0, 0, -2.0));
      const center = new THREE.Vector3(yardCenter.x, yardCenter.y + 0.55, (houseCenter.z + yardCenter.z) * 0.5 + 0.35);
      return { center, houseCenter, yardCenter, radiusWorld: 2.9 };
    },
    setPlazaClash(state) {
      clearClash();
      if (!state || !boardPos) return;
      const bx = boardPos.x;
      const by = boardPos.y;
      const bz = boardPos.z;
      // Pennant pole on the notice board's right gable
      const px = bx + 0.66;
      const pz = bz + 0.04;
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.65, 0.05), yardMat("#7a5236"));
      pole.position.set(px, by + 1.65, pz);
      pole.castShadow = true;
      clashGroup.add(pole);
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.09), yardMat("#ffd85a"));
      tip.position.set(px, by + 1.99, pz);
      clashGroup.add(tip);
      const penKey: BuildTex = state.outcome === "ahead" ? "pennantAhead" : state.outcome === "tied" ? "pennantTied" : "pennantBehind";
      const penMat = patchWorldMaterial(
        new THREE.MeshLambertMaterial({ map: getBuildTexture(penKey), side: THREE.DoubleSide, alphaTest: 0.5 }),
        uniforms,
        { cloud: true }
      );
      const penMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.3).translate(0.24, 0, 0), penMat);
      penMesh.position.set(px + 0.02, by + 1.84, pz);
      penMesh.castShadow = true;
      clashGroup.add(penMesh);
      clashPennant = penMesh;

      // Wooden stand + glass star jar beside notice board right post
      const jx = bx + 0.84;
      const jz = bz + 0.24;
      const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.28, 8), yardMat("#9a724d"));
      stump.position.set(jx, by + 0.14, jz);
      stump.castShadow = true;
      clashGroup.add(stump);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.03, 8), yardMat("#6a4a32"));
      rim.position.set(jx, by + 0.295, jz);
      clashGroup.add(rim);
      const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.34, 8), clashJarGlassMat);
      jar.position.set(jx, by + 0.48, jz);
      jar.renderOrder = 6;
      clashGroup.add(jar);
      const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.06, 8), yardMat("#b88b5a"));
      cork.position.set(jx, by + 0.67, jz);
      clashGroup.add(cork);

      const gMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: "#ffd85a",
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.45,
      });
      const gSp = new THREE.Sprite(gMat);
      gSp.position.set(jx, by + 0.5, jz);
      gSp.scale.set(0.95, 0.95, 1);
      clashGroup.add(gSp);
      clashGlowSprite = gSp;
      clashLightPos = new THREE.Vector3(jx, by + 0.55, jz);

      clashStarCount = clampStarCount(state.ownerTotal);
      clashStars = new PixelQuadParticles(clashStarCount, { renderOrder: 8 });
      clashStars.mesh.position.set(jx, by + 0.36, jz);
      clashGroup.add(clashStars.mesh);
      syncLights();
    },
    playBuild(lotId: number, reducedMotion: boolean): Promise<void> {
      finishBuild();
      const g = houseGroups.get(lotId);
      if (!g) return Promise.resolve();
      return new Promise((resolve) => {
        const meshes: { obj: THREE.Object3D; y: number }[] = [];
        for (const c of g.children) {
          if (c instanceof THREE.Mesh && c.material !== hitMat) {
            c.geometry.computeBoundingBox();
            meshes.push({ obj: c, y: c.geometry.boundingBox ? (c.geometry.boundingBox.min.y + c.geometry.boundingBox.max.y) / 2 : 0 });
          } else if (!(c instanceof THREE.Mesh)) {
            c.visible = false;
          }
        }
        meshes.sort((a, b) => a.y - b.y);
        const dur = reducedMotion ? 0.3 : 1.6;
        const parts = meshes.map((m, i) => ({ obj: m.obj, delay: reducedMotion ? 0 : (i / Math.max(1, meshes.length)) * 1.15 }));
        for (const c of g.children) if (!(c instanceof THREE.Mesh) && c.type !== "Mesh") parts.push({ obj: c, delay: dur });
        build = { group: g, parts, t: 0, dur, done: resolve, dusted: false };
        const pv = pivotOf(g);
        for (const p of parts) if (p.obj instanceof THREE.Mesh) setPartScale(p.obj, pv, reducedMotion ? 1 : 0);
        if (reducedMotion) for (const p of parts) if (p.obj instanceof THREE.Mesh) (p.obj.material as THREE.Material).opacity = 1;
      });
    },
    skipBuild() {
      finishBuild();
    },
    get building() {
      return build !== null;
    },
    setWind(kmh: number) {
      windKmh = kmh;
    },
    update(dt, t, glow, night, reducedMotion, px = 1 / 32) {
      // weather station: anemometer spins with the wind, vane hunts, windsock lifts
      const wf = Math.max(0, Math.min(1, windKmh / 35));
      const windPush = Math.max(0, Math.min(1.5, windKmh / 24));
      for (const sp of spinners) {
        if (sp.kind === "anemo") sp.obj.rotation.y += reducedMotion ? 0 : dt * (0.6 + wf * 9);
        else if (sp.kind === "vane") sp.obj.rotation.y = sp.base + (reducedMotion ? 0 : Math.sin(t * 0.35) * (0.25 + wf * 0.5) + Math.sin(t * 1.7) * 0.08 * wf);
        else sp.obj.rotation.z = -(1 - wf) * 1.15 + (reducedMotion ? 0 : Math.sin(t * (2 + wf * 6)) * 0.08 * wf);
      }
      for (const ys of yardSpinners) {
        ys.obj.rotation.z -= reducedMotion ? 0 : dt * (1.1 + wf * 7.5);
      }
      for (let i = landingAnims.length - 1; i >= 0; i--) {
        const la = landingAnims[i];
        la.t += dt;
        const k = Math.min(1, la.t / la.dur);
        const sy =
          k < 0.25
            ? 1 - 0.32 * (k / 0.25)
            : k < 0.65
              ? 0.68 + 0.44 * ((k - 0.25) / 0.4)
              : 1.12 - 0.12 * ((k - 0.65) / 0.35);
        const sxz = 1 / Math.sqrt(Math.max(0.5, sy));
        la.obj.scale.set(sxz, sy, sxz);
        la.obj.position.y = la.baseY + (k < 0.5 ? Math.sin(k * Math.PI * 2) * 0.06 : 0);
        if (k >= 1) {
          la.obj.scale.set(1, 1, 1);
          la.obj.position.y = la.baseY;
          landingAnims.splice(i, 1);
        }
      }
      if (ghostSnapT > 0 && !reducedMotion) {
        ghostSnapT = Math.max(0, ghostSnapT - dt);
        const k = 1 - ghostSnapT / 0.1;
        const e = 1 - Math.pow(1 - k, 3);
        ghostGroup.position.lerpVectors(ghostSnapFrom, ghostTargetPos, e);
        const pop = k < 0.5 ? 0.94 + (k / 0.5) * 0.1 : 1.04 - ((k - 0.5) / 0.5) * 0.04;
        ghostGroup.scale.setScalar(pop);
      } else if (ghostHasPos) {
        ghostGroup.position.copy(ghostTargetPos);
        ghostGroup.scale.setScalar(1);
      }
      if (ghostShake > 0) {
        ghostShake = Math.max(0, ghostShake - dt);
        const baseObj = ghostGroup.children[0];
        if (baseObj) baseObj.position.x = Math.sin(ghostShake * 54) * 0.08 * (ghostShake / 0.24);
      }
      if (yardSelectionGroup.visible) {
        const pulse = reducedMotion ? 1 : 1 + 0.045 * Math.sin(t * 4.2);
        yardSelectionGroup.scale.set(pulse, 1, pulse);
      }
      for (const [lotId, sf] of [...skinFades.entries()]) {
        sf.t += dt;
        const w = skinCrossFadeWeights(sf.t, sf.dur, reducedMotion);
        for (const m of sf.outMats) m.opacity = w.outOpacity;
        for (const e of sf.inEntries) e.fadeMat.opacity = w.inOpacity;
        if (w.done) finishSkinFade(lotId);
      }
      for (let i = invalidReturns.length - 1; i >= 0; i--) {
        const ir = invalidReturns[i];
        ir.t += dt;
        const k = reducedMotion ? 1 : Math.min(1, ir.t / ir.dur);
        const pose = evalInvalidReturn(k, ir.from, ir.to);
        ir.group.position.set(pose.x, pose.y, pose.z);
        ir.group.scale.setScalar(pose.scale);
        ir.group.traverse((o) => {
          if (o instanceof THREE.Mesh && o.material !== hitMat && !Array.isArray(o.material) && o.material.transparent) {
            o.material.opacity = pose.opacity;
          }
        });
        if (k >= 1) {
          group.remove(ir.group);
          clearGroupOwned(ir.group);
          ir.group.clear();
          if (ir.restoreKey && hiddenYardKey === ir.restoreKey) {
            hiddenYardKey = null;
            if (activeEditPetId !== null) {
              const lot = layout.lots.find((l) => l.petId === activeEditPetId && l.houseKind !== "empty");
              const prop = lot ? yardPlaced.get(lot.lotId)?.get(ir.restoreKey) : null;
              if (prop) {
                prop.group.visible = true;
                if (!reducedMotion) landingAnims.push({ obj: prop.group, baseY: prop.worldPos.y, t: 0.14, dur: 0.28 });
              }
              syncSelectionVisual();
            }
          }
          invalidReturns.splice(i, 1);
        }
      }
      if (clashPennant) {
        clashPennant.rotation.y = reducedMotion ? 0.2 : Math.sin(t * (2.2 + windPush * 4.2)) * (0.2 + windPush * 0.24) + 0.18;
      }
      if (clashGlowSprite) {
        (clashGlowSprite.material as THREE.SpriteMaterial).opacity = 0.28 + Math.max(0, Math.min(1, (glow - 0.2) / 0.6)) * 0.55;
      }
      if (clashStars && clashStarCount > 0) {
        clashElapsed += reducedMotion ? 0 : dt;
        for (let i = 0; i < clashStarCount; i++) {
          const ph = i * 1.37;
          const ring = i < Math.ceil(clashStarCount * 0.6) ? 0.065 : 0.12;
          const yOff = i < Math.ceil(clashStarCount * 0.6) ? 0.04 + (i % 4) * 0.055 : 0.36 + (i % 5) * 0.06;
          const a = clashElapsed * (0.9 + (i % 3) * 0.3) + ph;
          const tw = reducedMotion ? 0.9 : 0.55 + 0.45 * Math.sin(clashElapsed * 3.8 + ph * 2.1);
          clashStars.setParticle(
            i,
            Math.cos(a) * ring,
            yOff + (reducedMotion ? 0 : Math.sin(clashElapsed * 1.9 + ph) * 0.03),
            Math.sin(a) * ring,
            1.0,
            i % 3 === 0 ? 0.96 : 0.85,
            i % 3 === 0 ? 0.72 : 0.46,
            (0.65 + 0.35 * night) * tw,
            tw > 0.85 ? 1.5 : 1.0
          );
        }
        clashStars.commit(px);
      }
      if (build) {
        const b = build;
        b.t += dt;
        const pv = pivotOf(b.group);
        for (const p of b.parts) {
          if (!(p.obj instanceof THREE.Mesh)) continue;
          const k = Math.max(0, Math.min(1, (b.t - p.delay) / 0.38));
          // back-out overshoot for a springy "pop" into place
          const s = k === 0 ? 0 : 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);
          setPartScale(p.obj, pv, reducedMotion ? 1 : s);
        }
        if (b.t >= b.dur) finishBuild();
      }
      windowMat.emissiveIntensity = glow * 1.1;
      windowRoundMat.emissiveIntensity = glow * 1.2;
      const lit = Math.max(0, Math.min(1, (glow - 0.25) / 0.6));
      for (const g of glows) {
        const flicker = reducedMotion ? 1 : 0.9 + Math.sin(t * 7 + g.ph) * 0.05 + Math.sin(t * 13.3 + g.ph) * 0.05;
        (g.sprite.material as THREE.SpriteMaterial).opacity = lit * 0.85 * flicker;
        if (g.pool) (g.pool.material as THREE.MeshBasicMaterial).opacity = lit * 0.5 * flicker;
      }
      for (const g of festivalGlows) {
        const flicker = reducedMotion ? 1 : 0.9 + Math.sin(t * 6.5 + g.ph) * 0.08;
        const flit = Math.max(0.35, lit);
        (g.sprite.material as THREE.SpriteMaterial).opacity = flit * 0.85 * flicker;
        if (g.pool) (g.pool.material as THREE.MeshBasicMaterial).opacity = flit * 0.45 * flicker;
      }
      for (const f of festivalFloaters) {
        f.obj.position.y = f.baseY + (reducedMotion ? 0 : Math.sin(t * 1.4 + f.ph) * 0.14);
        f.obj.rotation.y = reducedMotion ? 0 : t * 0.35 + f.ph;
      }
      for (const s of festivalSteam) {
        s.age += reducedMotion ? 0 : dt;
        if (s.age > s.life) s.age -= s.life;
        const k = s.age / s.life;
        s.sprite.position.set(s.origin.x + Math.sin(k * 4 + s.age) * 0.08, s.origin.y + k * 0.75, s.origin.z);
        const sc = 0.14 + k * 0.24;
        s.sprite.scale.set(sc, sc, 1);
        (s.sprite.material as THREE.SpriteMaterial).opacity = (k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8) * 0.55;
      }
      // smoke responds to real wind speed
      for (const s of smoke) {
        s.age += reducedMotion ? 0 : dt;
        if (s.age > s.life) s.age -= s.life;
        const k = s.age / s.life;
        const driftX = Math.sin(k * 3 + s.origin.x) * 0.14 + k * (0.28 + windPush * 1.15);
        const riseY = k * (1.75 - Math.min(0.65, windPush * 0.42));
        s.sprite.position.set(s.origin.x + driftX, s.origin.y + riseY, s.origin.z - k * 0.2);
        const sc = 0.22 + k * 0.45;
        s.sprite.scale.set(sc, sc, 1);
        const m = s.sprite.material as THREE.SpriteMaterial;
        m.opacity = (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85) * (reducedMotion ? 0.45 : 0.7);
        m.color.setRGB(0.95 - night * 0.45, 0.94 - night * 0.42, 0.92 - night * 0.35);
      }
      for (const f of flags) {
        f.mesh.rotation.y = reducedMotion ? 0.2 : Math.sin(t * (2.0 + windPush * 4.5) + f.ph) * (0.22 + windPush * 0.25) + 0.15;
      }
      for (const b of badges) b.sprite.position.y = b.y + (reducedMotion ? 0 : Math.sin(t * 2.4 + b.ph) * 0.08);
      if (fountainSpray) {
        for (let i = 0; i < sprayData.length; i++) {
          const s = sprayData[i];
          const k = reducedMotion ? s.ph : (t * 0.6 * s.sp + s.ph) % 1;
          const r = 0.12 + k * 0.62;
          const x = Math.cos(s.a) * r;
          const y = 1.32 + Math.sin(k * Math.PI) * 0.38 - k * 0.85;
          const z = Math.sin(s.a) * r;
          const fade = k < 0.75 ? 0.92 : Math.max(0, (1 - k) / 0.25) * 0.92;
          fountainSpray.setParticle(i, x, y, z, 0.85, 0.96, 1.0, fade * (1 - night * 0.25), k < 0.5 ? 1.5 : 1.0);
        }
        fountainSpray.commit(px);
      }
      if (fountainWater) (fountainWater.material as THREE.MeshBasicMaterial).color.setRGB(0.5 - night * 0.3, 0.84 - night * 0.45, 0.9 - night * 0.35);
    },
    dispose() {
      clearFestival();
      clearLotYardsAndDynamic();
      group.traverse((o) => {
        if (o instanceof THREE.Mesh && o.name.startsWith("batch:")) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        } else if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          if (o.material !== hitMat && !Array.isArray(o.material) && !sharedMatSet.has(o.material)) {
            o.material.dispose();
          }
        } else if (o instanceof THREE.LineSegments) {
          o.geometry.dispose();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const mm of mats) {
            if (!sharedMatSet.has(mm)) mm.dispose();
          }
        } else if (o instanceof THREE.Sprite) {
          (o.material as THREE.Material).dispose();
        }
      });
      for (const d of disposables) d.dispose();
    },
  };

  function clearLotYardsAndDynamic(): void {
    for (const lid of [...skinFades.keys()]) finishSkinFade(lid);
    clearInvalidReturns();
    clearYardEdit();
    clearGhost();
    clearClash();
    for (const lid of [...yardGroups.keys()]) clearLotYard(lid);
    yardGroups.clear();
    yardPlaced.clear();
  }
}
