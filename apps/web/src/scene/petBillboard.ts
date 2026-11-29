import * as THREE from "three";
import {
  composePetFrame,
  getAnimationFrameCount,
  GRID_SIZE,
  type AnimState,
  type PetGenome,
  type PetWearables,
} from "@respec/pixel-engine";
import type { TimePeriod } from "../lib/types";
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

const SPRITE_WORLD_SIZE = 1.48;
const HUB_SHRINE_AVOID_RADIUS = 1.15;

interface CachedFrame {
  rgba: Uint8ClampedArray;
  topRatio: number;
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

  private facingLeft = false;
  private targetPos = new THREE.Vector3();
  private hasTarget = false;
  private lastUploadedKey = "";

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

    this.material = new THREE.MeshStandardMaterial({
      map: this.texture,
      alphaTest: 0.5,
      transparent: false,
      roughness: 0.9,
      metalness: 0.0,
      side: THREE.DoubleSide,
      emissive: new THREE.Color("#1f2942"),
      emissiveIntensity: 0.16,
    });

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
    this.uploadFrame("idle", 0);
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
      const candidate = this.findWalkablePoint(bounds);
      this.group.position.set(candidate.x * 0.4, 0, candidate.z * 0.4);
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
      this.uploadFrame(this.currentState, this.frameIndex);
    }
  }

  resetPosition(spawnIndex: number, totalCount: number, bounds: WanderBounds): void {
    this.hasTarget = false;
    this.placeInitial(spawnIndex, totalCount, bounds);
  }

  triggerHappy(durationSec = 1.8): void {
    this.vfxHappyTimer = Math.max(this.vfxHappyTimer, durationSec);
    this.bouncePhase = 0;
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

  private getOrComposeFrame(state: AnimState, idx: number): CachedFrame {
    const key = `${state}:${idx}`;
    const existing = this.frameCache.get(key);
    if (existing) return existing;

    const rgba = composePetFrame(
      this.data.genome,
      this.data.wearables,
      state,
      idx
    );
    const frame: CachedFrame = {
      rgba,
      topRatio: computeTopRatio(rgba),
    };
    this.frameCache.set(key, frame);
    return frame;
  }

  private uploadFrame(state: AnimState, idx: number): void {
    const key = `${state}:${idx}:${this.visualSig}`;
    if (key === this.lastUploadedKey) return;
    this.lastUploadedKey = key;

    const cached = this.getOrComposeFrame(state, idx);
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

    for (let attempt = 0; attempt < 16; attempt++) {
      const tx = Math.floor(Math.random() * 8);
      const tz = Math.floor(Math.random() * 8);
      if (!bounds.blockedTiles.has(tileKey(tx, tz))) {
        const wx = Math.max(bounds.minX, Math.min(bounds.maxX, tileToWorld(tx)));
        const wz = Math.max(bounds.minZ, Math.min(bounds.maxZ, tileToWorld(tz)));
        return new THREE.Vector3(wx, 0, wz);
      }
    }
    return new THREE.Vector3(0, 0, 0.5);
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

    if (this.vfxHappyTimer > 0) {
      this.vfxHappyTimer = Math.max(0, this.vfxHappyTimer - clampedDt);
      this.currentState = "happy";
      this.hasTarget = false;
    } else if (this.data.animState) {
      this.currentState = this.data.animState;
      this.hasTarget = false;
    } else {
      this.stateTimer -= clampedDt;
      if (this.stateTimer <= 0) {
        this.pickNextAutonomousBehavior(bounds, period);
      }
    }

    // Move gently when walking
    if (this.currentState === "walk" && this.hasTarget) {
      const dx = this.targetPos.x - this.group.position.x;
      const dz = this.targetPos.z - this.group.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 0.12) {
        this.hasTarget = false;
        this.currentState = period === "night" ? "rest" : "idle";
        this.stateTimer = 1.8 + Math.random() * 2.2;
      } else {
        const speed = period === "night" ? 0.72 : 1.05;
        const step = Math.min(dist, speed * clampedDt);
        const nx = this.group.position.x + (dx / dist) * step;
        const nz = this.group.position.z + (dz / dist) * step;

        if (Math.abs(dx) > 0.04) {
          this.facingLeft = dx < 0;
        }

        const nextTx = worldToTile(nx);
        const nextTz = worldToTile(nz);
        const blocked =
          bounds.mode === "room" &&
          bounds.blockedTiles.has(tileKey(nextTx, nextTz));

        if (!blocked) {
          this.group.position.x = Math.max(bounds.minX, Math.min(bounds.maxX, nx));
          this.group.position.z = Math.max(bounds.minZ, Math.min(bounds.maxZ, nz));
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

    this.uploadFrame(this.currentState, this.frameIndex);

    // Subtle vertical hop during happy / celebration
    let hop = 0;
    if (this.currentState === "happy") {
      this.bouncePhase += clampedDt * 8.5;
      hop = Math.abs(Math.sin(this.bouncePhase)) * 0.22;
    } else {
      this.bouncePhase = 0;
    }
    this.hitMesh.position.y = hop;

    // Shadow subtly shrinks when hopping
    const shadowScale = Math.max(0.68, 1 - hop * 1.1);
    this.shadowMesh.scale.set(shadowScale, 1, shadowScale);

    // Y-cylindrical billboard facing camera yaw + crisp horizontal flip
    this.hitMesh.rotation.y = cameraYaw;
    this.hitMesh.scale.x = this.facingLeft ? -1 : 1;

    // Gentle ambient lift at night so pet remains crisp
    this.material.emissiveIntensity = period === "night" ? 0.24 : 0.1;
  }

  dispose(): void {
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
