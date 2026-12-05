/**
 * Renders the 4-dir vs 8-dir comparison sheet (panda, spirit; forms 1–3) for owner/designer review.
 * Usage: npx tsx --tsconfig tsconfig.json scripts/render-facing-sheet.ts <out.png>
 */
import { writeFileSync } from "node:fs";
import { composePetFrame, encodeRgbaToPngBytes, GRID_SIZE, type Facing8, type PetGenome } from "@respec/pixel-engine";

const SCALE = 4;
const CELL = GRID_SIZE * SCALE;
const FOUR: Facing8[] = ["front", "right", "back", "left"];
const EIGHT: Facing8[] = ["front", "front_right", "right", "back_right", "back", "back_left", "left", "front_left"];
const species = ["panda", "spirit"] as const;

const rows: { label: string; frames: Uint8ClampedArray[] }[] = [];
for (const sp of species) {
  for (const stage of [1, 2, 3] as const) {
    const g: PetGenome = {
      species: sp,
      formStage: stage,
      paletteId: "default",
      rarity: "common",
      traits: { headGear: "none", tailBack: "tail_1", auraWing: "none", eyes: "default", effect: "none" },
      archetype: "default",
    };
    const w = { head: null, face: null, back: null };
    rows.push({ label: `${sp} ${stage} 4dir`, frames: FOUR.map((f) => composePetFrame(g, w, "idle", 0, f)) });
    rows.push({ label: `${sp} ${stage} 8dir`, frames: EIGHT.map((f) => composePetFrame(g, w, "idle", 0, f)) });
  }
}

const cols = 8;
const W = cols * CELL;
const H = rows.length * CELL;
const out = new Uint8ClampedArray(W * H * 4);
rows.forEach((row, ri) => {
  const bg = ri % 2 === 0 ? [236, 230, 214] : [214, 226, 236]; // 4-dir rows beige, 8-dir rows blue
  for (let y = 0; y < CELL; y++)
    for (let x = 0; x < W; x++) {
      const i = ((ri * CELL + y) * W + x) * 4;
      const checker = ((x >> 4) + (y >> 4)) % 2 ? 8 : 0;
      out[i] = bg[0] - checker;
      out[i + 1] = bg[1] - checker;
      out[i + 2] = bg[2] - checker;
      out[i + 3] = 255;
    }
  row.frames.forEach((f, ci) => {
    for (let y = 0; y < GRID_SIZE; y++)
      for (let x = 0; x < GRID_SIZE; x++) {
        const si = (y * GRID_SIZE + x) * 4;
        if (!f[si + 3]) continue;
        for (let dy = 0; dy < SCALE; dy++)
          for (let dx = 0; dx < SCALE; dx++) {
            const di = ((ri * CELL + y * SCALE + dy) * W + ci * CELL + x * SCALE + dx) * 4;
            out[di] = f[si];
            out[di + 1] = f[si + 1];
            out[di + 2] = f[si + 2];
            out[di + 3] = 255;
          }
      }
  });
});
const file = process.argv[2] ?? "facing-sheet.png";
writeFileSync(file, encodeRgbaToPngBytes(W, H, out));
console.log("wrote", file, W, "x", H, rows.map((r) => r.label).join(", "));
