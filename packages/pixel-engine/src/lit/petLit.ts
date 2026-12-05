/**
 * Pet-level glue: every animation frame × facing of a pet gets its height/normal map,
 * palette-index map and selective outline, sharing one ramp lookup texture.
 * Left facings are the mirrored right sprites, so they reuse the right maps mirrored by the
 * renderer (flip u and negate normal.x); only front / back / right are built here.
 */
import { composePetFrame, getAnimationFrameCount } from "../compositor";
import { resolvePetPalette } from "../palettes";
import { GRID_SIZE, type AnimState, type PetGenome, type PetWearables } from "../types";
import { pack } from "./color";
import { buildSpriteHeightNormal, LitSpriteCache, type SpriteHeightNormal } from "./heightNormal";
import { buildPaletteIndexMap, buildShadeRamps, collectPalette, type ShadeRamps } from "./ramps";
import { buildSelOut } from "./selout";

export const LIT_FACINGS = ["front", "back", "right"] as const;
export type LitFacing = (typeof LIT_FACINGS)[number];
const STATES: AnimState[] = ["idle", "walk", "talk", "happy", "rest"];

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
