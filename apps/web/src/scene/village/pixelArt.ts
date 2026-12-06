/**
 * Procedural pixel-art painters for the village (original art, 16 px per world tile).
 * Everything is painted once into canvases and uploaded as nearest-filtered textures.
 */
import * as THREE from "three";
import type { Season } from "../../lib/contracts";

export const TEXELS_PER_TILE = 16;

/* ───────────────────────── tiny painter ───────────────────────── */

type RGB = [number, number, number];

export function hexRgb(hex: string): RGB {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Painter {
  readonly w: number;
  readonly h: number;
  readonly data: Uint8ClampedArray;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.data = new Uint8ClampedArray(w * h * 4);
  }

  px(x: number, y: number, c: string | RGB, a = 255): void {
    x = Math.floor(x);
    y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const [r, g, b] = typeof c === "string" ? hexRgb(c) : c;
    const i = (y * this.w + x) * 4;
    this.data[i] = r;
    this.data[i + 1] = g;
    this.data[i + 2] = b;
    this.data[i + 3] = a;
  }

  rect(x: number, y: number, w: number, h: number, c: string | RGB, a = 255): void {
    const rgb = typeof c === "string" ? hexRgb(c) : c;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, rgb, a);
  }

  get(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    return this.data[(y * this.w + x) * 4 + 3];
  }

  /** Filled disc (pixel-snapped). */
  disc(cx: number, cy: number, r: number, c: string | RGB): void {
    const rgb = typeof c === "string" ? hexRgb(c) : c;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        if (dx * dx + dy * dy <= r * r) this.px(x, y, rgb);
      }
  }

  /** Speckle: scatter n pixels of colour c inside a rect. */
  speckle(x: number, y: number, w: number, h: number, n: number, c: string, rand: () => number): void {
    for (let i = 0; i < n; i++) this.px(x + Math.floor(rand() * w), y + Math.floor(rand() * h), c);
  }

  /** Darken any opaque pixel that touches transparency (1 px outline inside the shape). */
  outline(c: string): void {
    const rgb = hexRgb(c);
    const edge: number[] = [];
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        if (!this.get(x, y)) continue;
        if (!this.get(x - 1, y) || !this.get(x + 1, y) || !this.get(x, y - 1) || !this.get(x, y + 1)) edge.push(x, y);
      }
    for (let i = 0; i < edge.length; i += 2) this.px(edge[i], edge[i + 1], rgb);
  }

  blit(src: Painter, dx: number, dy: number): void {
    for (let y = 0; y < src.h; y++)
      for (let x = 0; x < src.w; x++) {
        const i = (y * src.w + x) * 4;
        if (src.data[i + 3] === 0) continue;
        this.px(dx + x, dy + y, [src.data[i], src.data[i + 1], src.data[i + 2]], src.data[i + 3]);
      }
  }

  toCanvas(): HTMLCanvasElement {
    const cv = document.createElement("canvas");
    cv.width = this.w;
    cv.height = this.h;
    const ctx = cv.getContext("2d");
    if (ctx) {
      const img = ctx.createImageData(this.w, this.h);
      img.data.set(this.data);
      ctx.putImageData(img, 0, 0);
    }
    return cv;
  }
}

/* ───────────────────────── texel scale (village density) ───────────────────────── */

/**
 * Village textures are painted on a 16 px/tile grid and, for the 32 px/tile render density,
 * upscaled ×2 with Scale2x (EPX) so diagonals and edges gain real 1-px detail instead of 2×2
 * blocks. Terrain additionally gets a light 1-px speckle pass. 1 = paint size, 2 = doubled.
 */
let texScale = 1;
const scaleListeners: (() => void)[] = [];

export function setVillageTexScale(s: 1 | 2): void {
  if (s === texScale) return;
  texScale = s;
  for (const fn of scaleListeners) fn();
}
export function getVillageTexScale(): number {
  return texScale;
}

/** Scale2x / EPX on RGBA data. */
export function scale2x(data: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray {
  const src = new Uint32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
  const out = new Uint32Array(w * 2 * h * 2);
  const at = (x: number, y: number) => src[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  const W2 = w * 2;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const P = at(x, y);
      const A = at(x, y - 1);
      const B = at(x + 1, y);
      const C = at(x - 1, y);
      const D = at(x, y + 1);
      let p1 = P;
      let p2 = P;
      let p3 = P;
      let p4 = P;
      if (C === A && C !== D && A !== B) p1 = A;
      if (A === B && A !== C && B !== D) p2 = B;
      if (D === C && D !== B && C !== A) p3 = C;
      if (B === D && B !== A && D !== C) p4 = D;
      const o = y * 2 * W2 + x * 2;
      out[o] = p1;
      out[o + 1] = p2;
      out[o + W2] = p3;
      out[o + W2 + 1] = p4;
    }
  return new Uint8ClampedArray(out.buffer);
}

/** Light 1-px speckle on flat 2×2 blocks (terrain only): nudges one sub-pixel ±6% brightness. */
function speckle2x(data: Uint8ClampedArray, w: number, h: number, seed: number): void {
  const r = rng(seed);
  for (let by = 0; by < h; by += 2)
    for (let bx = 0; bx < w; bx += 2) {
      const i0 = (by * w + bx) * 4;
      const a = data[i0 + 3];
      if (!a) continue;
      if (r() > 0.22) continue;
      const sx = bx + (r() < 0.5 ? 0 : 1);
      const sy = by + (r() < 0.5 ? 0 : 1);
      const i = (sy * w + sx) * 4;
      const k = r() < 0.5 ? 0.94 : 1.06;
      data[i] = Math.min(255, data[i] * k);
      data[i + 1] = Math.min(255, data[i + 1] * k);
      data[i + 2] = Math.min(255, data[i + 2] * k);
    }
}

function upscaleCanvas(cv: HTMLCanvasElement, speckle: boolean): HTMLCanvasElement {
  const ctx = cv.getContext("2d");
  if (!ctx) return cv;
  const img = ctx.getImageData(0, 0, cv.width, cv.height);
  const big = scale2x(img.data, cv.width, cv.height);
  if (speckle) speckle2x(big, cv.width * 2, cv.height * 2, 1234);
  const out = document.createElement("canvas");
  out.width = cv.width * 2;
  out.height = cv.height * 2;
  const octx = out.getContext("2d");
  if (octx) {
    const oimg = octx.createImageData(out.width, out.height);
    oimg.data.set(big);
    octx.putImageData(oimg, 0, 0);
  }
  return out;
}

export function pixelTexture(
  source: HTMLCanvasElement | Painter,
  repeat = false,
  opts: { village?: boolean; speckle?: boolean } = {}
): THREE.CanvasTexture {
  let cv = source instanceof Painter ? source.toCanvas() : source;
  if (opts.village && texScale === 2) cv = upscaleCanvas(cv, !!opts.speckle);
  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/* ───────────────────────── palette ───────────────────────── */

export const PAL = {
  grass: ["#4f8a3f", "#62a04a", "#75b555", "#8cc862", "#a7d873"],
  sand: ["#cdb07a", "#dcc28d", "#e9d4a2", "#f4e4bb", "#fbf1d2"],
  path: ["#9b7550", "#b38a5f", "#c6a072", "#d6b588", "#e3c79d"],
  dirt: ["#4e3424", "#654430", "#7d573a", "#956a46", "#a97d53"],
  stone: ["#5d5f6b", "#767887", "#8f93a0", "#aab0ba", "#c7ccd2"],
  wood: ["#5a3a24", "#77502f", "#93663c", "#ae7f4c", "#c89a62"],
  plaster: ["#cdbb98", "#e0d0ae", "#efe3c6", "#f8f0dc"],
  roofRed: ["#7d2f2b", "#a3433a", "#c45b47", "#dd7a5c", "#eea07a"],
  roofNavy: ["#232955", "#323c78", "#45529a", "#5d6cbb", "#8292d8"],
  brass: ["#7a5a22", "#a77d2f", "#d1a645", "#efd27a"],
  leaf: ["#2f5f37", "#3f7a42", "#56984d", "#71b45a", "#93cd6f"],
  pine: ["#1f4a3c", "#2b6049", "#3a7a57", "#4f9466"],
  outline: "#2a2230",
};

export interface SeasonPalette {
  grass: string[];
  sand: string[];
  tree0: string[];
  tree1: string[];
  tree1Fruit: string | null;
  tree2: string[];
  pine: string[];
  snowPineTips: boolean;
  bush: string[];
  bushBerry: string;
  flowers: [string, string, string, string]; // W, P, Y, B petal colors
}

export const SEASON_PAL: Record<Season, SeasonPalette> = {
  spring: {
    grass: ["#509446", "#64ab52", "#7bc05e", "#94d46c", "#afe37f"],
    sand: PAL.sand,
    tree0: ["#2f6237", "#417f44", "#5aa050", "#76bc5e", "#98d474"],
    tree1: ["#944864", "#c76c8b", "#e898b2", "#f6bed0", "#ffdfea"],
    tree1Fruit: "#fff6fa",
    tree2: ["#6d5a33", "#9b8c40", "#c2b652", "#dce072", "#f4f29e"],
    pine: ["#1f4a3c", "#2b6049", "#3a7a57", "#539b6a"],
    snowPineTips: false,
    bush: ["#32683b", "#458549", "#5ea456", "#7cc267", "#9fd97c"],
    bushBerry: "#f7a6c1",
    flowers: ["#fbf6ec", "#f7a6c1", "#ffd96b", "#9bb6ff"],
  },
  summer: {
    grass: ["#43843c", "#549a47", "#67ae52", "#7fc45e", "#9ad670"],
    sand: PAL.sand,
    tree0: PAL.leaf,
    tree1: ["#2e5a35", "#3b7440", "#4f914b", "#6aad58", "#8ccc70"],
    tree1Fruit: "#e8564a",
    tree2: ["#264f34", "#356842", "#478550", "#5ea460", "#7ec478"],
    pine: PAL.pine,
    snowPineTips: false,
    bush: PAL.leaf,
    bushBerry: "#7da6ff",
    flowers: ["#ffffff", "#b69cff", "#ffd34d", "#78a2ff"],
  },
  autumn: {
    grass: ["#6d7232", "#868b3d", "#9ea14a", "#b6b75a", "#cdcc70"],
    sand: PAL.sand,
    tree0: ["#544828", "#7d6934", "#9e8640", "#bf9f4e", "#dbb963"],
    tree1: ["#6e2624", "#9b382f", "#c9523c", "#e4724f", "#f69a6b"],
    tree1Fruit: null,
    tree2: ["#7a541a", "#a97723", "#d49f2e", "#eec244", "#fde070"],
    pine: ["#25493a", "#325e48", "#427756", "#568f65"],
    snowPineTips: false,
    bush: ["#54512a", "#726d35", "#8f8942", "#ad9f52", "#cab965"],
    bushBerry: "#f08030",
    flowers: ["#fff3e6", "#f288a8", "#f2a83b", "#b08ce2"],
  },
  winter: {
    grass: ["#4e6a64", "#64827a", "#7b9b92", "#95b4aa", "#b3cec5"],
    sand: PAL.sand,
    tree0: ["#4d5c68", "#657886", "#7e94a2", "#9bb0be", "#c2d4de"],
    tree1: ["#43525e", "#5a6e7c", "#748998", "#91a6b5", "#d9ebf5"],
    tree1Fruit: "#d94f4f",
    tree2: ["#5c6572", "#75808f", "#929dad", "#b4becb", "#dde6f0"],
    pine: ["#1e3e3c", "#2a544c", "#3a6e5e", "#76a2a8"],
    snowPineTips: true,
    bush: ["#2f4c46", "#3e6258", "#507a6d", "#6c9586", "#9cc0b4"],
    bushBerry: "#e04848",
    flowers: ["#ffffff", "#e6556a", "#ffd873", "#a6c8e8"],
  },
};

/* ───────────────────────── terrain atlas ───────────────────────── */

export const ATLAS_CELLS = 16; // 16×16 cells of 16 px → 256 px
const CELL = 16;

export const ATLAS = {
  grass: [0, 1, 2, 3],
  flower: [4, 5, 6],
  bridgeEW: 7,
  sandBase: 8, // + mask (0..15) handled by sandCell()
  pathBase: 32, // + mask (0..15)
  cliffTop: [48, 49],
  sideLip: 50,
  sideDirt: 51,
  sideCliff: [52, 53],
  sideSand: 54,
  sideCliffLip: 55,
  stairs: 56,
  sidePathLip: 57,
  plazaStone: [58, 59],
  soil: 60,
  bridgeNS: 61,
} as const;

/** Masks: bit0 north, bit1 east, bit2 south, bit3 west → neighbour is NOT the same family. */
export function cellUv(cell: number): [number, number, number, number] {
  const cx = cell % ATLAS_CELLS;
  const cy = Math.floor(cell / ATLAS_CELLS);
  const s = 1 / ATLAS_CELLS;
  const eps = 0.02 / (ATLAS_CELLS * CELL);
  // u0, v0 (bottom), u1, v1 (top) — canvas y grows downward, texture v grows upward.
  return [cx * s + eps, 1 - (cy + 1) * s + eps, (cx + 1) * s - eps, 1 - cy * s - eps];
}

function paintGrass(p: Painter, ox: number, oy: number, seed: number, flowers = false, G = PAL.grass, flowerCols = ["#f6f1e7", "#f7c6d9", "#ffd96b", "#c9b6f2", "#ff9f8a"]): void {
  const r = rng(seed);
  p.rect(ox, oy, CELL, CELL, G[2]);
  // soft mottling
  for (let i = 0; i < 26; i++) {
    const x = ox + Math.floor(r() * CELL);
    const y = oy + Math.floor(r() * CELL);
    p.rect(x, y, 2, 1, r() < 0.5 ? G[1] : G[3]);
  }
  // blades: little "v" tufts
  for (let i = 0; i < 6; i++) {
    const x = ox + 1 + Math.floor(r() * (CELL - 3));
    const y = oy + 2 + Math.floor(r() * (CELL - 3));
    p.px(x, y, G[4]);
    p.px(x + 2, y, G[4]);
    p.px(x + 1, y + 1, G[3]);
    p.px(x + 1, y + 2, G[1]);
  }
  if (flowers) {
    for (let i = 0; i < 7; i++) {
      const x = ox + 1 + Math.floor(r() * (CELL - 3));
      const y = oy + 1 + Math.floor(r() * (CELL - 3));
      const c = flowerCols[Math.floor(r() * flowerCols.length)];
      p.px(x, y + 1, G[0]);
      p.px(x, y, c);
      p.px(x + 1, y, c);
      p.px(x, y - 1, c);
      if (r() < 0.5) p.px(x + 1, y - 1, "#fff6d0");
    }
  }
}

function paintSand(p: Painter, ox: number, oy: number, seed: number, mask: number, G = PAL.grass, S = PAL.sand): void {
  const r = rng(seed);
  p.rect(ox, oy, CELL, CELL, S[2]);
  for (let i = 0; i < 22; i++) p.px(ox + Math.floor(r() * CELL), oy + Math.floor(r() * CELL), r() < 0.5 ? S[1] : S[3]);
  for (let i = 0; i < 3; i++) p.px(ox + Math.floor(r() * CELL), oy + Math.floor(r() * CELL), S[4]);
  for (let i = 0; i < 2; i++) p.px(ox + Math.floor(r() * CELL), oy + Math.floor(r() * CELL), "#b89a68");
  grassFringe(p, ox, oy, mask, seed + 7, G);
}

function paintPath(p: Painter, ox: number, oy: number, seed: number, mask: number, G = PAL.grass): void {
  const r = rng(seed);
  const P = PAL.path;
  p.rect(ox, oy, CELL, CELL, P[2]);
  for (let i = 0; i < 30; i++) p.px(ox + Math.floor(r() * CELL), oy + Math.floor(r() * CELL), r() < 0.55 ? P[1] : P[3]);
  // pebbles with highlight
  for (let i = 0; i < 4; i++) {
    const x = ox + 1 + Math.floor(r() * (CELL - 3));
    const y = oy + 1 + Math.floor(r() * (CELL - 3));
    p.rect(x, y, 2, 1, P[4]);
    p.rect(x, y + 1, 2, 1, P[0]);
  }
  grassFringe(p, ox, oy, mask, seed + 3, G);
}

/** Irregular grass edge (2–3 px) on the sides whose mask bit is set. */
function grassFringe(p: Painter, ox: number, oy: number, mask: number, seed: number, G = PAL.grass): void {
  const r = rng(seed);
  for (let i = 0; i < CELL; i++) {
    const d = 1 + Math.floor(r() * 2.4);
    if (mask & 1) for (let k = 0; k < d; k++) p.px(ox + i, oy + k, k === d - 1 ? G[1] : G[2]);
    if (mask & 4) for (let k = 0; k < d; k++) p.px(ox + i, oy + CELL - 1 - k, k === d - 1 ? G[1] : G[2]);
    if (mask & 8) for (let k = 0; k < d; k++) p.px(ox + k, oy + i, k === d - 1 ? G[1] : G[2]);
    if (mask & 2) for (let k = 0; k < d; k++) p.px(ox + CELL - 1 - k, oy + i, k === d - 1 ? G[1] : G[2]);
  }
}

function paintPlanks(p: Painter, ox: number, oy: number, vertical: boolean, seed: number): void {
  const r = rng(seed);
  const W = PAL.wood;
  for (let j = 0; j < 4; j++) {
    for (let k = 0; k < CELL; k++) {
      for (let t = 0; t < 4; t++) {
        const shade = t === 0 ? W[4] : t === 3 ? W[1] : W[3];
        const x = vertical ? ox + j * 4 + t : ox + k;
        const y = vertical ? oy + k : oy + j * 4 + t;
        p.px(x, y, shade);
      }
    }
    // nails + grain
    const a = Math.floor(r() * 12) + 2;
    if (vertical) {
      p.px(ox + j * 4 + 1, oy + 1, W[0]);
      p.px(ox + j * 4 + 1, oy + 14, W[0]);
      p.px(ox + j * 4 + 2, oy + a, W[2]);
    } else {
      p.px(ox + 1, oy + j * 4 + 1, W[0]);
      p.px(ox + 14, oy + j * 4 + 1, W[0]);
      p.px(ox + a, oy + j * 4 + 2, W[2]);
    }
  }
}

function paintSideLip(p: Painter, ox: number, oy: number, seed: number, kind: "grass" | "cliff" | "path", G = PAL.grass): void {
  const r = rng(seed);
  const D = PAL.dirt;
  const St = PAL.stone;
  // body
  if (kind === "cliff") {
    p.rect(ox, oy, CELL, CELL, St[2]);
    for (let row = 0; row < 4; row++) {
      const y = oy + 3 + row * 4;
      p.rect(ox, y, CELL, 1, St[1]);
      const brk = Math.floor(r() * 12);
      p.px(ox + brk, y + 1, St[1]);
      p.px(ox + brk, y + 2, St[1]);
      p.rect(ox + Math.floor(r() * 12), y - 1, 3, 1, St[3]);
    }
  } else {
    p.rect(ox, oy, CELL, CELL, D[2]);
    for (let i = 0; i < 18; i++) p.px(ox + Math.floor(r() * CELL), oy + Math.floor(r() * CELL), r() < 0.5 ? D[1] : D[3]);
    for (let i = 0; i < 3; i++) {
      const x = ox + Math.floor(r() * 14);
      const y = oy + 6 + Math.floor(r() * 9);
      p.rect(x, y, 2, 2, St[2]);
      p.px(x, y, St[3]);
    }
  }
  // overhanging top
  const top = kind === "path" ? PAL.path : G;
  for (let i = 0; i < CELL; i++) {
    const d = 2 + Math.floor(r() * 2.5);
    for (let k = 0; k < d; k++) p.px(ox + i, oy + k, k === 0 ? top[3] : k === d - 1 ? top[0] : top[2]);
  }
}

function paintSideDirt(p: Painter, ox: number, oy: number, seed: number, cliff: boolean): void {
  const r = rng(seed);
  if (cliff) {
    const St = PAL.stone;
    p.rect(ox, oy, CELL, CELL, St[2]);
    for (let row = 0; row < 4; row++) {
      const y = oy + 1 + row * 4;
      p.rect(ox, y, CELL, 1, St[1]);
      const brk = (Math.floor(r() * 8) + row * 5) % 14;
      p.rect(ox + brk, y + 1, 1, 3, St[1]);
      p.rect(ox + Math.floor(r() * 12), y + 1, 3, 1, St[3]);
    }
    return;
  }
  const D = PAL.dirt;
  p.rect(ox, oy, CELL, CELL, D[1]);
  for (let i = 0; i < 24; i++) p.px(ox + Math.floor(r() * CELL), oy + Math.floor(r() * CELL), r() < 0.5 ? D[0] : D[2]);
  for (let i = 0; i < 3; i++) {
    const x = ox + Math.floor(r() * 14);
    const y = oy + Math.floor(r() * 14);
    p.rect(x, y, 2, 2, PAL.stone[1]);
    p.px(x, y, PAL.stone[2]);
  }
}

function paintSideSand(p: Painter, ox: number, oy: number, seed: number): void {
  const r = rng(seed);
  const S = PAL.sand;
  p.rect(ox, oy, CELL, CELL, S[1]);
  for (let i = 0; i < 20; i++) p.px(ox + Math.floor(r() * CELL), oy + Math.floor(r() * CELL), r() < 0.5 ? S[0] : S[2]);
  p.rect(ox, oy, CELL, 1, S[3]);
}

function paintStairs(p: Painter, ox: number, oy: number): void {
  const St = PAL.stone;
  for (let s = 0; s < 4; s++) {
    const y = oy + s * 4;
    p.rect(ox, y, CELL, 4, St[2]);
    p.rect(ox, y, CELL, 1, St[4]);
    p.rect(ox, y + 3, CELL, 1, St[1]);
    p.px(ox + ((s * 5) % 13) + 1, y + 1, St[3]);
  }
  p.rect(ox, oy, 1, CELL, St[0]);
  p.rect(ox + CELL - 1, oy, 1, CELL, St[0]);
}

function paintPlazaStone(p: Painter, ox: number, oy: number, seed: number): void {
  const r = rng(seed);
  const St = ["#9c8f80", "#b5a898", "#cdc1b0", "#e0d6c6"];
  p.rect(ox, oy, CELL, CELL, St[0]);
  // 4 offset slabs
  const slabs = [
    [0, 0, 8, 8],
    [8, 0, 8, 8],
    [0, 8, 6, 8],
    [6, 8, 10, 8],
  ];
  for (const [x, y, w, h] of slabs) {
    p.rect(ox + x, oy + y, w - 1, h - 1, r() < 0.5 ? St[2] : St[1]);
    p.rect(ox + x, oy + y, w - 1, 1, St[3]);
    if (r() < 0.6) p.px(ox + x + 2 + Math.floor(r() * (w - 4)), oy + y + 2 + Math.floor(r() * (h - 4)), St[0]);
  }
}

function paintSoil(p: Painter, ox: number, oy: number, seed: number): void {
  // freshly cleared plot: warm earth with soft clods, no plank-like stripes
  const r = rng(seed);
  const D = ["#8a6242", "#9c7250", "#ad835e", "#bf966f"];
  p.rect(ox, oy, CELL, CELL, D[2]);
  for (let i = 0; i < 40; i++) p.px(ox + Math.floor(r() * CELL), oy + Math.floor(r() * CELL), r() < 0.5 ? D[1] : D[3]);
  for (let i = 0; i < 5; i++) {
    const x = ox + Math.floor(r() * 14);
    const y = oy + Math.floor(r() * 14);
    p.rect(x, y, 2, 1, D[3]);
    p.rect(x, y + 1, 2, 1, D[0]);
  }
  if (r() < 0.7) p.px(ox + Math.floor(r() * CELL), oy + Math.floor(r() * CELL), PAL.grass[3]);
}

const atlasCache = new Map<Season, THREE.CanvasTexture>();

export function getTerrainAtlas(season: Season = "spring"): THREE.CanvasTexture {
  const hit = atlasCache.get(season);
  if (hit) return hit;
  const sp = SEASON_PAL[season];
  const size = ATLAS_CELLS * CELL;
  const p = new Painter(size, size);
  const at = (cell: number): [number, number] => [(cell % ATLAS_CELLS) * CELL, Math.floor(cell / ATLAS_CELLS) * CELL];
  ATLAS.grass.forEach((c, i) => paintGrass(p, ...at(c), 100 + i, false, sp.grass));
  ATLAS.flower.forEach((c, i) => paintGrass(p, ...at(c), 200 + i, true, sp.grass, sp.flowers));
  for (let m = 0; m < 16; m++) {
    paintSand(p, ...at(ATLAS.sandBase + m + (m >= 8 ? ATLAS_CELLS - 8 : 0)), 300 + m, m, sp.grass, sp.sand);
    paintPath(p, ...at(ATLAS.pathBase + m), 400 + m, m, sp.grass);
  }
  paintPlanks(p, ...at(ATLAS.bridgeEW), true, 501);
  paintPlanks(p, ...at(ATLAS.bridgeNS), false, 502);
  ATLAS.cliffTop.forEach((c, i) => {
    paintGrass(p, ...at(c), 600 + i, false, sp.grass);
    const r = rng(610 + i);
    const [ox, oy] = at(c);
    for (let k = 0; k < 3; k++) {
      const x = ox + 2 + Math.floor(r() * 10);
      const y = oy + 2 + Math.floor(r() * 10);
      p.rect(x, y, 3, 2, PAL.stone[2]);
      p.rect(x, y, 3, 1, PAL.stone[3]);
    }
  });
  paintSideLip(p, ...at(ATLAS.sideLip), 700, "grass", sp.grass);
  paintSideDirt(p, ...at(ATLAS.sideDirt), 701, false);
  ATLAS.sideCliff.forEach((c, i) => paintSideDirt(p, ...at(c), 702 + i, true));
  paintSideSand(p, ...at(ATLAS.sideSand), 705);
  paintSideLip(p, ...at(ATLAS.sideCliffLip), 706, "cliff", sp.grass);
  paintStairs(p, ...at(ATLAS.stairs));
  paintSideLip(p, ...at(ATLAS.sidePathLip), 707, "path", sp.grass);
  ATLAS.plazaStone.forEach((c, i) => paintPlazaStone(p, ...at(c), 800 + i));
  paintSoil(p, ...at(ATLAS.soil), 900);
  const tex = pixelTexture(p, false, { village: true, speckle: true });
  atlasCache.set(season, tex);
  return tex;
}

/** Sand autotile cell for a mask (cells 8..15 and 24..31). */
export function sandCell(mask: number): number {
  return ATLAS.sandBase + mask + (mask >= 8 ? ATLAS_CELLS - 8 : 0);
}
export function pathCell(mask: number): number {
  return ATLAS.pathBase + mask;
}

/* ───────────────────────── sprites (billboards) ───────────────────────── */

export interface SpriteSheet {
  texture: THREE.CanvasTexture;
  /** uv rects per frame: u0, v0, u1, v1 */
  frames: Record<string, [number, number, number, number]>;
  /** pixel sizes per frame */
  sizes: Record<string, [number, number]>;
}

function paintRoundTree(w: number, h: number, seed: number, palette: string[], fruit: string | null): Painter {
  const p = new Painter(w, h);
  const r = rng(seed);
  const cx = w / 2;
  // trunk
  const tw = 4;
  const trunkTop = Math.floor(h * 0.55);
  p.rect(cx - tw / 2, trunkTop, tw, h - trunkTop - 1, PAL.wood[2]);
  p.rect(cx - tw / 2, trunkTop, 1, h - trunkTop - 1, PAL.wood[3]);
  p.rect(cx + tw / 2 - 1, trunkTop, 1, h - trunkTop - 1, PAL.wood[1]);
  p.rect(cx - tw / 2 - 1, h - 2, tw + 2, 1, PAL.wood[1]); // root flare
  // canopy built from blobs on separate buffer so non-green palettes (sakura/maple/gold/frost) shade properly
  const canopy = new Painter(w, h);
  const blobs: [number, number, number][] = [];
  const cy = h * 0.36;
  const R = w * 0.3;
  blobs.push([cx, cy, R * 1.05]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r() * 0.6;
    blobs.push([cx + Math.cos(a) * R * 0.62, cy + Math.sin(a) * R * 0.5, R * (0.55 + r() * 0.15)]);
  }
  for (const [bx, by, br] of blobs) canopy.disc(bx, by, br, palette[1]);
  // shading: light from top-left
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!canopy.get(x, y)) continue;
      const nx = (x - cx) / R;
      const ny = (y - cy) / R;
      const l = -nx * 0.55 - ny * 0.8 + (r() - 0.5) * 0.35;
      const c = l > 0.55 ? palette[4] : l > 0.15 ? palette[3] : l > -0.45 ? palette[2] : palette[1];
      canopy.px(x, y, c);
    }
  // leaf clusters texture: little arcs
  for (let i = 0; i < 18; i++) {
    const x = Math.floor(cx - R + r() * R * 2);
    const y = Math.floor(cy - R * 0.9 + r() * R * 1.6);
    if (!canopy.get(x, y) || !canopy.get(x + 2, y + 1)) continue;
    canopy.px(x, y + 1, palette[1]);
    canopy.px(x + 1, y + 1, palette[1]);
    canopy.px(x + 2, y, palette[1]);
    canopy.px(x + 1, y, palette[3]);
  }
  if (fruit) {
    for (let i = 0; i < 5; i++) {
      const x = Math.floor(cx - R * 0.8 + r() * R * 1.6);
      const y = Math.floor(cy - R * 0.4 + r() * R * 1.0);
      if (!canopy.get(x, y)) continue;
      canopy.rect(x, y, 2, 2, fruit);
      canopy.px(x, y, "#ffffff");
    }
  }
  p.blit(canopy, 0, 0);
  p.outline(palette[0]);
  return p;
}

function paintPine(w: number, h: number, seed: number, P = PAL.pine, snowTips = false): Painter {
  const p = new Painter(w, h);
  const r = rng(seed);
  const cx = w / 2;
  p.rect(cx - 2, h - 7, 4, 6, PAL.wood[1]);
  p.rect(cx - 2, h - 7, 1, 6, PAL.wood[2]);
  const tiers = 4;
  for (let t = 0; t < tiers; t++) {
    const top = 2 + t * ((h - 10) / tiers) * 0.85;
    const bottom = top + (h - 10) / tiers + 4;
    const half = (w / 2 - 1) * (0.45 + (t / (tiers - 1)) * 0.55);
    for (let y = Math.floor(top); y < bottom; y++) {
      const k = (y - top) / (bottom - top);
      const hw = Math.max(1, half * k + 1);
      for (let x = Math.floor(cx - hw); x <= Math.ceil(cx + hw); x++) {
        const side = (x - cx) / hw;
        const c = side < -0.3 ? P[3] : side < 0.35 ? P[2] : P[1];
        if (snowTips && k < 0.25 && side < 0.45) p.px(x, y, "#e6f2fa");
        else p.px(x, y, k > 0.85 && r() < 0.5 ? P[1] : c);
      }
    }
  }
  // highlights
  for (let i = 0; i < 10; i++) {
    const x = Math.floor(cx - 4 + r() * 6);
    const y = Math.floor(4 + r() * (h - 14));
    if (p.get(x, y)) p.px(x, y, snowTips ? "#ffffff" : P[3]);
  }
  p.outline(P[0]);
  return p;
}

function paintBush(w: number, h: number, seed: number, berries: string | null, L = PAL.leaf): Painter {
  const p = new Painter(w, h);
  const r = rng(seed);
  p.disc(w * 0.32, h * 0.62, h * 0.38, L[2]);
  p.disc(w * 0.66, h * 0.6, h * 0.4, L[2]);
  p.disc(w * 0.5, h * 0.45, h * 0.42, L[2]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!p.get(x, y)) continue;
      const l = -(x / w - 0.5) * 0.6 - (y / h - 0.5) * 1.2 + (r() - 0.5) * 0.4;
      p.px(x, y, l > 0.45 ? L[4] : l > 0.05 ? L[3] : l > -0.4 ? L[2] : L[1]);
    }
  if (berries)
    for (let i = 0; i < 6; i++) {
      const x = Math.floor(2 + r() * (w - 4));
      const y = Math.floor(2 + r() * (h - 5));
      if (p.get(x, y)) {
        p.px(x, y, berries);
        p.px(x + 1, y, berries);
        if (berries === "#7da6ff") p.px(x, y + 1, "#b4ccff"); // hydrangea cluster feel
      }
    }
  p.outline(L[0]);
  return p;
}

function paintTuft(seed: number, colors: string[]): Painter {
  const p = new Painter(8, 8);
  const r = rng(seed);
  for (let i = 0; i < 5; i++) {
    const x = 1 + Math.floor(r() * 6);
    const hgt = 3 + Math.floor(r() * 4);
    for (let k = 0; k < hgt; k++) p.px(x + (k > hgt / 2 && r() < 0.4 ? (r() < 0.5 ? -1 : 1) : 0), 7 - k, k === hgt - 1 ? colors[2] : k < 2 ? colors[0] : colors[1]);
  }
  return p;
}

function paintFlowerClump(seed: number, petal: string, center: string): Painter {
  const p = new Painter(8, 8);
  const r = rng(seed);
  const L = PAL.leaf;
  for (let i = 0; i < 3; i++) {
    const x = 1 + Math.floor(r() * 5);
    const top = 1 + Math.floor(r() * 3);
    for (let y = top + 1; y < 8; y++) p.px(x, y, L[2]);
    p.px(x - 1, top, petal);
    p.px(x + 1, top, petal);
    p.px(x, top - 1, petal);
    p.px(x, top + 1, petal);
    p.px(x, top, center);
  }
  p.px(2, 6, L[3]);
  p.px(5, 5, L[3]);
  return p;
}

function paintReeds(seed: number): Painter {
  const p = new Painter(8, 12);
  const r = rng(seed);
  for (let i = 0; i < 4; i++) {
    const x = 1 + i * 2;
    const hgt = 6 + Math.floor(r() * 5);
    for (let k = 0; k < hgt; k++) p.px(x, 11 - k, k > hgt - 3 ? "#7a4f2e" : k < 3 ? "#4f7f45" : "#6c9c55");
  }
  return p;
}

function paintRock(seed: number, big: boolean): Painter {
  const w = big ? 16 : 8;
  const h = big ? 12 : 6;
  const p = new Painter(w, h);
  const r = rng(seed);
  const S = PAL.stone;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = (x + 0.5 - w / 2) / (w / 2);
      const dy = (y + 0.5 - h * 0.62) / (h * 0.62);
      if (dx * dx + dy * dy * (y < h * 0.62 ? 1 : 3) > 1) continue;
      const l = -dx * 0.5 - dy * 0.8 + (r() - 0.5) * 0.2;
      p.px(x, y, l > 0.5 ? S[4] : l > 0.05 ? S[3] : l > -0.4 ? S[2] : S[1]);
    }
  if (big) {
    p.px(5, 4, PAL.grass[2]);
    p.px(6, 3, PAL.grass[3]);
    p.px(4, 4, PAL.grass[1]);
  }
  p.outline(S[0]);
  return p;
}

function paintShell(): Painter {
  const p = new Painter(6, 5);
  const c = ["#f2c6b5", "#e59f8b", "#fbe6dc"];
  p.rect(1, 1, 4, 3, c[0]);
  p.px(0, 3, c[1]);
  p.px(5, 3, c[1]);
  p.px(2, 1, c[2]);
  p.px(3, 2, c[1]);
  p.px(1, 2, c[1]);
  p.rect(2, 4, 2, 1, c[1]);
  return p;
}

function paintVeggie(kind: number): Painter {
  const p = new Painter(8, 8);
  if (kind === 0) {
    // cabbage
    p.disc(4, 5, 3, "#8fcf6d");
    p.disc(4, 5, 1.6, "#c4ec97");
    p.px(1, 4, "#5f9a4a");
    p.px(6, 6, "#5f9a4a");
  } else if (kind === 1) {
    // carrot tops
    for (const x of [2, 4, 6]) {
      p.px(x, 2, "#6fb24f");
      p.px(x - 1, 3, "#6fb24f");
      p.px(x + 1, 3, "#4f8a3f");
      p.px(x, 4, "#4f8a3f");
      p.rect(x - 1, 6, 2, 2, "#f08a3c");
      p.px(x - 1, 5, "#f8b25a");
    }
  } else {
    // tomato vine
    p.rect(3, 0, 1, 8, "#8d6a43");
    p.disc(2, 3, 1.5, "#5f9a4a");
    p.disc(5, 5, 1.6, "#5f9a4a");
    p.rect(1, 4, 2, 2, "#e1483a");
    p.rect(5, 2, 2, 2, "#e1483a");
    p.px(1, 4, "#ff9a8a");
  }
  return p;
}

function paintCloud(): Painter {
  const p = new Painter(48, 20);
  const blobs: [number, number, number][] = [
    [12, 13, 7],
    [22, 9, 9],
    [33, 11, 8],
    [40, 14, 5],
    [6, 15, 4],
  ];
  for (const [x, y, rr] of blobs) p.disc(x, y, rr, "#ffffff");
  for (let y = 0; y < 20; y++)
    for (let x = 0; x < 48; x++) {
      if (!p.get(x, y)) continue;
      if (y > 14) p.px(x, y, "#dfe8f3");
      if (y > 17) p.px(x, y, "#c9d6e8");
    }
  return p;
}

export type SpriteName =
  | "tree0"
  | "tree1"
  | "tree2"
  | "pine0"
  | "pine1"
  | "bush0"
  | "bush1"
  | "tuft0"
  | "tuft1"
  | "flowerW"
  | "flowerP"
  | "flowerY"
  | "flowerB"
  | "reeds0"
  | "reeds1"
  | "rock0"
  | "rock1"
  | "rockBig"
  | "shell"
  | "veg0"
  | "veg1"
  | "veg2"
  | "cloud";

const spriteSheetCache = new Map<Season, SpriteSheet>();

/** One packed sheet for all instanced billboard sprites (shelf packing), per season. */
export function getSpriteSheet(season: Season = "spring"): SpriteSheet {
  const hit = spriteSheetCache.get(season);
  if (hit) return hit;
  const sp = SEASON_PAL[season];
  const items: [SpriteName, Painter][] = [
    ["tree0", paintRoundTree(32, 40, 11, sp.tree0, null)],
    ["tree1", paintRoundTree(32, 40, 12, sp.tree1, sp.tree1Fruit)],
    ["tree2", paintRoundTree(28, 34, 13, sp.tree2, null)],
    ["pine0", paintPine(24, 44, 21, sp.pine, sp.snowPineTips)],
    ["pine1", paintPine(20, 36, 22, sp.pine, sp.snowPineTips)],
    ["bush0", paintBush(16, 12, 31, null, sp.bush)],
    ["bush1", paintBush(16, 12, 32, sp.bushBerry, sp.bush)],
    ["tuft0", paintTuft(41, [sp.grass[1], sp.grass[2], sp.grass[4]])],
    ["tuft1", paintTuft(42, [sp.grass[0], sp.grass[2], sp.grass[3]])],
    ["flowerW", paintFlowerClump(51, sp.flowers[0], "#f4c542")],
    ["flowerP", paintFlowerClump(52, sp.flowers[1], "#fff0a8")],
    ["flowerY", paintFlowerClump(53, sp.flowers[2], "#d0702c")],
    ["flowerB", paintFlowerClump(54, sp.flowers[3], "#ffffff")],
    ["reeds0", paintReeds(61)],
    ["reeds1", paintReeds(62)],
    ["rock0", paintRock(71, false)],
    ["rock1", paintRock(72, false)],
    ["rockBig", paintRock(73, true)],
    ["shell", paintShell()],
    ["veg0", paintVeggie(0)],
    ["veg1", paintVeggie(1)],
    ["veg2", paintVeggie(2)],
    ["cloud", paintCloud()],
  ];
  const W = 256;
  const sheet = new Painter(W, 128);
  let x = 0;
  let y = 0;
  let rowH = 0;
  const frames: SpriteSheet["frames"] = {};
  const sizes: SpriteSheet["sizes"] = {};
  for (const [name, p] of items) {
    if (x + p.w + 1 > W) {
      x = 0;
      y += rowH + 1;
      rowH = 0;
    }
    sheet.blit(p, x, y);
    const e = 0.01;
    frames[name] = [(x + e) / W, 1 - (y + p.h - e) / sheet.h, (x + p.w - e) / W, 1 - (y + e) / sheet.h];
    sizes[name] = [p.w, p.h];
    x += p.w + 1;
    rowH = Math.max(rowH, p.h);
  }
  const built: SpriteSheet = { texture: pixelTexture(sheet, false, { village: true }), frames, sizes };
  spriteSheetCache.set(season, built);
  return built;
}

/* ───────────────────────── building materials (repeatable 16 px) ───────────────────────── */

export type BuildTex =
  | "plaster"
  | "timber"
  | "planks"
  | "plankWall"
  | "stoneWall"
  | "roofRed"
  | "roofNavy"
  | "roofGreen"
  | "roofSky"
  | "roofStarlight"
  | "roofHerb"
  | "roofGlass"
  | "roofHanok"
  | "wallStarlight"
  | "wallHerb"
  | "wallGlass"
  | "wallHanok"
  | "domeNavy"
  | "brass"
  | "brick"
  | "thatch"
  | "notice"
  | "soil"
  | "window"
  | "windowRound"
  | "door"
  | "doorArch"
  | "doorStarlight"
  | "doorHerb"
  | "doorGlass"
  | "doorHanok"
  | "starFlag"
  | "pennantAhead"
  | "pennantTied"
  | "pennantBehind"
  | "awning"
  | "signAdopt"
  | "lanternGlow"
  | "glowPool";

function paintRoof(p: Painter, R: string[], seed: number): void {
  const r = rng(seed);
  for (let row = 0; row < 4; row++) {
    const y = row * 4;
    const off = row % 2 ? 2 : 0;
    p.rect(0, y, 16, 4, R[2]);
    p.rect(0, y + 3, 16, 1, R[0]);
    p.rect(0, y + 2, 16, 1, R[1]);
    for (let x = off; x < 16; x += 4) {
      p.px(x, y, R[3]);
      p.px(x + 1, y, R[3]);
      p.px(x + 3, y, R[1]);
      p.px(x + 3, y + 1, R[1]);
      if (r() < 0.25) p.px(x + 1, y + 1, R[4]);
    }
  }
}

function paintTimber(p: Painter): void {
  const Pl = PAL.plaster;
  p.rect(0, 0, 16, 16, Pl[2]);
  for (let i = 0; i < 10; i++) p.px((i * 7) % 16, (i * 5 + 3) % 16, Pl[1]);
  p.rect(0, 0, 2, 16, PAL.wood[1]);
  p.rect(0, 0, 1, 16, PAL.wood[2]);
  p.rect(0, 14, 16, 2, PAL.wood[1]);
  p.rect(0, 14, 16, 1, PAL.wood[2]);
}

function paintWindow(p: Painter, round: boolean): void {
  // transparent outside, frame + four panes; glass drawn mid-blue (emissive mask uses alpha of panes)
  const W = PAL.wood;
  if (round) {
    p.disc(8, 8, 7.5, W[1]);
    p.disc(8, 8, 6.5, PAL.brass[2]);
    p.disc(8, 8, 5.2, "#2f4f7a");
    p.rect(7, 3, 2, 10, PAL.brass[1]);
    p.rect(3, 7, 10, 2, PAL.brass[1]);
    p.px(5, 5, "#9fc3e8");
    p.px(6, 5, "#9fc3e8");
    p.px(5, 6, "#9fc3e8");
    return;
  }
  p.rect(0, 0, 16, 16, W[1]);
  p.rect(1, 1, 14, 14, W[3]);
  p.rect(2, 2, 12, 11, "#2f4f7a");
  p.rect(7, 2, 2, 11, W[3]);
  p.rect(2, 7, 12, 1, W[3]);
  p.px(3, 3, "#9fc3e8");
  p.px(4, 3, "#9fc3e8");
  p.px(3, 4, "#9fc3e8");
  p.px(10, 3, "#9fc3e8");
  // sill + flower box
  p.rect(0, 13, 16, 3, W[2]);
  p.rect(0, 13, 16, 1, W[4]);
  for (const [x, c] of [
    [2, "#f59bbd"],
    [5, "#ffd34d"],
    [9, "#fbf6ec"],
    [12, "#f59bbd"],
  ] as const) {
    p.px(x, 12, c);
    p.px(x + 1, 12, PAL.leaf[3]);
  }
}

function paintDoor(p: Painter, arch: boolean): void {
  const W = PAL.wood;
  p.rect(1, arch ? 3 : 1, 14, 15, W[1]);
  if (arch) {
    p.rect(3, 1, 10, 2, W[1]);
    p.rect(2, 2, 12, 1, W[1]);
  }
  p.rect(2, arch ? 3 : 2, 12, 14, W[3]);
  for (const x of [5, 9]) p.rect(x, arch ? 3 : 2, 1, 14, W[2]);
  p.rect(2, 8, 12, 1, W[2]);
  p.rect(11, 9, 2, 2, PAL.brass[3]);
  p.rect(5, arch ? 4 : 3, 6, 3, "#2f4f7a");
  p.px(6, arch ? 4 : 3, "#9fc3e8");
}

function paintNotice(p: Painter): void {
  const W = PAL.wood;
  p.rect(0, 0, 16, 16, W[2]);
  p.rect(1, 1, 14, 14, "#c8a67a");
  // pinned notes
  const notes: [number, number, string][] = [
    [2, 2, "#fbf6ec"],
    [8, 3, "#ffe7a3"],
    [3, 9, "#cfe8ff"],
    [9, 9, "#ffd3df"],
  ];
  for (const [x, y, c] of notes) {
    p.rect(x, y, 5, 5, c);
    p.rect(x + 1, y + 2, 3, 1, "#8c8c96");
    p.rect(x + 1, y + 3, 2, 1, "#8c8c96");
    p.px(x + 2, y, "#e1483a");
  }
}

function paintStarFlag(p: Painter): void {
  p.rect(0, 0, 16, 10, "#3f4fa3");
  p.rect(0, 0, 16, 1, "#5d6cbb");
  p.rect(0, 9, 16, 1, "#2a3577");
  // star
  const S = "#ffd85a";
  p.rect(7, 2, 2, 6, S);
  p.rect(5, 4, 6, 2, S);
  p.px(6, 7, S);
  p.px(9, 7, S);
  p.px(8, 3, "#fff3c2");
  // tail notch
  p.rect(14, 4, 2, 2, "#00000000" as unknown as string, 0);
}

function paintPennant(p: Painter, colMain: string, colHi: string, colDark: string, ink: string): void {
  // Triangular crisp pixel banner (16×10) pointing right, transparent outside
  for (let x = 0; x < 16; x++) {
    const halfSpan = Math.max(1, Math.round(4.5 * (1 - x / 15.5)));
    const y0 = 5 - halfSpan;
    const h = halfSpan * 2;
    p.rect(x, y0, 1, h, colMain);
    p.px(x, y0, ink);
    p.px(x, y0 + h - 1, ink);
    if (h > 2) p.px(x, y0 + 1, colHi);
    if (h > 3) p.px(x, y0 + h - 2, colDark);
  }
  p.rect(0, 0, 1, 10, ink);
  // Crisp mini pixel star near hoist side
  p.rect(3, 4, 3, 2, "#fff9e0");
  p.rect(4, 3, 1, 4, "#fff9e0");
}

function paintSkinDoor(
  p: Painter,
  frameDark: string,
  frameLight: string,
  panel: string,
  panelShade: string,
  glass: string,
  glassHi: string,
  knob: string,
  hanokLattice = false
): void {
  p.rect(1, 1, 14, 15, frameDark);
  p.rect(2, 2, 12, 14, panel);
  p.rect(2, 2, 12, 1, frameLight);
  for (const x of [5, 9]) p.rect(x, 2, 1, 14, panelShade);
  p.rect(2, 8, 12, 1, panelShade);
  if (hanokLattice) {
    // Traditional wooden lattice panes over cream hanji paper
    p.rect(3, 3, 10, 5, glass);
    p.rect(3, 3, 1, 5, frameDark);
    p.rect(7, 3, 2, 5, frameDark);
    p.rect(12, 3, 1, 5, frameDark);
    p.rect(3, 5, 10, 1, frameDark);
    p.px(4, 4, glassHi);
    p.px(10, 4, glassHi);
    p.rect(10, 10, 2, 2, knob);
  } else {
    p.rect(5, 3, 6, 3, glass);
    p.px(6, 3, glassHi);
    p.px(5, 4, glassHi);
    p.rect(11, 9, 2, 2, knob);
  }
}

function paintAwning(p: Painter): void {
  for (let x = 0; x < 16; x++) {
    const c = Math.floor(x / 4) % 2 ? "#fbf1e0" : "#e2674f";
    p.rect(x, 0, 1, 13, c);
    if (x % 4 === 1) p.px(x, 13, c);
    if (x % 4 >= 1 && x % 4 <= 2) p.rect(x, 13, 1, 2, c);
  }
  p.rect(0, 0, 16, 1, "#b9473a");
}

function paintSign(p: Painter): void {
  // 48×24 adoption sign with Korean text (crisp pixel font fallback via canvas text).
  const W = PAL.wood;
  p.rect(0, 0, 48, 20, W[1]);
  p.rect(1, 1, 46, 18, W[3]);
  p.rect(1, 1, 46, 1, W[4]);
  p.rect(1, 18, 46, 1, W[2]);
  p.px(2, 2, W[0]);
  p.px(45, 2, W[0]);
  p.px(2, 17, W[0]);
  p.px(45, 17, W[0]);
}

export function paintSignCanvas(text: string): HTMLCanvasElement {
  const p = new Painter(48, 20);
  paintSign(p);
  const cv = p.toCanvas();
  const ctx = cv.getContext("2d");
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.font = "bold 10px 'Galmuri11', 'Apple SD Gothic Neo', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#4a2e1c";
    ctx.fillText(text, 24, 10.5);
    // snap anti-aliased glyph pixels to binary for a pixel look
    const img = ctx.getImageData(0, 0, 48, 20);
    const d = img.data;
    const base = p.data;
    for (let i = 0; i < d.length; i += 4) {
      const changed = Math.abs(d[i] - base[i]) + Math.abs(d[i + 1] - base[i + 1]) + Math.abs(d[i + 2] - base[i + 2]);
      if (changed > 0) {
        const ink = changed > 90;
        d[i] = ink ? 0x4a : base[i];
        d[i + 1] = ink ? 0x2e : base[i + 1];
        d[i + 2] = ink ? 0x1c : base[i + 2];
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  return cv;
}

function paintGlow(p: Painter, rings: number): void {
  const c = p.w / 2;
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      const d = Math.hypot(x + 0.5 - c, y + 0.5 - c) / c;
      if (d > 1) continue;
      const step = Math.ceil((1 - d) * rings) / rings; // banded (pixel-art) falloff
      p.px(x, y, "#ffffff", Math.round(step * step * 255));
    }
}

const buildCache = new Map<BuildTex, THREE.CanvasTexture>();
scaleListeners.push(() => {
  // textures are regenerated at the new scale on next use (old ones are left to their owners)
  buildCache.clear();
  atlasCache.clear();
  spriteSheetCache.clear();
});

export function getBuildTexture(kind: BuildTex): THREE.CanvasTexture {
  const hit = buildCache.get(kind);
  if (hit) return hit;
  let p: Painter;
  let repeat = true;
  switch (kind) {
    case "plaster": {
      p = new Painter(16, 16);
      const r = rng(5);
      p.rect(0, 0, 16, 16, PAL.plaster[2]);
      for (let i = 0; i < 14; i++) p.px(Math.floor(r() * 16), Math.floor(r() * 16), r() < 0.6 ? PAL.plaster[1] : PAL.plaster[3]);
      break;
    }
    case "timber":
      p = new Painter(16, 16);
      paintTimber(p);
      break;
    case "planks":
      p = new Painter(16, 16);
      paintPlanks(p, 0, 0, false, 9);
      break;
    case "plankWall":
      p = new Painter(16, 16);
      paintPlanks(p, 0, 0, true, 10);
      break;
    case "stoneWall": {
      p = new Painter(16, 16);
      const S = PAL.stone;
      p.rect(0, 0, 16, 16, S[1]);
      const r = rng(12);
      for (let row = 0; row < 4; row++) {
        const off = row % 2 ? 4 : 0;
        for (let x = -off; x < 16; x += 8) {
          const c = r() < 0.5 ? S[2] : S[3];
          p.rect(x + 1, row * 4 + 1, 6, 3, c);
          p.rect(x + 1, row * 4 + 1, 6, 1, S[4]);
        }
      }
      break;
    }
    case "brick": {
      p = new Painter(16, 16);
      p.rect(0, 0, 16, 16, "#d9cbb5");
      for (let row = 0; row < 4; row++) {
        const off = row % 2 ? 4 : 0;
        for (let x = -off; x < 16; x += 8) {
          p.rect(x + 1, row * 4, 7, 3, row % 2 ? "#b4553f" : "#c4664c");
          p.rect(x + 1, row * 4, 7, 1, "#d98066");
        }
      }
      break;
    }
    case "roofRed":
      p = new Painter(16, 16);
      paintRoof(p, PAL.roofRed, 1);
      break;
    case "roofNavy":
      p = new Painter(16, 16);
      paintRoof(p, PAL.roofNavy, 2);
      break;
    case "roofSky":
      p = new Painter(16, 16);
      paintRoof(p, ["#3d5f80", "#4f7aa0", "#6c98bf", "#8fb6d8", "#b9d6ee"], 5);
      break;
    case "roofGreen":
      p = new Painter(16, 16);
      paintRoof(p, ["#2f5a3a", "#3f7349", "#548f5a", "#6fab6c", "#93c98a"], 3);
      break;
    case "roofStarlight":
      p = new Painter(16, 16);
      paintRoof(p, ["#25325d", "#33457c", "#445c9e", "#5d79be", "#89a4e2"], 21);
      p.px(3, 2, "#ffe89e");
      p.px(11, 6, "#ffe89e");
      p.px(6, 10, "#d7e2ff");
      p.px(13, 13, "#ffe89e");
      break;
    case "roofHerb":
      p = new Painter(16, 16);
      paintRoof(p, ["#7a3a28", "#9e5138", "#c46d4c", "#db8b66", "#f0b28c"], 22);
      p.px(2, 5, "#658e4c");
      p.px(3, 5, "#7ea962");
      p.px(10, 13, "#658e4c");
      break;
    case "roofGlass": {
      p = new Painter(16, 16);
      p.rect(0, 0, 16, 16, "#4c817d");
      for (const gx of [1, 9]) {
        for (const gy of [1, 9]) {
          p.rect(gx, gy, 6, 6, "#9fd3cf");
          p.rect(gx, gy, 6, 1, "#bfe8e4");
          p.rect(gx, gy, 1, 6, "#bfe8e4");
          p.px(gx + 1, gy + 1, "#e2f7f5");
          p.px(gx + 2, gy + 2, "#e2f7f5");
          p.rect(gx, gy + 5, 6, 1, "#7cb5b0");
        }
      }
      break;
    }
    case "roofHanok": {
      p = new Painter(16, 16);
      p.rect(0, 0, 16, 16, "#2c313c");
      for (let x = 0; x < 16; x += 4) {
        p.rect(x, 0, 1, 16, "#21252e");
        p.rect(x + 1, 0, 2, 16, "#464d5e");
        p.rect(x + 1, 0, 1, 14, "#636b80");
        for (let y = 2; y < 14; y += 4) p.rect(x + 1, y, 2, 1, "#353b48");
        p.rect(x + 1, 14, 2, 2, "#788096");
        p.px(x + 1, 14, "#c6beaa");
      }
      break;
    }
    case "wallStarlight": {
      p = new Painter(16, 16);
      p.rect(0, 0, 16, 16, "#deddf0");
      const r = rng(31);
      for (let i = 0; i < 12; i++) p.px(Math.floor(r() * 16), Math.floor(r() * 13), r() < 0.5 ? "#ecebf8" : "#cbc9e3");
      p.rect(0, 0, 16, 2, "#46578c");
      p.rect(0, 13, 16, 3, "#374470");
      p.rect(0, 13, 16, 1, "#6b7eb8");
      break;
    }
    case "wallHerb": {
      p = new Painter(16, 16);
      p.rect(0, 0, 16, 10, "#f2e2c8");
      p.rect(0, 9, 16, 1, "#c8a982");
      p.rect(0, 10, 16, 6, "#d4bea0");
      for (let row = 0; row < 2; row++) {
        const off = row % 2 ? 3 : 0;
        const y = 10 + row * 3;
        for (let x = -off; x < 16; x += 6) {
          p.rect(x + 1, y, 5, 2, row % 2 ? "#b65b41" : "#c76c4d");
          p.rect(x + 1, y, 5, 1, "#db8869");
        }
      }
      break;
    }
    case "wallGlass": {
      p = new Painter(16, 16);
      p.rect(0, 0, 16, 16, "#4d7873");
      for (const gx of [1, 9]) {
        p.rect(gx, 2, 6, 11, "#a9dcd9");
        p.rect(gx, 2, 6, 2, "#cef0ee");
        p.px(gx + 1, 3, "#eefaf9");
        p.px(gx + 2, 4, "#eefaf9");
        p.rect(gx, 7, 6, 1, "#6ba8a1");
      }
      p.rect(0, 13, 16, 3, "#5a8c85");
      break;
    }
    case "wallHanok": {
      p = new Painter(16, 16);
      p.rect(0, 0, 16, 16, "#efe5d2");
      p.rect(0, 0, 16, 2, "#6d4c37");
      p.rect(0, 13, 16, 3, "#7d5840");
      p.rect(0, 0, 2, 16, "#6d4c37");
      p.rect(14, 0, 2, 16, "#875f44");
      // Delicate hanji lattice frieze along upper wall
      p.rect(2, 3, 12, 3, "#f7f0e2");
      p.rect(5, 3, 1, 3, "#875f44");
      p.rect(10, 3, 1, 3, "#875f44");
      p.rect(2, 4, 12, 1, "#a07556");
      break;
    }
    case "thatch": {
      p = new Painter(16, 16);
      const r = rng(4);
      p.rect(0, 0, 16, 16, "#c9a35c");
      for (let i = 0; i < 40; i++) {
        const x = Math.floor(r() * 16);
        const y = Math.floor(r() * 16);
        p.rect(x, y, 1, 3, r() < 0.5 ? "#a8823f" : "#e2c07a");
      }
      break;
    }
    case "domeNavy": {
      p = new Painter(16, 16);
      const R = PAL.roofNavy;
      p.rect(0, 0, 16, 16, R[2]);
      p.rect(0, 0, 1, 16, PAL.brass[2]);
      p.rect(8, 0, 1, 16, R[1]);
      for (let y = 3; y < 16; y += 5) p.rect(0, y, 16, 1, R[1]);
      p.px(4, 2, "#ffe9a0");
      p.px(12, 9, "#ffe9a0");
      p.px(5, 12, "#cfd8ff");
      p.px(11, 4, "#cfd8ff");
      break;
    }
    case "brass": {
      p = new Painter(16, 16);
      p.rect(0, 0, 16, 16, PAL.brass[2]);
      for (let y = 0; y < 16; y += 4) p.rect(0, y, 16, 1, PAL.brass[3]);
      for (let y = 2; y < 16; y += 4) p.rect(0, y, 16, 1, PAL.brass[1]);
      break;
    }
    case "notice":
      p = new Painter(16, 16);
      paintNotice(p);
      repeat = false;
      break;
    case "soil":
      p = new Painter(16, 16);
      paintSoil(p, 0, 0, 3);
      break;
    case "window":
      p = new Painter(16, 16);
      paintWindow(p, false);
      repeat = false;
      break;
    case "windowRound":
      p = new Painter(16, 16);
      paintWindow(p, true);
      repeat = false;
      break;
    case "door":
      p = new Painter(16, 16);
      paintDoor(p, false);
      repeat = false;
      break;
    case "doorArch":
      p = new Painter(16, 16);
      paintDoor(p, true);
      repeat = false;
      break;
    case "doorStarlight":
      p = new Painter(16, 16);
      paintSkinDoor(p, "#25325d", "#5d79be", "#364982", "#2b3a69", "#ffe89e", "#fff7d6", "#ffd85a");
      repeat = false;
      break;
    case "doorHerb":
      p = new Painter(16, 16);
      paintSkinDoor(p, "#3a573d", "#749e76", "#4f7854", "#406345", "#ffe4a8", "#fff5d8", "#d6a44e");
      repeat = false;
      break;
    case "doorGlass":
      p = new Painter(16, 16);
      paintSkinDoor(p, "#3f6965", "#7cb5b0", "#558a84", "#467570", "#bfe8e4", "#eefaf9", "#d6a44e");
      repeat = false;
      break;
    case "doorHanok":
      p = new Painter(16, 16);
      paintSkinDoor(p, "#593b29", "#946a4d", "#78533b", "#64432e", "#f7eedb", "#fffaf0", "#3a3a44", true);
      repeat = false;
      break;
    case "starFlag":
      p = new Painter(16, 10);
      paintStarFlag(p);
      repeat = false;
      break;
    case "pennantAhead":
      p = new Painter(16, 10);
      paintPennant(p, "#f2b33d", "#ffe382", "#cf7b2d", "#5c341d");
      repeat = false;
      break;
    case "pennantTied":
      p = new Painter(16, 10);
      paintPennant(p, "#59a7cc", "#a2dff5", "#3d7ea3", "#244359");
      repeat = false;
      break;
    case "pennantBehind":
      p = new Painter(16, 10);
      paintPennant(p, "#8a70bd", "#bca8ec", "#654c96", "#372759");
      repeat = false;
      break;
    case "awning":
      p = new Painter(16, 16);
      paintAwning(p);
      break;
    case "signAdopt":
      buildCache.set(kind, pixelTexture(paintSignCanvas("새 펫 입양"), false, { village: true }));
      return buildCache.get(kind)!;
    case "lanternGlow":
      p = new Painter(16, 16);
      paintGlow(p, 4);
      repeat = false;
      break;
    case "glowPool":
      p = new Painter(32, 32);
      paintGlow(p, 5);
      repeat = false;
      break;
  }
  const tex = pixelTexture(p, repeat, { village: true });
  buildCache.set(kind, tex);
  return tex;
}

/** Emissive mask for window glass: only the blue glass pixels glow. */
export function getWindowGlowMask(round: boolean): THREE.CanvasTexture {
  const key = (round ? "windowRound" : "window") as BuildTex;
  const cacheKey = `${key}-mask` as unknown as BuildTex;
  const hit = buildCache.get(cacheKey);
  if (hit) return hit;
  const p = new Painter(16, 16);
  paintWindow(p, round);
  for (let i = 0; i < p.data.length; i += 4) {
    const glass = p.data[i] === 0x2f && p.data[i + 1] === 0x4f && p.data[i + 2] === 0x7a;
    const shine = p.data[i] === 0x9f && p.data[i + 1] === 0xc3;
    const on = glass || shine;
    p.data[i] = on ? 255 : 0;
    p.data[i + 1] = on ? 214 : 0;
    p.data[i + 2] = on ? 140 : 0;
    p.data[i + 3] = 255;
  }
  const tex = pixelTexture(p, false, { village: true });
  buildCache.set(cacheKey, tex);
  return tex;
}

/** Small UI-ish sprites (badge, hearts, zzz, sparkle, smoke, firefly, drop). */
export type IconKind = "bang" | "heart" | "star" | "zzz" | "smoke" | "plus" | "note" | "sparkle" | "drop";

export function paintIconPainter(kind: IconKind): Painter {
  const p = new Painter(16, 16);
  switch (kind) {
    case "bang":
      p.disc(8, 8, 7.5, "#2a2230");
      p.disc(8, 8, 6.5, "#ffcf3f");
      p.disc(7, 7, 4.5, "#ffe07a");
      p.rect(7, 3, 2, 6, "#2a2230");
      p.rect(7, 11, 2, 2, "#2a2230");
      break;
    case "plus":
      p.disc(8, 8, 7.5, "#2a2230");
      p.disc(8, 8, 6.5, "#7fd3a0");
      p.disc(7, 7, 4.5, "#a6e8bf");
      p.rect(7, 4, 2, 8, "#ffffff");
      p.rect(4, 7, 8, 2, "#ffffff");
      break;
    case "heart": {
      const c = "#ff6f91";
      p.rect(3, 4, 4, 5, c);
      p.rect(9, 4, 4, 5, c);
      p.rect(2, 5, 12, 4, c);
      p.rect(4, 9, 8, 2, c);
      p.rect(6, 11, 4, 2, c);
      p.rect(7, 13, 2, 1, c);
      p.rect(4, 5, 2, 2, "#ffc2d1");
      p.outline("#8a2c48");
      break;
    }
    case "star": {
      const c = "#ffd85a";
      p.rect(7, 2, 2, 12, c);
      p.rect(2, 6, 12, 3, c);
      p.rect(4, 9, 3, 3, c);
      p.rect(9, 9, 3, 3, c);
      p.rect(6, 5, 4, 5, c);
      p.px(7, 4, "#fff6d0");
      p.outline("#9a6a1c");
      break;
    }
    case "zzz":
      p.rect(2, 8, 5, 1, "#e9f0ff");
      p.px(5, 9, "#e9f0ff");
      p.px(4, 10, "#e9f0ff");
      p.px(3, 11, "#e9f0ff");
      p.rect(2, 12, 5, 1, "#e9f0ff");
      p.rect(9, 2, 4, 1, "#e9f0ff");
      p.px(11, 3, "#e9f0ff");
      p.px(10, 4, "#e9f0ff");
      p.rect(9, 5, 4, 1, "#e9f0ff");
      break;
    case "smoke":
      p.disc(8, 8, 6, "#ffffff");
      p.disc(6, 6, 3, "#ffffff");
      for (let y = 9; y < 16; y++) for (let x = 0; x < 16; x++) if (p.get(x, y)) p.px(x, y, "#e6e6ee");
      break;
    case "note":
      p.rect(8, 2, 2, 9, "#fff3c2");
      p.rect(10, 2, 3, 2, "#fff3c2");
      p.disc(7, 11, 2.6, "#fff3c2");
      break;
    case "sparkle":
      p.rect(7, 2, 2, 12, "#ffffff");
      p.rect(2, 7, 12, 2, "#ffffff");
      p.rect(6, 6, 4, 4, "#ffffff");
      break;
    case "drop": {
      // Original 16×16 water drop with hue-shifted cool ramp and dark outline
      p.rect(7, 2, 2, 2, "#9fd6ff");
      p.rect(6, 4, 4, 2, "#9fd6ff");
      p.rect(5, 6, 6, 2, "#6cb4ee");
      p.rect(4, 8, 8, 4, "#6cb4ee");
      p.rect(5, 12, 6, 1, "#3d86c6");
      p.rect(6, 13, 4, 1, "#3d86c6");
      // Cool shadow on bottom-right
      p.rect(9, 9, 2, 3, "#3d86c6");
      p.rect(7, 12, 4, 1, "#3d86c6");
      // Top-left specular highlight
      p.px(7, 4, "#e9f6ff");
      p.rect(6, 6, 2, 3, "#e9f6ff");
      p.px(5, 8, "#ffffff");
      p.outline("#244a7a");
      break;
    }
  }
  return p;
}

export function paintIcon(kind: IconKind): HTMLCanvasElement {
  return paintIconPainter(kind).toCanvas();
}
