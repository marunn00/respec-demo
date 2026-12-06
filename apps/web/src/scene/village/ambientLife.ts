/**
 * Ambient ecosystem for Starwood Island:
 *  - Crabs scuttling on beach sand
 *  - Fish swimming in the river & around the pier
 *  - Sparrows hopping on paths/meadows & seagulls gliding over the south sea
 *  - Seasonal drift particles (sakura petals, summer motes, autumn maple/ginkgo leaves, winter frost)
 *
 * Pure simulation (`createAmbientState` / `stepAmbientState`) is separated from GPU rendering
 * (`AmbientLife`: 2 InstancedMeshes total, zero per-frame allocations) for iPhone 60fps.
 */
import * as THREE from "three";
import type { Season } from "../../lib/contracts";
import { hash2, isWalkable, type VillageLayout } from "./layout";
import { Painter, pixelTexture } from "./pixelArt";
import { tileToWorld, topY, WATER_Y, worldToTile } from "./terrain";

const INK = "#2a2230";

export interface AmbientStepContext {
  time: number;
  night: number;
  windKmh: number;
  snowCover: number;
  thunder: number;
  season: Season;
  reducedMotion: boolean;
}

export interface CrabAgent {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  phase: number;
  pauseTimer: number;
  moveTimer: number;
  visible: boolean;
  frame: 0 | 1;
}

export interface FishAgent {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  speed: number;
  phase: number;
  variant: 0 | 1;
  frame: 0 | 1;
  visible: boolean;
}

export interface SparrowAgent {
  x: number;
  y: number;
  z: number;
  baseY: number;
  vx: number;
  vz: number;
  phase: number;
  hopTimer: number;
  visible: boolean;
  frame: 0 | 1;
}

export interface GullAgent {
  cx: number;
  cz: number;
  rx: number;
  rz: number;
  baseY: number;
  x: number;
  y: number;
  z: number;
  dir: number;
  speed: number;
  phase: number;
  frame: 0 | 1;
  visible: boolean;
}

export interface DriftParticle {
  x: number;
  y: number;
  z: number;
  speed: number;
  fall: number;
  phase: number;
  variant: 0 | 1;
  visible: boolean;
}

export interface AmbientState {
  layout: VillageLayout;
  crabs: CrabAgent[];
  fish: FishAgent[];
  sparrows: SparrowAgent[];
  gulls: GullAgent[];
  drifts: DriftParticle[];
}

function isSandTile(layout: VillageLayout, wx: number, wz: number): boolean {
  const t = worldToTile(wx, wz);
  if (t.x < 0 || t.z < 0 || t.x >= layout.size || t.z >= layout.size) return false;
  return layout.tiles[t.z][t.x] === "sand" && !layout.blocked[t.z][t.x];
}

function isWaterTile(layout: VillageLayout, wx: number, wz: number): boolean {
  const t = worldToTile(wx, wz);
  if (t.x < 0 || t.z < 0 || t.x >= layout.size || t.z >= layout.size) return false;
  return layout.tiles[t.z][t.x] === "water";
}

function isLandWalkable(layout: VillageLayout, wx: number, wz: number): boolean {
  const t = worldToTile(wx, wz);
  if (t.x < 0 || t.z < 0 || t.x >= layout.size || t.z >= layout.size) return false;
  const kind = layout.tiles[t.z][t.x];
  return (kind === "grass" || kind === "flower" || kind === "path") && isWalkable(layout, t.x, t.z);
}

/** Deterministic spawn of all island ambient wildlife from a VillageLayout. */
export function createAmbientState(layout: VillageLayout): AmbientState {
  const N = layout.size;
  const sandCandidates: { x: number; z: number }[] = [];
  const riverCandidates: { x: number; z: number }[] = [];
  const seaCandidates: { x: number; z: number }[] = [];
  const landCandidates: { x: number; z: number }[] = [];

  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const tile = layout.tiles[z][x];
      if (tile === "sand" && !layout.blocked[z][x]) {
        sandCandidates.push({ x, z });
      } else if (tile === "water") {
        // River runs near columns 14..18, rows 1..20; coastal pier water at rows 19..23
        if (x >= 14 && x <= 18 && z >= 1 && z <= 20) riverCandidates.push({ x, z });
        else if (z >= 19 && z <= 23 && x >= 6 && x <= 17) seaCandidates.push({ x, z });
      } else if ((tile === "grass" || tile === "flower") && isWalkable(layout, x, z)) {
        landCandidates.push({ x, z });
      }
    }
  }

  const crabs: CrabAgent[] = [];
  const crabCount = Math.min(6, sandCandidates.length);
  for (let i = 0; i < crabCount; i++) {
    const idx = Math.floor(((i + 0.5) / crabCount) * sandCandidates.length);
    const tile = sandCandidates[idx];
    const w = tileToWorld(tile.x, tile.z);
    const ang = hash2(tile.x, tile.z, 31) * Math.PI * 2;
    crabs.push({
      x: w.x,
      y: topY(layout, tile.x, tile.z),
      z: w.z,
      vx: Math.cos(ang) * 0.45,
      vz: Math.sin(ang) * 0.25,
      phase: hash2(i, 1, 7) * 6.28,
      pauseTimer: 0.4 + hash2(i, 2, 7) * 1.4,
      moveTimer: 0,
      visible: true,
      frame: 0,
    });
  }

  const waterPool = [...riverCandidates, ...seaCandidates];
  const fish: FishAgent[] = [];
  const fishCount = Math.min(9, waterPool.length);
  for (let i = 0; i < fishCount; i++) {
    const idx = Math.floor(((i + 0.4) / fishCount) * waterPool.length);
    const tile = waterPool[idx];
    const w = tileToWorld(tile.x, tile.z);
    const speed = 0.42 + hash2(i, 3, 19) * 0.32;
    const dirZ = hash2(i, 4, 19) < 0.5 ? 1 : -1;
    fish.push({
      x: w.x,
      y: WATER_Y + 0.02,
      z: w.z,
      vx: (hash2(i, 5, 19) - 0.5) * 0.2,
      vz: dirZ * speed,
      speed,
      phase: hash2(i, 6, 19) * 6.28,
      variant: (i % 3 === 0 ? 1 : 0) as 0 | 1,
      frame: 0,
      visible: true,
    });
  }

  const sparrows: SparrowAgent[] = [];
  const sparrowCount = Math.min(5, landCandidates.length);
  for (let i = 0; i < sparrowCount; i++) {
    const idx = Math.floor(((i + 0.5) / sparrowCount) * landCandidates.length);
    const tile = landCandidates[idx];
    const w = tileToWorld(tile.x, tile.z);
    const baseY = Math.max(0, topY(layout, tile.x, tile.z));
    const ang = hash2(tile.x, tile.z, 51) * Math.PI * 2;
    sparrows.push({
      x: w.x,
      y: baseY,
      z: w.z,
      baseY,
      vx: Math.cos(ang) * 0.55,
      vz: Math.sin(ang) * 0.55,
      phase: hash2(i, 9, 51) * 6.28,
      hopTimer: hash2(i, 10, 51) * 2.5,
      visible: true,
      frame: 0,
    });
  }

  const gulls: GullAgent[] = [];
  for (let i = 0; i < 4; i++) {
    const cx = -4.5 + i * 3.1;
    const cz = 10.6 + (i % 2) * 1.1;
    const phase = i * 1.6;
    const rx = 2.4 + (i % 2) * 0.9;
    const rz = 1.1 + (i % 3) * 0.35;
    const baseY = 2.9 + (i % 2) * 0.55;
    gulls.push({
      cx,
      cz,
      rx,
      rz,
      baseY,
      x: cx + Math.cos(phase) * rx,
      y: baseY,
      z: cz + Math.sin(phase) * rz,
      dir: 1,
      speed: 0.38 + (i % 3) * 0.08,
      phase,
      frame: 0,
      visible: true,
    });
  }

  const drifts: DriftParticle[] = [];
  for (let i = 0; i < 32; i++) {
    drifts.push({
      x: (hash2(i, 1, 88) - 0.5) * 21,
      y: 0.4 + hash2(i, 2, 88) * 3.6,
      z: (hash2(i, 3, 88) - 0.5) * 21,
      speed: 0.7 + hash2(i, 4, 88) * 0.6,
      fall: 0.16 + hash2(i, 5, 88) * 0.18,
      phase: hash2(i, 6, 88) * 6.28,
      variant: (i % 2) as 0 | 1,
      visible: true,
    });
  }

  return { layout, crabs, fish, sparrows, gulls, drifts };
}

/** Advance ambient wildlife and seasonal drift particles deterministically. */
export function stepAmbientState(state: AmbientState, rawDt: number, ctx: AmbientStepContext): void {
  const dt = ctx.reducedMotion ? 0 : Math.max(0, Math.min(0.1, Number.isFinite(rawDt) ? rawDt : 0));
  const { layout } = state;
  const birdsVisible = ctx.night <= 0.7 && ctx.thunder <= 0.5;
  const crabsVisible = ctx.snowCover <= 0.5 && ctx.thunder <= 0.5;
  const wind = Number.isFinite(ctx.windKmh) ? Math.max(0, ctx.windKmh) : 8;

  // Crabs scuttle within valid sand tiles
  for (let i = 0; i < state.crabs.length; i++) {
    const c = state.crabs[i];
    c.visible = crabsVisible;
    if (!c.visible || dt === 0) continue;
    if (c.pauseTimer > 0) {
      c.pauseTimer -= dt;
      c.frame = 0;
      if (c.pauseTimer <= 0) {
        c.moveTimer = 0.75 + hash2(Math.floor(ctx.time * 10), i, 3) * 1.1;
      }
      continue;
    }
    c.moveTimer -= dt;
    const nx = c.x + c.vx * dt;
    const nz = c.z + c.vz * dt;
    if (isSandTile(layout, nx, nz)) {
      c.x = nx;
      c.z = nz;
      const t = worldToTile(nx, nz);
      c.y = topY(layout, t.x, t.z);
    } else {
      c.vx = -c.vx;
      c.vz = -c.vz;
    }
    c.frame = Math.floor((ctx.time + c.phase) * 7) % 2 ? 1 : 0;
    if (c.moveTimer <= 0) {
      c.pauseTimer = 0.9 + hash2(i, Math.floor(ctx.time * 10), 5) * 1.8;
    }
  }

  // Fish swim inside river/pier water tiles
  for (let i = 0; i < state.fish.length; i++) {
    const f = state.fish[i];
    f.visible = true;
    if (dt === 0) continue;
    const wobble = Math.sin(ctx.time * 1.8 + f.phase) * 0.14;
    const nx = f.x + (f.vx + wobble * 0.25) * dt;
    const nz = f.z + f.vz * dt;
    if (isWaterTile(layout, nx, nz)) {
      f.x = nx;
      f.z = nz;
    } else {
      // Bounce cleanly back into water
      if (isWaterTile(layout, f.x - f.vx * dt, f.z + f.vz * dt)) {
        f.vx = -f.vx;
      } else if (isWaterTile(layout, f.x + f.vx * dt, f.z - f.vz * dt)) {
        f.vz = -f.vz;
      } else {
        f.vx = -f.vx;
        f.vz = -f.vz;
      }
    }
    f.frame = Math.floor((ctx.time + f.phase) * 5) % 2 ? 1 : 0;
  }

  // Sparrows hop along open walkable land
  for (let i = 0; i < state.sparrows.length; i++) {
    const s = state.sparrows[i];
    s.visible = birdsVisible;
    if (!s.visible || dt === 0) continue;
    s.hopTimer -= dt;
    if (s.hopTimer <= 0) {
      const cycle = -s.hopTimer;
      const dur = 0.45;
      if (cycle < dur) {
        const nx = s.x + s.vx * dt;
        const nz = s.z + s.vz * dt;
        if (isLandWalkable(layout, nx, nz)) {
          s.x = nx;
          s.z = nz;
          const t = worldToTile(nx, nz);
          s.baseY = Math.max(0, topY(layout, t.x, t.z));
        } else {
          s.vx = -s.vx;
          s.vz = -s.vz;
        }
        s.y = s.baseY + Math.sin((cycle / dur) * Math.PI) * 0.22;
        s.frame = 1;
      } else {
        s.y = s.baseY;
        s.frame = 0;
        s.hopTimer = 1.4 + hash2(i, Math.floor(ctx.time * 10), 17) * 2.2;
      }
    } else {
      s.y = s.baseY;
      s.frame = 0;
    }
  }

  // Seagulls glide over the south sea
  for (const g of state.gulls) {
    g.visible = birdsVisible;
    if (!g.visible || dt === 0) continue;
    const prevX = g.x;
    const ang = ctx.time * g.speed + g.phase;
    g.x = g.cx + Math.cos(ang) * g.rx;
    g.z = g.cz + Math.sin(ang * 1.15) * g.rz;
    g.y = g.baseY + Math.sin(ang * 2.0) * 0.25;
    g.dir = g.x >= prevX ? 1 : -1;
    // Alternate glide and gentle wingbeats
    g.frame = Math.sin(ctx.time * 2.4 + g.phase) > 0.35 && Math.floor(ctx.time * 8 + g.phase) % 2 === 0 ? 1 : 0;
  }

  // Seasonal drift particles (petals / motes / leaves / snow wisps)
  const driftRate = ctx.season === "summer" ? 0.45 : 1;
  const windPush = 0.28 + (wind / 10) * 0.55;
  for (let i = 0; i < state.drifts.length; i++) {
    const p = state.drifts[i];
    p.visible = ctx.season === "summer" ? i % 2 === 0 : true;
    if (dt === 0) continue;
    p.x += windPush * p.speed * driftRate * dt;
    p.z += (0.14 * windPush + Math.sin(ctx.time * 1.4 + p.phase) * 0.25) * dt;
    p.y -= p.fall * (ctx.season === "summer" ? 0.25 : 1) * dt;
    if (p.x > 11.5) p.x -= 23;
    if (p.z > 11.5) p.z -= 23;
    if (p.z < -11.5) p.z += 23;
    if (p.y < 0.08) {
      p.y = 3.6 + hash2(i, Math.floor(ctx.time), 91) * 0.8;
      p.x = -11 + hash2(i, Math.floor(ctx.time * 3), 92) * 16;
    }
  }
}

/* ───────────────────────── pixel sprite atlas ───────────────────────── */

type AmbientSpriteId =
  | "crab0"
  | "crab1"
  | "fishA0"
  | "fishA1"
  | "fishB0"
  | "fishB1"
  | "sparrow0"
  | "sparrow1"
  | "gull0"
  | "gull1"
  | "driftSpring"
  | "driftSummer"
  | "driftAutumn0"
  | "driftAutumn1"
  | "driftWinter";

const SHEET_W = 128;
const SHEET_H = 64;

interface SheetInfo {
  texture: THREE.CanvasTexture;
  rects: Record<AmbientSpriteId, [number, number, number, number]>;
  sizes: Record<AmbientSpriteId, [number, number]>;
}

function paintCrab(p: Painter, ox: number, oy: number, step: boolean): void {
  const px = (x: number, y: number, c: string) => p.px(ox + x, oy + y, c);
  const rect = (x: number, y: number, w: number, h: number, c: string) => p.rect(ox + x, oy + y, w, h, c);
  // Shell body
  rect(2, 3, 6, 3, "#e2674f");
  rect(3, 2, 4, 1, "#f59a7f");
  rect(3, 5, 4, 1, "#b9473a");
  px(3, 3, "#ffd0bd");
  // Eye stalks
  px(3, 1, INK);
  px(6, 1, INK);
  // Claws
  px(1, step ? 1 : 2, "#f59a7f");
  px(0, step ? 2 : 3, "#e2674f");
  px(8, step ? 2 : 1, "#f59a7f");
  px(9, step ? 3 : 2, "#e2674f");
  // Scuttling legs
  const o = step ? 1 : 0;
  px(1, 6 - o, INK);
  px(3, 6 + o, INK);
  px(6, 6 - o, INK);
  px(8, 6 + o, INK);
}

function paintFish(p: Painter, ox: number, oy: number, warm: boolean, wag: boolean): void {
  const px = (x: number, y: number, c: string) => p.px(ox + x, oy + y, c);
  const rect = (x: number, y: number, w: number, h: number, c: string) => p.rect(ox + x, oy + y, w, h, c);
  const base = warm ? "#f08a3c" : "#89aacf";
  const hi = warm ? "#ffd194" : "#cfe6ff";
  const sh = warm ? "#b9473a" : "#56749a";
  // Body facing +X (head right, tail left)
  rect(4, 2, 5, 4, base);
  rect(5, 1, 3, 1, hi);
  rect(5, 5, 3, 1, sh);
  rect(9, 3, 2, 2, base);
  if (warm) rect(6, 2, 2, 2, "#fbf6ec");
  px(9, 3, INK); // eye
  // Tail fin
  const ty = wag ? 1 : 0;
  rect(2, 3 + ty, 2, 2, sh);
  px(1, 2 + ty, sh);
  px(1, 5 - ty, sh);
}

function paintSparrow(p: Painter, ox: number, oy: number, hop: boolean): void {
  const px = (x: number, y: number, c: string) => p.px(ox + x, oy + y, c);
  const rect = (x: number, y: number, w: number, h: number, c: string) => p.rect(ox + x, oy + y, w, h, c);
  // Head & plump body facing right
  rect(5, 1, 4, 4, "#9c6c46");
  rect(6, 1, 2, 1, "#be8a5e");
  rect(3, 4, 5, 4, "#8a5c3a");
  rect(5, 5, 3, 3, "#efe3c6"); // cream belly
  px(8, 2, INK); // eye
  px(9, 3, "#f2b632"); // beak
  // Tail
  rect(1, 4, 2, 2, "#5a3a24");
  // Wing
  if (hop) {
    rect(3, 2, 3, 2, "#be8a5e");
    px(2, 1, "#5a3a24");
  } else {
    rect(4, 5, 2, 2, "#5a3a24");
  }
  // Feet
  px(5, 8, "#5a3a24");
  px(7, 8, "#5a3a24");
}

function paintGull(p: Painter, ox: number, oy: number, down: boolean): void {
  const px = (x: number, y: number, c: string) => p.px(ox + x, oy + y, c);
  const rect = (x: number, y: number, w: number, h: number, c: string) => p.rect(ox + x, oy + y, w, h, c);
  // White body + gold beak
  rect(4, 4, 6, 3, "#fbfaf6");
  rect(5, 6, 4, 1, "#c7d2e2");
  px(10, 5, "#f2b632");
  px(9, 4, INK);
  // Wings
  if (down) {
    rect(1, 5, 3, 2, "#6e7f98");
    rect(10, 6, 3, 2, "#6e7f98");
    rect(3, 4, 2, 2, "#fbfaf6");
  } else {
    rect(0, 2, 3, 2, "#6e7f98");
    rect(2, 3, 3, 2, "#fbfaf6");
    rect(8, 2, 3, 2, "#fbfaf6");
    rect(11, 2, 3, 2, "#6e7f98");
  }
}

function paintDrift(p: Painter, ox: number, oy: number, cMain: string, cHi: string): void {
  p.rect(ox + 1, oy + 2, 3, 2, cMain);
  p.px(ox + 2, oy + 1, cHi);
  p.px(ox + 3, oy + 4, cMain);
}

function buildAmbientSheet(): SheetInfo {
  const p = new Painter(SHEET_W, SHEET_H);
  const rects = {} as Record<AmbientSpriteId, [number, number, number, number]>;
  const sizes = {} as Record<AmbientSpriteId, [number, number]>;
  const reg = (id: AmbientSpriteId, x: number, y: number, w: number, h: number) => {
    const e = 0.02;
    rects[id] = [(x + e) / SHEET_W, 1 - (y + h - e) / SHEET_H, (x + w - e) / SHEET_W, 1 - (y + e) / SHEET_H];
    sizes[id] = [w, h];
  };

  paintCrab(p, 0, 0, false);
  reg("crab0", 0, 0, 10, 8);
  paintCrab(p, 12, 0, true);
  reg("crab1", 12, 0, 10, 8);

  paintFish(p, 24, 0, false, false);
  reg("fishA0", 24, 0, 12, 8);
  paintFish(p, 38, 0, false, true);
  reg("fishA1", 38, 0, 12, 8);
  paintFish(p, 52, 0, true, false);
  reg("fishB0", 52, 0, 12, 8);
  paintFish(p, 66, 0, true, true);
  reg("fishB1", 66, 0, 12, 8);

  paintSparrow(p, 0, 12, false);
  reg("sparrow0", 0, 12, 12, 10);
  paintSparrow(p, 14, 12, true);
  reg("sparrow1", 14, 12, 12, 10);

  paintGull(p, 28, 12, false);
  reg("gull0", 28, 12, 14, 10);
  paintGull(p, 44, 12, true);
  reg("gull1", 44, 12, 14, 10);

  paintDrift(p, 0, 26, "#ffb3c8", "#fff5f8");
  reg("driftSpring", 0, 26, 6, 6);
  paintDrift(p, 8, 26, "#c8f090", "#fff3b0");
  reg("driftSummer", 8, 26, 6, 6);
  paintDrift(p, 16, 26, "#d84c3a", "#f5805a");
  reg("driftAutumn0", 16, 26, 6, 6);
  paintDrift(p, 24, 26, "#f2c444", "#ffe885");
  reg("driftAutumn1", 24, 26, 6, 6);
  paintDrift(p, 32, 26, "#d8f0ff", "#ffffff");
  reg("driftWinter", 32, 26, 6, 6);

  return { texture: pixelTexture(p, false), rects, sizes };
}

/* ───────────────────────── GPU instanced renderer ───────────────────────── */

export class AmbientLife {
  readonly group = new THREE.Group();
  readonly state: AmbientState;
  private readonly sheet: SheetInfo;
  private readonly billMesh: THREE.InstancedMesh;
  private readonly billPos: Float32Array;
  private readonly billSize: Float32Array;
  private readonly billUv: Float32Array;
  private readonly billAlpha: Float32Array;
  private readonly billFlip: Float32Array;
  private readonly fishMesh: THREE.InstancedMesh;
  private readonly fishPos: Float32Array;
  private readonly fishSize: Float32Array;
  private readonly fishUv: Float32Array;
  private readonly fishAlpha: Float32Array;
  private readonly fishYaw: Float32Array;
  private readonly billCount: number;
  private readonly fishCount: number;

  constructor(layout: VillageLayout) {
    this.group.name = "ambient-life";
    this.state = createAmbientState(layout);
    this.sheet = buildAmbientSheet();

    // 1. Upright screen-facing sprites (crabs + sparrows + gulls + seasonal drift)
    this.billCount = this.state.crabs.length + this.state.sparrows.length + this.state.gulls.length + this.state.drifts.length;
    const bQuad = new THREE.PlaneGeometry(1, 1);
    const bGeom = new THREE.InstancedBufferGeometry();
    bGeom.index = bQuad.index;
    bGeom.setAttribute("position", bQuad.getAttribute("position"));
    bGeom.setAttribute("uv", bQuad.getAttribute("uv"));
    bQuad.dispose();

    this.billPos = new Float32Array(this.billCount * 3);
    this.billSize = new Float32Array(this.billCount * 2);
    this.billUv = new Float32Array(this.billCount * 4);
    this.billAlpha = new Float32Array(this.billCount);
    this.billFlip = new Float32Array(this.billCount);

    bGeom.setAttribute("aPos", new THREE.InstancedBufferAttribute(this.billPos, 3).setUsage(THREE.DynamicDrawUsage));
    bGeom.setAttribute("aSize", new THREE.InstancedBufferAttribute(this.billSize, 2).setUsage(THREE.DynamicDrawUsage));
    bGeom.setAttribute("aUv", new THREE.InstancedBufferAttribute(this.billUv, 4).setUsage(THREE.DynamicDrawUsage));
    bGeom.setAttribute("aAlpha", new THREE.InstancedBufferAttribute(this.billAlpha, 1).setUsage(THREE.DynamicDrawUsage));
    bGeom.setAttribute("aFlip", new THREE.InstancedBufferAttribute(this.billFlip, 1).setUsage(THREE.DynamicDrawUsage));
    bGeom.instanceCount = this.billCount;

    const billMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.sheet.texture } },
      vertexShader: /* glsl */ `
        attribute vec3 aPos;
        attribute vec2 aSize;
        attribute vec4 aUv;
        attribute float aAlpha;
        attribute float aFlip;
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          float u = aFlip < 0.0 ? 1.0 - uv.x : uv.x;
          vUv = vec2(mix(aUv.x, aUv.z, u), mix(aUv.y, aUv.w, uv.y));
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
          mv.xy += position.xy * aSize;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D map;
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          if (vAlpha < 0.02) discard;
          vec4 tex = texture2D(map, vUv);
          if (tex.a < 0.5) discard;
          gl_FragColor = vec4(tex.rgb, tex.a * vAlpha);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
    });
    this.billMesh = new THREE.InstancedMesh(bGeom, billMat, Math.max(1, this.billCount));
    this.billMesh.frustumCulled = false;
    this.billMesh.renderOrder = 6;
    this.group.add(this.billMesh);

    // 2. Water-aligned horizontal sprites for river & pier fish
    this.fishCount = this.state.fish.length;
    const fQuad = new THREE.PlaneGeometry(1, 1);
    fQuad.rotateX(-Math.PI / 2);
    const fGeom = new THREE.InstancedBufferGeometry();
    fGeom.index = fQuad.index;
    fGeom.setAttribute("position", fQuad.getAttribute("position"));
    fGeom.setAttribute("uv", fQuad.getAttribute("uv"));
    fQuad.dispose();

    this.fishPos = new Float32Array(this.fishCount * 3);
    this.fishSize = new Float32Array(this.fishCount * 2);
    this.fishUv = new Float32Array(this.fishCount * 4);
    this.fishAlpha = new Float32Array(this.fishCount);
    this.fishYaw = new Float32Array(this.fishCount);

    fGeom.setAttribute("aPos", new THREE.InstancedBufferAttribute(this.fishPos, 3).setUsage(THREE.DynamicDrawUsage));
    fGeom.setAttribute("aSize", new THREE.InstancedBufferAttribute(this.fishSize, 2).setUsage(THREE.DynamicDrawUsage));
    fGeom.setAttribute("aUv", new THREE.InstancedBufferAttribute(this.fishUv, 4).setUsage(THREE.DynamicDrawUsage));
    fGeom.setAttribute("aAlpha", new THREE.InstancedBufferAttribute(this.fishAlpha, 1).setUsage(THREE.DynamicDrawUsage));
    fGeom.setAttribute("aYaw", new THREE.InstancedBufferAttribute(this.fishYaw, 1).setUsage(THREE.DynamicDrawUsage));
    fGeom.instanceCount = this.fishCount;

    const fishMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.sheet.texture } },
      vertexShader: /* glsl */ `
        attribute vec3 aPos;
        attribute vec2 aSize;
        attribute vec4 aUv;
        attribute float aAlpha;
        attribute float aYaw;
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          vUv = vec2(mix(aUv.x, aUv.z, uv.x), mix(aUv.y, aUv.w, uv.y));
          vAlpha = aAlpha;
          float c = cos(aYaw), s = sin(aYaw);
          vec3 local = vec3(position.x * aSize.x, 0.0, position.z * aSize.y);
          vec3 rot = vec3(local.x * c - local.z * s, 0.0, local.x * s + local.z * c);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(aPos + rot, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D map;
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          if (vAlpha < 0.02) discard;
          vec4 tex = texture2D(map, vUv);
          if (tex.a < 0.5) discard;
          gl_FragColor = vec4(tex.rgb, tex.a * vAlpha);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
    });
    this.fishMesh = new THREE.InstancedMesh(fGeom, fishMat, Math.max(1, this.fishCount));
    this.fishMesh.frustumCulled = false;
    this.fishMesh.renderOrder = 1;
    this.group.add(this.fishMesh);
  }

  update(dt: number, ctx: AmbientStepContext): void {
    stepAmbientState(this.state, dt, ctx);
    const unit = 1.4 / 32; // crisp pixel scale relative to 32 RT px/tile world
    const tintDim = 1 - ctx.night * 0.25;
    let bi = 0;
    const writeBill = (id: AmbientSpriteId, x: number, y: number, z: number, alpha: number, flip = 1, scaleMul = 1) => {
      const [w, h] = this.sheet.sizes[id];
      const r = this.sheet.rects[id];
      const p3 = bi * 3;
      const p2 = bi * 2;
      const p4 = bi * 4;
      this.billPos[p3] = x;
      this.billPos[p3 + 1] = y + (h * unit * scaleMul) * 0.45;
      this.billPos[p3 + 2] = z;
      this.billSize[p2] = w * unit * scaleMul;
      this.billSize[p2 + 1] = h * unit * scaleMul;
      this.billUv[p4] = r[0];
      this.billUv[p4 + 1] = r[1];
      this.billUv[p4 + 2] = r[2];
      this.billUv[p4 + 3] = r[3];
      this.billAlpha[bi] = alpha * tintDim;
      this.billFlip[bi] = flip;
      bi++;
    };

    for (const c of this.state.crabs) {
      writeBill(c.frame ? "crab1" : "crab0", c.x, c.y, c.z, c.visible ? 1 : 0, c.vx < 0 ? -1 : 1, 1);
    }
    for (const s of this.state.sparrows) {
      writeBill(s.frame ? "sparrow1" : "sparrow0", s.x, s.y, s.z, s.visible ? 1 : 0, s.vx < 0 ? -1 : 1, 1);
    }
    for (const g of this.state.gulls) {
      writeBill(g.frame ? "gull1" : "gull0", g.x, g.y, g.z, g.visible ? 1 : 0, g.dir, 1.2);
    }
    for (const d of this.state.drifts) {
      const id: AmbientSpriteId =
        ctx.season === "spring"
          ? "driftSpring"
          : ctx.season === "summer"
            ? "driftSummer"
            : ctx.season === "autumn"
              ? d.variant
                ? "driftAutumn1"
                : "driftAutumn0"
              : "driftWinter";
      writeBill(id, d.x, d.y, d.z, d.visible ? 0.85 : 0, d.variant ? -1 : 1, 1.0);
    }

    const bGeom = this.billMesh.geometry;
    (bGeom.getAttribute("aPos") as THREE.BufferAttribute).needsUpdate = true;
    (bGeom.getAttribute("aSize") as THREE.BufferAttribute).needsUpdate = true;
    (bGeom.getAttribute("aUv") as THREE.BufferAttribute).needsUpdate = true;
    (bGeom.getAttribute("aAlpha") as THREE.BufferAttribute).needsUpdate = true;
    (bGeom.getAttribute("aFlip") as THREE.BufferAttribute).needsUpdate = true;

    for (let i = 0; i < this.state.fish.length; i++) {
      const f = this.state.fish[i];
      const id: AmbientSpriteId = f.variant ? (f.frame ? "fishB1" : "fishB0") : f.frame ? "fishA1" : "fishA0";
      const [w, h] = this.sheet.sizes[id];
      const r = this.sheet.rects[id];
      const p3 = i * 3;
      const p2 = i * 2;
      const p4 = i * 4;
      this.fishPos[p3] = f.x;
      this.fishPos[p3 + 1] = f.y;
      this.fishPos[p3 + 2] = f.z;
      this.fishSize[p2] = w * unit;
      this.fishSize[p2 + 1] = h * unit;
      this.fishUv[p4] = r[0];
      this.fishUv[p4 + 1] = r[1];
      this.fishUv[p4 + 2] = r[2];
      this.fishUv[p4 + 3] = r[3];
      this.fishAlpha[i] = f.visible ? 0.72 * tintDim : 0;
      this.fishYaw[i] = Math.atan2(f.vz, f.vx);
    }

    const fGeom = this.fishMesh.geometry;
    (fGeom.getAttribute("aPos") as THREE.BufferAttribute).needsUpdate = true;
    (fGeom.getAttribute("aSize") as THREE.BufferAttribute).needsUpdate = true;
    (fGeom.getAttribute("aUv") as THREE.BufferAttribute).needsUpdate = true;
    (fGeom.getAttribute("aAlpha") as THREE.BufferAttribute).needsUpdate = true;
    (fGeom.getAttribute("aYaw") as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.billMesh.geometry.dispose();
    (this.billMesh.material as THREE.Material).dispose();
    this.fishMesh.geometry.dispose();
    (this.fishMesh.material as THREE.Material).dispose();
    this.sheet.texture.dispose();
  }
}
