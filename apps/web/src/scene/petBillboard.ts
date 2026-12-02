import * as THREE from "three";
import {
  composePetFrame,
  getAnimationFrameCount,
  GRID_SIZE,
  type AnimState,
  type FacingDirection,
  type PetGenome,
  type PetWearables,
} from "@respec/pixel-engine";
import type { SpeciesId, TimePeriod } from "../lib/types";
import type { CreatorStudioConfig } from "../lib/creatorStudio";
import {
  buildDistinct3DPetMesh,
  drawChiikawaSketchFrame,
  type Stylized3DPetHandle,
} from "./petStylized";
import { configurePixelTexture, type TextureRegistry } from "./textures";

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
  return new THREE.MeshStandardMaterial({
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
  private currentFacing: FacingDirection = "front";
  private targetPos = new THREE.Vector3();
  private hasTarget = false;
  private lastUploadedKey = "";

  // Creator Studio stylized overrides (3D distinct figurine or Chiikawa loose sketch)
  private creatorConfig: CreatorStudioConfig | null = null;
  private creatorSig = "";
  private stylized3D: Stylized3DPetHandle | null = null;
  private sketchCanvas: HTMLCanvasElement | null = null;
  private sketchCtx: CanvasRenderingContext2D | null = null;
  private sketchTexture: THREE.CanvasTexture | null = null;
  private sketchMaterial: THREE.MeshStandardMaterial | null = null;
  private sketchMesh: THREE.Mesh | null = null;
  private sketchFrameTimer = 0;
  private sketchWobbleIndex = 0;
  private animElapsed = 0;
  private scriptedTarget: THREE.Vector3 | null = null;
  private scriptedSpeed = 2.6;
  private scriptedMode: "none" | "enter_house" | "enter_room" = "none";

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
      map: textures.getPetShadowTexture(),
      transparent: true,
      opacity: 0.44,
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
      this.lastUploadedKey = "";
      this.uploadFrame(this.currentState, this.frameIndex, this.currentFacing);
      if (this.creatorConfig?.enabled) {
        this.rebuildCreatorVisuals();
      }
    }
  }

  private resolveEffectiveSpecies(): SpeciesId {
    if (this.creatorConfig?.enabled && this.creatorConfig.overrideSpecies) {
      return this.creatorConfig.overrideSpecies;
    }
    return this.data.genome.species;
  }

  setCreatorConfig(config: CreatorStudioConfig | null): void {
    const sig = config
      ? JSON.stringify([
          config.enabled,
          config.renderStyle,
          config.overrideSpecies,
          config.petScale,
          config.featureSharpness,
          config.sketchWobble,
          config.expression,
          config.prop,
        ])
      : "off";
    this.creatorConfig = config;
    if (sig === this.creatorSig) return;
    this.creatorSig = sig;
    this.rebuildCreatorVisuals();
  }

  private clearCreatorVisuals(): void {
    if (this.stylized3D) {
      this.group.remove(this.stylized3D.root);
      this.stylized3D.dispose();
      this.stylized3D = null;
    }
    if (this.sketchMesh) {
      this.group.remove(this.sketchMesh);
      this.sketchMesh.geometry.dispose();
      this.sketchMesh = null;
    }
    if (this.sketchMaterial) {
      this.sketchMaterial.dispose();
      this.sketchMaterial = null;
    }
    if (this.sketchTexture) {
      this.sketchTexture.dispose();
      this.sketchTexture = null;
    }
    this.sketchCanvas = null;
    this.sketchCtx = null;
  }

  private rebuildCreatorVisuals(): void {
    this.clearCreatorVisuals();
    const cfg = this.creatorConfig;
    const useStylized = Boolean(cfg && cfg.enabled && cfg.renderStyle !== "pixel");

    if (!useStylized || !cfg) {
      this.material.visible = true;
      return;
    }

    // Keep hitMesh invisible (still raycastable by Three.js when material.visible = false? No, keep opacity 0 transparent!)
    this.material.visible = false;
    const species = this.resolveEffectiveSpecies();

    if (cfg.renderStyle === "3d_distinct") {
      this.stylized3D = buildDistinct3DPetMesh(species, cfg, this.id);
      this.group.add(this.stylized3D.root);
      return;
    }

    if (cfg.renderStyle === "chiikawa_sketch") {
      this.sketchCanvas = document.createElement("canvas");
      this.sketchCanvas.width = 256;
      this.sketchCanvas.height = 256;
      this.sketchCtx = this.sketchCanvas.getContext("2d");
      if (this.sketchCtx) {
        drawChiikawaSketchFrame(this.sketchCtx, species, cfg, 0);
      }
      this.sketchTexture = new THREE.CanvasTexture(this.sketchCanvas);
      this.sketchTexture.colorSpace = THREE.SRGBColorSpace;
      this.sketchTexture.needsUpdate = true;

      const worldSize = SPRITE_WORLD_SIZE * (cfg.petScale / 100);
      const geom = new THREE.PlaneGeometry(worldSize, worldSize);
      geom.translate(0, worldSize / 2, 0);
      this.sketchMaterial = new THREE.MeshStandardMaterial({
        map: this.sketchTexture,
        alphaTest: 0.25,
        transparent: true,
        roughness: 0.92,
        metalness: 0,
        side: THREE.DoubleSide,
        emissive: new THREE.Color("#ffffff"),
        emissiveMap: this.sketchTexture,
        emissiveIntensity: 0.22,
      });
      this.sketchMesh = new THREE.Mesh(geom, this.sketchMaterial);
      this.sketchMesh.castShadow = true;
      this.sketchMesh.userData.petId = this.id;
      this.group.add(this.sketchMesh);
    }
  }

  getPickTargets(): THREE.Object3D[] {
    if (this.stylized3D) return [this.stylized3D.root];
    if (this.sketchMesh) return [this.sketchMesh];
    return [this.hitMesh];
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
    this.uploadFrame(this.currentState, this.frameIndex, "front");
  }

  triggerHappy(durationSec = 1.8): void {
    this.vfxHappyTimer = Math.max(this.vfxHappyTimer, durationSec);
    this.bouncePhase = 0;
  }

  /** Commands the pet to walk excitedly to a specific world point (e.g., entering their colorful house). */
  setScriptedWalk(
    x: number,
    z: number,
    speed = 3.2,
    mode: "enter_house" | "enter_room" = "enter_house"
  ): void {
    this.scriptedTarget = new THREE.Vector3(x, 0, z);
    this.scriptedSpeed = speed;
    this.scriptedMode = mode;
    this.currentState = "walk";
    this.hasTarget = true;
  }

  clearScriptedWalk(): void {
    this.scriptedTarget = null;
    this.scriptedMode = "none";
  }

  placeAt(x: number, z: number, yaw = 0): void {
    this.group.position.set(x, 0, z);
    this.targetPos.set(x, 0, z);
    this.facingYaw = yaw;
    if (this.stylized3D) {
      this.stylized3D.root.rotation.y = yaw;
    }
  }

  getWorldPosition(target = new THREE.Vector3()): THREE.Vector3 {
    return target.copy(this.group.position);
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
    facing: FacingDirection
  ): CachedFrame {
    const key = `${state}:${idx}:${facing}`;
    const existing = this.frameCache.get(key);
    if (existing) return existing;

    const rgba = composePetFrame(
      this.data.genome,
      this.data.wearables,
      state,
      idx,
      facing
    );
    const frame: CachedFrame = {
      rgba,
      topRatio: computeTopRatio(rgba),
    };
    this.frameCache.set(key, frame);
    return frame;
  }

  private uploadFrame(
    state: AnimState,
    idx: number,
    facing: FacingDirection = this.currentFacing
  ): void {
    const key = `${state}:${idx}:${facing}:${this.visualSig}`;
    if (key === this.lastUploadedKey) return;
    this.lastUploadedKey = key;

    const cached = this.getOrComposeFrame(state, idx, facing);
    this.topRatio = cached.topRatio;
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
      } else {
        this.currentState = "walk";
        this.stateTimer = 2.5 + Math.random() * 1.8;
        this.targetPos.copy(this.findWalkablePoint(bounds));
        this.hasTarget = true;
      }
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

    if (this.scriptedTarget) {
      const dx = this.scriptedTarget.x - this.group.position.x;
      const dz = this.scriptedTarget.z - this.group.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.08) {
        this.currentState = "walk";
        this.facingYaw = Math.atan2(dx, dz);
        const step = Math.min(dist, this.scriptedSpeed * clampedDt);
        this.group.position.x += (dx / dist) * step;
        this.group.position.z += (dz / dist) * step;
      } else {
        this.group.position.x = this.scriptedTarget.x;
        this.group.position.z = this.scriptedTarget.z;
        const finishedMode = this.scriptedMode;
        this.scriptedTarget = null;
        this.scriptedMode = "none";
        this.hasTarget = false;
        if (finishedMode === "enter_room") {
          this.facingYaw = cameraYaw;
          this.triggerHappy(1.35);
        } else {
          this.currentState = "happy";
        }
      }
    } else if (this.vfxHappyTimer > 0) {
      this.vfxHappyTimer = Math.max(0, this.vfxHappyTimer - clampedDt);
      this.currentState = "happy";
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

    // Move gently when walking autonomously
    if (!this.scriptedTarget && this.currentState === "walk" && this.hasTarget) {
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
    if (!this.scriptedTarget && peers.length > 1) {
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
    if (!this.scriptedTarget && bounds.mode === "hub") {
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
      this.currentState === "talk" ||
      this.currentState === "happy" ||
      this.vfxHappyTimer > 0
    ) {
      this.facingYaw = cameraYaw;
    }

    this.currentFacing = resolveRelativeFacing(
      this.facingYaw,
      cameraYaw,
      this.currentFacing
    );
    this.uploadFrame(this.currentState, this.frameIndex, this.currentFacing);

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
      if (this.currentState === "walk" && this.frameIndex % 2 === 1) {
        sx = 0.97;
        sy = 1.03;
      }
    }
    this.hitMesh.position.y = hop;

    // Shadow subtly shrinks when hopping
    const shadowScale = Math.max(0.68, 1 - hop * 1.1);
    this.shadowMesh.scale.set(shadowScale, 1, shadowScale);

    // Y-cylindrical billboard facing camera yaw (directional sprites replace scale.x mirror)
    this.hitMesh.rotation.y = cameraYaw;
    this.hitMesh.scale.set(sx, sy, 1);

    // Preserve sprite colors in night mode & hub while catching warm lamp light
    this.material.emissiveIntensity = computePetEmissiveIntensity(
      period,
      bounds.mode
    );

    // Animate Creator Studio 3D distinct figure or Chiikawa wobble sketch
    this.animElapsed += clampedDt;
    if (this.stylized3D) {
      const cfg = this.creatorConfig;
      const baseScale = ((cfg?.petScale ?? 100) / 100) * 1.22;
      const breath = Math.sin(this.animElapsed * 3.1 + this.id) * 0.025;
      const walking = this.currentState === "walk";
      const stepWave = walking ? Math.sin(this.animElapsed * 9.5) : 0;
      const walkBob = walking ? Math.abs(stepWave) * 0.05 : 0;
      // Mochi waddle: the whole body rolls toward the planted foot.
      this.stylized3D.bodyGroup.rotation.z = walking
        ? stepWave * 0.1
        : this.currentState === "happy"
          ? Math.sin(this.animElapsed * 10) * 0.06
          : Math.sin(this.animElapsed * 1.6 + this.id) * 0.015;
      this.stylized3D.root.position.y = hop + walkBob;
      this.stylized3D.root.scale.set(
        baseScale * sx,
        baseScale * sy * (1 + breath),
        baseScale * sx
      );
      // Smoothly turn 3D body toward facingYaw so side & back features (tail, wings, horns) show off in 3D
      const targetYaw =
        this.currentState === "walk" ? this.facingYaw : cameraYaw * 0.85;
      const diff = Math.atan2(
        Math.sin(targetYaw - this.stylized3D.root.rotation.y),
        Math.cos(targetYaw - this.stylized3D.root.rotation.y)
      );
      this.stylized3D.root.rotation.y += diff * Math.min(1, clampedDt * 8);
      this.stylized3D.tailGroup.rotation.y =
        Math.sin(this.animElapsed * (this.currentState === "happy" ? 11 : 4.2)) * 0.28;
      this.stylized3D.wingsGroup.rotation.z =
        Math.sin(this.animElapsed * 5.2) * 0.09;
      this.stylized3D.haloGroup.rotation.y = this.animElapsed * 1.4;
      this.stylized3D.headGroup.rotation.z =
        Math.sin(this.animElapsed * 2.4 + this.id) * 0.055;
      if (this.stylized3D.earsGroup) {
        this.stylized3D.earsGroup.rotation.x =
          this.currentState === "happy"
            ? Math.sin(this.animElapsed * 12) * 0.12
            : Math.sin(this.animElapsed * 3.2 + this.id) * 0.035;
      }
      const stride =
        this.currentState === "walk"
          ? Math.sin(this.animElapsed * 11.5) * 0.42
          : this.currentState === "happy"
            ? Math.sin(this.animElapsed * 10) * 0.24
            : Math.sin(this.animElapsed * 2.2 + this.id) * 0.04;
      if (this.stylized3D.leftArm) {
        this.stylized3D.leftArm.rotation.x = stride;
      }
      if (this.stylized3D.rightArm) {
        this.stylized3D.rightArm.rotation.x = -stride;
      }
      // The foot on the side rolled upward lifts and swings forward.
      const legs: [THREE.Object3D | undefined, number][] = [
        [this.stylized3D.leftLeg, -1],
        [this.stylized3D.rightLeg, 1],
      ];
      for (const [leg, side] of legs) {
        if (!leg) continue;
        const lift = Math.max(0, stepWave * side);
        leg.position.y = (leg.userData.baseY as number) + lift * 0.06;
        leg.rotation.x = -lift * 0.55;
      }
    } else if (this.sketchMesh && this.sketchCtx && this.sketchTexture && this.creatorConfig) {
      this.sketchFrameTimer += clampedDt;
      if (this.sketchFrameTimer >= 0.34) {
        this.sketchFrameTimer %= 0.34;
        this.sketchWobbleIndex = (this.sketchWobbleIndex + 1) % 3;
        drawChiikawaSketchFrame(
          this.sketchCtx,
          this.resolveEffectiveSpecies(),
          this.creatorConfig,
          this.sketchWobbleIndex
        );
        this.sketchTexture.needsUpdate = true;
      }
      this.sketchMesh.position.y = hop;
      this.sketchMesh.rotation.y = cameraYaw;
      this.sketchMesh.scale.set(sx, sy, 1);
      if (this.sketchMaterial) {
        this.sketchMaterial.emissiveIntensity = computePetEmissiveIntensity(
          period,
          bounds.mode
        );
      }
    }
  }

  dispose(): void {
    this.clearCreatorVisuals();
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
