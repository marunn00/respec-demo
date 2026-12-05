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

/**
 * Euclidean distance from every pixel to the nearest seed. `borderSeeds`: the ring just
 * outside the image counts as seeds (the image edge is transparent).
 */
export function distanceField(seed: Uint8Array, w: number, h: number, borderSeeds: boolean): Float32Array {
  const W = w + 2;
  const H = h + 2;
  const grid = new Float64Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const inside = x > 0 && y > 0 && x <= w && y <= h;
      grid[y * W + x] = inside ? (seed[(y - 1) * w + (x - 1)] ? 0 : INF) : borderSeeds ? 0 : INF;
    }
  const n = Math.max(W, H);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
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
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = Math.sqrt(grid[(y + 1) * W + x + 1]);
  return out;
}

/** 3×3 chamfer distance (1, √2), image border counts as seed. Translation-equivariant. */
export function chamferField(seed: Uint8Array, w: number, h: number): Float32Array {
  const D = 1.41421356;
  const d = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) d[i] = seed[i] ? 0 : 1e9;
  // border: distance to the ring just outside the image
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const b = Math.min(x + 1, y + 1, w - x, h - y);
      const i = y * w + x;
      if (b < d[i]) d[i] = b;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let v = d[i];
      if (x > 0 && d[i - 1] + 1 < v) v = d[i - 1] + 1;
      if (y > 0) {
        if (d[i - w] + 1 < v) v = d[i - w] + 1;
        if (x > 0 && d[i - w - 1] + D < v) v = d[i - w - 1] + D;
        if (x < w - 1 && d[i - w + 1] + D < v) v = d[i - w + 1] + D;
      }
      d[i] = v;
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      let v = d[i];
      if (x < w - 1 && d[i + 1] + 1 < v) v = d[i + 1] + 1;
      if (y < h - 1) {
        if (d[i + w] + 1 < v) v = d[i + w] + 1;
        if (x < w - 1 && d[i + w + 1] + D < v) v = d[i + w + 1] + D;
        if (x > 0 && d[i + w - 1] + D < v) v = d[i + w - 1] + D;
      }
      d[i] = v;
    }
  return d;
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
  const px = packSprite(rgba, w, h);
  const ink = opts.ink ?? detectInk(px, w, h);
  const flatSet = new Set(opts.flatColors ?? []);
  const R = opts.radius ?? 9;
  const a = opts.crease ?? 0.55;
  const b = opts.materialCrease ?? 0.2;
  const dMat = opts.materialDelta ?? 22;
  const S = opts.strength ?? 0.9 * R;
  const opaque = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && px[y * w + x] !== 0;

  // silhouette ring + structural ink (ink connected to the outer outline) vs isolated ink
  const ring = new Uint8Array(N);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (px[y * w + x] && (!opaque(x - 1, y) || !opaque(x + 1, y) || !opaque(x, y - 1) || !opaque(x, y + 1))) ring[y * w + x] = 1;
  const structural = new Uint8Array(N);
  const queue: number[] = [];
  for (let i = 0; i < N; i++)
    if (ring[i] && px[i] === ink) {
      structural[i] = 1;
      queue.push(i);
    }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    const x = i % w;
    const y = (i / w) | 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx;
        const yy = y + dy;
        if (!opaque(xx, yy)) continue;
        const j = yy * w + xx;
        if (structural[j] || px[j] !== ink) continue;
        structural[j] = 1;
        queue.push(j);
      }
  }
  const feature = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (px[i] && ((px[i] === ink && !structural[i]) || flatSet.has(px[i]))) feature[i] = 1;

  // seeds
  const sil = new Uint8Array(N);
  for (let i = 0; i < N; i++) sil[i] = px[i] ? 0 : 1;
  const creaseSeed = new Uint8Array(sil);
  for (let i = 0; i < N; i++) if (structural[i] && !ring[i]) creaseSeed[i] = 1;
  const matSeed = new Uint8Array(sil);
  const ab = new Float32Array(N * 2);
  let lastC = 0;
  let lastL: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < N; i++)
    if (px[i]) {
      if (px[i] !== lastC) {
        lastC = px[i];
        lastL = labOf(lastC);
      }
      ab[i * 2] = lastL[1];
      ab[i * 2 + 1] = lastL[2];
    }
  const plain = (i: number) => px[i] !== 0 && px[i] !== ink && !feature[i];
  const d2 = dMat * dMat;
  const matEdge = (i: number, j: number) => {
    if (!plain(j)) return;
    const da = ab[i * 2] - ab[j * 2];
    const db = ab[i * 2 + 1] - ab[j * 2 + 1];
    // both sides seed: symmetric and translation-safe
    if (da * da + db * db > d2) matSeed[i] = matSeed[j] = 1;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!plain(i)) continue;
      if (x + 1 < w) matEdge(i, i + 1);
      if (y + 1 < h) matEdge(i, i + w);
    }
  // silhouette distance exact; crease/material distances only shape the inner domes, a
  // chamfer approximation is plenty there and several times cheaper
  const dS = distanceField(sil, w, h, true);
  const dC = chamferField(creaseSeed, w, h);
  const dM = chamferField(matSeed, w, h);
  const dome = (d: number) => {
    const t = 1 - Math.min(d, R) / R;
    return Math.sqrt(Math.max(0, 1 - t * t));
  };

  const height = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    if (!px[i]) continue;
    const s = dS[i];
    height[i] = (1 - a - b) * dome(s) + a * dome(Math.min(s, dC[i] + 0.5)) + b * dome(Math.min(s, dM[i] + 0.5));
  }
  // smooth twice (opaque-only 3×3 mean, separable) for stable, shimmer-free normals
  const m = new Float32Array(N);
  for (let i = 0; i < N; i++) m[i] = px[i] ? 1 : 0;
  const tmpH = new Float32Array(N);
  const tmpM = new Float32Array(N);
  const sumH = new Float32Array(N);
  const sumM = new Float32Array(N);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        let a1 = height[i] * m[i];
        let b1 = m[i];
        if (x > 0) {
          a1 += height[i - 1] * m[i - 1];
          b1 += m[i - 1];
        }
        if (x < w - 1) {
          a1 += height[i + 1] * m[i + 1];
          b1 += m[i + 1];
        }
        tmpH[i] = a1;
        tmpM[i] = b1;
      }
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        let a1 = tmpH[i];
        let b1 = tmpM[i];
        if (y > 0) {
          a1 += tmpH[i - w];
          b1 += tmpM[i - w];
        }
        if (y < h - 1) {
          a1 += tmpH[i + w];
          b1 += tmpM[i + w];
        }
        sumH[i] = a1;
        sumM[i] = b1;
      }
    for (let i = 0; i < N; i++) height[i] = px[i] ? sumH[i] / sumM[i] : 0;
  }

  const hAt = (x: number, y: number) => (opaque(x, y) ? height[y * w + x] : 0);
  const normal = new Uint8Array(N * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!px[i]) continue;
      const gx = (hAt(x + 1, y) - hAt(x - 1, y)) / 2;
      const gy = (hAt(x, y + 1) - hAt(x, y - 1)) / 2; // image y grows downward
      let nx = -gx * S;
      let ny = gy * S;
      let nz = 1;
      const L = Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx /= L;
      ny /= L;
      nz /= L;
      normal[i * 4] = Math.round((nx * 0.5 + 0.5) * 255);
      normal[i * 4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normal[i * 4 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normal[i * 4 + 3] = 255;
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
