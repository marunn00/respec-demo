/**
 * Reference CPU shader for lit sprites (what the GPU version should do per pixel):
 * the pixel's designer colour picks its ramp row, the normal·light value picks the step
 * (deep / shadow / base / highlight) in flat bands with a thin 2×2 ordered-dither strip
 * where two bands meet, face features stay at the base step, and the outer ring uses the
 * selective outline. Night multiplies by a cool moonlight tint.
 */
import { pack, unpack } from "./color";
import type { SpriteHeightNormal } from "./heightNormal";
import { STEP_BASE, STEP_DEEP, STEP_HIGHLIGHT, STEP_SHADOW, type ShadeRamps } from "./ramps";

export interface ShadeOptions {
  /** light direction (x right, y up, z toward the viewer); normalised internally */
  light: [number, number, number];
  night?: boolean;
  /** selective outline colours (packed per pixel, 0 = none) */
  selout?: Uint32Array;
  /** band thresholds on n·l: [deep|shadow, shadow|base, base|highlight] */
  bands?: [number, number, number];
  /** half-width of the dither strip around each band edge (n·l units) */
  dither?: number;
}

const BAYER2 = [0.25, 0.75, 1, 0.5];
export const NIGHT_TINT: [number, number, number] = [0.64, 0.69, 0.88];

export function shadeSpriteCPU(
  rgba: ArrayLike<number>,
  w: number,
  h: number,
  hn: SpriteHeightNormal,
  ramps: ShadeRamps,
  opts: ShadeOptions
): Uint8ClampedArray {
  const [t0, t1, t2] = opts.bands ?? [-0.1, 0.32, 0.88];
  const strip = opts.dither ?? 0.02;
  let [lx, ly, lz] = opts.light;
  const L = Math.hypot(lx, ly, lz) || 1;
  lx /= L;
  ly /= L;
  lz /= L;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (rgba[i * 4 + 3] < 128) continue;
      const c = pack(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
      let col: number;
      if (opts.selout && opts.selout[i]) col = opts.selout[i];
      else {
        const pi = ramps.index.get(c);
        if (pi === undefined || hn.feature[i]) col = c;
        else {
          const nx = hn.normal[i * 4] / 127.5 - 1;
          const ny = hn.normal[i * 4 + 1] / 127.5 - 1;
          const nz = hn.normal[i * 4 + 2] / 127.5 - 1;
          let v = nx * lx + ny * ly + nz * lz;
          // dither only in a thin strip around each band edge
          const bay = BAYER2[(y & 1) * 2 + (x & 1)] - 0.5;
          for (const t of [t0, t1, t2]) if (Math.abs(v - t) < strip) v = t + bay * strip * 2;
          const step = v >= t2 ? STEP_HIGHLIGHT : v >= t1 ? STEP_BASE : v >= t0 ? STEP_SHADOW : STEP_DEEP;
          col = ramps.step(pi, step);
        }
      }
      let [r, g, b] = unpack(col);
      if (opts.night) {
        r *= NIGHT_TINT[0];
        g *= NIGHT_TINT[1];
        b *= NIGHT_TINT[2];
      }
      out[i * 4] = r;
      out[i * 4 + 1] = g;
      out[i * 4 + 2] = b;
      out[i * 4 + 3] = 255;
    }
  return out;
}
