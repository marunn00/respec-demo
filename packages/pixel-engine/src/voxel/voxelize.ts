/**
 * Volumetric pixel pets: turns the designer's 64×64 front / side / back sprites into a
 * voxel model by visual-hull carving, then paints every exposed voxel face from the sprite
 * that sees it. Pure TS (no three.js), deterministic.
 *
 * Index space: x = front-sprite column (0..63, left→right on screen when seen from the
 * front), y = sprite row (0 = top), z = depth (0 = back, D-1 = front, i.e. the pet faces +z).
 * voxel index i = x + SX * (y + SY * z).
 *
 * Colours are packed RGBA uint32 (r | g<<8 | b<<16 | a<<24); 0 = no colour.
 *
 * Every exposed face carries two colours:
 *  - `faceColors`: what the designer drew for the view that sees that face head-on. Projecting
 *    the model orthographically from the front reproduces the front sprite exactly.
 *  - `faceAltColors`: the same with the sprite's silhouette ink ring replaced by the colour
 *    just inside it. A renderer shows the alt colour once the face turns away from the camera,
 *    so the 2D ink ring never becomes a dark seam across a rotated 3D body (the 3D pipeline
 *    draws its own silhouette outline).
 */
import { composePetFrame } from "../compositor";
import { resolvePetPalette } from "../palettes";
import { GRID_SIZE, type AnimState, type PetGenome, type PetWearables } from "../types";

/** Face ids. Directions are in index space (y grows downward, so "up" is dy = -1). */
export const FACE_POS_X = 0;
export const FACE_NEG_X = 1;
export const FACE_UP = 2;
export const FACE_DOWN = 3;
export const FACE_FRONT = 4;
export const FACE_BACK = 5;
export const FACE_DIRS: readonly (readonly [number, number, number])[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, -1, 0],
  [0, 1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

export interface VoxelBuildOptions {
  /** animation pose to sample the sprites from (default idle frame 0) */
  state?: AnimState;
  frame?: number;
  /**
   * "inflate" (default): every front pixel gets a round thickness from its 2D distance to
   * the front silhouette edge (thin ears/limbs, full-depth body), intersected with the side
   * silhouette. "rows": per-row superellipse cross-sections (boxier, fewer triangles).
   */
  shape?: "inflate" | "rows";
  /** superellipse exponent for "rows" cross-sections (2 = ellipse, larger = boxier). */
  roundness?: number;
}

export interface EyeFace {
  voxel: number;
  face: number;
  /** packed RGBA, eyes open */
  open: number;
  /** packed RGBA, eyes closed (designer blink frame) */
  closed: number;
}

export interface PetVoxelModel {
  size: [number, number, number];
  /** occupancy, 1 = solid */
  voxels: Uint8Array;
  /** RGBA per voxel: the colour of its best-seen view (surface voxels only; interior = 0) */
  colors: Uint8Array;
  /** 6 packed colours per voxel (0 = face hidden) */
  faceColors: Uint32Array;
  faceAltColors: Uint32Array;
  /** eye faces (front and both sides) with open / closed colours for blinking */
  eyes: EyeFace[];
  /** unique voxel indices of all eye faces */
  eyeVoxels: Uint32Array;
  /** voxel indices of the lowest occupied row (ground contact) */
  feet: Uint32Array;
  /** lowest occupied sprite row */
  baseRow: number;
  /** topmost occupied sprite row */
  topRow: number;
  /** z centre of the feet (turn pivot) */
  pivotZ: number;
  /** side-sprite column that maps to z = 0 */
  sideOffset: number;
  solidCount: number;
  surfaceCount: number;
  /**
   * Smooth outward normal per voxel (index space, y down), int8 ×3, surface voxels only:
   * the gradient of a blurred occupancy field. Lighting with it shades the voxel body like
   * a hand-shaded round sprite instead of six flat face tones.
   */
  smoothNormals: Int8Array;
}

/** Smooth normals from a box-blurred occupancy field (radius r). */
function computeSmoothNormals(vox: Uint8Array, SX: number, SY: number, SZ: number, r = 2): Int8Array {
  const N = SX * SY * SZ;
  let a = new Float32Array(N);
  for (let i = 0; i < N; i++) a[i] = vox[i];
  const dims = [SX, SY, SZ];
  const strides = [1, SX, SX * SY];
  // separable box blur, out-of-bounds = empty
  for (let axis = 0; axis < 3; axis++) {
    const b = new Float32Array(N);
    const st = strides[axis];
    const n = dims[axis];
    for (let i = 0; i < N; i++) {
      const c = Math.floor(i / st) % n;
      let s = 0;
      for (let k = -r; k <= r; k++) {
        const cc = c + k;
        if (cc >= 0 && cc < n) s += a[i + k * st];
      }
      b[i] = s;
    }
    a = b;
  }
  const out = new Int8Array(N * 3);
  const at = (x: number, y: number, z: number) =>
    x < 0 || y < 0 || z < 0 || x >= SX || y >= SY || z >= SZ ? 0 : a[x + SX * (y + SY * z)];
  for (let z = 0; z < SZ; z++)
    for (let y = 0; y < SY; y++)
      for (let x = 0; x < SX; x++) {
        const i = x + SX * (y + SY * z);
        if (!vox[i]) continue;
        let gx = at(x - 1, y, z) - at(x + 1, y, z);
        let gy = at(x, y - 1, z) - at(x, y + 1, z);
        let gz = at(x, y, z - 1) - at(x, y, z + 1);
        const L = Math.hypot(gx, gy, gz);
        if (L < 1e-6) continue;
        gx /= L;
        gy /= L;
        gz /= L;
        out[i * 3] = Math.round(gx * 127);
        out[i * 3 + 1] = Math.round(gy * 127);
        out[i * 3 + 2] = Math.round(gz * 127);
      }
  return out;
}

export function packRgba(r: number, g: number, b: number, a = 255): number {
  return ((r & 255) | ((g & 255) << 8) | ((b & 255) << 16) | ((a & 255) << 24)) >>> 0;
}

export function unpackRgba(c: number): [number, number, number, number] {
  return [c & 255, (c >>> 8) & 255, (c >>> 16) & 255, (c >>> 24) & 255];
}

const G = GRID_SIZE;

/**
 * Back-sprite column for front column x. The designer draws back views in the same screen
 * orientation as the front (sprites are centred on column 32 and asymmetric parts such as
 * the spirit's tail stay on the same side), so the back silhouette lines up unmirrored.
 * Projections in the "back" view therefore come out in the designer's back-sprite layout.
 */
const backCol = (x: number) => x;

/** A sprite as packed colours (0 = transparent). */
type Sprite = Uint32Array;

function toSprite(rgba: Uint8ClampedArray): Sprite {
  const out = new Uint32Array(G * G);
  for (let i = 0; i < G * G; i++) {
    const a = rgba[i * 4 + 3];
    if (a) out[i] = packRgba(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2], 255);
  }
  return out;
}

/**
 * Replace silhouette ink (outline-coloured pixels touching transparency) by the nearest
 * non-ink colour inside the sprite. Interior ink lines (eyes, mouth, limb contours) stay.
 */
function stripSilhouetteInk(src: Sprite, ink: number): Sprite {
  const out = new Uint32Array(src);
  const isRing = new Uint8Array(G * G);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= G || y >= G ? 0 : src[y * G + x]);
  for (let y = 0; y < G; y++)
    for (let x = 0; x < G; x++) {
      const c = src[y * G + x];
      if (!c || c !== ink) continue;
      if (!at(x - 1, y) || !at(x + 1, y) || !at(x, y - 1) || !at(x, y + 1)) isRing[y * G + x] = 1;
    }
  // multi-source BFS from non-ring opaque pixels into the ring
  const queue: number[] = [];
  const done = new Uint8Array(G * G);
  for (let i = 0; i < G * G; i++) if (src[i] && !isRing[i]) {
    done[i] = 1;
    queue.push(i);
  }
  for (let h = 0; h < queue.length; h++) {
    const i = queue[h];
    const x = i % G;
    const y = (i / G) | 0;
    const nb = [x > 0 ? i - 1 : -1, x < G - 1 ? i + 1 : -1, y > 0 ? i - G : -1, y < G - 1 ? i + G : -1];
    for (const j of nb) {
      if (j < 0 || done[j] || !isRing[j]) continue;
      done[j] = 1;
      out[j] = out[i];
      queue.push(j);
    }
  }
  return out;
}

/**
 * Mode filter (5×5, opaque pixels only, ink ignored unless nothing else): a calm version of
 * the sprite for faces no designer view sees head-on (tops, undersides, concave risers), so
 * they take the local dominant palette colour instead of edge details → no colour noise.
 */
function calmSprite(src: Sprite, ink: number, r = 2, keep?: (i: number, c: number) => boolean): Sprite {
  const out = new Uint32Array(G * G);
  const counts = new Map<number, number>();
  for (let y = 0; y < G; y++)
    for (let x = 0; x < G; x++) {
      const c0 = src[y * G + x];
      if (!c0) continue;
      if (keep && keep(y * G + x, c0)) {
        out[y * G + x] = c0;
        continue;
      }
      counts.clear();
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= G || yy >= G) continue;
          const c = src[yy * G + xx];
          if (!c || c === ink) continue;
          counts.set(c, (counts.get(c) ?? 0) + (dx === 0 && dy === 0 ? 1.5 : 1));
        }
      let best = c0;
      let bestN = 0;
      for (const [c, n] of counts) if (n > bestN || (n === bestN && c < best)) {
        best = c;
        bestN = n;
      }
      out[y * G + x] = best;
    }
  return out;
}

/** fraction of the side half-depth at which the inflated profile reaches full thickness */
const INFLATE_REACH = 0.6;

/** Euclidean distance (px) from each opaque pixel centre to the nearest transparent pixel / border. */
function distanceToEdge(src: Sprite): Float32Array {
  const out = new Float32Array(G * G);
  const R = 24;
  for (let y = 0; y < G; y++)
    for (let x = 0; x < G; x++) {
      if (!src[y * G + x]) continue;
      let best = Math.min(x + 1, y + 1, G + 1 - x, G - y, R); // x borders symmetric about column 32
      for (let dy = -R; dy <= R; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= G || Math.abs(dy) >= best) continue;
        for (let dx = -R; dx <= R; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= G || src[yy * G + xx]) continue;
          const dd = Math.hypot(dx, dy);
          if (dd < best) best = dd;
        }
      }
      out[y * G + x] = best;
    }
  return out;
}

interface Segment {
  a: number;
  b: number;
}

function runsOfRow(sprite: Sprite, y: number, lo = 0, hi = G - 1): Segment[] {
  const runs: Segment[] = [];
  let start = -1;
  for (let x = lo; x <= hi + 1; x++) {
    const on = x <= hi && sprite[y * G + x] !== 0;
    if (on && start < 0) start = x;
    if (!on && start >= 0) {
      runs.push({ a: start, b: x - 1 });
      start = -1;
    }
  }
  return runs;
}

function diffPixels(a: Sprite, b: Sprite): number[] {
  const out: number[] = [];
  for (let i = 0; i < G * G; i++) if (a[i] !== b[i]) out.push(i);
  return out;
}

export function buildPetVoxels(
  genome: PetGenome,
  wearables: PetWearables,
  opts: VoxelBuildOptions = {}
): PetVoxelModel {
  const state = opts.state ?? "idle";
  const frame = opts.frame ?? 0;
  const p = opts.roundness ?? 2.4;
  const ink = (() => {
    const o = resolvePetPalette(genome).outline;
    return packRgba(o[0], o[1], o[2], 255);
  })();

  // 1단계 알: 얇은 날개는 깎으면 두꺼운 판이 되므로 몸통만 깎고, 날개는 렌더러가 따로 붙인다(eggWingLayout)
  const egg = genome.formStage === 1 ? { eggWings: false } : {};
  const front = toSprite(composePetFrame(genome, wearables, state, frame, "front", egg));
  const back = toSprite(composePetFrame(genome, wearables, state, frame, "back", egg));
  const side = toSprite(composePetFrame(genome, wearables, state, frame, "right", egg));
  const frontBlink = toSprite(composePetFrame(genome, wearables, state, frame, "front", { ...egg, blink: true }));
  const sideBlink = toSprite(composePetFrame(genome, wearables, state, frame, "right", { ...egg, blink: true }));
  const frontAlt = stripSilhouetteInk(front, ink);
  const backAlt = stripSilhouetteInk(back, ink);
  const sideAlt = stripSilhouetteInk(side, ink);
  const frontCalm = calmSprite(frontAlt, ink);
  const backCalm = calmSprite(backAlt, ink);
  const sideCalm = calmSprite(sideAlt, ink);
  // Side/back surfaces seen at an angle: calm colours (no interior ink lines or 1-px
  // shading, which turn into crack-like noise on voxel staircases) except face features.
  const pal = resolvePetPalette(genome);
  const featureSet = new Set(
    [pal.eyeMain, pal.eyeWhite, pal.eyeGlow, pal.nose, pal.blush].map((c) => packRgba(c[0], c[1], c[2], 255))
  );
  const sideEyes = new Set(diffPixels(side, sideBlink));
  const sideSoft = calmSprite(sideAlt, ink, 1, (i, c) => featureSet.has(c) || sideEyes.has(i));
  const backSoft = calmSprite(backAlt, ink, 1, (i, c) => featureSet.has(c));

  // depth range from the side silhouette
  let sMin = G;
  let sMax = -1;
  for (let y = 0; y < G; y++)
    for (let s = 0; s < G; s++)
      if (side[y * G + s]) {
        if (s < sMin) sMin = s;
        if (s > sMax) sMax = s;
      }
  if (sMax < 0) {
    sMin = G / 2 - 8;
    sMax = G / 2 + 7;
  }
  const SX = G;
  const SY = G;
  const SZ = sMax - sMin + 1;
  const N = SX * SY * SZ;
  const idx = (x: number, y: number, z: number) => x + SX * (y + SY * z);
  const vox = new Uint8Array(N);

  // side segments per row (z-space); rows without side pixels borrow the nearest row's
  const sideSegs: Segment[][] = [];
  for (let y = 0; y < G; y++) sideSegs.push(runsOfRow(side, y, sMin, sMax).map((r) => ({ a: r.a - sMin, b: r.b - sMin })));
  const borrowed = (y: number): Segment[] => {
    if (sideSegs[y].length) return sideSegs[y];
    for (let d = 1; d < G; d++) {
      if (y - d >= 0 && sideSegs[y - d].length) return sideSegs[y - d];
      if (y + d < G && sideSegs[y + d].length) return sideSegs[y + d];
    }
    const c = (SZ / 2) | 0;
    return [{ a: Math.max(0, c - 2), b: Math.min(SZ - 1, c + 2) }];
  };

  // 1. carve
  if ((opts.shape ?? "inflate") === "inflate") {
    // each front pixel × each side segment: a slab centred on the segment whose half-depth
    // follows a circular profile of the pixel's distance to the front silhouette edge
    const dist = distanceToEdge(front);
    for (let y = 0; y < G; y++) {
      const segs = borrowed(y);
      for (let x = 0; x < G; x++) {
        const d = dist[y * G + x];
        if (!d) continue;
        for (const s of segs) {
          const cz = (s.a + s.b + 1) / 2;
          const hz = (s.b - s.a + 1) / 2;
          const k = 1 - Math.min(1, d / Math.max(1, hz * INFLATE_REACH));
          const t = Math.max(0.5, Math.round(2 * hz * Math.sqrt(1 - k * k)) / 2);
          for (let z = s.a; z <= s.b; z++) if (Math.abs(z + 0.5 - cz) <= t) vox[idx(x, y, z)] = 1;
        }
      }
    }
  } else for (let y = 0; y < G; y++) {
    const runs = runsOfRow(front, y);
    if (!runs.length) continue;
    const segs = borrowed(y);
    for (const r of runs) {
      const cx = (r.a + r.b + 1) / 2;
      const hx = (r.b - r.a + 1) / 2;
      for (const s of segs) {
        const cz = (s.a + s.b + 1) / 2;
        const hz = (s.b - s.a + 1) / 2;
        for (let x = r.a; x <= r.b; x++) {
          const u = Math.abs((x + 0.5 - cx) / hx);
          const up = Math.pow(u, p);
          for (let z = s.a; z <= s.b; z++) {
            const v = Math.abs((z + 0.5 - cz) / hz);
            if (up + Math.pow(v, p) <= 1) vox[idx(x, y, z)] = 1;
          }
        }
      }
    }
  }
  // back silhouette and side silhouette carve
  for (let z = 0; z < SZ; z++)
    for (let y = 0; y < G; y++)
      for (let x = 0; x < G; x++) {
        const i = idx(x, y, z);
        if (!vox[i]) continue;
        if (!back[y * G + backCol(x)] || !side[y * G + z + sMin]) {
          // keep it only if the side row was borrowed (no side pixels at all in this row)
          if (!back[y * G + backCol(x)] || sideSegs[y].length) vox[i] = 0;
        }
      }

  // 2. guarantee every front pixel has a voxel (front projection stays exact)
  const zMid = (y: number): number => {
    const segs = borrowed(y);
    let best = segs[0];
    for (const s of segs) if (s.b - s.a > best.b - best.a) best = s;
    return Math.min(SZ - 1, Math.max(0, ((best.a + best.b) / 2) | 0));
  };
  for (let y = 0; y < G; y++)
    for (let x = 0; x < G; x++) {
      if (!front[y * G + x]) continue;
      let any = false;
      for (let z = 0; z < SZ && !any; z++) if (vox[idx(x, y, z)]) any = true;
      if (any) continue;
      // frontmost occupied z among the nearest neighbouring columns keeps the patch attached
      // to the body (max over all four directions, so mirrored sprites stay symmetric)
      let zz = -1;
      for (let d = 1; d <= 3 && zz < 0; d++)
        for (const [nx, ny] of [[x - d, y], [x + d, y], [x, y - d], [x, y + d]]) {
          if (nx < 0 || ny < 0 || nx >= G || ny >= G) continue;
          for (let z = SZ - 1; z > zz; z--)
            if (vox[idx(nx, ny, z)]) {
              zz = z;
              break;
            }
        }
      vox[idx(x, y, zz >= 0 ? zz : zMid(y))] = 1;
    }
  // guarantee side pixels too, inside front-opaque columns only
  for (let y = 0; y < G; y++) {
    const runs = runsOfRow(front, y);
    if (!runs.length) continue;
    // centres of the widest runs (all ties, rounded toward the sprite centre column 32, so
    // mirrored sprites stay symmetric — e.g. both feet)
    let widest = 0;
    for (const r of runs) widest = Math.max(widest, r.b - r.a);
    const centres = runs
      .filter((r) => r.b - r.a === widest)
      .map((r) => {
        const c = (r.a + r.b) / 2;
        return c < G / 2 ? Math.ceil(c) : Math.floor(c);
      });
    for (let z = 0; z < SZ; z++) {
      if (!side[y * G + z + sMin]) continue;
      let any = false;
      for (let x = 0; x < G && !any; x++) if (vox[idx(x, y, z)]) any = true;
      if (!any) for (const cx of centres) vox[idx(cx, y, z)] = 1;
    }
  }

  // 2b. face features (eyes, nose, blush) must not sit recessed under the brow: a camera
  // looking down would see only their bottom row (open eyes read as closed). Bring each
  // feature pixel's column forward to the frontmost depth of the 3 rows above it.
  {
    const frontEyes = new Set(diffPixels(front, frontBlink));
    const frontZ = (x: number, y: number) => {
      for (let z = SZ - 1; z >= 0; z--) if (vox[idx(x, y, z)]) return z;
      return -1;
    };
    for (let y = 0; y < G; y++)
      for (let x = 0; x < G; x++) {
        const pi = y * G + x;
        if (!front[pi] || !(frontEyes.has(pi) || featureSet.has(front[pi]))) continue;
        const cur = frontZ(x, y);
        let want = cur;
        for (let dy = 1; dy <= 3 && y - dy >= 0; dy++) want = Math.max(want, frontZ(x, y - dy));
        for (let z = cur + 1; z <= want && side[y * G + z + sMin]; z++) vox[idx(x, y, z)] = 1;
      }
  }

  // 3. first-hit maps per view
  const frontHit = new Int16Array(G * G).fill(-1); // [y*G+x] → max z
  const backHit = new Int16Array(G * G).fill(-1); // min z
  const pxHit = new Int16Array(G * SZ).fill(-1); // [y*SZ+z] → max x
  const nxHit = new Int16Array(G * SZ).fill(-1); // min x
  let solid = 0;
  let baseRow = -1;
  let topRow = G;
  for (let z = 0; z < SZ; z++)
    for (let y = 0; y < G; y++)
      for (let x = 0; x < G; x++) {
        if (!vox[idx(x, y, z)]) continue;
        solid++;
        if (y > baseRow) baseRow = y;
        if (y < topRow) topRow = y;
        const f = y * G + x;
        if (frontHit[f] < z) frontHit[f] = z;
        if (backHit[f] < 0 || backHit[f] > z) backHit[f] = z;
        const s = y * SZ + z;
        if (pxHit[s] < x) pxHit[s] = x;
        if (nxHit[s] < 0 || nxHit[s] > x) nxHit[s] = x;
      }

  const colors = new Uint8Array(N * 4);
  const faceColors = new Uint32Array(N * 6);
  const faceAltColors = new Uint32Array(N * 6);
  const solidAt = (x: number, y: number, z: number) =>
    x >= 0 && y >= 0 && z >= 0 && x < SX && y < SY && z < SZ && vox[idx(x, y, z)] === 1;

  // view sample helpers: [primary, alt] or null when the sprite is transparent there
  const sampleFront = (x: number, y: number) => front[y * G + x];
  const sampleBack = (x: number, y: number) => back[y * G + backCol(x)];
  const sampleSide = (z: number, y: number) => side[y * G + z + sMin];

  const smooth = computeSmoothNormals(vox, SX, SY, SZ);
  let surface = 0;
  for (let z = 0; z < SZ; z++)
    for (let y = 0; y < G; y++)
      for (let x = 0; x < G; x++) {
        const i = idx(x, y, z);
        if (!vox[i]) continue;
        let exposed = false;
        for (let f = 0; f < 6; f++) {
          const d = FACE_DIRS[f];
          if (!solidAt(x + d[0], y + d[1], z + d[2])) exposed = true;
        }
        if (!exposed) continue;
        surface++;
        const fi = y * G + x;
        const si = y * SZ + z;
        // Voxel colour (used by every face once it turns away from a level camera): the view
        // most aligned with the smooth outward normal, penalised by depth below that view's
        // visible surface. A voxel on that view's surface takes the exact (ink-stripped)
        // designer pixel, deeper ones the calm local colour. Tops/undersides only take side
        // colours right at the side surface (ears would otherwise smear across the head).
        const nx = smooth[i * 3] / 127;
        const ny = smooth[i * 3 + 1] / 127;
        const nz = smooth[i * 3 + 2] / 127;
        const vertical = Math.abs(ny) > 0.7;
        let base = 0;
        let bestS = -Infinity;
        const consider = (score: number, c: number) => {
          if (c && score > bestS) {
            bestS = score;
            base = c;
          }
        };
        if (frontHit[fi] >= 0 && sampleFront(x, y)) {
          const dd = frontHit[fi] - z;
          consider(nz - 0.05 * dd, dd === 0 ? frontAlt[fi] : frontCalm[fi]);
        }
        if (backHit[fi] >= 0 && sampleBack(x, y)) {
          const dd = z - backHit[fi];
          const bi = y * G + backCol(x);
          consider(-nz - 0.05 * dd, dd === 0 ? backSoft[bi] : backCalm[bi]);
        }
        if (pxHit[si] >= 0 && sampleSide(z, y)) {
          const sd = Math.min(pxHit[si] - x, x - nxHit[si]);
          const ss = y * G + z + sMin;
          if (!vertical || sd <= 2) consider(Math.abs(nx) - 0.05 * sd + (vertical ? 1 : 0), sd === 0 ? sideSoft[ss] : sideCalm[ss]);
        }
        if (!base) base = ink;
        const [r, g, b] = unpackRgba(base);
        colors[i * 4] = r;
        colors[i * 4 + 1] = g;
        colors[i * 4 + 2] = b;
        colors[i * 4 + 3] = 255;
        for (let f = 0; f < 6; f++) {
          const d = FACE_DIRS[f];
          if (solidAt(x + d[0], y + d[1], z + d[2])) continue;
          // primary: exact designer pixel for faces a level orthographic view sees
          let prim = base;
          if (f === FACE_FRONT && frontHit[fi] === z && sampleFront(x, y)) prim = sampleFront(x, y);
          else if (f === FACE_BACK && backHit[fi] === z && sampleBack(x, y)) prim = sampleBack(x, y);
          else if (((f === FACE_POS_X && pxHit[si] === x) || (f === FACE_NEG_X && nxHit[si] === x)) && sampleSide(z, y))
            prim = sampleSide(z, y);
          faceColors[i * 6 + f] = prim;
          faceAltColors[i * 6 + f] = base;
        }
      }

  // 4. eyes: pixels that change in the designer's blink frame
  const eyes: EyeFace[] = [];
  for (const pi of diffPixels(front, frontBlink)) {
    const x = pi % G;
    const y = (pi / G) | 0;
    const z = frontHit[pi];
    if (z < 0 || !front[pi] || !frontBlink[pi]) continue;
    eyes.push({ voxel: idx(x, y, z), face: FACE_FRONT, open: front[pi], closed: frontBlink[pi] });
  }
  for (const pi of diffPixels(side, sideBlink)) {
    const s = pi % G;
    const y = (pi / G) | 0;
    const z = s - sMin;
    if (z < 0 || z >= SZ || !side[pi] || !sideBlink[pi]) continue;
    const si = y * SZ + z;
    if (pxHit[si] >= 0) eyes.push({ voxel: idx(pxHit[si], y, z), face: FACE_POS_X, open: side[pi], closed: sideBlink[pi] });
    if (nxHit[si] >= 0) eyes.push({ voxel: idx(nxHit[si], y, z), face: FACE_NEG_X, open: side[pi], closed: sideBlink[pi] });
  }
  for (const e of eyes) {
    // eye faces must actually be painted with the open colour (they are first hits)
    faceColors[e.voxel * 6 + e.face] = e.open;
    faceAltColors[e.voxel * 6 + e.face] = e.open;
  }
  const eyeVoxels = Uint32Array.from(new Set(eyes.map((e) => e.voxel))).sort();

  // 5. feet + pivot
  const feet: number[] = [];
  let zLo = SZ;
  let zHi = -1;
  for (let z = 0; z < SZ; z++)
    for (let y = Math.max(0, baseRow - 3); y <= baseRow; y++)
      for (let x = 0; x < G; x++) {
        if (!vox[idx(x, y, z)]) continue;
        if (y === baseRow) feet.push(idx(x, y, z));
        if (z < zLo) zLo = z;
        if (z > zHi) zHi = z;
      }
  const pivotZ = zHi >= 0 ? (zLo + zHi + 1) / 2 : SZ / 2;

  return {
    size: [SX, SY, SZ],
    voxels: vox,
    colors,
    faceColors,
    faceAltColors,
    eyes,
    eyeVoxels,
    feet: Uint32Array.from(feet),
    baseRow,
    topRow,
    pivotZ,
    sideOffset: sMin,
    solidCount: solid,
    surfaceCount: surface,
    smoothNormals: smooth,
  };
}

/**
 * Orthographic projection of the painted model along one axis view (test + preview helper).
 * Returns a 64×64 packed-colour image in the same orientation as the matching sprite.
 */
export function projectVoxelModel(model: PetVoxelModel, view: "front" | "back" | "right" | "left"): Uint32Array {
  const [SX, SY, SZ] = model.size;
  const out = new Uint32Array(G * G);
  const idx = (x: number, y: number, z: number) => x + SX * (y + SY * z);
  for (let y = 0; y < SY; y++) {
    if (view === "front" || view === "back") {
      for (let x = 0; x < SX; x++) {
        if (view === "front") {
          for (let z = SZ - 1; z >= 0; z--) {
            const i = idx(x, y, z);
            if (model.voxels[i]) {
              out[y * G + x] = model.faceColors[i * 6 + FACE_FRONT];
              break;
            }
          }
        } else {
          for (let z = 0; z < SZ; z++) {
            const i = idx(x, y, z);
            if (model.voxels[i]) {
              out[y * G + backCol(x)] = model.faceColors[i * 6 + FACE_BACK];
              break;
            }
          }
        }
      }
    } else {
      for (let z = 0; z < SZ; z++) {
        const s = z + model.sideOffset;
        const col = view === "right" ? s : G - 1 - s;
        if (view === "right") {
          // camera on −x looks toward +x: first hit is the smallest x
          for (let x = 0; x < SX; x++) {
            const i = idx(x, y, z);
            if (model.voxels[i]) {
              out[y * G + col] = model.faceColors[i * 6 + FACE_NEG_X];
              break;
            }
          }
        } else {
          for (let x = SX - 1; x >= 0; x--) {
            const i = idx(x, y, z);
            if (model.voxels[i]) {
              out[y * G + col] = model.faceColors[i * 6 + FACE_POS_X];
              break;
            }
          }
        }
      }
    }
  }
  return out;
}
