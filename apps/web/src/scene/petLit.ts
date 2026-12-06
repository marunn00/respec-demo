/**
 * GPU side of W6's lit sprites (pixel-engine/src/lit): per pet, one shared hue-shift ramp LUT
 * and, per animation frame, two small data textures the sprite shader reads:
 *   A = normal.xyz (sprite space: x right, y up, z toward the viewer) + kind in alpha
 *       (0 = shaded through the ramp, 128 = face feature: flat base colour, 255 = selout ring)
 *   B = selective-outline colour (rgb, sRGB) + palette index in alpha (ramp LUT row)
 * Left facings reuse the right maps mirrored with normal.x negated (as W6 specifies).
 * The CPU reference is shadeSpriteCPU; `shadeLitPixel` below mirrors the shader per pixel.
 */
import * as THREE from "three";
import {
  ATLAS_CELL_COUNT,
  ATLAS_CELL_SIZE,
  ATLAS_COLS,
  ATLAS_FRAMES_PER_FACING,
  ATLAS_H,
  ATLAS_ROWS,
  ATLAS_W,
  atlasCellIndex,
  atlasCellRect,
  buildLitSetFromSprites,
  composePetLitSprites,
  GRID_SIZE,
  litFrameKey,
  packPetLitAtlasData,
  petFeatureColors,
  petInkColor,
  type AnimState,
  type Facing8,
  type LitFacing,
  type LitFrame,
  type PackedPetLitAtlas,
  type PetGenome,
  type PetLitSet,
  type PetWearables,
} from "@respec/pixel-engine";
import type {
  PetLitWorkerError,
  PetLitWorkerRequest,
  PetLitWorkerResponse,
} from "./village/petLitWorker";

export {
  ATLAS_CELL_COUNT,
  ATLAS_CELL_SIZE,
  ATLAS_COLS,
  ATLAS_FRAMES_PER_FACING,
  ATLAS_H,
  ATLAS_ROWS,
  ATLAS_W,
  atlasCellIndex,
  atlasCellRect,
  packPetLitAtlasData,
  type LitFacing,
  type PackedPetLitAtlas,
};

export const KIND_SHADED = 0;
export const KIND_FEATURE = 128;
export const KIND_SELOUT = 255;

/** W6 band thresholds on n·l and the dither half-width (narrowed from W6's 0.02: reads as noise). */
export const LIT_BANDS: [number, number, number] = [-0.1, 0.32, 0.88];
export const LIT_DITHER = 0.008;
/** colours brighter than this (luma 0..1) never dither */
export const LIT_PALE_LUMA = 0.75;
const BAYER2 = [0.25, 0.75, 1, 0.5];

/**
 * Ramp step for a lit pixel (0 deep, 1 shadow, 2 base, 3 highlight); x,y = sprite px for the
 * dither. Mirrors the shader: no dither at highlight↔base, on pale colours or next to features.
 */
export function litStep(
  ndotl: number,
  x: number,
  y: number,
  opts: { luma?: number; nearFeature?: boolean } = {}
): 0 | 1 | 2 | 3 {
  const [t0, t1, t2] = LIT_BANDS;
  let v = ndotl;
  const canDither = (opts.luma ?? 0) <= LIT_PALE_LUMA && !opts.nearFeature;
  if (canDither) {
    const bay = BAYER2[(y & 1) * 2 + (x & 1)] - 0.5;
    for (const t of [t0, t1]) if (Math.abs(v - t) < LIT_DITHER) v = t + bay * LIT_DITHER * 2;
  }
  return v >= t2 ? 3 : v >= t1 ? 2 : v >= t0 ? 1 : 0;
}

export interface LitFrameTextures {
  a: Uint8Array;
  b: Uint8Array;
}

/** Pack one LitFrame into the two shader textures (rows flipped: texture v=0 is the bottom row). */
export function packLitFrame(f: LitFrame, mirror: boolean): LitFrameTextures {
  const N = GRID_SIZE;
  const a = new Uint8Array(N * N * 4);
  const b = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const sx = mirror ? N - 1 - x : x;
      const si = y * N + sx;
      const di = (N - 1 - y) * N + x;
      if (f.rgba[si * 4 + 3] < 128) continue;
      const n = f.maps.normal;
      a[di * 4] = mirror ? 255 - n[si * 4] : n[si * 4];
      a[di * 4 + 1] = n[si * 4 + 1];
      a[di * 4 + 2] = n[si * 4 + 2];
      const sel = f.selout[si];
      a[di * 4 + 3] = sel ? KIND_SELOUT : f.maps.feature[si] ? KIND_FEATURE : KIND_SHADED;
      if (sel) {
        // pixel-engine/lit/color.pack: r | g<<8 | b<<16 | a<<24
        b[di * 4] = sel & 255;
        b[di * 4 + 1] = (sel >>> 8) & 255;
        b[di * 4 + 2] = (sel >>> 16) & 255;
      }
      b[di * 4 + 3] = f.index[si];
    }
  return { a, b };
}

function nearestData(data: Uint8Array, w: number, h: number, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Lit data for one pet look (genome + wearables), shared by every actor showing it. */
export class PetLitProvider {
  readonly set: PetLitSet;
  readonly rampTexture: THREE.DataTexture;
  readonly rampRows: number;
  private packed = new Map<string, LitFrameTextures>();

  constructor(private readonly genome: PetGenome, private readonly wearables: PetWearables) {
    this.set = buildLitSetFromSprites(composePetLitSprites(genome, wearables), {
      ink: petInkColor(genome),
      flatColors: petFeatureColors(genome),
    });
    const r = this.set.ramps;
    this.rampTexture = nearestData(new Uint8Array(r.texture), r.width, r.height, true);
    this.rampRows = r.height;
  }

  /** Textures for any 8-way facing (left / front_left / back_left mirror their right counterparts). */
  frame(state: AnimState, idx: number, facing: Facing8, blink: boolean): LitFrameTextures | null {
    const mirror = facing === "left" || facing === "front_left" || facing === "back_left";
    const lf: Facing8 =
      facing === "left"
        ? "right"
        : facing === "front_left"
          ? "front_right"
          : facing === "back_left"
            ? "back_right"
            : facing;
    if (lf !== "front" && lf !== "back" && lf !== "right" && lf !== "front_right" && lf !== "back_right") {
      return null;
    }
    const key = litFrameKey(this.genome, this.wearables, state, idx, lf, blink && state === "idle");
    const cacheKey = `${key}|${mirror ? "m" : ""}`;
    let p = this.packed.get(cacheKey);
    if (!p) {
      const f = this.set.frames.get(key) ?? this.set.frames.get(litFrameKey(this.genome, this.wearables, state, idx, lf, false));
      if (!f) return null;
      p = packLitFrame(f, mirror);
      this.packed.set(cacheKey, p);
    }
    return p;
  }

  makeFrameTextures(): { a: THREE.DataTexture; b: THREE.DataTexture } {
    const N = GRID_SIZE;
    return { a: nearestData(new Uint8Array(N * N * 4), N, N, false), b: nearestData(new Uint8Array(N * N * 4), N, N, true) };
  }
}

const providers = new Map<string, PetLitProvider>();

/** Cached per look; building is ~45 ms per pet (compose 48 frames + maps + ramps). */
export function getPetLitProvider(genome: PetGenome, wearables: PetWearables): PetLitProvider {
  const key = JSON.stringify([genome, wearables]);
  let p = providers.get(key);
  if (!p) {
    p = new PetLitProvider(genome, wearables);
    if (providers.size > 24) providers.delete(providers.keys().next().value as string);
    providers.set(key, p);
  }
  return p;
}

/* ───────────────────────── Single-upload per-pet GPU Atlas + Worker ───────────────────────── */

export interface PetLitAtlas {
  readonly lookKey: string;
  readonly width: number;
  readonly height: number;
  readonly colorTexture: THREE.DataTexture;
  readonly litATexture: THREE.DataTexture;
  readonly litBTexture: THREE.DataTexture;
  readonly rampTexture: THREE.DataTexture;
  readonly rampRows: number;
  readonly topRatios: Float32Array;
  readonly widthRatios: Float32Array;
  readonly bottomRatios: Float32Array;
  dispose(): void;
}

export interface PetLitPerfStats {
  atlasBuilds: number;
  workerBuilds: number;
  syncBuilds: number;
  mainThreadBuildMs: number;
  cachedAtlases: number;
  inFlightJobs: number;
  frameSwitches: number;
  texUploads: number;
}

const atlasCache = new Map<string, PetLitAtlas>();
const pendingJobs = new Map<
  string,
  {
    jobId: number;
    genome: PetGenome;
    wearables: PetWearables;
    callbacks: Array<(atlas: PetLitAtlas) => void>;
  }
>();

const perfMetrics = {
  atlasBuilds: 0,
  workerBuilds: 0,
  syncBuilds: 0,
  mainThreadBuildMs: 0,
  frameSwitches: 0,
  texUploads: 0,
};

let nextJobId = 1;
let sharedWorker: Worker | null = null;
let workerDisabled = false;

export function petLookKey(genome: PetGenome, wearables: PetWearables): string {
  return JSON.stringify([genome, wearables]);
}

export function buildPetLitAtlasFromPacked(lookKey: string, packed: PackedPetLitAtlas): PetLitAtlas {
  const colorTexture = nearestData(packed.color, packed.width, packed.height, true);
  const litATexture = nearestData(packed.litA, packed.width, packed.height, false);
  const litBTexture = nearestData(packed.litB, packed.width, packed.height, true);
  const rampTexture = nearestData(packed.ramp, packed.rampWidth, packed.rampRows, true);

  let disposed = false;
  return {
    lookKey,
    width: packed.width,
    height: packed.height,
    colorTexture,
    litATexture,
    litBTexture,
    rampTexture,
    rampRows: packed.rampRows,
    topRatios: packed.topRatios,
    widthRatios: packed.widthRatios,
    bottomRatios: packed.bottomRatios,
    dispose() {
      if (disposed) return;
      disposed = true;
      colorTexture.dispose();
      litATexture.dispose();
      litBTexture.dispose();
      rampTexture.dispose();
    },
  };
}

function cacheAtlas(lookKey: string, atlas: PetLitAtlas): PetLitAtlas {
  const existing = atlasCache.get(lookKey);
  if (existing) {
    atlasCache.delete(lookKey);
    atlasCache.set(lookKey, existing);
    return existing;
  }
  if (atlasCache.size >= 24) {
    const oldestKey = atlasCache.keys().next().value as string | undefined;
    if (oldestKey) atlasCache.delete(oldestKey);
  }
  atlasCache.set(lookKey, atlas);
  return atlas;
}

export function buildPetLitAtlasSync(genome: PetGenome, wearables: PetWearables): PetLitAtlas {
  const key = petLookKey(genome, wearables);
  const hit = atlasCache.get(key);
  if (hit) return hit;

  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const packed = packPetLitAtlasData(genome, wearables);
  const dt = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
  perfMetrics.atlasBuilds++;
  perfMetrics.syncBuilds++;
  perfMetrics.mainThreadBuildMs += dt;

  const atlas = cacheAtlas(key, buildPetLitAtlasFromPacked(key, packed));
  return atlas;
}

function completePending(key: string, atlas: PetLitAtlas): void {
  const job = pendingJobs.get(key);
  if (!job) return;
  pendingJobs.delete(key);
  for (const cb of job.callbacks) cb(atlas);
}

function runFallbackAsync(key: string): void {
  queueMicrotask(() => {
    const job = pendingJobs.get(key);
    if (!job) return;
    const atlas = buildPetLitAtlasSync(job.genome, job.wearables);
    completePending(key, atlas);
  });
}

function ensureWorker(): Worker | null {
  if (workerDisabled || typeof Worker === "undefined") return null;
  if (sharedWorker) return sharedWorker;
  try {
    const worker = new Worker(new URL("./village/petLitWorker.ts", import.meta.url), {
      type: "module",
    });
    worker.addEventListener("message", (ev: MessageEvent<PetLitWorkerResponse | PetLitWorkerError>) => {
      const msg = ev.data;
      if (!msg || typeof msg.lookKey !== "string") return;
      if (!msg.ok) {
        const job = pendingJobs.get(msg.lookKey);
        if (job) {
          const atlas = buildPetLitAtlasSync(job.genome, job.wearables);
          completePending(msg.lookKey, atlas);
        }
        return;
      }
      perfMetrics.atlasBuilds++;
      perfMetrics.workerBuilds++;
      const atlas = cacheAtlas(msg.lookKey, buildPetLitAtlasFromPacked(msg.lookKey, msg.atlas));
      completePending(msg.lookKey, atlas);
    });
    worker.addEventListener("error", () => {
      workerDisabled = true;
      sharedWorker = null;
      for (const key of pendingJobs.keys()) runFallbackAsync(key);
    });
    sharedWorker = worker;
    return worker;
  } catch {
    workerDisabled = true;
    return null;
  }
}

/**
 * Returns the cached GPU atlas immediately if already built; otherwise queues an off-thread
 * worker job (deduplicated per pet look) and invokes `onReady` when the atlas is uploaded.
 */
export function requestPetLitAtlas(
  genome: PetGenome,
  wearables: PetWearables,
  onReady?: (atlas: PetLitAtlas) => void
): PetLitAtlas | null {
  const key = petLookKey(genome, wearables);
  const cached = atlasCache.get(key);
  if (cached) {
    // refresh LRU position
    atlasCache.delete(key);
    atlasCache.set(key, cached);
    return cached;
  }

  let job = pendingJobs.get(key);
  if (job) {
    if (onReady) job.callbacks.push(onReady);
    return null;
  }

  const jobId = nextJobId++;
  job = {
    jobId,
    genome,
    wearables,
    callbacks: onReady ? [onReady] : [],
  };
  pendingJobs.set(key, job);

  const worker = ensureWorker();
  if (worker) {
    const req: PetLitWorkerRequest = { jobId, lookKey: key, genome, wearables };
    worker.postMessage(req);
  } else {
    runFallbackAsync(key);
  }
  return null;
}

export function recordFrameSwitch(uploadedTexture: boolean): void {
  perfMetrics.frameSwitches++;
  if (uploadedTexture) perfMetrics.texUploads++;
}

export function getPetLitPerfStats(): PetLitPerfStats {
  return {
    ...perfMetrics,
    mainThreadBuildMs: +perfMetrics.mainThreadBuildMs.toFixed(2),
    cachedAtlases: atlasCache.size,
    inFlightJobs: pendingJobs.size,
  };
}

export function resetPetLitPerfStats(): void {
  perfMetrics.atlasBuilds = 0;
  perfMetrics.workerBuilds = 0;
  perfMetrics.syncBuilds = 0;
  perfMetrics.mainThreadBuildMs = 0;
  perfMetrics.frameSwitches = 0;
  perfMetrics.texUploads = 0;
}

if (typeof window !== "undefined") {
  (window as unknown as Record<string, unknown>).__fe2aPerf = {
    get stats() {
      return getPetLitPerfStats();
    },
    reset: resetPetLitPerfStats,
  };
}
