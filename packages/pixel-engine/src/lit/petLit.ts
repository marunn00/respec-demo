/**
 * Pet-level glue: every animation frame × facing of a pet gets its height/normal map,
 * palette-index map and selective outline, sharing one ramp lookup texture.
 * Left / front_left / back_left reuse the right / front_right / back_right maps mirrored by
 * the renderer (flip u and negate normal.x); only the 5 unmirrored facings are built here.
 */
import { composePetFrame, getAnimationFrameCount } from "../compositor";
import { resolvePetPalette } from "../palettes";
import { GRID_SIZE, type AnimState, type PetGenome, type PetWearables } from "../types";
import { pack } from "./color";
import { buildSpriteHeightNormal, LitSpriteCache, type SpriteHeightNormal } from "./heightNormal";
import { buildPaletteIndexMap, buildShadeRamps, collectPalette, type ShadeRamps } from "./ramps";
import { buildSelOut } from "./selout";

export const LIT_FACINGS = ["front", "back", "right", "front_right", "back_right"] as const;
export type LitFacing = (typeof LIT_FACINGS)[number];
const STATES: AnimState[] = ["idle", "walk", "talk", "happy", "rest"];

export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 10;
export const ATLAS_CELL_SIZE = GRID_SIZE;
export const ATLAS_W = ATLAS_COLS * ATLAS_CELL_SIZE; // 512
export const ATLAS_H = ATLAS_ROWS * ATLAS_CELL_SIZE; // 640
export const ATLAS_FRAMES_PER_FACING = 16;
export const ATLAS_CELL_COUNT = LIT_FACINGS.length * ATLAS_FRAMES_PER_FACING; // 80

export function atlasCellIndex(
  state: AnimState,
  frame: number,
  facing: LitFacing,
  blink = false
): number {
  const facingIdx =
    facing === "front"
      ? 0
      : facing === "back"
        ? 1
        : facing === "right"
          ? 2
          : facing === "front_right"
            ? 3
            : 4;
  let slot = 0;
  switch (state) {
    case "idle":
      slot = (blink ? 2 : 0) + (((frame % 2) + 2) % 2);
      break;
    case "walk":
      slot = 4 + (((frame % 4) + 4) % 4);
      break;
    case "talk":
      slot = 8 + (((frame % 2) + 2) % 2);
      break;
    case "happy":
      slot = 10 + (((frame % 4) + 4) % 4);
      break;
    case "rest":
      slot = 14 + (((frame % 2) + 2) % 2);
      break;
  }
  return facingIdx * ATLAS_FRAMES_PER_FACING + slot;
}

export function atlasCellRect(cellIndex: number): [number, number, number, number] {
  const col = cellIndex % ATLAS_COLS;
  const row = Math.floor(cellIndex / ATLAS_COLS);
  return [col / ATLAS_COLS, row / ATLAS_ROWS, 1 / ATLAS_COLS, 1 / ATLAS_ROWS];
}

export interface PackedPetLitAtlas {
  width: number;
  height: number;
  color: Uint8Array;
  litA: Uint8Array;
  litB: Uint8Array;
  ramp: Uint8Array;
  rampWidth: number;
  rampRows: number;
  topRatios: Float32Array;
  widthRatios: Float32Array;
  bottomRatios: Float32Array;
}

const KIND_SHADED_BYTE = 0;
const KIND_FEATURE_BYTE = 128;
const KIND_SELOUT_BYTE = 255;

/** Face-feature colours from the pet palette: drawn flat, never relit. */
export function petFeatureColors(genome: PetGenome): number[] {
  const p = resolvePetPalette(genome);
  return [p.eyeWhite, p.eyeMain, p.eyeGlow, p.nose, p.blush].map((c) => pack(c[0], c[1], c[2]));
}

export function petInkColor(genome: PetGenome): number {
  const o = resolvePetPalette(genome).outline;
  return pack(o[0], o[1], o[2]);
}

export interface LitFrame {
  key: string;
  rgba: Uint8ClampedArray;
  maps: SpriteHeightNormal;
  /** palette index per pixel (255 = transparent) */
  index: Uint8Array;
  /** selective outline colour per pixel (packed, 0 = none) */
  selout: Uint32Array;
}

export interface PetLitSet {
  ramps: ShadeRamps;
  frames: Map<string, LitFrame>;
  /** pixels whose colour was not in the palette (must be 0) */
  missing: number;
}

export function litFrameKey(genome: PetGenome, wearables: PetWearables, state: AnimState, frame: number, facing: LitFacing, blink = false): string {
  const t = genome.traits;
  return [
    genome.species,
    genome.formStage,
    genome.paletteId,
    genome.rarity,
    t.headGear,
    t.tailBack,
    t.auraWing,
    t.eyes,
    t.effect,
    wearables.head ?? "-",
    wearables.face ?? "-",
    wearables.back ?? "-",
    state,
    frame,
    facing,
    blink ? "b" : "",
  ].join("|");
}

const sharedCache = new LitSpriteCache(2048);

/** Builds lit maps for every state/frame/facing (+ blink frames) of one pet. */
export function buildPetLitSet(
  genome: PetGenome,
  wearables: PetWearables,
  opts: { cache?: LitSpriteCache; light?: [number, number] } = {}
): PetLitSet {
  return buildLitSetFromSprites(composePetLitSprites(genome, wearables), {
    cache: opts.cache,
    light: opts.light,
    ink: petInkColor(genome),
    flatColors: petFeatureColors(genome),
  });
}

/** Every state/frame/facing sprite (+ idle blink frames) of one pet, keyed for caching. */
export function composePetLitSprites(genome: PetGenome, wearables: PetWearables): { key: string; rgba: Uint8ClampedArray }[] {
  const sprites: { key: string; rgba: Uint8ClampedArray }[] = [];
  for (const state of STATES)
    for (let f = 0; f < getAnimationFrameCount(state); f++)
      for (const facing of LIT_FACINGS)
        for (const blink of state === "idle" ? [false, true] : [false]) {
          const rgba = composePetFrame(genome, wearables, state, f, facing, { blink });
          sprites.push({ key: litFrameKey(genome, wearables, state, f, facing, blink), rgba });
        }
  return sprites;
}

/** Lit maps + shared ramps for already-composed sprites (64×64). */
export function buildLitSetFromSprites(
  sprites: readonly { key: string; rgba: Uint8ClampedArray }[],
  opts: { cache?: LitSpriteCache; light?: [number, number]; ink?: number; flatColors?: number[] } = {}
): PetLitSet {
  const cache = opts.cache ?? sharedCache;
  const { ink, flatColors } = opts;
  const ramps = buildShadeRamps(collectPalette(sprites.map((s) => s.rgba)));
  const frames = new Map<string, LitFrame>();
  let missing = 0;
  // identical sprites (back-view blinks, held frames) share one set of maps
  const byContent = new Map<string, Omit<LitFrame, "key" | "rgba">>();
  for (const s of sprites) {
    const h = spriteHash(s.rgba);
    let done = byContent.get(h);
    if (!done) {
      const maps = cache.get(s.key, () => buildSpriteHeightNormal(s.rgba, GRID_SIZE, GRID_SIZE, { ink, flatColors }));
      const idx = buildPaletteIndexMap(s.rgba, GRID_SIZE, GRID_SIZE, ramps);
      missing += idx.missing;
      const sel = buildSelOut(s.rgba, GRID_SIZE, GRID_SIZE, { ink, light: opts.light });
      done = { maps, index: idx.index, selout: sel.outline };
      byContent.set(h, done);
    }
    frames.set(s.key, { key: s.key, rgba: s.rgba, ...done });
  }
  return { ramps, frames, missing };
}

/** Content hash (two independent 32-bit FNV-style lanes + length). */
function spriteHash(rgba: Uint8ClampedArray): string {
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  const u = new Uint32Array(rgba.buffer, rgba.byteOffset, rgba.byteLength >> 2);
  for (let i = 0; i < u.length; i++) {
    a = Math.imul(a ^ u[i], 0x01000193);
    b = Math.imul(b ^ u[i], 0x5bd1e995) ^ (b >>> 15);
  }
  return `${u.length}:${(a >>> 0).toString(36)}:${(b >>> 0).toString(36)}`;
}

/**
 * Composes and packs all 80 unmirrored lit frames (16 frames × 5 lit facings) for one pet
 * into single GPU-ready bottom-up atlas buffers (512×640) plus the shared shade-ramp LUT.
 * Safe to execute inside a Web Worker (pure typed-array math, zero DOM dependencies).
 */
export function packPetLitAtlasData(
  genome: PetGenome,
  wearables: PetWearables,
  opts: { cache?: LitSpriteCache; light?: [number, number] } = {}
): PackedPetLitAtlas {
  const sprites = composePetLitSprites(genome, wearables);
  const set = buildLitSetFromSprites(sprites, {
    cache: opts.cache,
    light: opts.light,
    ink: petInkColor(genome),
    flatColors: petFeatureColors(genome),
  });

  const color = new Uint8Array(ATLAS_W * ATLAS_H * 4);
  const litA = new Uint8Array(ATLAS_W * ATLAS_H * 4);
  const litB = new Uint8Array(ATLAS_W * ATLAS_H * 4);
  const topRatios = new Float32Array(ATLAS_CELL_COUNT);
  const widthRatios = new Float32Array(ATLAS_CELL_COUNT);
  const bottomRatios = new Float32Array(ATLAS_CELL_COUNT);

  const N = GRID_SIZE;
  for (const facing of LIT_FACINGS) {
    for (const state of STATES) {
      const count = getAnimationFrameCount(state);
      for (let f = 0; f < count; f++) {
        const blinkOpts = state === "idle" ? [false, true] : [false];
        for (const blink of blinkOpts) {
          const cellIdx = atlasCellIndex(state, f, facing, blink);
          const frame = set.frames.get(litFrameKey(genome, wearables, state, f, facing, blink));
          if (!frame) continue;

          const cellCol = cellIdx % ATLAS_COLS;
          const cellRow = Math.floor(cellIdx / ATLAS_COLS);
          const baseX = cellCol * N;
          const baseY = cellRow * N;
          const normal = frame.maps.normal;

          let minX = N;
          let maxX = -1;
          let minY = N;
          let maxY = -1;

          for (let y = 0; y < N; y++) {
            const texY = baseY + (N - 1 - y);
            const rowOff = texY * ATLAS_W + baseX;
            const srcRow = y * N;
            for (let x = 0; x < N; x++) {
              const si = srcRow + x;
              const di4 = (rowOff + x) * 4;
              const a = frame.rgba[si * 4 + 3];
              color[di4] = frame.rgba[si * 4];
              color[di4 + 1] = frame.rgba[si * 4 + 1];
              color[di4 + 2] = frame.rgba[si * 4 + 2];
              color[di4 + 3] = a;
              if (a <= 128) continue;

              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;

              litA[di4] = normal[si * 4];
              litA[di4 + 1] = normal[si * 4 + 1];
              litA[di4 + 2] = normal[si * 4 + 2];
              const sel = frame.selout[si];
              litA[di4 + 3] = sel
                ? KIND_SELOUT_BYTE
                : frame.maps.feature[si]
                  ? KIND_FEATURE_BYTE
                  : KIND_SHADED_BYTE;

              if (sel) {
                litB[di4] = sel & 255;
                litB[di4 + 1] = (sel >>> 8) & 255;
                litB[di4 + 2] = (sel >>> 16) & 255;
              }
              litB[di4 + 3] = frame.index[si];
            }
          }

          topRatios[cellIdx] = minY < N ? Math.max(0.45, Math.min(0.98, 1 - minY / N)) : 0.78;
          widthRatios[cellIdx] = maxX >= 0 ? (maxX - minX + 1) / N : 0.45;
          bottomRatios[cellIdx] = maxY >= 0 ? Math.max(0, 1 - (maxY + 1) / N) : 0;
        }
      }
    }
  }

  return {
    width: ATLAS_W,
    height: ATLAS_H,
    color,
    litA,
    litB,
    ramp: new Uint8Array(set.ramps.texture),
    rampWidth: set.ramps.width,
    rampRows: set.ramps.height,
    topRatios,
    widthRatios,
    bottomRatios,
  };
}
