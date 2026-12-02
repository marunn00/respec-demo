import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

const require = createRequire(import.meta.url);
const esbuild = require(path.join(ROOT_DIR, "node_modules/esbuild"));

// Bundle packages/pixel-engine/src/index.ts in memory so plain `node` runs cleanly
const bundled = esbuild.buildSync({
  entryPoints: [path.join(ROOT_DIR, "packages/pixel-engine/src/index.ts")],
  bundle: true,
  write: false,
  format: "esm",
  platform: "neutral",
});
const code = bundled.outputFiles[0].text;
const modUrl = `data:text/javascript;base64,${Buffer.from(code, "utf8").toString("base64")}`;
const { composePetFrame, GRID_SIZE } = await import(modUrl);

// PNG encoder
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([lenBuf, body, crcBuf]);
}

function encodePNG(width, height, rgbaBuffer) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgbaBuffer.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", idat),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

const SPECIES = ["fox", "cat", "owl", "dragon", "shiba", "spirit"];
const SCALE = 3; // 48 * 3 = 144px per cell
const CELL_SIZE = GRID_SIZE * SCALE;
const PAD = 8;
const COLS = 7;
const ROWS = 8; // 6 species rows + 2 wearable showcase rows

const sheetW = COLS * CELL_SIZE + (COLS + 1) * PAD;
const sheetH = ROWS * CELL_SIZE + (ROWS + 1) * PAD;
const sheet = Buffer.alloc(sheetW * sheetH * 4);

// Fill sheet background (#1f2433) and cell tiles with subtle warm-slate checkerboard
for (let y = 0; y < sheetH; y++) {
  for (let x = 0; x < sheetW; x++) {
    const idx = (y * sheetW + x) * 4;
    sheet[idx] = 31;
    sheet[idx + 1] = 36;
    sheet[idx + 2] = 51;
    sheet[idx + 3] = 255;
  }
}

function drawCell(col, row, rgbaFrame, bgLight = false) {
  const ox = PAD + col * (CELL_SIZE + PAD);
  const oy = PAD + row * (CELL_SIZE + PAD);

  // Subtle tile background so both light highlights and dark outlines are visible
  for (let y = 0; y < CELL_SIZE; y++) {
    for (let x = 0; x < CELL_SIZE; x++) {
      const check = ((Math.floor(x / 12) + Math.floor(y / 12)) & 1) === 0;
      const base = bgLight ? (check ? [232, 224, 208] : [219, 210, 193]) : (check ? [48, 55, 77] : [41, 47, 66]);
      const dst = ((oy + y) * sheetW + (ox + x)) * 4;
      sheet[dst] = base[0];
      sheet[dst + 1] = base[1];
      sheet[dst + 2] = base[2];
      sheet[dst + 3] = 255;
    }
  }

  for (let py = 0; py < GRID_SIZE; py++) {
    for (let px = 0; px < GRID_SIZE; px++) {
      const sIdx = (py * GRID_SIZE + px) * 4;
      const alpha = rgbaFrame[sIdx + 3];
      if (alpha !== 0 && alpha !== 255) {
        throw new Error(`Non-binary alpha ${alpha} at (${px},${py})`);
      }
      if (alpha === 0) continue;
      for (let sy = 0; sy < SCALE; sy++) {
        for (let sx = 0; sx < SCALE; sx++) {
          const dst = ((oy + py * SCALE + sy) * sheetW + (ox + px * SCALE + sx)) * 4;
          sheet[dst] = rgbaFrame[sIdx];
          sheet[dst + 1] = rgbaFrame[sIdx + 1];
          sheet[dst + 2] = rgbaFrame[sIdx + 2];
          sheet[dst + 3] = 255;
        }
      }
    }
  }
}

const NO_W = { head: null, face: null, back: null };

for (let r = 0; r < SPECIES.length; r++) {
  const species = SPECIES[r];
  // Col 0: Form 1 common (light tile to verify silhouette & outline)
  drawCell(
    0,
    r,
    composePetFrame(
      {
        species,
        formStage: 1,
        paletteId: "default",
        rarity: "common",
        traits: { headGear: "none", tailBack: "tail_1", auraWing: "none", eyes: "default", effect: "none" },
        archetype: "기본",
      },
      NO_W,
      "idle",
      0
    ),
    true
  );

  // Col 1: Form 2 rare
  drawCell(
    1,
    r,
    composePetFrame(
      {
        species,
        formStage: 2,
        paletteId: "default",
        rarity: "rare",
        traits: { headGear: "band_1", tailBack: "tail_2", auraWing: "wing_1", eyes: "bright", effect: "spark" },
        archetype: "루틴",
      },
      NO_W,
      "idle",
      0
    )
  );

  // Col 2: Form 3 epic
  drawCell(
    2,
    r,
    composePetFrame(
      {
        species,
        formStage: 3,
        paletteId: "default",
        rarity: "epic",
        traits: { headGear: "horn_2", tailBack: "tail_3", auraWing: "wing_2", eyes: "mystic", effect: "constellation" },
        archetype: "현자",
      },
      NO_W,
      "idle",
      0
    )
  );

  // Col 3: Form 3 shiny + aurora
  drawCell(
    3,
    r,
    composePetFrame(
      {
        species,
        formStage: 3,
        paletteId: "aurora",
        rarity: "shiny",
        traits: { headGear: "halo_crown", tailBack: "ribbon_3", auraWing: "wing_3", eyes: "radiant", effect: "aurora" },
        archetype: "별빛",
      },
      NO_W,
      "idle",
      0
    )
  );

  // Col 4: Form 1 with wearables
  drawCell(
    4,
    r,
    composePetFrame(
      {
        species,
        formStage: 1,
        paletteId: "default",
        rarity: "common",
        traits: { headGear: "none", tailBack: "tail_1", auraWing: "none", eyes: "default", effect: "none" },
        archetype: "서재",
      },
      { head: "hat_beret", face: "glasses_round", back: "cape_star" },
      "idle",
      0
    ),
    true
  );

  // Col 5: Form 2 happy jump
  drawCell(
    5,
    r,
    composePetFrame(
      {
        species,
        formStage: 2,
        paletteId: "ember",
        rarity: "rare",
        traits: { headGear: "crown_band", tailBack: "tail_2", auraWing: "none", eyes: "bright", effect: "ember" },
        archetype: "열정",
      },
      NO_W,
      "happy",
      2
    )
  );

  // Col 6: Form 2 rest
  drawCell(
    6,
    r,
    composePetFrame(
      {
        species,
        formStage: 2,
        paletteId: "midnight",
        rarity: "epic",
        traits: { headGear: "none", tailBack: "tail_2", auraWing: "wing_1", eyes: "mystic", effect: "starlight" },
        archetype: "휴식",
      },
      NO_W,
      "rest",
      1
    )
  );
}

// Rows 6-7: All 13 catalog wearables showcase
const WEARABLE_SHOWCASE = [
  { species: "fox", wearables: { head: "hat_beret", face: null, back: null } },
  { species: "cat", wearables: { head: "hat_crown", face: null, back: null } },
  { species: "shiba", wearables: { head: "hat_headset", face: null, back: null } },
  { species: "owl", wearables: { head: "hat_cap", face: null, back: null } },
  { species: "dragon", wearables: { head: "hat_ribbon", face: null, back: null } },
  { species: "spirit", wearables: { head: null, face: "glasses_round", back: null } },
  { species: "shiba", wearables: { head: null, face: "glasses_sunglasses", back: null } },
  { species: "cat", wearables: { head: null, face: "face_blush", back: null } },
  { species: "owl", wearables: { head: null, face: "face_monocle", back: null } },
  { species: "fox", wearables: { head: null, face: null, back: "cape_star" } },
  { species: "shiba", wearables: { head: null, face: null, back: "back_backpack" } },
  { species: "spirit", wearables: { head: null, face: null, back: "back_book" } },
  { species: "cat", wearables: { head: null, face: null, back: "back_charm" } },
  { species: "dragon", wearables: { head: "hat_crown", face: "face_monocle", back: "cape_star" } },
];

for (let i = 0; i < WEARABLE_SHOWCASE.length; i++) {
  const row = 6 + Math.floor(i / COLS);
  const col = i % COLS;
  const item = WEARABLE_SHOWCASE[i];
  drawCell(
    col,
    row,
    composePetFrame(
      {
        species: item.species,
        formStage: 1,
        paletteId: "default",
        rarity: "common",
        traits: { headGear: "none", tailBack: "tail_1", auraWing: "none", eyes: "default", effect: "none" },
        archetype: "쇼케이스",
      },
      item.wearables,
      "idle",
      0
    ),
    true
  );
}

const outPath = "/tmp/pixel-contact-sheet.png";
fs.writeFileSync(outPath, encodePNG(sheetW, sheetH, sheet));
console.log(`Wrote ${outPath} (${sheetW}x${sheetH}, ${SPECIES.length} species x 7 variants + 14 wearable showcases)`);
