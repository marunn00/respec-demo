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

export function buildSelOut(rgba: ArrayLike<number>, w: number, h: number, opts: SelOutOptions = {}): SelOutResult {
  const N = w * h;
  const px = packSprite(rgba, w, h);
  const ink = opts.ink ?? detectInk(px, w, h);
  const [lx0, ly0] = opts.light ?? [-1, -1];
  const ll = Math.hypot(lx0, ly0) || 1;
  const lx = lx0 / ll;
  const ly = ly0 / ll;
  const opaque = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && px[y * w + x] !== 0;

  // outer ink ring
  const ring = new Uint8Array(N);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (px[i] === ink && px[i] && (!opaque(x - 1, y) || !opaque(x + 1, y) || !opaque(x, y - 1) || !opaque(x, y + 1))) ring[i] = 1;
    }
  // nearest interior (non-ink) colour, multi-source BFS through opaque pixels
  const src = new Uint32Array(N);
  const queue: number[] = [];
  for (let i = 0; i < N; i++)
    if (px[i] && px[i] !== ink) {
      src[i] = px[i];
      queue.push(i);
    }
  const visit = (i: number, xx: number, yy: number) => {
    if (!opaque(xx, yy)) return;
    const j = yy * w + xx;
    if (src[j]) return;
    src[j] = src[i];
    queue.push(j);
  };
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    const x = i % w;
    const y = (i / w) | 0;
    visit(i, x + 1, y);
    visit(i, x - 1, y);
    visit(i, x, y + 1);
    visit(i, x, y - 1);
  }

  const out = new Uint8ClampedArray(N * 4);
  for (let i = 0; i < N * 4; i++) out[i] = rgba[i];
  const outline = new Uint32Array(N);
  let count = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!ring[i] || !src[i]) continue;
      // outward direction: toward transparent neighbours
      let ox = 0;
      let oy = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++)
          if ((dx || dy) && !opaque(x + dx, y + dy)) {
            ox += dx;
            oy += dy;
          }
      const lit = ox * lx + oy * ly > 0.35 * Math.sqrt(ox * ox + oy * oy);
      let c = unpack(rampStep(src[i], lit ? STEP_SHADOW : STEP_DEEP));
      if (!lit) {
        const [hh, ss, l] = rgbToHsl(c);
        c = hslToRgb(hh, Math.min(1, ss * 1.05), l * 0.82);
      }
      // always darker than the colour it outlines
      if (luma(c) >= luma(unpack(src[i]))) {
        const [hh, ss, l] = rgbToHsl(c);
        c = hslToRgb(hh, ss, l * 0.7);
      }
      outline[i] = pack(c[0], c[1], c[2]);
      out[i * 4] = c[0];
      out[i * 4 + 1] = c[1];
      out[i * 4 + 2] = c[2];
      count++;
    }
  return { rgba: out, outline, count };
}
