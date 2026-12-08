/**
 * Height + normal maps for the designer's 2D sprites, so a renderer can light them as if
 * they had volume without touching the art.
 *
 * Height = dome profile of the distance to the silhouette, blended with per-part domes
 * whose "silhouettes" also include the designer's interior ink lines (head over body,
 * arms over belly: compositor layers are outlined) and, more weakly, material edges (fur
 * vs belly patch). Face features (eyes, blush, mouth, glints) never seed creases, so they
 * stay flat on the surface they sit on. Distances are exact Euclidean (two-pass
 * Felzenszwalb), the field is box-smoothed, and everything is translation-equivariant: a
 * frame that only bobs by a pixel gets the same normals shifted by that pixel (no shimmer).
 */
import { labAB, pack, unpack } from "./color";

export interface HeightNormalOptions {
  /** designer outline colour (packed RGBA); default: most common silhouette-edge colour */
  ink?: number;
  /** colours that are face features (eyes, nose, blush…): flat, never crease, never relit */
  flatColors?: readonly number[];
  /** distance (px) over which the dome rises to full height (default 9) */
  radius?: number;
  /** share of the per-part dome (interior ink lines as creases), 0..1 (default 0.55) */
  crease?: number;
  /** share of the per-material dome (colour-region edges), 0..1 (default 0.2) */
  materialCrease?: number;
  /** Lab a/b distance that counts as a different material (default 22) */
  materialDelta?: number;
  /** normal steepness (default 0.9 × radius) */
  strength?: number;
}

export interface SpriteHeightNormal {
  w: number;
  h: number;
  /** 0..1 per pixel (0 outside) */
  height: Float32Array;
  /** RGBA bytes, xyz = n·0.5+0.5 (x right, y up, z toward the viewer), a = 255 inside */
  normal: Uint8Array;
  /** 1 = feature pixel (eyes, mouth, blush, isolated ink): render unlit at base colour */
  feature: Uint8Array;
}

const INF = 1e20;

const labCache = new Map<number, [number, number, number]>();
function labOf(c: number): [number, number, number] {
  let v = labCache.get(c);
  if (!v) {
    v = labAB(unpack(c));
    if (labCache.size > 4096) labCache.clear();
    labCache.set(c, v);
  }
  return v;
}

/** 1-D squared distance transform (Felzenszwalb & Huttenlocher). */
function edt1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
}

interface DistScratch {
  W: number;
  H: number;
  grid: Float64Array;
  f: Float64Array;
  d: Float64Array;
  v: Int32Array;
  z: Float64Array;
}

const distScratchPool = new Map<string, DistScratch>();
function getDistScratch(w: number, h: number): DistScratch {
  const key = `${w}x${h}`;
  let s = distScratchPool.get(key);
  if (!s) {
    const W = w + 2;
    const H = h + 2;
    const n = Math.max(W, H);
    s = {
      W,
      H,
      grid: new Float64Array(W * H),
      f: new Float64Array(n),
      d: new Float64Array(n),
      v: new Int32Array(n),
      z: new Float64Array(n + 1),
    };
    if (distScratchPool.size > 16) distScratchPool.clear();
    distScratchPool.set(key, s);
  }
  return s;
}

function distanceFieldRegion(
  seed: Uint8Array,
  stride: number,
  x0: number,
  y0: number,
  bw: number,
  bh: number,
  borderSeeds: boolean,
  out: Float32Array
): Float32Array {
  const { W, H, grid, f, d, v, z } = getDistScratch(bw, bh);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const inside = x > 0 && y > 0 && x <= bw && y <= bh;
      grid[y * W + x] = inside ? (seed[(y0 + y - 1) * stride + (x0 + x - 1)] ? 0 : INF) : borderSeeds ? 0 : INF;
    }
  // columns: binary input, so a two-way linear scan gives the exact 1-D distances
  for (let x = 0; x < W; x++) {
    let last = -INF;
    for (let y = 0; y < H; y++) {
      if (grid[y * W + x] === 0) last = y;
      d[y] = y - last;
    }
    last = INF;
    for (let y = H - 1; y >= 0; y--) {
      if (grid[y * W + x] === 0) last = y;
      const k = Math.min(d[y], last - y);
      grid[y * W + x] = k >= INF / 2 ? INF : k * k;
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) f[x] = grid[y * W + x];
    edt1d(f, W, d, v, z);
    for (let x = 0; x < W; x++) grid[y * W + x] = d[x];
  }
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) out[(y0 + y) * stride + (x0 + x)] = Math.sqrt(grid[(y + 1) * W + x + 1]);
  return out;
}

/**
 * Euclidean distance from every pixel to the nearest seed. `borderSeeds`: the ring just
 * outside the image counts as seeds (the image edge is transparent).
 */
export function distanceField(seed: Uint8Array, w: number, h: number, borderSeeds: boolean): Float32Array {
  return distanceFieldRegion(seed, w, 0, 0, w, h, borderSeeds, new Float32Array(w * h));
}

function chamferFieldRegion(
  seed: Uint8Array,
  stride: number,
  x0: number,
  y0: number,
  bw: number,
  bh: number,
  fullW: number,
  fullH: number,
  d: Float32Array
): Float32Array {
  const D = 1.41421356;
  const x1 = x0 + bw - 1;
  const y1 = y0 + bh - 1;
  for (let y = y0; y <= y1; y++) {
    const row = y * stride;
    for (let x = x0; x <= x1; x++) {
      const i = row + x;
      const b = Math.min(x + 1, y + 1, fullW - x, fullH - y);
      d[i] = seed[i] ? 0 : b;
    }
  }
  for (let y = y0; y <= y1; y++) {
    const row = y * stride;
    for (let x = x0; x <= x1; x++) {
      const i = row + x;
      let v = d[i];
      if (x > x0 && d[i - 1] + 1 < v) v = d[i - 1] + 1;
      if (y > y0) {
        if (d[i - stride] + 1 < v) v = d[i - stride] + 1;
        if (x > x0 && d[i - stride - 1] + D < v) v = d[i - stride - 1] + D;
        if (x < x1 && d[i - stride + 1] + D < v) v = d[i - stride + 1] + D;
      }
      d[i] = v;
    }
  }
  for (let y = y1; y >= y0; y--) {
    const row = y * stride;
    for (let x = x1; x >= x0; x--) {
      const i = row + x;
      let v = d[i];
      if (x < x1 && d[i + 1] + 1 < v) v = d[i + 1] + 1;
      if (y < y1) {
        if (d[i + stride] + 1 < v) v = d[i + stride] + 1;
        if (x < x1 && d[i + stride + 1] + D < v) v = d[i + stride + 1] + D;
        if (x > x0 && d[i + stride - 1] + D < v) v = d[i + stride - 1] + D;
      }
      d[i] = v;
    }
  }
  return d;
}

/** 3×3 chamfer distance (1, √2), image border counts as seed. Translation-equivariant. */
export function chamferField(seed: Uint8Array, w: number, h: number): Float32Array {
  return chamferFieldRegion(seed, w, 0, 0, w, h, w, h, new Float32Array(w * h));
}

interface BuildHNScratch {
  px: Uint32Array;
  ring: Uint8Array;
  structural: Uint8Array;
  sil: Uint8Array;
  creaseSeed: Uint8Array;
  matSeed: Uint8Array;
  ab: Float32Array;
  dS: Float32Array;
  dC: Float32Array;
  dM: Float32Array;
  m: Float32Array;
  tmpH: Float32Array;
  tmpM: Float32Array;
  sumH: Float32Array;
  sumM: Float32Array;
  queue: Int32Array;
}

const hnScratchPool = new Map<number, BuildHNScratch>();
function getHNScratch(N: number): BuildHNScratch {
  let s = hnScratchPool.get(N);
  if (!s) {
    s = {
      px: new Uint32Array(N),
      ring: new Uint8Array(N),
      structural: new Uint8Array(N),
      sil: new Uint8Array(N),
      creaseSeed: new Uint8Array(N),
      matSeed: new Uint8Array(N),
      ab: new Float32Array(N * 2),
      dS: new Float32Array(N),
      dC: new Float32Array(N),
      dM: new Float32Array(N),
      m: new Float32Array(N),
      tmpH: new Float32Array(N),
      tmpM: new Float32Array(N),
      sumH: new Float32Array(N),
      sumM: new Float32Array(N),
      queue: new Int32Array(N),
    };
    if (hnScratchPool.size > 16) hnScratchPool.clear();
    hnScratchPool.set(N, s);
  }
  return s;
}

/** Most common colour among opaque pixels that touch transparency (the outline). */
export function detectInk(px: Uint32Array, w: number, h: number): number {
  const count = new Map<number, number>();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = px[y * w + x];
      if (!c) continue;
      const edge =
        x === 0 || y === 0 || x === w - 1 || y === h - 1 || !px[y * w + x - 1] || !px[y * w + x + 1] || !px[(y - 1) * w + x] || !px[(y + 1) * w + x];
      if (edge) count.set(c, (count.get(c) ?? 0) + 1);
    }
  let best = 0;
  let bestN = -1;
  for (const [c, n] of count) if (n > bestN || (n === bestN && c < best)) {
    best = c;
    bestN = n;
  }
  return best;
}

export function packSprite(rgba: ArrayLike<number>, w: number, h: number): Uint32Array {
  const px = new Uint32Array(w * h);
  for (let i = 0; i < w * h; i++) if (rgba[i * 4 + 3] >= 128) px[i] = pack(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
  return px;
}

export function buildSpriteHeightNormal(
  rgba: ArrayLike<number>,
  w: number,
  h: number,
  opts: HeightNormalOptions = {}
): SpriteHeightNormal {
  const N = w * h;
  const sc = getHNScratch(N);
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
        px[i] = ((rgba[o] | (rgba[o + 1] << 8) | (rgba[o + 2] << 16) | 0xff000000) >>> 0);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      } else {
        px[i] = 0;
      }
    }
  }
  const height = new Float32Array(N);
  const normal = new Uint8Array(N * 4);
  const feature = new Uint8Array(N);
  if (maxX < minX) return { w, h, height, normal, feature };

  const bx0 = Math.max(0, minX - 1);
  const bx1 = Math.min(w - 1, maxX + 1);
  const by0 = Math.max(0, minY - 1);
  const by1 = Math.min(h - 1, maxY + 1);
  const bw = bx1 - bx0 + 1;
  const bh = by1 - by0 + 1;

  const ink = opts.ink ?? detectInk(px, w, h);
  const flatSet = opts.flatColors && opts.flatColors.length > 0 ? new Set(opts.flatColors) : null;
  const R = opts.radius ?? 9;
  const a = opts.crease ?? 0.55;
  const b = opts.materialCrease ?? 0.2;
  const dMat = opts.materialDelta ?? 22;
  const S = opts.strength ?? 0.9 * R;

  // silhouette ring + structural ink (ink connected to outer outline) vs isolated ink within bbox
  const ring = sc.ring;
  const structural = sc.structural;
  const queue = sc.queue;
  let qLen = 0;
  for (let y = minY; y <= maxY; y++) {
    const row = y * w;
    for (let x = minX; x <= maxX; x++) {
      const i = row + x;
      const c = px[i];
      if (!c) {
        ring[i] = 0;
        structural[i] = 0;
        continue;
      }
      const isRing =
        x === 0 || x === w - 1 || y === 0 || y === h - 1 || !px[i - 1] || !px[i + 1] || !px[i - w] || !px[i + w];
      ring[i] = isRing ? 1 : 0;
      if (isRing && c === ink) {
        structural[i] = 1;
        queue[qLen++] = i;
      } else {
        structural[i] = 0;
      }
    }
  }
  for (let q = 0; q < qLen; q++) {
    const i = queue[q];
    const x = i % w;
    const y = (i / w) | 0;
    for (let dy = -1; dy <= 1; dy++) {
      const yy = y + dy;
      if (yy < minY || yy > maxY) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx;
        if (xx < minX || xx > maxX) continue;
        const j = yy * w + xx;
        if (structural[j] || px[j] !== ink) continue;
        structural[j] = 1;
        queue[qLen++] = j;
      }
    }
  }

  const sil = sc.sil;
  const creaseSeed = sc.creaseSeed;
  const matSeed = sc.matSeed;
  const ab = sc.ab;
  const m = sc.m;
  let lastC = 0;
  let lastL: [number, number, number] = [0, 0, 0];
  for (let y = by0; y <= by1; y++) {
    const row = y * w;
    for (let x = bx0; x <= bx1; x++) {
      const i = row + x;
      const c = px[i];
      if (c) {
        const feat = (c === ink && !structural[i]) || (flatSet !== null && flatSet.has(c)) ? 1 : 0;
        feature[i] = feat;
        sil[i] = 0;
        creaseSeed[i] = structural[i] && !ring[i] ? 1 : 0;
        matSeed[i] = 0;
        m[i] = 1;
        if (c !== lastC) {
          lastC = c;
          lastL = labOf(c);
        }
        ab[i * 2] = lastL[1];
        ab[i * 2 + 1] = lastL[2];
      } else {
        sil[i] = 1;
        creaseSeed[i] = 1;
        matSeed[i] = 1;
        m[i] = 0;
      }
    }
  }

  const d2 = dMat * dMat;
  for (let y = minY; y <= maxY; y++) {
    const row = y * w;
    for (let x = minX; x <= maxX; x++) {
      const i = row + x;
      const ci = px[i];
      if (ci === 0 || ci === ink || feature[i]) continue;
      if (x + 1 <= maxX) {
        const j = i + 1;
        const cj = px[j];
        if (cj !== 0 && cj !== ink && !feature[j]) {
          const da = ab[i * 2] - ab[j * 2];
          const db = ab[i * 2 + 1] - ab[j * 2 + 1];
          if (da * da + db * db > d2) matSeed[i] = matSeed[j] = 1;
        }
      }
      if (y + 1 <= maxY) {
        const j = i + w;
        const cj = px[j];
        if (cj !== 0 && cj !== ink && !feature[j]) {
          const da = ab[i * 2] - ab[j * 2];
          const db = ab[i * 2 + 1] - ab[j * 2 + 1];
          if (da * da + db * db > d2) matSeed[i] = matSeed[j] = 1;
        }
      }
    }
  }

  const dS = distanceFieldRegion(sil, w, bx0, by0, bw, bh, true, sc.dS);
  const dC = chamferFieldRegion(creaseSeed, w, bx0, by0, bw, bh, w, h, sc.dC);
  const dM = chamferFieldRegion(matSeed, w, bx0, by0, bw, bh, w, h, sc.dM);
  const dome = (d: number) => {
    const t = 1 - Math.min(d, R) / R;
    return Math.sqrt(Math.max(0, 1 - t * t));
  };

  for (let y = by0; y <= by1; y++) {
    const row = y * w;
    for (let x = bx0; x <= bx1; x++) {
      const i = row + x;
      if (!px[i]) {
        height[i] = 0;
        continue;
      }
      const s = dS[i];
      height[i] = (1 - a - b) * dome(s) + a * dome(Math.min(s, dC[i] + 0.5)) + b * dome(Math.min(s, dM[i] + 0.5));
    }
  }

  // smooth twice (opaque-only 3×3 mean, separable) across padded bbox
  const tmpH = sc.tmpH;
  const tmpM = sc.tmpM;
  const sumH = sc.sumH;
  const sumM = sc.sumM;
  for (let pass = 0; pass < 2; pass++) {
    for (let y = by0; y <= by1; y++) {
      const row = y * w;
      for (let x = bx0; x <= bx1; x++) {
        const i = row + x;
        let a1 = height[i] * m[i];
        let b1 = m[i];
        if (x > bx0) {
          a1 += height[i - 1] * m[i - 1];
          b1 += m[i - 1];
        }
        if (x < bx1) {
          a1 += height[i + 1] * m[i + 1];
          b1 += m[i + 1];
        }
        tmpH[i] = a1;
        tmpM[i] = b1;
      }
    }
    for (let y = by0; y <= by1; y++) {
      const row = y * w;
      for (let x = bx0; x <= bx1; x++) {
        const i = row + x;
        let a1 = tmpH[i];
        let b1 = tmpM[i];
        if (y > by0) {
          a1 += tmpH[i - w];
          b1 += tmpM[i - w];
        }
        if (y < by1) {
          a1 += tmpH[i + w];
          b1 += tmpM[i + w];
        }
        sumH[i] = a1;
        sumM[i] = b1;
        height[i] = px[i] ? a1 / b1 : 0;
      }
    }
  }

  for (let y = minY; y <= maxY; y++) {
    const row = y * w;
    for (let x = minX; x <= maxX; x++) {
      const i = row + x;
      if (!px[i]) continue;
      const hR = x + 1 < w && px[i + 1] ? height[i + 1] : 0;
      const hL = x - 1 >= 0 && px[i - 1] ? height[i - 1] : 0;
      const hD = y + 1 < h && px[i + w] ? height[i + w] : 0;
      const hU = y - 1 >= 0 && px[i - w] ? height[i - w] : 0;
      const gx = (hR - hL) * 0.5;
      const gy = (hD - hU) * 0.5; // image y grows downward
      let nx = -gx * S;
      let ny = gy * S;
      let nz = 1;
      const L = Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx /= L;
      ny /= L;
      nz /= L;
      const n4 = i * 4;
      normal[n4] = Math.round((nx * 0.5 + 0.5) * 255);
      normal[n4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normal[n4 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normal[n4 + 3] = 255;
    }
  }
  return { w, h, height, normal, feature };
}

/** Memo for per-frame maps: key by species/form/state/frame/facing (+ wearables). */
export class LitSpriteCache {
  private map = new Map<string, SpriteHeightNormal>();
  constructor(private readonly max = 512) {}
  get(key: string, make: () => SpriteHeightNormal): SpriteHeightNormal {
    const hit = this.map.get(key);
    if (hit) return hit;
    const v = make();
    if (this.map.size >= this.max) this.map.delete(this.map.keys().next().value as string);
    this.map.set(key, v);
    return v;
  }
  clear(): void {
    this.map.clear();
  }
  get size(): number {
    return this.map.size;
  }
}
