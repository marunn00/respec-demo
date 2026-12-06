/**
 * Hue-shifted 4-step shading ramps per designer colour (codixel rules): darker steps move
 * toward cool blue-violet, the light step toward warm yellow, saturation eases off at both
 * ends, and the light end stays well away from white. The designer's colour is always the
 * "base" step, so an unlit/neutral pixel renders exactly as drawn.
 *
 * Step order: 0 deep shadow, 1 shadow, 2 base, 3 highlight.
 */
import { hslToRgb, hueToward, luma, pack, rgbToHsl, unpack, type RGB } from "./color";

export const RAMP_STEPS = 4;
export const STEP_DEEP = 0;
export const STEP_SHADOW = 1;
export const STEP_BASE = 2;
export const STEP_HIGHLIGHT = 3;
/** palette index meaning "transparent" in index maps */
export const NO_INDEX = 255;

const COOL = 250;
const WARM = 48;

export interface ShadeRamps {
  /** palette colours (packed RGBA), index = row */
  palette: Uint32Array;
  /** RGBA lookup texture: width 4 (steps), height = palette size, row-major */
  texture: Uint8Array;
  width: number;
  height: number;
  /** packed colour → palette index */
  index: Map<number, number>;
  /** ramp colour (packed) for palette index + step */
  step(paletteIndex: number, step: number): number;
}

/** max hue rotation (degrees) of the shadow / deep steps away from the base colour */
export const RAMP_MAX_HUE_SHIFT = { shadow: 12, deep: 20 } as const;
/** how much more saturated (HSL s and chroma, 0..1) a shadow step may be than its base */
export const RAMP_MAX_SAT_GAIN = 0.1;

/** chroma (max − min channel), 0..1: perceived colourfulness, stable for pale colours */
export function chromaOf(c: RGB): number {
  return (Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2])) / 255;
}

function rampFor(c: RGB): RGB[] {
  const [h, s, l] = rgbToHsl(c);
  // near-greys and near-whites (low chroma, whatever their HSL saturation) get a tint
  const chroma = chromaOf(c);
  const neutral = s < 0.08 || chroma < 0.1;
  const make = (hh: number, ss: number, ll: number) => hslToRgb(hh, ss, ll);
  // pale colours have a huge HSL saturation for little chroma: base the shift on chroma
  const k = Math.min(s, chroma * 1.6);
  const shadowHue = neutral ? COOL : hueToward(h, COOL, Math.min(RAMP_MAX_HUE_SHIFT.shadow, 6 + 8 * k));
  const deepHue = neutral ? COOL : hueToward(h, COOL, Math.min(l > 0.7 ? 14 : RAMP_MAX_HUE_SHIFT.deep, 12 + 10 * k));
  const lightHue = neutral ? WARM : hueToward(h, WARM, 8 + 8 * k);
  const lightSat = neutral ? 0.1 : s * 0.9;
  // pale colours drop less: a light peach's deep step is a muted tan-rose, not brick red
  const shadowL = l - Math.min(0.16, l * 0.2 + 0.015);
  const deepL = l - Math.min(0.3, l * 0.4 + 0.03);
  /**
   * Largest saturation (≤ want) whose result stays within base sat + gain in both HSL
   * saturation and chroma; lowering lightness makes the same HSL s far more colourful.
   */
  const capped = (hh: number, want: number, ll: number): RGB => {
    // pale warm lights (peach, cream) may not get more colourful in shadow at all
    const gain = l > 0.7 ? 0 : RAMP_MAX_SAT_GAIN;
    const limit = neutral ? Math.max(0.14, chroma + gain) : chroma + gain;
    let ss = Math.min(want, neutral ? want : s + RAMP_MAX_SAT_GAIN);
    let out = make(hh, ss, ll);
    for (let i = 0; i < 24 && chromaOf(out) > limit && ss > 0; i++) {
      ss = Math.max(0, ss - 0.04);
      out = make(hh, ss, ll);
    }
    return out;
  };
  let shadow = capped(shadowHue, neutral ? 0.12 : s * 0.72, shadowL);
  let deep = capped(deepHue, neutral ? 0.14 : s * 0.55, deepL);
  let light: RGB = l >= 0.93 ? c : make(lightHue, lightSat, Math.min(0.93, l + Math.min(0.12, (1 - l) * 0.3) + 0.015));
  // keep luminance strictly ordered (hue shifts can move luma a little)
  const Lb = luma(c);
  for (let i = 0; i < 6 && luma(shadow) >= Lb && Lb > 0.01; i++) shadow = capped(shadowHue, rgbToHsl(shadow)[1], rgbToHsl(shadow)[2] - 0.03);
  for (let i = 0; i < 6 && luma(deep) >= luma(shadow) && luma(shadow) > 0.005; i++) deep = capped(deepHue, rgbToHsl(deep)[1], rgbToHsl(deep)[2] - 0.03);
  if (luma(light) < Lb) light = c;
  return [deep, shadow, c, light];
}

/** Unique opaque colours across sprites, sorted (deterministic). */
export function collectPalette(sprites: readonly ArrayLike<number>[]): Uint32Array {
  const set = new Set<number>();
  for (const s of sprites) {
    let last = -1;
    for (let i = 0; i + 3 < s.length; i += 4) {
      if (s[i + 3] < 128) continue;
      const c = pack(s[i], s[i + 1], s[i + 2]);
      if (c !== last) set.add((last = c));
    }
  }
  return Uint32Array.from([...set].sort((a, b) => a - b));
}

const rampEntryCache = new Map<number, readonly RGB[]>();

export function buildShadeRamps(colors: readonly number[] | Uint32Array): ShadeRamps {
  const palette = Uint32Array.from(colors);
  if (palette.length > NO_INDEX) throw new Error(`palette too large (${palette.length} > ${NO_INDEX})`);
  const width = RAMP_STEPS;
  const height = palette.length;
  const texture = new Uint8Array(width * height * 4);
  const index = new Map<number, number>();
  palette.forEach((c, row) => {
    index.set(c, row);
    let steps = rampEntryCache.get(c);
    if (!steps) {
      steps = rampFor(unpack(c));
      if (rampEntryCache.size > 4096) rampEntryCache.clear();
      rampEntryCache.set(c, steps);
    }
    for (let step = 0; step < 4; step++) {
      const rc = steps[step];
      const o = (row * width + step) * 4;
      texture[o] = rc[0];
      texture[o + 1] = rc[1];
      texture[o + 2] = rc[2];
      texture[o + 3] = 255;
    }
  });
  return {
    palette,
    texture,
    width,
    height,
    index,
    step(pi: number, step: number) {
      const o = (pi * width + step) * 4;
      return pack(texture[o], texture[o + 1], texture[o + 2]);
    },
  };
}

/** Palette index per pixel (NO_INDEX = transparent); `missing` counts colours not in the palette. */
export function buildPaletteIndexMap(
  rgba: ArrayLike<number>,
  w: number,
  h: number,
  ramps: Pick<ShadeRamps, "index">
): { index: Uint8Array; missing: number } {
  const out = new Uint8Array(w * h).fill(NO_INDEX);
  let missing = 0;
  let lastC = -1;
  let lastI: number | undefined;
  for (let i = 0; i < w * h; i++) {
    if (rgba[i * 4 + 3] < 128) continue;
    const c = pack(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
    if (c !== lastC) {
      lastC = c;
      lastI = ramps.index.get(c);
    }
    if (lastI === undefined) missing++;
    else out[i] = lastI;
  }
  return { index: out, missing };
}
