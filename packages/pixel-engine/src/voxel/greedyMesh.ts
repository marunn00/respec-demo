/**
 * Greedy meshers for painted voxel models.
 *
 *  - `greedyMesh`: exposed faces become quads merged only across neighbours with identical
 *    (colour, alt colour); colours are per vertex. Simple, but the sprite's shading limits
 *    merging (≈5–10k triangles per pet).
 *  - `greedyMeshAtlas`: quads merge by geometry only (same plane, exposed); the per-face
 *    colours go into a small texture atlas, one texel per voxel face (nearest sampled, so it
 *    is still exactly one flat colour per voxel face). This is what the three.js actor
 *    renders.
 *
 * Eye faces are always isolated (never merged) and reported, so a renderer can recolour
 * them for blinking.
 *
 * Output is in model space, voxel units: x right, y up, z toward the front; the bottom of
 * the lowest voxel row sits at y = 0 and (x, z) = (0, 0) is the turn pivot between the feet.
 */
import { FACE_DIRS, FACE_DOWN, unpackRgba, type PetVoxelModel } from "./voxelize";

export interface VoxelMesh {
  positions: Float32Array;
  normals: Float32Array;
  /** sRGB RGBA per vertex: designer colour for the view that sees the face */
  colors: Uint8Array;
  /** sRGB RGBA per vertex: silhouette ink stripped (shown when the face turns away) */
  altColors: Uint8Array;
  indices: Uint32Array;
  /** eye quads: first vertex (4 vertices each) + open / closed packed colours */
  eyeQuads: { firstVertex: number; open: number; closed: number }[];
  triangles: number;
  bounds: { min: [number, number, number]; max: [number, number, number] };
}

export interface VoxelAtlasMesh {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
  atlasWidth: number;
  atlasHeight: number;
  /** sRGB RGBA texels: designer colours */
  atlas: Uint8Array;
  /** sRGB RGBA texels: silhouette ink stripped */
  atlasAlt: Uint8Array;
  /**
   * object-space normal map texels (model space, rgb = n·0.5+0.5): the voxel's smooth normal
   * bent slightly toward its face normal, for round toon shading
   */
  atlasNormal: Uint8Array;
  /** eye texels (index into the atlas, in texels) with open / closed packed colours */
  eyeTexels: { texel: number; open: number; closed: number }[];
  triangles: number;
  bounds: { min: [number, number, number]; max: [number, number, number] };
}

export interface GreedyMeshOptions {
  /** x pivot in index space (default: sprite centre) */
  pivotX?: number;
  /**
   * Drop downward-facing faces. A camera that looks down (pitch > lean-back tilt) never
   * sees them; render with shadowSide = DoubleSide so shadows stay closed. ≈−15% triangles.
   */
  skipUndersides?: boolean;
}

interface Quad {
  f: number;
  axis: number;
  u: number;
  v: number;
  plane: number;
  s: number;
  i: number;
  j: number;
  w: number;
  h: number;
  /** >0 merge key, <0 isolated eye (−key−1) */
  m: number;
}

/** Sweep all six face directions and return merged quads. `key` decides mergeability. */
function sweep(model: PetVoxelModel, key: (faceKey: number) => number, isolate: Set<number>, skip: Set<number> = new Set()): Quad[] {
  const [SX, SY, SZ] = model.size;
  const dims = [SX, SY, SZ];
  const vox = model.voxels;
  const idx = (x: number, y: number, z: number) => x + SX * (y + SY * z);
  const solid = (c: number[]) =>
    c[0] >= 0 && c[1] >= 0 && c[2] >= 0 && c[0] < SX && c[1] < SY && c[2] < SZ && vox[idx(c[0], c[1], c[2])] === 1;
  const quads: Quad[] = [];
  for (let f = 0; f < 6; f++) {
    if (skip.has(f)) continue;
    const d = FACE_DIRS[f];
    const axis = d[0] !== 0 ? 0 : d[1] !== 0 ? 1 : 2;
    const sign = d[axis];
    const u = (axis + 1) % 3;
    const v = (axis + 2) % 3;
    const W = dims[u];
    const H = dims[v];
    const mask = new Int32Array(W * H);
    const c = [0, 0, 0];
    const nb = [0, 0, 0];
    for (let s = 0; s < dims[axis]; s++) {
      let any = false;
      for (let j = 0; j < H; j++)
        for (let i = 0; i < W; i++) {
          c[axis] = s;
          c[u] = i;
          c[v] = j;
          let m = 0;
          if (solid(c)) {
            nb[0] = c[0] + d[0];
            nb[1] = c[1] + d[1];
            nb[2] = c[2] + d[2];
            if (!solid(nb)) {
              const fk = idx(c[0], c[1], c[2]) * 6 + f;
              m = isolate.has(fk) ? -fk - 1 : key(fk);
              any = true;
            }
          }
          mask[j * W + i] = m;
        }
      if (!any) continue;
      const plane = sign > 0 ? s + 1 : s;
      // merge rows-first and columns-first, keep whichever needs fewer quads
      const a = mergeSlice(mask, W, H, false);
      const b = mergeSlice(mask, W, H, true);
      for (const r of a.length <= b.length ? a : b) quads.push({ f, axis, u, v, plane, s, i: r[0], j: r[1], w: r[2], h: r[3], m: r[4] });
    }
  }
  return quads;
}

/** how much each face's own normal bends the smooth normal (0 = fully smooth) */
const FACE_NORMAL_WEIGHT = 0.15;

/** Greedy rectangles over one slice mask (not modified). transpose = grow along v first. */
function mergeSlice(src: Int32Array, W: number, H: number, transpose: boolean): [number, number, number, number, number][] {
  const mask = new Int32Array(src);
  const out: [number, number, number, number, number][] = [];
  const at = (i: number, j: number) => mask[j * W + i];
  const A = transpose ? W : H; // outer loop extent
  const B = transpose ? H : W; // inner loop extent
  for (let o = 0; o < A; o++)
    for (let n = 0; n < B; ) {
      const i = transpose ? o : n;
      const j = transpose ? n : o;
      const m = at(i, j);
      if (m === 0) {
        n++;
        continue;
      }
      // run along the inner axis, then extend along the outer axis
      let run = 1;
      let ext = 1;
      if (m > 0) {
        while (n + run < B && (transpose ? at(i, j + run) : at(i + run, j)) === m) run++;
        outer: while (o + ext < A) {
          for (let k = 0; k < run; k++) if ((transpose ? at(i + ext, j + k) : at(i + k, j + ext)) !== m) break outer;
          ext++;
        }
      }
      const w = transpose ? ext : run;
      const h = transpose ? run : ext;
      out.push([i, j, w, h, m]);
      for (let jj = 0; jj < h; jj++) for (let ii = 0; ii < w; ii++) mask[(j + jj) * W + i + ii] = 0;
      n += run;
    }
  return out;
}

const CORNERS = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

/** positions / normals / indices for quads (model space, outward CCW winding). */
function buildGeometry(model: PetVoxelModel, quads: Quad[], pivotX: number) {
  const pivotZ = model.pivotZ;
  const baseTop = model.baseRow + 1;
  const nV = quads.length * 4;
  const positions = new Float32Array(nV * 3);
  const normals = new Float32Array(nV * 3);
  const indices = new Uint32Array(quads.length * 6);
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  quads.forEach((q, qi) => {
    const d = FACE_DIRS[q.f];
    const n = [d[0], -d[1], d[2]];
    const m: number[][] = [];
    for (let k = 0; k < 4; k++) {
      const p = [0, 0, 0];
      p[q.axis] = q.plane;
      p[q.u] = q.i + CORNERS[k][0] * q.w;
      p[q.v] = q.j + CORNERS[k][1] * q.h;
      const mp = [p[0] - pivotX, baseTop - p[1], p[2] - pivotZ];
      m.push(mp);
      const vi = qi * 4 + k;
      for (let a = 0; a < 3; a++) {
        positions[vi * 3 + a] = mp[a];
        normals[vi * 3 + a] = n[a];
        if (mp[a] < min[a]) min[a] = mp[a];
        if (mp[a] > max[a]) max[a] = mp[a];
      }
    }
    const e1 = [m[1][0] - m[0][0], m[1][1] - m[0][1], m[1][2] - m[0][2]];
    const e2 = [m[2][0] - m[0][0], m[2][1] - m[0][1], m[2][2] - m[0][2]];
    const cx = e1[1] * e2[2] - e1[2] * e2[1];
    const cy = e1[2] * e2[0] - e1[0] * e2[2];
    const cz = e1[0] * e2[1] - e1[1] * e2[0];
    const b = qi * 4;
    const o = qi * 6;
    if (cx * n[0] + cy * n[1] + cz * n[2] >= 0) indices.set([b, b + 1, b + 2, b, b + 2, b + 3], o);
    else indices.set([b, b + 2, b + 1, b, b + 3, b + 2], o);
  });
  return { positions, normals, indices, bounds: { min, max } };
}

function eyeSet(model: PetVoxelModel): Map<number, { open: number; closed: number }> {
  const m = new Map<number, { open: number; closed: number }>();
  for (const e of model.eyes) m.set(e.voxel * 6 + e.face, { open: e.open, closed: e.closed });
  return m;
}

/** Per-vertex-colour mesher (quads merge only across identical colours). */
export function greedyMesh(model: PetVoxelModel, opts: GreedyMeshOptions = {}): VoxelMesh {
  const eyes = eyeSet(model);
  const pairId = new Map<string, number>();
  const pairs: [number, number][] = [[0, 0]];
  const quads = sweep(
    model,
    (fk) => {
      const k = `${model.faceColors[fk]}:${model.faceAltColors[fk]}`;
      let id = pairId.get(k);
      if (id === undefined) {
        id = pairs.length;
        pairs.push([model.faceColors[fk], model.faceAltColors[fk]]);
        pairId.set(k, id);
      }
      return id;
    },
    new Set(eyes.keys())
  );
  const g = buildGeometry(model, quads, opts.pivotX ?? model.size[0] / 2);
  const colors = new Uint8Array(quads.length * 16);
  const altColors = new Uint8Array(quads.length * 16);
  const eyeQuads: VoxelMesh["eyeQuads"] = [];
  quads.forEach((q, qi) => {
    let a: number;
    let b: number;
    if (q.m > 0) [a, b] = pairs[q.m];
    else {
      const e = eyes.get(-q.m - 1)!;
      a = b = e.open;
      eyeQuads.push({ firstVertex: qi * 4, open: e.open, closed: e.closed });
    }
    const ca = unpackRgba(a);
    const cb = unpackRgba(b);
    for (let k = 0; k < 4; k++) {
      colors.set([ca[0], ca[1], ca[2], 255], (qi * 4 + k) * 4);
      altColors.set([cb[0], cb[1], cb[2], 255], (qi * 4 + k) * 4);
    }
  });
  return {
    positions: g.positions,
    normals: g.normals,
    colors,
    altColors,
    indices: g.indices,
    eyeQuads,
    triangles: quads.length * 2,
    bounds: g.bounds,
  };
}

/** Geometry-merged mesher with a per-face colour atlas (one texel per voxel face). */
export function greedyMeshAtlas(model: PetVoxelModel, opts: GreedyMeshOptions = {}): VoxelAtlasMesh {
  const eyes = eyeSet(model);
  const [SX, SY] = model.size;
  const quads = sweep(model, () => 1, new Set(eyes.keys()), new Set(opts.skipUndersides ? [FACE_DOWN] : []));
  const g = buildGeometry(model, quads, opts.pivotX ?? SX / 2);

  // shelf-pack (w+2)×(h+2) rects (1-texel replicated border against edge bleeding)
  const AW = 256;
  const order = quads.map((_, i) => i).sort((a, b) => quads[b].h - quads[a].h || quads[b].w - quads[a].w || a - b);
  const rx = new Int32Array(quads.length);
  const ry = new Int32Array(quads.length);
  let cx = 0;
  let cy = 0;
  let shelfH = 0;
  for (const qi of order) {
    const q = quads[qi];
    const rw = q.w + 2;
    const rh = q.h + 2;
    if (cx + rw > AW) {
      cx = 0;
      cy += shelfH;
      shelfH = 0;
    }
    rx[qi] = cx;
    ry[qi] = cy;
    cx += rw;
    if (rh > shelfH) shelfH = rh;
  }
  const AH = Math.max(4, Math.ceil((cy + shelfH) / 4) * 4);
  const atlas = new Uint8Array(AW * AH * 4);
  const atlasAlt = new Uint8Array(AW * AH * 4);
  const atlasNormal = new Uint8Array(AW * AH * 4);
  const sn = model.smoothNormals;
  const putNormal = (tx: number, ty: number, vi: number, f: number) => {
    const d = FACE_DIRS[f];
    // smooth normal (index space) blended with the face normal, then flipped to model space (y up)
    let nx = sn[vi * 3] / 127 + d[0] * FACE_NORMAL_WEIGHT;
    let ny = sn[vi * 3 + 1] / 127 + d[1] * FACE_NORMAL_WEIGHT;
    let nz = sn[vi * 3 + 2] / 127 + d[2] * FACE_NORMAL_WEIGHT;
    const L = Math.hypot(nx, ny, nz) || 1;
    nx /= L;
    ny /= L;
    nz /= L;
    const o = (ty * AW + tx) * 4;
    atlasNormal[o] = Math.round((nx * 0.5 + 0.5) * 255);
    atlasNormal[o + 1] = Math.round((-ny * 0.5 + 0.5) * 255);
    atlasNormal[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
    atlasNormal[o + 3] = 255;
  };
  const uvs = new Float32Array(quads.length * 8);
  const eyeTexels: VoxelAtlasMesh["eyeTexels"] = [];
  const c = [0, 0, 0];
  const put = (buf: Uint8Array, tx: number, ty: number, col: number) => {
    const o = (ty * AW + tx) * 4;
    buf[o] = col & 255;
    buf[o + 1] = (col >>> 8) & 255;
    buf[o + 2] = (col >>> 16) & 255;
    buf[o + 3] = 255;
  };
  quads.forEach((q, qi) => {
    for (let jj = -1; jj <= q.h; jj++)
      for (let ii = -1; ii <= q.w; ii++) {
        const ci = Math.min(q.w - 1, Math.max(0, ii));
        const cj = Math.min(q.h - 1, Math.max(0, jj));
        c[q.axis] = q.s;
        c[q.u] = q.i + ci;
        c[q.v] = q.j + cj;
        const vi = c[0] + SX * (c[1] + SY * c[2]);
        const fk = vi * 6 + q.f;
        const tx = rx[qi] + 1 + ii;
        const ty = ry[qi] + 1 + jj;
        put(atlas, tx, ty, model.faceColors[fk]);
        put(atlasAlt, tx, ty, model.faceAltColors[fk]);
        putNormal(tx, ty, vi, q.f);
      }
    if (q.m < 0) {
      const e = eyes.get(-q.m - 1)!;
      // eye quads are 1×1: recolour the texel and its padding ring together
      for (let jj = 0; jj < 3; jj++)
        for (let ii = 0; ii < 3; ii++)
          eyeTexels.push({ texel: (ry[qi] + jj) * AW + rx[qi] + ii, open: e.open, closed: e.closed });
    }
    for (let k = 0; k < 4; k++) {
      uvs[(qi * 4 + k) * 2] = (rx[qi] + 1 + CORNERS[k][0] * q.w) / AW;
      uvs[(qi * 4 + k) * 2 + 1] = (ry[qi] + 1 + CORNERS[k][1] * q.h) / AH;
    }
  });
  return {
    positions: g.positions,
    normals: g.normals,
    uvs,
    indices: g.indices,
    atlasWidth: AW,
    atlasHeight: AH,
    atlas,
    atlasAlt,
    atlasNormal,
    eyeTexels,
    triangles: quads.length * 2,
    bounds: g.bounds,
  };
}
