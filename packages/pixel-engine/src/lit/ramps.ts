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

function rampFor(c: RGB): RGB[] {
  const [h, s, l] = rgbToHsl(c);
  // near-greys and near-whites (low chroma, whatever their HSL saturation) get a tint
  const chroma = (Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2])) / 255;
  const neutral = s < 0.08 || chroma < 0.1;
  const make = (hh: number, ss: number, ll: number) => hslToRgb(hh, ss, ll);
  const shadowHue = neutral ? COOL : hueToward(h, COOL, 8 + 8 * s);
  const deepHue = neutral ? COOL : hueToward(h, COOL, 16 + 12 * s);
  const lightHue = neutral ? WARM : hueToward(h, WARM, 8 + 8 * s);
  const shadowSat = neutral ? 0.12 : s * 0.72;
  const deepSat = neutral ? 0.14 : s * 0.55;
  const lightSat = neutral ? 0.1 : s * 0.9;
  let shadow = make(shadowHue, shadowSat, l * 0.8 - 0.015);
  let deep = make(deepHue, deepSat, l * 0.6 - 0.03);
  let light: RGB = l >= 0.93 ? c : make(lightHue, lightSat, Math.min(0.93, l + Math.min(0.12, (1 - l) * 0.3) + 0.015));
  // keep luminance strictly ordered (hue shifts can move luma a little)
  const Lb = luma(c);
  for (let k = 0; k < 6 && luma(shadow) >= Lb && Lb > 0.01; k++) shadow = make(shadowHue, shadowSat, rgbToHsl(shadow)[2] - 0.03);
  for (let k = 0; k < 6 && luma(deep) >= luma(shadow) && luma(shadow) > 0.005; k++) deep = make(deepHue, deepSat, rgbToHsl(deep)[2] - 0.03);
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

export function buildShadeRamps(colors: readonly number[] | Uint32Array): ShadeRamps {
  const palette = Uint32Array.from(colors);
  if (palette.length > NO_INDEX) throw new Error(`palette too large (${palette.length} > ${NO_INDEX})`);
  const width = RAMP_STEPS;
  const height = palette.length;
  const texture = new Uint8Array(width * height * 4);
  const index = new Map<number, number>();
  palette.forEach((c, row) => {
    index.set(c, row);
    rampFor(unpack(c)).forEach((rc, step) => {
      const o = (row * width + step) * 4;
      texture[o] = rc[0];
      texture[o + 1] = rc[1];
      texture[o + 2] = rc[2];
      texture[o + 3] = 255;
    });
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
