/**
 * Lit-sprite comparison sheet (CPU reference shader), for review before the GPU version.
 *
 *   npx tsx packages/pixel-engine/scripts/lit-sheet.ts <out.png> [species,...] [form]
 *
 * Rows: per species, front then side. Columns (each 64 px × 4):
 *   day:   flat (designer) | selout only | lit top-left | lit top | lit right
 *   night: flat | lit top-left | lit top | lit right
 */
import { writeFileSync } from "node:fs";
import {
  buildPetLitSet,
  encodeRgbaToPngBytes,
  GRID_SIZE,
  litFrameKey,
  LitSpriteCache,
  NIGHT_TINT,
  shadeSpriteCPU,
  type FormStage,
  type PetGenome,
  type SpeciesId,
} from "../src";

const out = process.argv[2] ?? "lit-sheet.png";
const species = (process.argv[3] ?? "panda,spirit,koala,fox").split(",") as SpeciesId[];
const form = Number(process.argv[4] ?? 2) as FormStage;
const NO_WEAR = { head: null, face: null, back: null };
const SCALE = 4;
const CELL = GRID_SIZE * SCALE;
const GAP = 8;
const LIGHTS: [number, number, number][] = [
  [-0.55, 0.55, 0.63], // top-left
  [0, 0.7, 0.71], // top
  [0.78, 0.15, 0.6], // right
];
const DAY_BG: [number, number, number] = [196, 214, 186];
const NIGHT_BG: [number, number, number] = [29, 34, 68];
const COLS = 9;
const W = COLS * CELL + (COLS + 1) * GAP + GAP * 2; // extra gap between day and night
const ROWS = species.length * 2;
const H = ROWS * CELL + (ROWS + 1) * GAP;
const sheet = new Uint8ClampedArray(W * H * 4);
for (let i = 0; i < W * H; i++) {
  sheet[i * 4] = 40;
  sheet[i * 4 + 1] = 36;
  sheet[i * 4 + 2] = 48;
  sheet[i * 4 + 3] = 255;
}

function blit(col: number, row: number, rgba: ArrayLike<number>, bg: [number, number, number]): void {
  const ox = GAP + col * (CELL + GAP) + (col >= 5 ? GAP * 2 : 0);
  const oy = GAP + row * (CELL + GAP);
  for (let y = 0; y < CELL; y++)
    for (let x = 0; x < CELL; x++) {
      const s = (((y / SCALE) | 0) * GRID_SIZE + ((x / SCALE) | 0)) * 4;
      const d = ((oy + y) * W + ox + x) * 4;
      const a = rgba[s + 3] >= 128;
      sheet[d] = a ? rgba[s] : bg[0];
      sheet[d + 1] = a ? rgba[s + 1] : bg[1];
      sheet[d + 2] = a ? rgba[s + 2] : bg[2];
    }
}

function tint(rgba: ArrayLike<number>): Uint8ClampedArray {
  const o = new Uint8ClampedArray(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    o[i] = rgba[i] * NIGHT_TINT[0];
    o[i + 1] = rgba[i + 1] * NIGHT_TINT[1];
    o[i + 2] = rgba[i + 2] * NIGHT_TINT[2];
    o[i + 3] = rgba[i + 3];
  }
  return o;
}

species.forEach((sp, si) => {
  const g: PetGenome = {
    species: sp,
    formStage: form,
    paletteId: "default",
    rarity: "common",
    traits: { headGear: "none", tailBack: "tail_1", auraWing: "none", eyes: "default", effect: "none" },
    archetype: "default",
  };
  const set = buildPetLitSet(g, NO_WEAR, { cache: new LitSpriteCache() });
  (["front", "right"] as const).forEach((facing, fi) => {
    const fr = set.frames.get(litFrameKey(g, NO_WEAR, "idle", 0, facing))!;
    const row = si * 2 + fi;
    blit(0, row, fr.rgba, DAY_BG);
    const selOnly = new Uint8ClampedArray(fr.rgba);
    for (let i = 0; i < GRID_SIZE * GRID_SIZE; i++)
      if (fr.selout[i]) {
        selOnly[i * 4] = fr.selout[i] & 255;
        selOnly[i * 4 + 1] = (fr.selout[i] >>> 8) & 255;
        selOnly[i * 4 + 2] = (fr.selout[i] >>> 16) & 255;
      }
    blit(1, row, selOnly, DAY_BG);
    LIGHTS.forEach((L, li) => blit(2 + li, row, shadeSpriteCPU(fr.rgba, GRID_SIZE, GRID_SIZE, fr.maps, set.ramps, { light: L, selout: fr.selout }), DAY_BG));
    blit(5, row, tint(fr.rgba), NIGHT_BG);
    LIGHTS.forEach((L, li) =>
      blit(6 + li, row, shadeSpriteCPU(fr.rgba, GRID_SIZE, GRID_SIZE, fr.maps, set.ramps, { light: L, selout: fr.selout, night: true }), NIGHT_BG)
    );
  });
});

writeFileSync(out, encodeRgbaToPngBytes(W, H, sheet));
console.log(out, W, H);
