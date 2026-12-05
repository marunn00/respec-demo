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
  buildLitSetFromSprites,
  composePetLitSprites,
  GRID_SIZE,
  litFrameKey,
  petFeatureColors,
  petInkColor,
  type AnimState,
  type Facing8,
  type LitFrame,
  type PetGenome,
  type PetLitSet,
  type PetWearables,
} from "@respec/pixel-engine";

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

  /** Textures for a displayed frame, or null when it has no lit maps (3/4 diagonals). */
  frame(state: AnimState, idx: number, facing: Facing8, blink: boolean): LitFrameTextures | null {
    const mirror = facing === "left";
    const lf = mirror ? "right" : facing;
    if (lf !== "front" && lf !== "back" && lf !== "right") return null;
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
