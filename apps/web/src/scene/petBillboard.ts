import * as THREE from "three";
import {
  ATLAS_H,
  ATLAS_W,
  atlasCellIndex,
  atlasCellRect,
  composePetFrame,
  getAnimationFrameCount,
  supportsDiagonalFacings,
  type Facing8,
  GRID_SIZE,
  type AnimState,
  type FacingDirection,
  type LitFacing,
  type PetGenome,
  type PetWearables,
} from "@respec/pixel-engine";
import type { TimePeriod } from "../lib/types";
import { configurePixelTexture, type TextureRegistry } from "./textures";
import {
  breathOffset,
  computeBondGlow,
  landingBounceAt,
  relativeYaw,
  resolveFacing8,
  toFacing4,
  turnScaleAt,
  writeMotionDeform,
  type MotionDeform,
} from "./petMotion";
import {
  buildPetLitAtlasSync,
  recordFrameSwitch,
  requestPetLitAtlas,
  type PetLitAtlas,
} from "./petLit";

export const MAX_PET_LAMPS = 4;

type LitUniforms = {
  uLit: { value: number };
  tLitA: { value: THREE.Texture | null };
  tLitB: { value: THREE.Texture | null };
  tRamp: { value: THREE.Texture | null };
  uRampRows: { value: number };
  uLight: { value: THREE.Vector3 };
  uLamp: { value: THREE.Vector4 };
  uLampCol: { value: THREE.Color };
  uMinStep: { value: number };
};

export interface UnlitPetUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  tAtlasColor: { value: THREE.Texture | null };
  tAtlasA: { value: THREE.Texture | null };
  tAtlasB: { value: THREE.Texture | null };
  tRamp: { value: THREE.Texture | null };
  uRampRows: { value: number };
  uAtlasSize: { value: THREE.Vector2 };
  uFrameRect: { value: THREE.Vector4 };
  uMirror: { value: number };
  uLit: { value: number };
  uDeform: { value: THREE.Vector4 };
  uBody: { value: THREE.Vector2 };
  uSunDir: { value: THREE.Vector3 };
  uSunWeight: { value: number };
  uAmbientLift: { value: number };
  uSceneTint: { value: THREE.Color };
  uMinStep: { value: number };
  uLampDir: { value: THREE.Vector4[] };
  uLampCol: { value: THREE.Color[] };
  uRim: { value: number };
  uRimColor: { value: THREE.Color };
  uBondGlow: { value: number };
}

/** Fill: the key light is nudged toward the viewer so the pet's front never sinks into deep shadow. */
export const LIT_FILL = 0.45;

/** Rim colour per period: soft sky by day, warm at sunset, cool moonlight at night. */
const RIM_COLOR: Record<TimePeriod, string> = {
  morning: "#d8ecff",
  day: "#d8ecff",
  sunset: "#ffd2b0",
  night: "#b9cdf5",
};

/** Single-pass atmospheric tint in hex (converted to linear by Three.js Color); keeps ramps unwashed. */
const SCENE_TINT: Record<TimePeriod, string> = {
  morning: "#fff5eb",
  day: "#fafcff",
  sunset: "#ffd1c2",
  night: "#c5d6f5",
};

/** Hard-edged pixel ground shadow (dithered rim) shared by every pet. */
let pixelShadowTex: THREE.Texture | null = null;
function getPixelShadowTexture(): THREE.Texture {
  if (pixelShadowTex) return pixelShadowTex;
  const w = 32;
  const h = 12;
  if (typeof document === "undefined") {
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (x + 0.5 - w / 2) / (w / 2);
        const dy = (y + 0.5 - h / 2) / (h / 2);
        const r = dx * dx + dy * dy;
        if (r > 1) continue;
        if (r > 0.62 && (x + y) % 2) continue;
        const i = (y * w + x) * 4;
        data[i + 3] = 255;
      }
    }
    const dt = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
    dt.needsUpdate = true;
    pixelShadowTex = configurePixelTexture(dt);
    return pixelShadowTex;
  }
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d");
  if (ctx) {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const dx = (x + 0.5 - w / 2) / (w / 2);
        const dy = (y + 0.5 - h / 2) / (h / 2);
        const r = dx * dx + dy * dy;
        if (r > 1) continue;
        const rim = r > 0.62;
        if (rim && (x + y) % 2) continue; // checker dither on the rim
        ctx.fillStyle = "#000000";
        ctx.fillRect(x, y, 1, 1);
      }
  }
  pixelShadowTex = configurePixelTexture(new THREE.CanvasTexture(cv));
  return pixelShadowTex;
}

export type VfxKind = "evolve" | "celebrate" | "levelup";

export interface ScenePetInput {
  id: number;
  name: string;
  genome: PetGenome;
  wearables: PetWearables;
  mood?: string;
  animState?: AnimState;
  bondLevel?: number;
}

export interface PetLampInput {
  pos: THREE.Vector3;
  strength: number;
  color: THREE.Color;
}

export interface WanderBounds {
  mode: "hub" | "room";
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  blockedTiles: Set<string>;
  /** Optional world-space walkability check for village/room peer separation. */
  canStand?: (wx: number, wz: number) => boolean;
}

const SPRITE_WORLD_SIZE = 1.66;
const HUB_SHRINE_AVOID_RADIUS = 1.15;
const FACING_HYSTERESIS_RAD = 0.175; // ~10 degrees to prevent diagonal jitter

/**
 * Resolves a pet's screen-relative 4-way sprite direction ("front" | "back" | "left" | "right")
 * from world movement heading and 2.5D camera yaw, applying angular hysteresis.
 */
export function resolveRelativeFacing(
  petFacingYaw: number,
  cameraYaw: number,
  currentFacing: FacingDirection = "front"
): FacingDirection {
  const dotFront =
    Math.sin(petFacingYaw) * Math.sin(cameraYaw) +
    Math.cos(petFacingYaw) * Math.cos(cameraYaw);
  const dotRight =
    Math.sin(petFacingYaw) * Math.cos(cameraYaw) -
    Math.cos(petFacingYaw) * Math.sin(cameraYaw);
  const rel = Math.atan2(dotRight, dotFront);

  const q1 = Math.PI / 4;
  const q3 = (3 * Math.PI) / 4;
  const h = FACING_HYSTERESIS_RAD;

  if (currentFacing === "front" && Math.abs(rel) <= q1 + h) return "front";
  if (currentFacing === "right" && rel >= q1 - h && rel <= q3 + h) return "right";
  if (currentFacing === "left" && rel <= -q1 + h && rel >= -q3 - h) return "left";
  if (currentFacing === "back" && Math.abs(rel) >= q3 - h) return "back";

  if (Math.abs(rel) <= q1) return "front";
  if (rel > q1 && rel < q3) return "right";
  if (rel < -q1 && rel > -q3) return "left";
  return "back";
}

interface CachedFrame {
  rgba: Uint8ClampedArray;
  topRatio: number;
  /** opaque width / GRID_SIZE (for the ground shadow) */
  widthRatio: number;
  /** lowest opaque row, as a fraction of the sprite from the bottom */
  bottomRatio: number;
}

function computeBottomRatio(rgba: Uint8ClampedArray): number {
  for (let y = GRID_SIZE - 1; y >= 0; y--)
    for (let x = 0; x < GRID_SIZE; x++) if (rgba[(y * GRID_SIZE + x) * 4 + 3] > 128) return Math.max(0, 1 - (y + 1) / GRID_SIZE);
  return 0;
}

function computeWidthRatio(rgba: Uint8ClampedArray): number {
  let x0 = GRID_SIZE;
  let x1 = -1;
  for (let y = 0; y < GRID_SIZE; y++)
    for (let x = 0; x < GRID_SIZE; x++)
      if (rgba[(y * GRID_SIZE + x) * 4 + 3] > 128) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
      }
  return x1 < 0 ? 0.45 : (x1 - x0 + 1) / GRID_SIZE;
}

function clampToBounds(
  x: number,
  z: number,
  bounds: WanderBounds
): { x: number; z: number } {
  return {
    x: Math.max(bounds.minX, Math.min(bounds.maxX, x)),
    z: Math.max(bounds.minZ, Math.min(bounds.maxZ, z)),
  };
}

function listUnblockedRoomTiles(
  bounds: WanderBounds
): { tx: number; tz: number; x: number; z: number }[] {
  const tiles: { tx: number; tz: number; x: number; z: number }[] = [];
  for (let tx = 0; tx < 8; tx++) {
    for (let tz = 0; tz < 8; tz++) {
      if (bounds.mode === "room" && bounds.blockedTiles.has(tileKey(tx, tz))) {
        continue;
      }
      const clamped = clampToBounds(tileToWorld(tx), tileToWorld(tz), bounds);
      tiles.push({ tx, tz, x: clamped.x, z: clamped.z });
    }
  }
  return tiles;
}

/**
 * Returns true when (x, z) lies inside a blocked 8x8 tile in room mode.
 */
export function isRoomTileBlocked(
  x: number,
  z: number,
  bounds: WanderBounds
): boolean {
  if (bounds.mode !== "room") return false;
  return bounds.blockedTiles.has(tileKey(worldToTile(x), worldToTile(z)));
}

/**
 * Picks a guaranteed unblocked initial spawn coordinate biased toward the room center.
 */
export function pickInitialRoomPoint(
  bounds: WanderBounds,
  rng: () => number = Math.random
): { x: number; z: number } {
  const unblocked = listUnblockedRoomTiles(bounds);
  if (unblocked.length === 0) {
    return clampToBounds(0, 0.5, bounds);
  }

  // Bias toward inner tiles near room center (0, 0.25) while never picking a blocked tile
  const sorted = [...unblocked].sort(
    (a, b) => Math.hypot(a.x, a.z - 0.25) - Math.hypot(b.x, b.z - 0.25)
  );
  const poolSize = Math.min(sorted.length, 6);
  const idx = Math.max(0, Math.min(poolSize - 1, Math.floor(rng() * poolSize)));
  return { x: sorted[idx].x, z: sorted[idx].z };
}

/**
 * Picks a random unblocked room tile world position for autonomous wandering.
 */
export function pickWalkableRoomPoint(
  bounds: WanderBounds,
  rng: () => number = Math.random
): { x: number; z: number } {
  const unblocked = listUnblockedRoomTiles(bounds);
  if (unblocked.length === 0) {
    return clampToBounds(0, 0.5, bounds);
  }
  const idx = Math.max(
    0,
    Math.min(unblocked.length - 1, Math.floor(rng() * unblocked.length))
  );
  return { x: unblocked[idx].x, z: unblocked[idx].z };
}

/**
 * Finds the nearest unblocked tile center from the given world position.
 */
export function findNearestUnblockedPoint(
  from: { x: number; z: number },
  bounds: WanderBounds
): { x: number; z: number } {
  const unblocked = listUnblockedRoomTiles(bounds);
  if (unblocked.length === 0) {
    return clampToBounds(0, 0.5, bounds);
  }
  let best = unblocked[0];
  let bestDist = Math.hypot(best.x - from.x, best.z - from.z);
  for (let i = 1; i < unblocked.length; i++) {
    const cand = unblocked[i];
    const d = Math.hypot(cand.x - from.x, cand.z - from.z);
    if (d < bestDist) {
      best = cand;
      bestDist = d;
    }
  }
  return { x: best.x, z: best.z };
}

/**
 * Advances a room movement step toward `target` while allowing a pet already standing
 * on a blocked tile to walk out of that tile toward an unblocked target, and blocking
 * entry into any other blocked tile.
 */
export function computeRoomMoveStep(
  current: { x: number; z: number },
  target: { x: number; z: number },
  maxStep: number,
  bounds: WanderBounds
): { x: number; z: number; blocked: boolean } {
  const dx = target.x - current.x;
  const dz = target.z - current.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-6 || maxStep <= 0) {
    return { ...clampToBounds(current.x, current.z, bounds), blocked: false };
  }

  const step = Math.min(dist, maxStep);
  const next = clampToBounds(
    current.x + (dx / dist) * step,
    current.z + (dz / dist) * step,
    bounds
  );

  if (bounds.mode !== "room") {
    return { x: next.x, z: next.z, blocked: false };
  }

  const curTx = worldToTile(current.x);
  const curTz = worldToTile(current.z);
  const nextTx = worldToTile(next.x);
  const nextTz = worldToTile(next.z);

  const currentBlocked = bounds.blockedTiles.has(tileKey(curTx, curTz));
  const nextBlocked = bounds.blockedTiles.has(tileKey(nextTx, nextTz));

  if (!nextBlocked) {
    return { x: next.x, z: next.z, blocked: false };
  }

  // Allow stepping within the same blocked tile so a trapped pet can walk out into an unblocked target
  if (
    currentBlocked &&
    nextTx === curTx &&
    nextTz === curTz &&
    !isRoomTileBlocked(target.x, target.z, bounds)
  ) {
    return { x: next.x, z: next.z, blocked: false };
  }

  return { x: current.x, z: current.z, blocked: true };
}

function tileKey(tx: number, tz: number): string {
  return `${tx},${tz}`;
}

function worldToTile(val: number): number {
  return Math.max(0, Math.min(7, Math.floor(val + 4)));
}

function tileToWorld(idx: number): number {
  return idx - 3.5;
}

function computeTopRatio(rgba: Uint8ClampedArray): number {
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (rgba[(y * GRID_SIZE + x) * 4 + 3] > 128) {
        return Math.max(0.45, Math.min(0.98, 1 - y / GRID_SIZE));
      }
    }
  }
  return 0.78;
}

function signatureForPet(pet: ScenePetInput): string {
  return JSON.stringify([pet.genome, pet.wearables]);
}

function deterministicSeed(id: number): number {
  const s = Math.sin(id * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

export function computePetEmissiveIntensity(
  period: TimePeriod,
  mode: "hub" | "room"
): number {
  if (period === "night") {
    return mode === "hub" ? 0.42 : 0.38;
  }
  if (period === "sunset") {
    return mode === "hub" ? 0.24 : 0.2;
  }
  return mode === "hub" ? 0.16 : 0.14;
}

export function createPetBillboardMaterial(
  texture: THREE.Texture,
  period: TimePeriod = "day",
  mode: "hub" | "room" = "room"
): THREE.MeshStandardMaterial {
  const rim = { value: 0 };
  const rimColor = { value: new THREE.Color("#a9c4ff") };
  // whole-pixel deformation (see petMotion.motionDeform): x = shear px, y = squash px,
  // z = wobble x px, w = wobble y px; uBody: x = feet row, y = body height (sprite px)
  const deform = { value: new THREE.Vector4(0, 0, 0, 0) };
  const body = { value: new THREE.Vector2(5, 40) };
  // lit sprites (W6 maps): see scene/petLit.ts for the texture layout
  const lit = {
    uLit: { value: 0 },
    tLitA: { value: null as THREE.Texture | null },
    tLitB: { value: null as THREE.Texture | null },
    tRamp: { value: null as THREE.Texture | null },
    uRampRows: { value: 1 },
    /** light direction in sprite space (x right, y up, z toward the viewer), normalised */
    uLight: { value: new THREE.Vector3(-0.45, 0.7, 0.55).normalize() },
    /** nearest lantern: xyz direction in sprite space, w strength 0..1 */
    uLamp: { value: new THREE.Vector4(0, 0, 1, 0) },
    uLampCol: { value: new THREE.Color("#ffd29a") },
    /** darkest ramp step allowed (night: 1 → never the deep step, keeps pets readable) */
    uMinStep: { value: 0 },
  };
  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    alphaTest: 0.5,
    transparent: false,
    roughness: 0.9,
    metalness: 0.0,
    side: THREE.DoubleSide,
    emissive: new THREE.Color("#ffffff"),
    emissiveMap: texture,
    emissiveIntensity: computePetEmissiveIntensity(period, mode),
  });
  mat.userData.rim = rim;
  mat.userData.rimColor = rimColor;
  mat.userData.deform = deform;
  mat.userData.body = body;
  mat.userData.lit = lit;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRim = rim;
    shader.uniforms.uRimColor = rimColor;
    shader.uniforms.uDeform = deform;
    shader.uniforms.uBody = body;
    Object.assign(shader.uniforms, lit);
    shader.fragmentShader =
      `uniform float uRim;
       uniform vec3 uRimColor;
       uniform vec4 uDeform;
       uniform vec2 uBody;
       uniform float uLit;
       uniform sampler2D tLitA;
       uniform sampler2D tLitB;
       uniform sampler2D tRamp;
       uniform float uRampRows;
       uniform vec3 uLight;
       uniform vec4 uLamp;
       uniform vec3 uLampCol;
       uniform float uMinStep;
       float vgBayer(vec2 p) {
         float x = mod(p.x, 2.0);
         float y = mod(p.y, 2.0);
         return (y < 1.0 ? (x < 1.0 ? 0.25 : 0.75) : (x < 1.0 ? 1.0 : 0.5)) - 0.5;
       }
       // whole-pixel offset (−1/0/1 per axis) of a 2-D direction
       vec2 vgSide(vec2 d) {
         return vec2(abs(d.x) > 0.38 ? sign(d.x) : 0.0, abs(d.y) > 0.38 ? sign(d.y) : 0.0);
       }
` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `vec2 vgUv = vMapUv;
       vec3 vgCol = vec3(1.0);
       #ifdef USE_MAP
       {
         // Remap the displayed sprite pixel to a source pixel in whole-pixel steps:
         // squash/stretch rows above the feet, shear (lean) and lagging top-row wobble.
         vec2 dpx = floor(vMapUv * 64.0);
         float row = dpx.y - uBody.x;
         float h = max(uBody.y, 1.0);
         float srcRow = row >= 0.0 ? floor(row * h / max(h + uDeform.y, 1.0)) : row;
         float shift = floor(clamp(srcRow / h, 0.0, 1.0) * uDeform.x + 0.5);
         float top = step(h * 0.72, srcRow);
         vec2 spx = vec2(dpx.x - shift - top * uDeform.z, srcRow + uBody.x - top * uDeform.w);
         spx = clamp(spx, vec2(0.0), vec2(63.0));
         vgUv = (spx + 0.5) / 64.0;
         vec4 sampledDiffuseColor = texture2D(map, vgUv);
         vgCol = sampledDiffuseColor.rgb;
         if (uLit > 0.5 && sampledDiffuseColor.a > 0.5) {
           vec4 la = texture2D(tLitA, vgUv);
           vec4 lb = texture2D(tLitB, vgUv);
           if (la.a > 0.75) {
             vgCol = lb.rgb; // selective outline ring
           } else if (la.a < 0.25) {
             vec3 n = normalize(la.xyz * 2.0 - 1.0);
             float v = dot(n, uLight);
             // flat bands; a 2×2 ordered dither only in a thin strip around each band edge
             // Dither only where it reads as texture, not noise: never at highlight↔base, never on
             // pale colours (luma > 0.75), never next to face features; elsewhere a ±0.008 strip.
             // (luma on linear colour: 0.52 linear ≈ 0.75 on sRGB values)
             float pale = step(0.52, dot(sampledDiffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)));
             float nearFeature = 0.0;
             for (int k = 0; k < 4; k++) {
               vec2 o = k == 0 ? vec2(1.0, 0.0) : k == 1 ? vec2(-1.0, 0.0) : k == 2 ? vec2(0.0, 1.0) : vec2(0.0, -1.0);
               float ka = texture2D(tLitA, (spx + o + 0.5) / 64.0).a;
               nearFeature = max(nearFeature, step(0.25, ka) * step(ka, 0.75));
             }
             if (pale < 0.5 && nearFeature < 0.5) {
               float bay = vgBayer(spx);
               if (abs(v + 0.1) < 0.008) v = -0.1 + bay * 0.016;
               if (abs(v - 0.32) < 0.008) v = 0.32 + bay * 0.016;
             }
             float st = max(uMinStep, v >= 0.88 ? 3.0 : (v >= 0.32 ? 2.0 : (v >= -0.1 ? 1.0 : 0.0)));
             float prow = floor(lb.a * 255.0 + 0.5);
             if (prow < 254.5) vgCol = texture2D(tRamp, vec2((st + 0.5) / 4.0, (prow + 0.5) / uRampRows)).rgb;
             // a lantern nearby warms the side facing it (banded, never smooth)
             // a lantern nearby warms the side facing it: a banded warm tint of the pet's own
             // colour (multiplicative, so it never stains darker parts with orange)
             if (uLamp.w > 0.0) vgCol = mix(vgCol, vgCol * vec3(1.22, 1.06, 0.86), min(1.0, uLamp.w) * 0.8 * step(0.3, dot(n, uLamp.xyz)));
           }
           // rims: cool/sky on the side away from the key light, warm on the lantern side
           vec2 away = vgSide(-uLight.xy);
           float awayEmpty = 1.0 - step(0.5, texture2D(map, (spx + away + 0.5) / 64.0).a);
           vgCol = mix(vgCol, uRimColor, awayEmpty * uRim * step(0.5, dot(abs(away), vec2(1.0))));
           if (uLamp.w > 0.0) {
             vec2 lside = vgSide(uLamp.xy);
             float lampEmpty = 1.0 - step(0.5, texture2D(map, (spx + lside + 0.5) / 64.0).a);
             vgCol = mix(vgCol, uLampCol, min(1.0, lampEmpty * uLamp.w * 0.45) * step(0.5, dot(abs(lside), vec2(1.0))));
           }
         } else if (uRim > 0.001) {
           float rimA = texture2D(map, vgUv + vec2(-1.0 / 64.0, 1.0 / 64.0)).a;
           float rimEdge = step(0.5, sampledDiffuseColor.a) * (1.0 - step(0.5, rimA));
           vgCol = mix(vgCol, uRimColor, rimEdge * uRim);
         }
         diffuseColor *= vec4(vgCol, sampledDiffuseColor.a);
       }
       #endif`
    );
    // the emissive copy of the sprite uses the same (lit) colour
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#ifdef USE_EMISSIVEMAP
         totalEmissiveRadiance *= vgCol;
       #endif`
    );
  };
  mat.customProgramCacheKey = () => "pet-lit-deform";
  return mat;
}

/**
 * Creates a single-pass unlit ShaderMaterial for 2D pixel pets.
 * Evaluates directional sun + up to 4 lamp lights through the calibrated hue-shift ramp LUT
 * with zero PBR double-lighting and zero per-frame texture uploads via atlas UV selection.
 */
export function createUnlitPetMaterial(initialTex: THREE.Texture): THREE.ShaderMaterial {
  const uniforms: UnlitPetUniforms = {
    tAtlasColor: { value: initialTex },
    tAtlasA: { value: null },
    tAtlasB: { value: null },
    tRamp: { value: null },
    uRampRows: { value: 1 },
    uAtlasSize: { value: new THREE.Vector2(GRID_SIZE, GRID_SIZE) },
    uFrameRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uMirror: { value: 0 },
    uLit: { value: 0 },
    uDeform: { value: new THREE.Vector4(0, 0, 0, 0) },
    uBody: { value: new THREE.Vector2(5, 40) },
    uSunDir: { value: new THREE.Vector3(-0.45, 0.7, 0.55).normalize() },
    uSunWeight: { value: 1 },
    uAmbientLift: { value: 0 },
    uSceneTint: { value: new THREE.Color(SCENE_TINT.day) },
    uMinStep: { value: 0 },
    uLampDir: { value: Array.from({ length: MAX_PET_LAMPS }, () => new THREE.Vector4(0, 0, 1, 0)) },
    uLampCol: { value: Array.from({ length: MAX_PET_LAMPS }, () => new THREE.Color("#ffd29a")) },
    uRim: { value: 0 },
    uRimColor: { value: new THREE.Color("#b9cdf5") },
    uBondGlow: { value: 0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: false,
    depthWrite: true,
    depthTest: true,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vPetUv;
      void main() {
        vPetUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tAtlasColor;
      uniform sampler2D tAtlasA;
      uniform sampler2D tAtlasB;
      uniform sampler2D tRamp;
      uniform float uRampRows;
      uniform vec2 uAtlasSize;
      uniform vec4 uFrameRect;
      uniform float uMirror;
      uniform float uLit;
      uniform vec4 uDeform;
      uniform vec2 uBody;
      uniform vec3 uSunDir;
      uniform float uSunWeight;
      uniform float uAmbientLift;
      uniform vec3 uSceneTint;
      uniform float uMinStep;
      uniform vec4 uLampDir[4];
      uniform vec3 uLampCol[4];
      uniform float uRim;
      uniform vec3 uRimColor;
      uniform float uBondGlow;
      varying vec2 vPetUv;

      float vgBayer(vec2 p) {
        float x = mod(p.x, 2.0);
        float y = mod(p.y, 2.0);
        return (y < 1.0 ? (x < 1.0 ? 0.25 : 0.75) : (x < 1.0 ? 1.0 : 0.5)) - 0.5;
      }

      vec2 vgSide(vec2 d) {
        return vec2(abs(d.x) > 0.38 ? sign(d.x) : 0.0, abs(d.y) > 0.38 ? sign(d.y) : 0.0);
      }

      vec2 cellUv(vec2 px) {
        vec2 c = clamp(px, vec2(0.0), vec2(63.0));
        if (uMirror > 0.5) c.x = 63.0 - c.x;
        return uFrameRect.xy + (c + 0.5) / uAtlasSize;
      }

      float cellAlpha(vec2 px) {
        if (px.x < 0.0 || px.x > 63.0 || px.y < 0.0 || px.y > 63.0) return 0.0;
        return texture2D(tAtlasColor, cellUv(px)).a;
      }

      float cellKind(vec2 px) {
        if (px.x < 0.0 || px.x > 63.0 || px.y < 0.0 || px.y > 63.0) return 0.0;
        return texture2D(tAtlasA, cellUv(px)).a;
      }

      void main() {
        vec2 dpx = floor(vPetUv * 64.0);
        float row = dpx.y - uBody.x;
        float h = max(uBody.y, 1.0);
        float srcRow = row >= 0.0 ? floor(row * h / max(h + uDeform.y, 1.0)) : row;
        float shift = floor(clamp(srcRow / h, 0.0, 1.0) * uDeform.x + 0.5);
        float top = step(h * 0.72, srcRow);
        vec2 spx = clamp(
          vec2(dpx.x - shift - top * uDeform.z, srcRow + uBody.x - top * uDeform.w),
          vec2(0.0),
          vec2(63.0)
        );
        vec2 uv = cellUv(spx);
        vec4 sampled = texture2D(tAtlasColor, uv);
        if (sampled.a < 0.5) discard;

        vec3 vgCol = sampled.rgb;
        if (uLit > 0.5) {
          vec4 la = texture2D(tAtlasA, uv);
          vec4 lb = texture2D(tAtlasB, uv);

          float lampWeightSum = 0.0;
          vec3 lampAccum = vec3(0.0);
          float lampLift = 0.0;

          if (la.a < 0.25) {
            vec3 n = la.xyz * 2.0 - 1.0;
            if (uMirror > 0.5) n.x = -n.x;
            n = normalize(n);

            for (int i = 0; i < 4; i++) {
              float str = uLampDir[i].w;
              if (str > 0.001) {
                float ldot = max(0.0, dot(n, uLampDir[i].xyz));
                lampLift = max(lampLift, str * ldot);
                float lw = str * smoothstep(0.1, 0.65, ldot);
                lampAccum += uLampCol[i] * lw;
                lampWeightSum += lw;
              }
            }

            float v = max(dot(n, uSunDir) * uSunWeight + uAmbientLift, -0.22 + lampLift * 1.18);
            float pale = step(0.52, dot(sampled.rgb, vec3(0.2126, 0.7152, 0.0722)));
            float nearFeature = 0.0;
            for (int k = 0; k < 4; k++) {
              vec2 o = k == 0 ? vec2(1.0, 0.0) : k == 1 ? vec2(-1.0, 0.0) : k == 2 ? vec2(0.0, 1.0) : vec2(0.0, -1.0);
              float ka = cellKind(spx + o);
              nearFeature = max(nearFeature, step(0.25, ka) * step(ka, 0.75));
            }
            if (pale < 0.5 && nearFeature < 0.5) {
              float bay = vgBayer(spx);
              if (abs(v + 0.1) < 0.008) v = -0.1 + bay * 0.016;
              if (abs(v - 0.32) < 0.008) v = 0.32 + bay * 0.016;
            }
            float st = max(uMinStep, v >= 0.88 ? 3.0 : (v >= 0.32 ? 2.0 : (v >= -0.1 ? 1.0 : 0.0)));
            float prow = floor(lb.a * 255.0 + 0.5);
            if (prow < 254.5) {
              vgCol = texture2D(tRamp, vec2((st + 0.5) / 4.0, (prow + 0.5) / uRampRows)).rgb;
            }
            if (lampWeightSum > 0.001) {
              vec3 lampAvg = lampAccum / lampWeightSum;
              vgCol = mix(vgCol, vgCol * mix(vec3(1.0), lampAvg * 1.35, 0.65), min(1.0, lampWeightSum) * 0.8);
            }
            vec3 tint = lampWeightSum > 0.001
              ? mix(uSceneTint, (lampAccum / lampWeightSum) * 1.15, clamp(lampWeightSum * 0.55, 0.0, 0.8))
              : uSceneTint;
            vgCol *= tint;
          } else if (la.a > 0.75) {
            vgCol = lb.rgb * mix(vec3(1.0), uSceneTint, 0.45);
          } else {
            vgCol = sampled.rgb * mix(vec3(1.0), uSceneTint, 0.4);
          }

          vec2 away = vgSide(-uSunDir.xy);
          float awayEmpty = 1.0 - step(0.5, cellAlpha(spx + away));
          vgCol = mix(vgCol, uRimColor, awayEmpty * uRim * step(0.5, dot(abs(away), vec2(1.0))));
          if (uLampDir[0].w > 0.01) {
            vec2 lside = vgSide(uLampDir[0].xy);
            float lampEmpty = 1.0 - step(0.5, cellAlpha(spx + lside));
            vgCol = mix(vgCol, uLampCol[0], min(1.0, lampEmpty * uLampDir[0].w * 0.45) * step(0.5, dot(abs(lside), vec2(1.0))));
          }
        } else {
          vgCol = sampled.rgb * uSceneTint;
          if (uRim > 0.001) {
            float rimA = cellAlpha(spx + vec2(-1.0, 1.0));
            float rimEdge = 1.0 - step(0.5, rimA);
            vgCol = mix(vgCol, uRimColor, rimEdge * uRim);
          }
        }

        if (uBondGlow > 0.001) {
          float topEmpty = 1.0 - step(0.5, cellAlpha(spx + vec2(0.0, 1.0)));
          vgCol = mix(vgCol, vec3(1.0, 0.90, 0.45), topEmpty * uBondGlow);
        }

        gl_FragColor = vec4(vgCol, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  mat.customProgramCacheKey = () => "pet-unlit-atlas-v1";
  return mat;
}

/** Alpha-tested depth material sharing the pet's atlas & deform uniforms so cast shadows match silhouettes. */
export function createPetDepthMaterial(petUniforms: UnlitPetUniforms): THREE.MeshDepthMaterial {
  const depthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    side: THREE.DoubleSide,
  });
  depthMat.onBeforeCompile = (shader) => {
    shader.uniforms.tAtlasColor = petUniforms.tAtlasColor;
    shader.uniforms.uAtlasSize = petUniforms.uAtlasSize;
    shader.uniforms.uFrameRect = petUniforms.uFrameRect;
    shader.uniforms.uMirror = petUniforms.uMirror;
    shader.uniforms.uDeform = petUniforms.uDeform;
    shader.uniforms.uBody = petUniforms.uBody;

    shader.vertexShader =
      `varying vec2 vPetDepthUv;\n` +
      shader.vertexShader.replace("#include <uv_vertex>", `#include <uv_vertex>\nvPetDepthUv = uv;`);

    shader.fragmentShader =
      `uniform sampler2D tAtlasColor;\nuniform vec2 uAtlasSize;\nuniform vec4 uFrameRect;\nuniform float uMirror;\nuniform vec4 uDeform;\nuniform vec2 uBody;\nvarying vec2 vPetDepthUv;\n` +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `{
          vec2 dpx = floor(vPetDepthUv * 64.0);
          float row = dpx.y - uBody.x;
          float h = max(uBody.y, 1.0);
          float srcRow = row >= 0.0 ? floor(row * h / max(h + uDeform.y, 1.0)) : row;
          float shift = floor(clamp(srcRow / h, 0.0, 1.0) * uDeform.x + 0.5);
          float top = step(h * 0.72, srcRow);
          vec2 spx = clamp(vec2(dpx.x - shift - top * uDeform.z, srcRow + uBody.x - top * uDeform.w), vec2(0.0), vec2(63.0));
          if (uMirror > 0.5) spx.x = 63.0 - spx.x;
          vec2 depthUv = uFrameRect.xy + (spx + 0.5) / uAtlasSize;
          if (texture2D(tAtlasColor, depthUv).a < 0.5) discard;
        }`
      );
  };
  depthMat.customProgramCacheKey = () => "pet-atlas-depth-v1";
  return depthMat;
}

export interface PetScript {
  /** "walk": follow waypoints then finish immediately (village routine moves). */
  kind: "eat" | "drink" | "walk";
  /** walking speed in world units per second (default 1.35) */
  speed?: number;
  waypoints: THREE.Vector3[];
  faceTo: THREE.Vector3;
  actSec: number;
  phase: "walk" | "act";
  t: number;
  wp: number;
  onArrive?: () => void;
  onProgress?: (ratio: number) => void;
  onDone?: () => void;
}

export class PetActor {
  readonly id: number;
  readonly group: THREE.Group;
  readonly hitMesh: THREE.Mesh;
  readonly shadowMesh: THREE.Mesh;

  private material: THREE.ShaderMaterial;
  private depthMaterial: THREE.MeshDepthMaterial;
  private uniforms: UnlitPetUniforms;
  private initialColorData: Uint8Array;
  private initialColorTex: THREE.DataTexture;
  private fallbackData: Uint8Array | null = null;
  private fallbackTex: THREE.DataTexture | null = null;
  private atlas: PetLitAtlas | null = null;
  private atlasRequestToken = 0;
  private disposed = false;
  private frameCache = new Map<string, CachedFrame>();

  private data: ScenePetInput;
  private visualSig: string;
  private lookKey: string;

  private currentState: AnimState = "idle";
  private frameIndex = 0;
  private frameTimer = 0;
  private stateTimer = 0;
  private vfxHappyTimer = 0;
  private bouncePhase = 0;
  private topRatio = 0.78;

  private facingYaw = 0;
  private currentFacing: Facing8 = "front";
  /** facing currently drawn (lags currentFacing during the turn squash) */
  private displayFacing: Facing8 = "front";
  private pendingFacing: Facing8 | null = null;
  private turnT = 0;
  private blinkTimer = 2 + Math.random() * 3;
  private blinkLeft = 0;
  private breathT = Math.random() * 2.4;
  private widthRatio = 0.45;
  private bottomRatio = 0.08;
  /** 8-way facing enabled by default across village & rooms */
  facings8 = true;
  /** vertical stretch (1/cos(pitch)) so sprite pixels stay square under a tilted ortho camera */
  stretchY = 1;
  /** 0..1 night rim light */
  rim = 0;
  /** 1/cos(pitch): vertical world offsets (hop, bob) that land on whole screen pixels */
  liftStretch = 1;
  /** back-lean of the billboard (radians) toward the camera pitch; stretchY must match */
  lean = 0;
  /** whole-pixel lean/squash/ear-lag deformations (off = flat sprite, old behaviour) */
  motionVolume = true;
  /** rain/snow overcast damping 0..1 */
  rain = 0;
  /** world direction toward the key light (sun or moon); set by the engine */
  lightWorld = new THREE.Vector3(-0.35, 0.8, 0.5).normalize();
  /** legacy nearest lantern (world position) and its strength 0..1; null = none */
  lampWorld: THREE.Vector3 | null = null;
  lampStrength = 0;
  /** up to 4 pre-allocated lamp inputs (world pos, strength, linear color) */
  readonly lampInputs: PetLampInput[] = Array.from({ length: MAX_PET_LAMPS }, () => ({
    pos: new THREE.Vector3(),
    strength: 0,
    color: new THREE.Color("#ffd29a"),
  }));
  lampCount = 0;

  private litOn = false;
  private readonly _bodyOut = {
    top: new THREE.Vector3(),
    center: new THREE.Vector3(),
    bottom: new THREE.Vector3(),
  };
  private readonly _deformOut: MotionDeform = { shear: 0, squash: 0, wobX: 0, wobY: 0 };
  private readonly tmpColorRain = new THREE.Color("#dbe5f4");
  /** world offset that aligns the sprite edges to RT pixel boundaries (set by the engine) */
  renderOffset = new THREE.Vector3();
  reducedMotion = false;
  private tapTiltTimer = 0;
  private tapTiltDir: -1 | 1 = 1;
  private tapNudgePending = false;
  private landBounceActive = false;
  private landBounceElapsed = 0;
  private seatedSpec: { y: number; pose: AnimState; faceYaw?: number } | null = null;
  private targetPos = new THREE.Vector3();
  private hasTarget = false;
  private lastUploadedKey = "";
  /** 스크립트 동작 (식단 펫: 디스펜서/밥상으로 걸어가 마시기·먹기) */
  private script: PetScript | null = null;
  /** false: never pick random wander targets (village pets move only by scripts). */
  wander = true;

  constructor(
    pet: ScenePetInput,
    _textures: TextureRegistry,
    spawnIndex: number,
    totalCount: number,
    bounds: WanderBounds
  ) {
    this.id = pet.id;
    this.data = pet;
    this.visualSig = signatureForPet(pet);
    this.lookKey = JSON.stringify([pet.genome, pet.wearables]);

    this.group = new THREE.Group();
    this.initialColorData = new Uint8Array(GRID_SIZE * GRID_SIZE * 4);
    const frame0 = this.getOrComposeFrame("idle", 0, "front", false);
    this.copyBottomUp(frame0.rgba, this.initialColorData);
    this.initialColorTex = new THREE.DataTexture(
      this.initialColorData,
      GRID_SIZE,
      GRID_SIZE,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    configurePixelTexture(this.initialColorTex);
    this.initialColorTex.needsUpdate = true;

    // Binary alpha from @respec/pixel-engine allows alphaTest without depth sorting artifacts
    const geom = new THREE.PlaneGeometry(SPRITE_WORLD_SIZE, SPRITE_WORLD_SIZE);
    geom.translate(0, SPRITE_WORLD_SIZE / 2, 0);

    this.material = createUnlitPetMaterial(this.initialColorTex);
    this.uniforms = this.material.uniforms as UnlitPetUniforms;
    this.depthMaterial = createPetDepthMaterial(this.uniforms);

    this.hitMesh = new THREE.Mesh(geom, this.material);
    this.hitMesh.customDepthMaterial = this.depthMaterial;
    this.hitMesh.castShadow = true;
    this.hitMesh.receiveShadow = false;
    this.hitMesh.userData.petId = pet.id;
    this.group.add(this.hitMesh);

    const shadowGeom = new THREE.PlaneGeometry(0.9, 0.44);
    shadowGeom.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: getPixelShadowTexture(),
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    });
    this.shadowMesh = new THREE.Mesh(shadowGeom, shadowMat);
    this.shadowMesh.position.y = 0.016;
    this.group.add(this.shadowMesh);

    this.placeInitial(spawnIndex, totalCount, bounds);
    this.stateTimer = 1.2 + deterministicSeed(pet.id) * 2.5;
    this.topRatio = frame0.topRatio;
    this.widthRatio = frame0.widthRatio;
    this.bottomRatio = frame0.bottomRatio;
    this.lastUploadedKey = `idle:0:front:0:${this.visualSig}:init`;
    this.ensureAtlas();
  }

  private copyBottomUp(rgba: Uint8ClampedArray, dst: Uint8Array): void {
    const stride = GRID_SIZE * 4;
    for (let y = 0; y < GRID_SIZE; y++) {
      const srcOff = y * stride;
      const dstOff = (GRID_SIZE - 1 - y) * stride;
      dst.set(rgba.subarray(srcOff, srcOff + stride), dstOff);
    }
  }

  private bindAtlas(atlas: PetLitAtlas): void {
    if (this.disposed) return;
    this.atlas = atlas;
    this.uniforms.tAtlasColor.value = atlas.colorTexture;
    this.uniforms.tAtlasA.value = atlas.litATexture;
    this.uniforms.tAtlasB.value = atlas.litBTexture;
    this.uniforms.tRamp.value = atlas.rampTexture;
    this.uniforms.uRampRows.value = atlas.rampRows;
    this.uniforms.uAtlasSize.value.set(atlas.width, atlas.height);
    this.lastUploadedKey = "";
    this.uploadFrame(this.currentState, this.frameIndex, this.displayFacing, this.blinkLeft > 0);
  }

  private ensureAtlas(): void {
    const token = ++this.atlasRequestToken;
    const expectedLook = this.lookKey;
    const ready = requestPetLitAtlas(this.data.genome, this.data.wearables, (built) => {
      if (this.disposed || token !== this.atlasRequestToken || this.lookKey !== expectedLook) return;
      this.bindAtlas(built);
    });
    if (ready) {
      this.bindAtlas(ready);
    }
  }

  /** Synchronous atlas build helper for deterministic tests. */
  buildLitAtlasNow(): PetLitAtlas {
    const atlas = buildPetLitAtlasSync(this.data.genome, this.data.wearables);
    this.bindAtlas(atlas);
    return atlas;
  }

  private placeInitial(
    spawnIndex: number,
    totalCount: number,
    bounds: WanderBounds
  ): void {
    if (bounds.mode === "hub") {
      const count = Math.max(1, totalCount);
      const angle = (spawnIndex / count) * Math.PI * 2 + 0.45;
      const radius = 2.0 + (spawnIndex % 2) * 0.95;
      this.group.position.set(
        Math.cos(angle) * radius,
        0,
        Math.sin(angle) * radius
      );
    } else {
      const pt = pickInitialRoomPoint(bounds);
      this.group.position.set(pt.x, 0, pt.z);
    }
    this.targetPos.copy(this.group.position);
  }

  updateData(pet: ScenePetInput): void {
    this.data = pet;
    const nextSig = signatureForPet(pet);
    if (nextSig !== this.visualSig) {
      this.visualSig = nextSig;
      this.lookKey = JSON.stringify([pet.genome, pet.wearables]);
      this.frameCache.clear();
      this.atlas = null;
      this.uniforms.uLit.value = 0;
      const frame0 = this.getOrComposeFrame(this.currentState, this.frameIndex, this.displayFacing, false);
      this.copyBottomUp(frame0.rgba, this.initialColorData);
      this.initialColorTex.needsUpdate = true;
      this.uniforms.tAtlasColor.value = this.initialColorTex;
      this.uniforms.uAtlasSize.value.set(GRID_SIZE, GRID_SIZE);
      this.uniforms.uFrameRect.value.set(0, 0, 1, 1);
      this.uniforms.uMirror.value = 0;
      this.lastUploadedKey = "";
      this.ensureAtlas();
      this.uploadFrame(this.currentState, this.frameIndex, this.displayFacing, this.blinkLeft > 0);
    }
  }

  resetPosition(spawnIndex: number, totalCount: number, bounds: WanderBounds): void {
    this.hasTarget = false;
    this.facingYaw = 0;
    this.currentFacing = "front";
    this.placeInitial(spawnIndex, totalCount, bounds);
  }

  faceCamera(cameraYaw: number): void {
    this.facingYaw = cameraYaw;
    this.currentFacing = "front";
    this.displayFacing = "front";
    this.pendingFacing = null;
    this.uploadFrame(this.currentState, this.frameIndex, "front");
  }

  /**
   * 경로(타일 중심 웨이포인트)를 따라 걸어가서, 대상을 바라보고 actSec 동안 먹기/마시기 동작을 한다.
   * 진행 중인 자율 행동보다 우선하며, 새 스크립트가 오면 이전 것은 onDone 없이 취소된다.
   */
  runScript(script: Omit<PetScript, "phase" | "t" | "wp">): void {
    this.script = { ...script, phase: script.waypoints.length ? "walk" : "act", t: 0, wp: 0 };
    this.hasTarget = false;
    if (!script.waypoints.length) script.onArrive?.();
  }

  /** Stop any walk/eat/drink script without running its callbacks or the happy hop. */
  cancelScript(): void {
    this.script = null;
    this.hasTarget = false;
    if (this.currentState === "walk") this.currentState = "idle";
  }

  get isScripted(): boolean {
    return this.script !== null;
  }

  /** true면 이번 프레임은 스크립트가 상태·위치를 정했다. */
  private stepScript(dt: number): boolean {
    const sc = this.script;
    if (!sc) return false;
    if (sc.phase === "walk") {
      const target = sc.waypoints[sc.wp];
      const dx = target.x - this.group.position.x;
      const dz = target.z - this.group.position.z;
      const dist = Math.hypot(dx, dz);
      const step = (sc.speed ?? 1.35) * dt;
      this.currentState = "walk";
      if (dist > 0.001) this.facingYaw = Math.atan2(dx, dz);
      if (dist <= step) {
        this.group.position.x = target.x;
        this.group.position.z = target.z;
        sc.wp += 1;
        if (sc.wp >= sc.waypoints.length && sc.kind === "walk") {
          const done = sc.onDone;
          sc.onArrive?.();
          this.script = null;
          this.currentState = "idle";
          this.stateTimer = 1.2 + Math.random() * 1.5;
          done?.();
          return true;
        }
        if (sc.wp >= sc.waypoints.length) {
          sc.phase = "act";
          sc.t = 0;
          sc.onArrive?.();
        }
      } else {
        this.group.position.x += (dx / dist) * step;
        this.group.position.z += (dz / dist) * step;
      }
      return true;
    }
    // act: 대상을 보며 오물오물
    const fx = sc.faceTo.x - this.group.position.x;
    const fz = sc.faceTo.z - this.group.position.z;
    if (Math.hypot(fx, fz) > 0.001) this.facingYaw = Math.atan2(fx, fz);
    this.currentState = "talk";
    sc.t += dt;
    sc.onProgress?.(Math.min(1, sc.t / sc.actSec));
    if (sc.t >= sc.actSec) {
      const done = sc.onDone;
      this.script = null;
      this.currentState = "idle";
      this.stateTimer = 1.5;
      this.triggerHappy(1.3);
      done?.();
    }
    return true;
  }

  /** 먹기/마시기 중 살짝 숙였다 드는 동작 (0~1). */
  private scriptNod(): number {
    const sc = this.script;
    if (!sc || sc.phase !== "act") return 0;
    return Math.abs(Math.sin(sc.t * (sc.kind === "drink" ? 5 : 7)));
  }

  /**
   * Lit sprites (W6 height/normal maps + hue-shift ramps): per-pixel n·l in flat bands.
   * Off = the designer sprite as drawn (flat).
   */
  setLit(on: boolean): void {
    if (on === this.litOn) return;
    this.litOn = on;
    if (on && !this.atlas) {
      this.ensureAtlas();
    }
    if (!on) {
      this.uniforms.uLit.value = 0;
    } else if (this.atlas) {
      this.lastUploadedKey = "";
      this.uploadFrame(this.currentState, this.frameIndex, this.displayFacing, this.blinkLeft > 0);
    }
  }

  /** Activity pose override (ActivityActor). null = autonomous behaviour. */
  private poseOverride: AnimState | null = null;
  /** true while an activity holds the facing (talk/happy no longer snap to the camera) */
  private faceLocked = false;

  setPose(pose: AnimState | null): void {
    this.poseOverride = pose;
    if (pose === null) this.faceLocked = false;
  }

  faceToward(x: number, z: number): void {
    const dx = x - this.group.position.x;
    const dz = z - this.group.position.z;
    if (Math.hypot(dx, dz) > 1e-4) this.facingYaw = Math.atan2(dx, dz);
    this.faceLocked = true;
  }

  triggerHappy(durationSec = 1.8): void {
    this.vfxHappyTimer = Math.max(this.vfxHappyTimer, durationSec);
    this.bouncePhase = 0;
  }

  /** Curious whole-pixel head tilt when tapped; nudges facing toward camera unless faceLocked. */
  triggerTap(durationSec = 0.55): void {
    if (this.reducedMotion) {
      this.tapTiltTimer = 0;
      return;
    }
    this.tapTiltTimer = Math.max(this.tapTiltTimer, durationSec);
    this.tapTiltDir = this.tapTiltDir > 0 ? -1 : 1;
    if (!this.faceLocked) this.tapNudgePending = true;
  }

  /** Small pixel bounce upon landing from stairs or furniture. */
  triggerLandingBounce(): void {
    if (this.reducedMotion) return;
    this.landBounceActive = true;
    this.landBounceElapsed = 0;
  }

  /** Seat/perch pet on furniture (chair, bed, rug) at `seat.y`, or null to disembark. */
  setSeated(seat: { y: number; pose: AnimState; faceYaw?: number } | null): void {
    if (seat) {
      this.seatedSpec = { ...seat };
      this.group.position.y = seat.y;
      this.hasTarget = false;
      this.script = null;
      this.currentState = seat.pose;
      if (seat.faceYaw !== undefined) this.facingYaw = seat.faceYaw;
    } else if (this.seatedSpec) {
      this.seatedSpec = null;
      this.group.position.y = 0;
    }
  }

  get isSeated(): boolean {
    return this.seatedSpec !== null;
  }

  get isWalking(): boolean {
    return this.currentState === "walk" && !this.seatedSpec;
  }

  /** Live accessibility setter so callers can toggle prefers-reduced-motion without recreating actors. */
  setReducedMotion(on: boolean): void {
    this.reducedMotion = on;
    if (on) {
      this.pendingFacing = null;
      this.tapTiltTimer = 0;
      this.tapNudgePending = false;
      this.landBounceActive = false;
      this.blinkLeft = 0;
      this.bouncePhase = 0;
    }
  }

  getWorldPosition(target = new THREE.Vector3()): THREE.Vector3 {
    return target.copy(this.group.position);
  }

  /**
   * World-space top / centre / bottom of the visible (opaque) sprite body, including group
   * scale, vertical stretch and hop. Reuses internal vector container to avoid per-frame allocations.
   */
  getBodyWorld(): { top: THREE.Vector3; center: THREE.Vector3; bottom: THREE.Vector3 } {
    const g = this.group;
    const s = g.scale.y;
    const sy = this.hitMesh.scale.y;
    const base = g.position.y + this.hitMesh.position.y * s;
    const topY = base + SPRITE_WORLD_SIZE * this.topRatio * sy * s;
    const botY = base + SPRITE_WORLD_SIZE * this.bottomRatio * sy * s;
    const x = g.position.x;
    const z = g.position.z;
    this._bodyOut.top.set(x, topY, z);
    this._bodyOut.center.set(x, (topY + botY) * 0.5, z);
    this._bodyOut.bottom.set(x, botY, z);
    return this._bodyOut;
  }

  getTopWorldPosition(target = new THREE.Vector3()): THREE.Vector3 {
    return target.set(
      this.group.position.x,
      this.group.position.y +
        SPRITE_WORLD_SIZE * this.topRatio +
        this.hitMesh.position.y +
        0.1,
      this.group.position.z
    );
  }

  private getOrComposeFrame(
    state: AnimState,
    idx: number,
    facing: Facing8,
    blink = false
  ): CachedFrame {
    const key = `${state}:${idx}:${facing}:${blink ? 1 : 0}`;
    const existing = this.frameCache.get(key);
    if (existing) return existing;

    const rgba = composePetFrame(
      this.data.genome,
      this.data.wearables,
      state,
      idx,
      facing,
      { blink }
    );
    const frame: CachedFrame = {
      rgba,
      topRatio: computeTopRatio(rgba),
      widthRatio: computeWidthRatio(rgba),
      bottomRatio: computeBottomRatio(rgba),
    };
    this.frameCache.set(key, frame);
    return frame;
  }

  private ensureFallbackTexture(): THREE.DataTexture {
    if (this.fallbackTex) return this.fallbackTex;
    this.fallbackData = new Uint8Array(GRID_SIZE * GRID_SIZE * 4);
    const tex = new THREE.DataTexture(
      this.fallbackData,
      GRID_SIZE,
      GRID_SIZE,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    configurePixelTexture(tex);
    this.fallbackTex = tex;
    return tex;
  }

  private uploadFrame(
    state: AnimState,
    idx: number,
    facing: Facing8 = this.displayFacing,
    blink = false
  ): void {
    const effectiveBlink = blink && state === "idle";
    const key = `${state}:${idx}:${facing}:${effectiveBlink ? 1 : 0}:${this.atlas ? 1 : 0}:${this.litOn ? 1 : 0}:${this.visualSig}`;
    if (key === this.lastUploadedKey) return;
    this.lastUploadedKey = key;

    const mirror = facing === "left" || facing === "front_left" || facing === "back_left";
    const litFacing: Facing8 =
      facing === "left"
        ? "right"
        : facing === "front_left"
          ? "front_right"
          : facing === "back_left"
            ? "back_right"
            : facing;
    const isLitFacing =
      litFacing === "front" ||
      litFacing === "back" ||
      litFacing === "right" ||
      litFacing === "front_right" ||
      litFacing === "back_right";

    if (this.atlas && isLitFacing) {
      const cellIdx = atlasCellIndex(state, idx, litFacing as LitFacing, effectiveBlink);
      const rect = atlasCellRect(cellIdx);
      this.uniforms.tAtlasColor.value = this.atlas.colorTexture;
      this.uniforms.uAtlasSize.value.set(this.atlas.width, this.atlas.height);
      this.uniforms.uFrameRect.value.set(rect[0], rect[1], rect[2], rect[3]);
      this.uniforms.uMirror.value = mirror ? 1 : 0;
      this.uniforms.uLit.value = this.litOn ? 1 : 0;
      this.topRatio = this.atlas.topRatios[cellIdx];
      this.widthRatio = this.atlas.widthRatios[cellIdx];
      this.bottomRatio = this.atlas.bottomRatios[cellIdx];
      recordFrameSwitch(false);
      return;
    }

    const cached = this.getOrComposeFrame(state, idx, facing, effectiveBlink);
    this.topRatio = cached.topRatio;
    this.widthRatio = cached.widthRatio;
    this.bottomRatio = cached.bottomRatio;

    if (!this.atlas && state === "idle" && idx === 0 && facing === "front" && !effectiveBlink) {
      this.uniforms.tAtlasColor.value = this.initialColorTex;
      this.uniforms.uAtlasSize.value.set(GRID_SIZE, GRID_SIZE);
      this.uniforms.uFrameRect.value.set(0, 0, 1, 1);
      this.uniforms.uMirror.value = 0;
      this.uniforms.uLit.value = 0;
      recordFrameSwitch(false);
      return;
    }

    const fbTex = this.ensureFallbackTexture();
    if (this.fallbackData) {
      this.copyBottomUp(cached.rgba, this.fallbackData);
      fbTex.needsUpdate = true;
    }
    this.uniforms.tAtlasColor.value = fbTex;
    this.uniforms.uAtlasSize.value.set(GRID_SIZE, GRID_SIZE);
    this.uniforms.uFrameRect.value.set(0, 0, 1, 1);
    this.uniforms.uMirror.value = 0;
    this.uniforms.uLit.value = 0;
    recordFrameSwitch(true);
  }

  private setWalkableTarget(bounds: WanderBounds): void {
    if (bounds.mode === "hub") {
      for (let attempt = 0; attempt < 10; attempt++) {
        const angle = Math.random() * Math.PI * 2;
        const radius =
          HUB_SHRINE_AVOID_RADIUS +
          0.4 +
          Math.random() * (Math.min(bounds.maxX, bounds.maxZ) - HUB_SHRINE_AVOID_RADIUS - 0.5);
        const x = Math.max(bounds.minX, Math.min(bounds.maxX, Math.cos(angle) * radius));
        const z = Math.max(bounds.minZ, Math.min(bounds.maxZ, Math.sin(angle) * radius));
        if (Math.hypot(x, z) >= HUB_SHRINE_AVOID_RADIUS && (!bounds.canStand || bounds.canStand(x, z))) {
          this.targetPos.set(x, 0, z);
          return;
        }
      }
      this.targetPos.set(2.1, 0, 1.8);
      return;
    }

    const pt = pickWalkableRoomPoint(bounds);
    this.targetPos.set(pt.x, 0, pt.z);
  }

  private pickNextAutonomousBehavior(
    bounds: WanderBounds,
    period: TimePeriod
  ): void {
    const roll = Math.random();
    if (period === "night") {
      if (roll < 0.62) {
        this.currentState = "rest";
        this.stateTimer = 3.2 + Math.random() * 3.0;
        this.hasTarget = false;
      } else if (roll < 0.85) {
        this.currentState = "idle";
        this.stateTimer = 2.0 + Math.random() * 2.0;
        this.hasTarget = false;
      } else if (this.wander) {
        this.currentState = "walk";
        this.stateTimer = 2.5 + Math.random() * 1.8;
        this.setWalkableTarget(bounds);
        this.hasTarget = true;
      } else {
        this.currentState = "rest";
        this.stateTimer = 3;
        this.hasTarget = false;
      }
      return;
    }

    if (!this.wander) {
      this.currentState = roll < 0.85 ? "idle" : "happy";
      this.stateTimer = this.currentState === "idle" ? 2.5 + Math.random() * 3 : 1.2;
      this.hasTarget = false;
      return;
    }

    if (roll < 0.48) {
      this.currentState = "walk";
      this.stateTimer = 2.2 + Math.random() * 2.4;
      this.setWalkableTarget(bounds);
      this.hasTarget = true;
    } else if (roll < 0.88) {
      this.currentState = "idle";
      this.stateTimer = 1.8 + Math.random() * 2.2;
      this.hasTarget = false;
    } else {
      this.currentState = "happy";
      this.stateTimer = 1.4 + Math.random() * 0.8;
      this.hasTarget = false;
    }
  }

  update(
    dt: number,
    cameraYaw: number,
    bounds: WanderBounds,
    period: TimePeriod,
    peers: readonly PetActor[]
  ): void {
    const clampedDt = Math.min(dt, 0.1);
    const scripted = this.stepScript(clampedDt);

    if (scripted) {
      // 스크립트가 상태를 정함
    } else if (this.vfxHappyTimer > 0) {
      this.vfxHappyTimer = Math.max(0, this.vfxHappyTimer - clampedDt);
      this.currentState = "happy";
      this.hasTarget = false;
    } else if (this.poseOverride) {
      this.currentState = this.poseOverride;
      this.hasTarget = false;
    } else if (this.seatedSpec) {
      this.currentState = this.seatedSpec.pose;
      this.group.position.y = this.seatedSpec.y;
      this.hasTarget = false;
      if (this.seatedSpec.faceYaw !== undefined) this.facingYaw = this.seatedSpec.faceYaw;
    } else if (this.data.animState) {
      this.currentState = this.data.animState;
      this.hasTarget = false;
    } else if (
      bounds.mode === "room" &&
      isRoomTileBlocked(this.group.position.x, this.group.position.z, bounds) &&
      (!this.hasTarget ||
        this.currentState !== "walk" ||
        isRoomTileBlocked(this.targetPos.x, this.targetPos.z, bounds))
    ) {
      const escape = findNearestUnblockedPoint(this.group.position, bounds);
      this.targetPos.set(escape.x, 0, escape.z);
      this.currentState = "walk";
      this.hasTarget = true;
      this.stateTimer = 2.5;
    } else {
      this.stateTimer -= clampedDt;
      if (this.stateTimer <= 0) {
        this.pickNextAutonomousBehavior(bounds, period);
      }
    }

    // Move gently when walking
    if (!scripted && this.currentState === "walk" && this.hasTarget) {
      const dx = this.targetPos.x - this.group.position.x;
      const dz = this.targetPos.z - this.group.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 0.12) {
        this.hasTarget = false;
        this.currentState = period === "night" ? "rest" : "idle";
        this.stateTimer = 1.8 + Math.random() * 2.2;
      } else {
        const speed = period === "night" ? 0.72 : 1.05;
        this.facingYaw = Math.atan2(dx, dz);

        const moved = computeRoomMoveStep(
          this.group.position,
          this.targetPos,
          speed * clampedDt,
          bounds
        );

        if (!moved.blocked) {
          this.group.position.x = moved.x;
          this.group.position.z = moved.z;
        } else if (
          isRoomTileBlocked(this.group.position.x, this.group.position.z, bounds)
        ) {
          const escape = findNearestUnblockedPoint(this.group.position, bounds);
          this.targetPos.set(escape.x, 0, escape.z);
          this.stateTimer = 2.0;
        } else {
          this.hasTarget = false;
          this.currentState = "idle";
          this.stateTimer = 1.0;
        }
      }
    }

    // Soft separation between pets in Hub / multi-pet spaces, respecting blocked tiles & furniture
    if (peers.length > 1) {
      const canStand = (wx: number, wz: number): boolean => {
        if (bounds.mode === "room" && isRoomTileBlocked(wx, wz, bounds)) return false;
        return !bounds.canStand || bounds.canStand(wx, wz);
      };
      for (let i = 0; i < peers.length; i++) {
        const peer = peers[i];
        if (peer.id === this.id) continue;
        const dx = this.group.position.x - peer.group.position.x;
        const dz = this.group.position.z - peer.group.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.001 && dist < 1.05) {
          const push = (1.05 - dist) * 0.7 * clampedDt;
          const cx = this.group.position.x;
          const cz = this.group.position.z;
          const nx = Math.max(bounds.minX, Math.min(bounds.maxX, cx + (dx / dist) * push));
          const nz = Math.max(bounds.minZ, Math.min(bounds.maxZ, cz + (dz / dist) * push));
          if (canStand(nx, nz)) {
            this.group.position.x = nx;
            this.group.position.z = nz;
          } else if (canStand(nx, cz)) {
            this.group.position.x = nx;
          } else if (canStand(cx, nz)) {
            this.group.position.z = nz;
          }
        }
      }
    }

    // Keep clear of central Hub shrine pedestal
    if (bounds.mode === "hub") {
      const distCenter = Math.hypot(this.group.position.x, this.group.position.z);
      if (distCenter > 0.001 && distCenter < HUB_SHRINE_AVOID_RADIUS) {
        const scale = HUB_SHRINE_AVOID_RADIUS / distCenter;
        this.group.position.x *= scale;
        this.group.position.z *= scale;
      }
    }

    // Sprite frame stepping
    const frameInterval =
      this.currentState === "walk"
        ? 0.16
        : this.currentState === "happy"
          ? 0.14
          : this.currentState === "talk"
            ? 0.2
            : this.currentState === "rest"
              ? 0.65
              : 0.42;

    this.frameTimer += clampedDt;
    const totalFrames = getAnimationFrameCount(this.currentState);
    if (this.frameTimer >= frameInterval) {
      this.frameTimer %= frameInterval;
      this.frameIndex = (this.frameIndex + 1) % totalFrames;
    } else {
      this.frameIndex = this.frameIndex % totalFrames;
    }

    if (
      !scripted &&
      (this.tapNudgePending ||
        this.currentState === "talk" ||
        this.currentState === "happy" ||
        this.vfxHappyTimer > 0) &&
      !this.faceLocked
    ) {
      this.facingYaw = cameraYaw;
      this.tapNudgePending = false;
    }

    // Facing: 8-way (prototype species) or classic 4-way, then a squash "turn" transition.
    const use8 = this.facings8 && supportsDiagonalFacings(this.data.genome.species);
    const want: Facing8 = use8
      ? resolveFacing8(relativeYaw(this.facingYaw, cameraYaw), this.currentFacing)
      : resolveRelativeFacing(this.facingYaw, cameraYaw, toFacing4(this.currentFacing));
    this.currentFacing = want;
    if (want !== this.displayFacing && want !== this.pendingFacing) {
      if (this.reducedMotion) this.displayFacing = want;
      else {
        this.pendingFacing = want;
        this.turnT = 0;
      }
    }
    let turnSX = 1;
    if (this.pendingFacing) {
      this.turnT += clampedDt;
      const ts = turnScaleAt(this.turnT);
      turnSX = ts.scaleX;
      if (ts.swapped) this.displayFacing = this.pendingFacing;
      if (ts.done) this.pendingFacing = null;
    }
    // Blink: a 120 ms eye close every few seconds while idle.
    if (this.currentState === "idle" && !this.reducedMotion) {
      this.blinkTimer -= clampedDt;
      if (this.blinkTimer <= 0) {
        this.blinkLeft = 0.12;
        this.blinkTimer = 2.6 + Math.random() * 3;
      }
    }
    this.blinkLeft = Math.max(0, this.blinkLeft - clampedDt);
    this.uploadFrame(this.currentState, this.frameIndex, this.displayFacing, this.blinkLeft > 0);

    // Subtle vertical hop during happy / celebration + whole-pixel nod/tilt/landing bounce
    let hop = 0;
    if (this.currentState === "happy" && !this.reducedMotion) {
      this.bouncePhase += clampedDt * ((this.data.bondLevel ?? 1) >= 5 ? 9.2 : 8.5);
      hop = Math.abs(Math.sin(this.bouncePhase)) * ((this.data.bondLevel ?? 1) >= 5 ? 0.26 : 0.23);
    } else {
      this.bouncePhase = 0;
    }
    const nod = scripted ? this.scriptNod() : 0;
    if (scripted) hop = 0;

    let tilt: -1 | 0 | 1 = 0;
    if (this.tapTiltTimer > 0 && !this.reducedMotion) {
      this.tapTiltTimer = Math.max(0, this.tapTiltTimer - clampedDt);
      tilt = this.tapTiltDir;
    } else {
      this.tapTiltTimer = 0;
    }

    let landLiftPx = 0;
    let landSquash: -1 | 0 | 1 = 0;
    let landWobY: -1 | 0 | 1 = 0;
    if (this.landBounceActive && !this.reducedMotion) {
      const lb = landingBounceAt(this.landBounceElapsed);
      landLiftPx = lb.liftPx;
      landSquash = lb.squash;
      landWobY = lb.wobY;
      this.landBounceElapsed += clampedDt;
      if (lb.done) this.landBounceActive = false;
    } else {
      this.landBounceActive = false;
    }

    // Pixel-quantised motion: hop, 1-px walk bob, 1-px idle breathing. Vertical world offsets
    // are scaled by 1/cos(pitch) so they project to whole screen pixels.
    const px = SPRITE_WORLD_SIZE / GRID_SIZE;
    this.breathT += clampedDt;
    let bob = 0;
    if (!this.reducedMotion) {
      if (this.currentState === "walk") bob = this.frameIndex % 2 === 1 ? 1 : 0;
      else if (this.currentState === "idle" && !this.seatedSpec) bob = breathOffset(this.breathT);
    }
    const s = this.group.scale.x || 1;
    this.hitMesh.position.set(
      this.renderOffset.x / s,
      (Math.round(hop / px) + bob + landLiftPx) * px * this.liftStretch + this.renderOffset.y / s,
      this.renderOffset.z / s
    );
    // Motion volume: lean, step/hop/nod/tilt/breath/sleep squash, lagging ears — whole-pixel remaps in the shader
    const d = writeMotionDeform(
      {
        state: this.currentState,
        frameIndex: this.frameIndex,
        hopPhase: this.bouncePhase,
        rel: relativeYaw(this.facingYaw, cameraYaw),
        t: this.breathT,
        reducedMotion: this.reducedMotion || !this.motionVolume,
        nod,
        tilt,
        landSquash,
        landWobY,
        seated: this.seatedSpec !== null,
      },
      this._deformOut
    );
    this.uniforms.uDeform.value.set(d.shear, d.squash, d.wobX, d.wobY);
    const bodyH = Math.max(8, Math.round((this.topRatio - this.bottomRatio) * GRID_SIZE));
    this.uniforms.uBody.value.set(Math.round(this.bottomRatio * GRID_SIZE), bodyH);

    // Ground shadow: sized to the sprite's opaque width, shrinks while hopping or perched
    const shadowScale = this.seatedSpec ? 0.78 : Math.max(0.68, 1 - hop * 1.1);
    const sw = (this.widthRatio * SPRITE_WORLD_SIZE * 1.05) / 0.9;
    this.shadowMesh.position.y = this.seatedSpec ? 0.012 : 0.016;
    this.shadowMesh.scale.set(shadowScale * sw, 1, shadowScale * Math.max(0.7, sw * 0.8));

    // Y-cylindrical billboard facing camera yaw, leaned back a little toward the camera pitch
    this.hitMesh.rotation.set(-this.lean, cameraYaw, 0, "YXZ");
    this.hitMesh.scale.set(turnSX, this.stretchY, 1);
    this.updateLighting(cameraYaw, period);
  }

  /**
   * Projects key light + up to 4 lamps analytically into sprite space (R, U, N) without
   * matrixWorld updates or allocations, and configures single-pass unlit shading uniforms.
   */
  private updateLighting(cameraYaw: number, period: TimePeriod): void {
    const cy = Math.cos(cameraYaw);
    const sy = Math.sin(cameraYaw);
    const cl = Math.cos(this.lean);
    const sl = Math.sin(this.lean);
    // Orthonormal columns of R_y(cameraYaw) * R_x(-lean)
    const rx = cy;
    const ry = 0;
    const rz = -sy;
    const ux = -sy * sl;
    const uy = cl;
    const uz = -cy * sl;
    const nx = sy * cl;
    const ny = sl;
    const nz = cy * cl;

    const u = this.uniforms;
    const l = this.lightWorld;
    let lx = l.x * rx + l.y * ry + l.z * rz;
    let ly = l.x * ux + l.y * uy + l.z * uz;
    let lz = l.x * nx + l.y * ny + l.z * nz;
    const lLen = Math.hypot(lx, ly, lz) || 1;
    lx /= lLen;
    ly /= lLen;
    lz = lz / lLen + (period === "night" ? LIT_FILL : LIT_FILL * 0.45);
    const filledLen = Math.hypot(lx, ly, lz) || 1;
    u.uSunDir.value.set(lx / filledLen, ly / filledLen, lz / filledLen);

    u.uMinStep.value = period === "night" ? 1 : 0;
    u.uSunWeight.value =
      (period === "night" ? 0.5 : period === "sunset" ? 0.9 : 1.0) * (1 - Math.min(0.45, this.rain * 0.35));
    u.uAmbientLift.value = period === "night" ? -0.1 : period === "sunset" ? -0.04 : 0;
    u.uSceneTint.value.set(SCENE_TINT[period]);
    if (this.rain > 0.05) {
      const rMix = Math.min(0.45, this.rain * 0.35);
      u.uSceneTint.value.lerp(this.tmpColorRain, rMix);
    }

    const p = this.group.position;
    const count = this.lampCount > 0 ? Math.min(MAX_PET_LAMPS, this.lampCount) : 0;
    if (count > 0) {
      for (let i = 0; i < MAX_PET_LAMPS; i++) {
        const outDir = u.uLampDir.value[i];
        if (i < count && this.lampInputs[i].strength > 0.01) {
          const inp = this.lampInputs[i];
          const dx = inp.pos.x - p.x;
          const dy = inp.pos.y - (p.y + 0.6);
          const dz = inp.pos.z - p.z;
          const dl = Math.hypot(dx, dy, dz) || 1;
          const vx = dx / dl;
          const vy = dy / dl;
          const vz = dz / dl;
          outDir.set(
            vx * rx + vy * ry + vz * rz,
            vx * ux + vy * uy + vz * uz,
            vx * nx + vy * ny + vz * nz,
            inp.strength
          );
          u.uLampCol.value[i].copy(inp.color);
        } else {
          outDir.set(0, 0, 1, 0);
        }
      }
    } else if (this.lampWorld && this.lampStrength > 0.01) {
      const dx = this.lampWorld.x - p.x;
      const dy = this.lampWorld.y - (p.y + 0.6);
      const dz = this.lampWorld.z - p.z;
      const dl = Math.hypot(dx, dy, dz) || 1;
      const vx = dx / dl;
      const vy = dy / dl;
      const vz = dz / dl;
      u.uLampDir.value[0].set(
        vx * rx + vy * ry + vz * rz,
        vx * ux + vy * uy + vz * uz,
        vx * nx + vy * ny + vz * nz,
        this.lampStrength
      );
      u.uLampCol.value[0].set("#ffd29a");
      for (let i = 1; i < MAX_PET_LAMPS; i++) u.uLampDir.value[i].set(0, 0, 1, 0);
    } else {
      for (let i = 0; i < MAX_PET_LAMPS; i++) u.uLampDir.value[i].set(0, 0, 1, 0);
    }

    u.uRim.value = this.rim;
    u.uRimColor.value.set(RIM_COLOR[period]);

    u.uBondGlow.value = computeBondGlow(
      this.data.bondLevel ?? 1,
      this.breathT,
      this.currentState === "happy",
      this.reducedMotion
    );
  }

  dispose(): void {
    this.disposed = true;
    this.atlasRequestToken++;
    this.hitMesh.geometry.dispose();
    this.material.dispose();
    this.depthMaterial.dispose();
    this.initialColorTex.dispose();
    this.fallbackTex?.dispose();
    this.shadowMesh.geometry.dispose();
    (this.shadowMesh.material as THREE.Material).dispose();
  }
}

interface ActiveBurst {
  group: THREE.Group;
  particles: {
    mesh: THREE.Mesh;
    vel: THREE.Vector3;
    spin: number;
  }[];
  pillar: THREE.Mesh | null;
  age: number;
  duration: number;
  kind: VfxKind;
}

/**
 * Pooled 3D pixel-cube particle & light-pillar VFX manager for evolve/celebrate/levelup bursts.
 */
export class VfxPool {
  readonly root = new THREE.Group();
  private active: ActiveBurst[] = [];
  private sharedBoxGeom = new THREE.BoxGeometry(0.09, 0.09, 0.09);
  private sharedPillarGeom = new THREE.CylinderGeometry(0.55, 0.65, 3.2, 12, 1, true);

  spawn(origin: THREE.Vector3, kind: VfxKind): void {
    if (this.active.length >= 6) {
      const oldest = this.active.shift();
      if (oldest) this.cleanupBurst(oldest);
    }

    const burstGroup = new THREE.Group();
    burstGroup.position.copy(origin);

    const palette =
      kind === "evolve"
        ? ["#ffe678", "#62d2c8", "#ffffff", "#7b9be6"]
        : kind === "levelup"
          ? ["#62d2c8", "#ffe066", "#a8e6ff"]
          : ["#ff8c70", "#ffe066", "#62d2c8", "#f7f1e1"];

    const count = kind === "evolve" ? 30 : 20;
    const particles: ActiveBurst["particles"] = [];

    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: palette[i % palette.length],
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.sharedBoxGeom, mat);
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const radialSpeed = kind === "evolve" ? 1.1 + Math.random() * 1.1 : 1.4 + Math.random() * 1.4;
      const upSpeed = kind === "evolve" ? 2.2 + Math.random() * 1.6 : 2.6 + Math.random() * 1.6;
      mesh.position.set(Math.cos(ang) * 0.25, 0.35 + Math.random() * 0.4, Math.sin(ang) * 0.25);
      burstGroup.add(mesh);
      particles.push({
        mesh,
        vel: new THREE.Vector3(
          Math.cos(ang) * radialSpeed,
          upSpeed,
          Math.sin(ang) * radialSpeed
        ),
        spin: kind === "evolve" ? 2.8 : 0,
      });
    }

    let pillar: THREE.Mesh | null = null;
    if (kind === "evolve" || kind === "levelup") {
      const pillarMat = new THREE.MeshBasicMaterial({
        color: kind === "evolve" ? "#ffe680" : "#62d2c8",
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      pillar = new THREE.Mesh(this.sharedPillarGeom, pillarMat);
      pillar.position.y = 1.6;
      burstGroup.add(pillar);
    }

    this.root.add(burstGroup);
    this.active.push({
      group: burstGroup,
      particles,
      pillar,
      age: 0,
      duration: kind === "evolve" ? 1.9 : 1.35,
      kind,
    });
  }

  update(dt: number): void {
    const clampedDt = Math.min(dt, 0.1);
    for (let i = this.active.length - 1; i >= 0; i--) {
      const burst = this.active[i];
      burst.age += clampedDt;
      const t = burst.age / burst.duration;

      if (t >= 1) {
        this.cleanupBurst(burst);
        this.active.splice(i, 1);
        continue;
      }

      for (const p of burst.particles) {
        if (burst.kind === "evolve") {
          const cos = Math.cos(p.spin * clampedDt);
          const sin = Math.sin(p.spin * clampedDt);
          const rx = p.mesh.position.x * cos - p.mesh.position.z * sin;
          const rz = p.mesh.position.x * sin + p.mesh.position.z * cos;
          p.mesh.position.x = rx + p.vel.x * clampedDt * 0.45;
          p.mesh.position.z = rz + p.vel.z * clampedDt * 0.45;
          p.mesh.position.y += p.vel.y * clampedDt;
        } else {
          p.vel.y -= 5.8 * clampedDt;
          p.mesh.position.addScaledVector(p.vel, clampedDt);
          if (p.mesh.position.y < 0.05) {
            p.mesh.position.y = 0.05;
            p.vel.y *= -0.35;
          }
        }
        p.mesh.rotation.x += 4 * clampedDt;
        p.mesh.rotation.y += 5 * clampedDt;
        const mat = p.mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.max(0, 1 - Math.pow(t, 1.5));
      }

      if (burst.pillar) {
        const s = 1 + Math.sin(t * Math.PI) * 0.35;
        burst.pillar.scale.set(s, 1, s);
        const mat = burst.pillar.material as THREE.MeshBasicMaterial;
        mat.opacity = 0.45 * (1 - t);
      }
    }
  }

  private cleanupBurst(burst: ActiveBurst): void {
    for (const p of burst.particles) {
      (p.mesh.material as THREE.Material).dispose();
    }
    if (burst.pillar) {
      (burst.pillar.material as THREE.Material).dispose();
    }
    this.root.remove(burst.group);
  }

  dispose(): void {
    for (const burst of this.active) {
      this.cleanupBurst(burst);
    }
    this.active = [];
    this.sharedBoxGeom.dispose();
    this.sharedPillarGeom.dispose();
  }
}
