/**
 * Selective outline ("selout"): the designer's outer ink ring keeps its shape, but each ink
 * pixel takes a darkened, hue-shifted version of the colour just inside it instead of one
 * flat dark ink. Following codixel, the side facing the light gets the ramp's shadow step
 * and the other sides its deep step (pushed a little darker), never black. Interior ink
 * lines (eyes, mouth, part creases) are left as drawn.
 */
import { hslToRgb, luma, pack, rgbToHsl, unpack } from "./color";
import { detectInk, packSprite } from "./heightNormal";
import { buildShadeRamps, STEP_DEEP, STEP_SHADOW, type ShadeRamps } from "./ramps";

const rampCache = new Map<number, ShadeRamps>();
/** one colour's ramp step, memoised (ramps are pure functions of the colour) */
function rampStep(c: number, step: number): number {
  let r = rampCache.get(c);
  if (!r) {
    r = buildShadeRamps([c]);
    if (rampCache.size > 4096) rampCache.clear();
    rampCache.set(c, r);
  }
  return r.step(0, step);
}

export interface SelOutOptions {
  /** designer outline colour (packed); default: detected from the silhouette edge */
  ink?: number;
  /** where the light comes from, image space (x right, y down); default top-left */
  light?: [number, number];
}

export interface SelOutResult {
  /** sprite with the outer ink ring recoloured */
  rgba: Uint8ClampedArray;
  /** packed outline colour per pixel (0 = not an outer outline pixel) */
  outline: Uint32Array;
  /** number of recoloured pixels */
  count: number;
}

const selLitCache = new Map<number, number>();
const selDarkCache = new Map<number, number>();

function resolveSeloutColor(interiorColor: number, lit: boolean): number {
  const cache = lit ? selLitCache : selDarkCache;
  const hit = cache.get(interiorColor);
  if (hit !== undefined) return hit;
  let c = unpack(rampStep(interiorColor, lit ? STEP_SHADOW : STEP_DEEP));
  if (!lit) {
    const [hh, ss, l] = rgbToHsl(c);
    c = hslToRgb(hh, Math.min(1, ss * 1.05), l * 0.82);
  }
  if (luma(c) >= luma(unpack(interiorColor))) {
    const [hh, ss, l] = rgbToHsl(c);
    c = hslToRgb(hh, ss, l * 0.7);
  }
  const packed = pack(c[0], c[1], c[2]);
  if (cache.size > 4096) cache.clear();
  cache.set(interiorColor, packed);
  return packed;
}

interface SelOutScratch {
  px: Uint32Array;
  ring: Uint8Array;
  src: Uint32Array;
  queue: Int32Array;
}

const selScratchPool = new Map<number, SelOutScratch>();
function getSelScratch(N: number): SelOutScratch {
  let s = selScratchPool.get(N);
  if (!s) {
    s = {
      px: new Uint32Array(N),
      ring: new Uint8Array(N),
      src: new Uint32Array(N),
      queue: new Int32Array(N),
    };
    if (selScratchPool.size > 16) selScratchPool.clear();
    selScratchPool.set(N, s);
  }
  return s;
}

export function buildSelOut(rgba: ArrayLike<number>, w: number, h: number, opts: SelOutOptions = {}): SelOutResult {
  const N = w * h;
  const sc = getSelScratch(N);
  const px = sc.px;
  let minX = w;
  let maxX = -1;
  let minY = h;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      const o = i * 4;
      if (rgba[o + 3] >= 128) {
        px[i] = pack(rgba[o], rgba[o + 1], rgba[o + 2]);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      } else {
        px[i] = 0;
      }
    }
  }
  const out =
    rgba instanceof Uint8ClampedArray && rgba.length === N * 4
      ? new Uint8ClampedArray(rgba)
      : (() => {
          const buf = new Uint8ClampedArray(N * 4);
          for (let i = 0; i < N * 4; i++) buf[i] = rgba[i];
          return buf;
        })();
  const outline = new Uint32Array(N);
  if (maxX < minX) return { rgba: out, outline, count: 0 };

  const ink = opts.ink ?? detectInk(px, w, h);
  const [lx0, ly0] = opts.light ?? [-1, -1];
  const ll = Math.hypot(lx0, ly0) || 1;
  const lx = lx0 / ll;
  const ly = ly0 / ll;

  const ring = sc.ring;
  const src = sc.src;
  const queue = sc.queue;
  let qLen = 0;
  for (let y = minY; y <= maxY; y++) {
    const row = y * w;
    for (let x = minX; x <= maxX; x++) {
      const i = row + x;
      const c = px[i];
      if (!c) {
        ring[i] = 0;
        src[i] = 0;
        continue;
      }
      if (c === ink) {
        ring[i] =
          x === 0 ||
          x === w - 1 ||
          y === 0 ||
          y === h - 1 ||
          !px[i - 1] ||
          !px[i + 1] ||
          !px[i - w] ||
          !px[i + w]
            ? 1
            : 0;
        src[i] = 0;
      } else {
        ring[i] = 0;
        src[i] = c;
        queue[qLen++] = i;
      }
    }
  }

  for (let q = 0; q < qLen; q++) {
    const i = queue[q];
    const scCol = src[i];
    const x = i % w;
    const y = (i / w) | 0;
    if (x + 1 <= maxX) {
      const j = i + 1;
      if (px[j] && !src[j]) {
        src[j] = scCol;
        queue[qLen++] = j;
      }
    }
    if (x - 1 >= minX) {
      const j = i - 1;
      if (px[j] && !src[j]) {
        src[j] = scCol;
        queue[qLen++] = j;
      }
    }
    if (y + 1 <= maxY) {
      const j = i + w;
      if (px[j] && !src[j]) {
        src[j] = scCol;
        queue[qLen++] = j;
      }
    }
    if (y - 1 >= minY) {
      const j = i - w;
      if (px[j] && !src[j]) {
        src[j] = scCol;
        queue[qLen++] = j;
      }
    }
  }

  let count = 0;
  for (let y = minY; y <= maxY; y++) {
    const row = y * w;
    for (let x = minX; x <= maxX; x++) {
      const i = row + x;
      if (!ring[i] || !src[i]) continue;
      let ox = 0;
      let oy = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const xx = x + dx;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h || !px[yy * w + xx]) {
            ox += dx;
            oy += dy;
          }
        }
      }
      const lit = ox * lx + oy * ly > 0.35 * Math.sqrt(ox * ox + oy * oy);
      const col = resolveSeloutColor(src[i], lit);
      outline[i] = col;
      const o = i * 4;
      out[o] = col & 255;
      out[o + 1] = (col >>> 8) & 255;
      out[o + 2] = (col >>> 16) & 255;
      count++;
    }
  }
  return { rgba: out, outline, count };
}
