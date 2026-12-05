import * as THREE from "three";
import {
  composePetFrame,
  getAnimationFrameCount,
  supportsDiagonalFacings,
  type Facing8,
  GRID_SIZE,
  type AnimState,
  type FacingDirection,
  type PetGenome,
  type PetWearables,
} from "@respec/pixel-engine";
import type { TimePeriod } from "../lib/types";
import { configurePixelTexture, type TextureRegistry } from "./textures";
import { breathOffset, motionDeform, relativeYaw, resolveFacing8, toFacing4, turnScaleAt } from "./petMotion";
import { getPetLitProvider, type PetLitProvider } from "./petLit";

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

/** Fill: the key light is nudged toward the viewer so the pet's front never sinks into deep shadow. */
export const LIT_FILL = 0.45;

/** Rim colour per period: soft sky by day, warm at sunset, cool moonlight at night. */
const RIM_COLOR: Record<TimePeriod, string> = { morning: "#d8ecff", day: "#d8ecff", sunset: "#ffd2b0", night: "#b9cdf5" };

/** Hard-edged pixel ground shadow (dithered rim) shared by every pet. */
let pixelShadowTex: THREE.CanvasTexture | null = null;
function getPixelShadowTexture(): THREE.CanvasTexture {
  if (pixelShadowTex) return pixelShadowTex;
  const w = 32;
  const h = 12;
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
}

export interface WanderBounds {
  mode: "hub" | "room";
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  blockedTiles: Set<string>;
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

  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private texture: THREE.CanvasTexture;
  private material: THREE.MeshStandardMaterial;
  private frameCache = new Map<string, CachedFrame>();

  private data: ScenePetInput;
  private visualSig: string;
  private frameImageData: ImageData | null = null;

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
  /** 8-way facing prototype (only for species with 3/4 art) */
  facings8 = false;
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
  /** world direction toward the key light (sun or moon); set by the engine */
  lightWorld = new THREE.Vector3(-0.35, 0.8, 0.5).normalize();
  /** nearest lantern (world position) and its strength 0..1; null = none */
  lampWorld: THREE.Vector3 | null = null;
  lampStrength = 0;
  private litOn = false;
  private litProvider: PetLitProvider | null = null;
  private litTex: { a: THREE.DataTexture; b: THREE.DataTexture } | null = null;
  private tmpV = new THREE.Vector3();
  /** world offset that aligns the sprite edges to RT pixel boundaries (set by the engine) */
  renderOffset = new THREE.Vector3();
  reducedMotion = false;
  private targetPos = new THREE.Vector3();
  private hasTarget = false;
  private lastUploadedKey = "";
  /** 스크립트 동작 (식단 펫: 디스펜서/밥상으로 걸어가 마시기·먹기) */
  private script: PetScript | null = null;
  /** false: never pick random wander targets (village pets move only by scripts). */
  wander = true;

  constructor(
    pet: ScenePetInput,
    textures: TextureRegistry,
    spawnIndex: number,
    totalCount: number,
    bounds: WanderBounds
  ) {
    this.id = pet.id;
    this.data = pet;
    this.visualSig = signatureForPet(pet);

    this.group = new THREE.Group();
    this.canvas = document.createElement("canvas");
    this.canvas.width = GRID_SIZE;
    this.canvas.height = GRID_SIZE;
    this.ctx = this.canvas.getContext("2d");
    if (this.ctx) {
      this.ctx.imageSmoothingEnabled = false;
      this.frameImageData = this.ctx.createImageData(GRID_SIZE, GRID_SIZE);
    }

    this.texture = configurePixelTexture(new THREE.CanvasTexture(this.canvas));

    // Binary alpha from @respec/pixel-engine allows alphaTest without depth sorting artifacts
    const geom = new THREE.PlaneGeometry(SPRITE_WORLD_SIZE, SPRITE_WORLD_SIZE);
    geom.translate(0, SPRITE_WORLD_SIZE / 2, 0);

    this.material = createPetBillboardMaterial(this.texture, "day", bounds.mode);

    this.hitMesh = new THREE.Mesh(geom, this.material);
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
    this.uploadFrame("idle", 0, "front");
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
      this.frameCache.clear();
      if (this.litOn) {
        this.litOn = false;
        this.setLit(true);
      }
      this.lastUploadedKey = "";
      this.uploadFrame(this.currentState, this.frameIndex, this.displayFacing);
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
    return Math.abs(Math.sin(sc.t * (sc.kind === "drink" ? 5 : 7))) * 0.06;
  }

  /**
   * Lit sprites (W6 height/normal maps + hue-shift ramps): per-pixel n·l in flat bands.
   * Off = the designer sprite as drawn (flat).
   */
  setLit(on: boolean): void {
    if (on === this.litOn) return;
    this.litOn = on;
    const u = this.material.userData.lit as LitUniforms;
    if (on) {
      this.litProvider = getPetLitProvider(this.data.genome, this.data.wearables);
      this.litTex ??= this.litProvider.makeFrameTextures();
      u.tLitA.value = this.litTex.a;
      u.tLitB.value = this.litTex.b;
      u.tRamp.value = this.litProvider.rampTexture;
      u.uRampRows.value = this.litProvider.rampRows;
    } else {
      u.uLit.value = 0;
    }
    this.lastUploadedKey = "";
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

  getWorldPosition(target = new THREE.Vector3()): THREE.Vector3 {
    return target.copy(this.group.position);
  }

  /**
   * World-space top / centre / bottom of the visible (opaque) sprite body, including group
   * scale, vertical stretch and hop. Used for UI anchors (action ring) and camera framing.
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
    return {
      top: new THREE.Vector3(x, topY, z),
      center: new THREE.Vector3(x, (topY + botY) / 2, z),
      bottom: new THREE.Vector3(x, botY, z),
    };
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

  private uploadFrame(
    state: AnimState,
    idx: number,
    facing: Facing8 = this.displayFacing,
    blink = false
  ): void {
    const key = `${state}:${idx}:${facing}:${blink ? 1 : 0}:${this.visualSig}`;
    if (key === this.lastUploadedKey) return;
    this.lastUploadedKey = key;

    const cached = this.getOrComposeFrame(state, idx, facing, blink);
    this.topRatio = cached.topRatio;
    if (this.litOn && this.litProvider && this.litTex) {
      const f = this.litProvider.frame(state, idx, facing, blink);
      const u = this.material.userData.lit as LitUniforms;
      if (f) {
        (this.litTex.a.image.data as Uint8Array).set(f.a);
        (this.litTex.b.image.data as Uint8Array).set(f.b);
        this.litTex.a.needsUpdate = true;
        this.litTex.b.needsUpdate = true;
        u.uLit.value = 1;
      } else u.uLit.value = 0; // 3/4 diagonals have no maps yet → flat
    }
    this.widthRatio = cached.widthRatio;
    this.bottomRatio = cached.bottomRatio;
    if (this.ctx && this.frameImageData) {
      this.frameImageData.data.set(cached.rgba);
      this.ctx.putImageData(this.frameImageData, 0, 0);
      this.texture.needsUpdate = true;
    }
  }

  private findWalkablePoint(bounds: WanderBounds): THREE.Vector3 {
    if (bounds.mode === "hub") {
      for (let attempt = 0; attempt < 10; attempt++) {
        const angle = Math.random() * Math.PI * 2;
        const radius =
          HUB_SHRINE_AVOID_RADIUS +
          0.4 +
          Math.random() * (Math.min(bounds.maxX, bounds.maxZ) - HUB_SHRINE_AVOID_RADIUS - 0.5);
        const x = Math.max(bounds.minX, Math.min(bounds.maxX, Math.cos(angle) * radius));
        const z = Math.max(bounds.minZ, Math.min(bounds.maxZ, Math.sin(angle) * radius));
        if (Math.hypot(x, z) >= HUB_SHRINE_AVOID_RADIUS) {
          return new THREE.Vector3(x, 0, z);
        }
      }
      return new THREE.Vector3(2.1, 0, 1.8);
    }

    const pt = pickWalkableRoomPoint(bounds);
    return new THREE.Vector3(pt.x, 0, pt.z);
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
        this.targetPos.copy(this.findWalkablePoint(bounds));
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
      this.targetPos.copy(this.findWalkablePoint(bounds));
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

    // Soft separation between pets in Hub / multi-pet spaces
    if (peers.length > 1) {
      for (const peer of peers) {
        if (peer.id === this.id) continue;
        const dx = this.group.position.x - peer.group.position.x;
        const dz = this.group.position.z - peer.group.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.001 && dist < 1.05) {
          const push = ((1.05 - dist) * 0.7) * clampedDt;
          this.group.position.x = Math.max(
            bounds.minX,
            Math.min(bounds.maxX, this.group.position.x + (dx / dist) * push)
          );
          this.group.position.z = Math.max(
            bounds.minZ,
            Math.min(bounds.maxZ, this.group.position.z + (dz / dist) * push)
          );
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
      (this.currentState === "talk" ||
        this.currentState === "happy" ||
        this.vfxHappyTimer > 0) &&
      !this.faceLocked
    ) {
      this.facingYaw = cameraYaw;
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

    // Subtle vertical hop during happy / celebration + gentle elastic squash-stretch
    let hop = 0;
    let sx = 1;
    let sy = 1;
    if (this.currentState === "happy") {
      this.bouncePhase += clampedDt * 8.5;
      hop = Math.abs(Math.sin(this.bouncePhase)) * 0.22;
      sx = 1 - hop * 0.22;
      sy = 1 + hop * 0.34;
    } else {
      this.bouncePhase = 0;
    }
    if (scripted) {
      const nod = this.scriptNod();
      hop = 0;
      sy = 1 - nod * 0.8;
      sx = 1 + nod * 0.4;
    }
    // Pixel-quantised motion: hop, 1-px walk bob, 1-px idle breathing. Vertical world offsets
    // are scaled by 1/cos(pitch) so they project to whole screen pixels.
    const px = SPRITE_WORLD_SIZE / GRID_SIZE;
    this.breathT += clampedDt;
    let bob = 0;
    if (!this.reducedMotion) {
      if (this.currentState === "walk") bob = this.frameIndex % 2 === 1 ? 1 : 0;
      else if (this.currentState === "idle") bob = breathOffset(this.breathT);
    }
    const s = this.group.scale.x || 1;
    this.hitMesh.position.set(
      this.renderOffset.x / s,
      (Math.round(hop / px) + bob) * px * this.liftStretch + this.renderOffset.y / s,
      this.renderOffset.z / s
    );
    // Motion volume: lean, step/hop squash, lagging ears — whole-pixel remaps in the shader
    const d = motionDeform({
      state: this.currentState,
      frameIndex: this.frameIndex,
      hopPhase: this.bouncePhase,
      rel: relativeYaw(this.facingYaw, cameraYaw),
      t: this.breathT,
      reducedMotion: this.reducedMotion || !this.motionVolume,
    });
    (this.material.userData.deform as { value: THREE.Vector4 }).value.set(d.shear, d.squash, d.wobX, d.wobY);
    const bodyH = Math.max(8, Math.round((this.topRatio - this.bottomRatio) * GRID_SIZE));
    (this.material.userData.body as { value: THREE.Vector2 }).value.set(Math.round(this.bottomRatio * GRID_SIZE), bodyH);

    // Ground shadow: sized to the sprite's opaque width, shrinks while hopping
    const shadowScale = Math.max(0.68, 1 - hop * 1.1);
    const sw = (this.widthRatio * SPRITE_WORLD_SIZE * 1.05) / 0.9;
    this.shadowMesh.scale.set(shadowScale * sw, 1, shadowScale * Math.max(0.7, sw * 0.8));

    // Y-cylindrical billboard facing camera yaw, leaned back a little toward the camera pitch
    // (presence + less clipping into what stands behind). Happy/script squash now lives in the
    // shader as whole pixels, so the mesh keeps an exact 1 sprite px = 1 RT px scale.
    this.hitMesh.rotation.set(-this.lean, cameraYaw, 0, "YXZ");
    if (this.litOn) this.updateLitUniforms(period);
    this.hitMesh.scale.set(turnSX, this.stretchY, 1);
    void sx;
    void sy;
    (this.material.userData.rim as { value: number }).value = this.rim;

    // Preserve sprite colors in night mode & hub while catching warm lamp light
    this.material.emissiveIntensity = computePetEmissiveIntensity(
      period,
      bounds.mode
    );
  }

  /** Key light + nearest lantern into sprite space (x right, y up along the leaned plane, z to viewer). */
  private updateLitUniforms(period: TimePeriod): void {
    const u = this.material.userData.lit as LitUniforms;
    this.hitMesh.updateMatrixWorld(true);
    const e = this.hitMesh.matrixWorld.elements;
    const R = this.tmpV.set(e[0], e[1], e[2]).normalize();
    const rx = R.x, ry = R.y, rz = R.z;
    const U = this.tmpV.set(e[4], e[5], e[6]).normalize();
    const ux = U.x, uy = U.y, uz = U.z;
    const N = this.tmpV.set(e[8], e[9], e[10]).normalize();
    const nx = N.x, ny = N.y, nz = N.z;
    const toSprite = (v: THREE.Vector3, out: { set(x: number, y: number, z: number): unknown }) =>
      out.set(v.x * rx + v.y * ry + v.z * rz, v.x * ux + v.y * uy + v.z * uz, v.x * nx + v.y * ny + v.z * nz);
    toSprite(this.lightWorld, u.uLight.value);
    u.uLight.value.normalize();
    // full fill at night (hero stays readable); a lighter one by day keeps the shading contrast
    u.uLight.value.z += period === "night" ? LIT_FILL : LIT_FILL * 0.45;
    u.uLight.value.normalize();
    u.uMinStep.value = period === "night" ? 1 : 0;
    if (this.lampWorld && this.lampStrength > 0.01) {
      const p = this.group.position;
      const d = this.tmpV.set(this.lampWorld.x - p.x, this.lampWorld.y - (p.y + 0.6), this.lampWorld.z - p.z).normalize();
      const v3 = new THREE.Vector3();
      toSprite(d, v3);
      v3.normalize();
      u.uLamp.value.set(v3.x, v3.y, v3.z, this.lampStrength);
    } else u.uLamp.value.w = 0;
    (this.material.userData.rimColor as { value: THREE.Color }).value.set(RIM_COLOR[period]);
    // keep pets warm and readable at night: a slightly warm emissive instead of a blue wash
    this.material.emissive.set(period === "night" ? "#fff0dc" : "#ffffff");
  }

  dispose(): void {
    this.litTex?.a.dispose();
    this.litTex?.b.dispose();
    this.hitMesh.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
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
