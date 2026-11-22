import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Standard CRC32 table
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    if (c & 1) c = 0xedb88320 ^ (c >>> 1);
    else c = c >>> 1;
  }
  crcTable[n] = c;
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
  const typeAndData = Buffer.concat([typeBuf, data]);
  const crcVal = crc32(typeAndData);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crcVal, 0);
  return Buffer.concat([lenBuf, typeAndData, crcBuf]);
}

function encodePNG(width, height, rgbaBuffer) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth: 8
  ihdr[9] = 6; // color type: 6 (RGBA)
  ihdr[10] = 0; // compression: deflate
  ihdr[11] = 0; // filter: standard
  ihdr[12] = 0; // interlace: none

  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter byte: None (0)
    rgbaBuffer.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const idatData = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", idatData),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

// Unified 16-color palette (plus '.' for transparent)
const PALETTE = {
  ".": [0, 0, 0, 0],          // 0: Transparent
  "K": [34, 32, 52, 255],     // 1: Ink Outline (#222034)
  "W": [255, 255, 255, 255],  // 2: Pure White (#ffffff)
  "C": [242, 240, 230, 255],  // 3: Cream / Warm White (#f2f0e6)
  "G": [155, 173, 183, 255],  // 4: Soft Grey (#9badb7)
  "D": [69, 40, 60, 255],     // 5: Dark Wood Brown (#45283c)
  "B": [138, 72, 54, 255],    // 6: Medium Wood Brown (#8a4836)
  "O": [207, 101, 54, 255],   // 7: Warm Oak (#cf6536)
  "Y": [232, 159, 65, 255],   // 8: Golden Honey Fur / Wood (#e89f41)
  "L": [255, 234, 108, 255],  // 9: Bright Lamp Light (#ffea6c)
  "N": [50, 83, 61, 255],     // 10: Dark Green (#32533d)
  "M": [90, 148, 76, 255],    // 11: Leaf Green (#5a944c)
  "T": [181, 80, 56, 255],    // 12: Terracotta (#b55038)
  "R": [217, 87, 99, 255],    // 13: Coral Red (#d95763)
  "P": [244, 166, 154, 255],  // 14: Soft Peach Blush (#f4a69a)
  "U": [50, 62, 89, 255],     // 15: Deep Indigo Glasses/Navy (#323e59)
  "S": [91, 127, 170, 255],   // 16: Soft Denim Blanket (#5b7faa)
};

function scaleGrid(rows, scale) {
  const srcH = rows.length;
  const srcW = rows[0].length;
  const dstW = srcW * scale;
  const dstH = srcH * scale;
  const buf = Buffer.alloc(dstW * dstH * 4);

  for (let y = 0; y < srcH; y++) {
    const row = rows[y];
    for (let x = 0; x < srcW; x++) {
      const char = row[x] || ".";
      const color = PALETTE[char] || [0, 0, 0, 0];
      for (let dy = 0; dy < scale; dy++) {
        const outY = y * scale + dy;
        for (let dx = 0; dx < scale; dx++) {
          const outX = x * scale + dx;
          const idx = (outY * dstW + outX) * 4;
          buf[idx] = color[0];
          buf[idx + 1] = color[1];
          buf[idx + 2] = color[2];
          buf[idx + 3] = color[3];
        }
      }
    }
  }
  return { width: dstW, height: dstH, buffer: buf };
}

// -------------------------------------------------------------
// SPRITE DEFINITIONS
// -------------------------------------------------------------

// 1. TILE FLOOR (32x32) -> 128x128 (scale 4)
// Authentic natural wood planks with thin seams, staggered end joints, and seamless repetition
const SPRITE_TILE_FLOOR = [
  // Plank 1 (Golden honey wood, end joint at x=20)
  "YYYYYYYYYYYYYYYYYYYYBYYYYYYYYYYY", // 0
  "YYYYYYYYYYYYYYYYYYYYBYYYYYYYYYYY", // 1
  "YYYYYYYYYYYYYYYYYYYYBYYYYYYYYYYY", // 2
  "OOOOOOOOOOOOOOOOOOOOBOOOOOOOOOOO", // 3: continuous horizontal grain line
  "YYYYYYYYYYYYYYYYYYYYBYYYYYYYYYYY", // 4
  "YYYYYYYYYYYYYYYYYYYYBYYYYYYYYYYY", // 5
  "YYYYYYYYYYYYYYYYYYYYBYYYYYYYYYYY", // 6
  "BBBBBBBBBBBBBBBBBBBBDBBBBBBBBBBB", // 7: thin horizontal groove

  // Plank 2 (Warm oak wood, end joint at x=8)
  "OOOOOOOOBOOOOOOOOOOOOOOOOOOOOOOO", // 8
  "OOOOOOOOBOOOOOOOOOOOOOOOOOOOOOOO", // 9
  "YYYYYYYYBYYYYYYYYYYYYYYYYYYYYYYY", // 10: continuous horizontal grain line
  "OOOOOOOOBOOOOOOOOOOOOOOOOOOOOOOO", // 11
  "OOOOOOOOBOOOOOOOOOOOOOOOOOOOOOOO", // 12
  "YYYYYYYYBYYYYYYYYYYYYYYYYYYYYYYY", // 13: grain line
  "OOOOOOOOBOOOOOOOOOOOOOOOOOOOOOOO", // 14
  "BBBBBBBDBBBBBBBBBBBBBBBBBBBBBBBB", // 15: thin horizontal groove

  // Plank 3 (Light amber wood, end joint at x=24)
  "YYYYYYYYYYYYYYYYYYYYYYYYBYYYYYYY", // 16
  "YYYYYYYYYYYYYYYYYYYYYYYYBYYYYYYY", // 17
  "YYYYYYYYYYYYYYYYYYYYYYYYBYYYYYYY", // 18
  "OOOOOOOOOOOOOOOOOOOOOOOOBOOOOOOO", // 19: continuous horizontal grain line
  "YYYYYYYYYYYYYYYYYYYYYYYYBYYYYYYY", // 20
  "YYYYYYYYYYYYYYYYYYYYYYYYBYYYYYYY", // 21
  "YYYYYYYYYYYYYYYYYYYYYYYYBYYYYYYY", // 22
  "BBBBBBBBBBBBBBBBBBBBBBBBDBBBBBBB", // 23: thin horizontal groove

  // Plank 4 (Rich oak wood, end joint at x=12)
  "OOOOOOOOOOOOBOOOOOOOOOOOOOOOOOOO", // 24
  "OOOOOOOOOOOOBOOOOOOOOOOOOOOOOOOO", // 25
  "YYYYYYYYYYYYBYYYYYYYYYYYYYYYYYYY", // 26: continuous horizontal grain line
  "OOOOOOOOOOOOBOOOOOOOOOOOOOOOOOOO", // 27
  "OOOOOOOOOOOOBOOOOOOOOOOOOOOOOOOO", // 28
  "YYYYYYYYYYYYBYYYYYYYYYYYYYYYYYYY", // 29: grain line
  "OOOOOOOOOOOOBOOOOOOOOOOOOOOOOOOO", // 30
  "BBBBBBBBBBBBDBBBBBBBBBBBBBBBBBBB", // 31: thin horizontal groove
];

// 2. ITEM: DESK (16x16) -> 128x128 (scale 8)
const SPRITE_ITEM_DESK = [
  "................",
  "...KKKKKKKKKK...",
  "..KYYYYYYYYYYK..",
  "..KYWWOOOOOOOK..",
  "..KYWWOOOGGLOK..",
  "..KYRROOOOOOOK..",
  "..KKKKKKKKKKKK..",
  "..KBBBBKKBBBBK..",
  "..KBBBBKKBLBBK..",
  "..KBBBBKKBBBBK..",
  "..KBDKKKKKKDBK..",
  "..KBK......KBK..",
  "..KBK......KBK..",
  "..KDK......KDK..",
  "..KKK......KKK..",
  "................",
];

// 3. ITEM: BED (16x16) -> 128x128 (scale 8)
const SPRITE_ITEM_BED = [
  "................",
  "...KKKKKKKKKK...",
  "..KDBBOOOOBBDK..",
  "..KKKKKKKKKKKK..",
  "..KBKWWWWWWKBDK.",
  "..KBKWWCCCCKBDK.",
  "..KBKKKKKKKKBDK.",
  "..KBKWWWWWWKBDK.",
  "..KBKSSSSSSKBDK.",
  "..KBKSSSSSSKBDK.",
  "..KBKSUUUUSKBDK.",
  "..KBKSSSSSSKBDK.",
  "..KBKSSSSSSKBDK.",
  "..KDBKKKKKKBDK..",
  "..KKK......KKK..",
  "................",
];

// 4. ITEM: LAMP (16x16) -> 128x128 (scale 8)
const SPRITE_ITEM_LAMP = [
  "................",
  "......KKKK......",
  ".....KLLLLK.....",
  "....KLLWWLLK....",
  "...KLLLLLLLLK...",
  "...KYYYYYYYYK...",
  "...KKKKKKKKKK...",
  ".....LYGGYL.....",
  "......KGGK......",
  "......KGGK......",
  "......KGGK......",
  ".....KDDDDDK....",
  "....KDBBBBDK....",
  "....KKKKKKKK....",
  "................",
  "................",
];

// 5. ITEM: PLANT (16x16) -> 128x128 (scale 8)
const SPRITE_ITEM_PLANT = [
  "................",
  "....KK....KK....",
  "...KMMK..KMMK...",
  "..KMMMMKKMMMMK..",
  "..KMNMMMKNMMMK..",
  "...KNMMMMMMNK...",
  "..KKKMMMMMMKKK..",
  ".KMMMKNNNNKMMMK.",
  ".KMNMKTTTTKMNMK.",
  "..KKKTTTTTTKKK..",
  "...KTTTTTTTTK...",
  "...KTTOTTTBTK...",
  "...KTTOTTTBTK...",
  "....KBBBBBBK....",
  ".....KKKKKK.....",
  "................",
];

// 6. ITEM: RUG (16x16) -> 128x128 (scale 8)
const SPRITE_ITEM_RUG = [
  "................",
  "..C.C.C..C.C.C..",
  ".KKKKKKKKKKKKKK.",
  "KRRRRRRRRRRRRRRK",
  "KRRCCRRRRRRCCRRK",
  "KRCYYCRRRRCYYCRK",
  "KRRCCRRCCRRCCRRK",
  "KRRRRRCYYCRRRRRK",
  "KRRRRRCYYCRRRRRK",
  "KRRCCRRCCRRCCRRK",
  "KRCYYCRRRRCYYCRK",
  "KRRCCRRRRRRCCRRK",
  "KRRRRRRRRRRRRRRK",
  ".KKKKKKKKKKKKKK.",
  "..C.C.C..C.C.C..",
  "................",
];

// 7. ITEM: CAT CUSHION (16x16) -> 128x128 (scale 8)
const SPRITE_ITEM_CAT = [
  "................",
  "...KK......KK...",
  "..KPRK....KPRK..",
  "..KPPRKKKKPPRK..",
  ".KKPPPPPPPPPPKK.",
  ".KPPPPPPPPPPPPK.",
  ".KPKKPPPPPPKKPK.",
  ".KPKWKPPPPKWKPK.",
  ".KPPKKKRRKKKPPK.",
  ".KPPRPPKKPPRRPK.",
  ".KPPPPKKKKPPPPK.",
  ".KPPPPPPPPPPPPK.",
  "..KKPPPPPPPPKK..",
  "...KKKKKKKKKK...",
  "................",
  "................",
];

// 8. PET: STUDY IDLE (32x32) -> 256x256 (scale 8)
// Body: round cute golden study cat with glasses, blue collar, red bowtie, holding white study book
// IDLE Expression: mouth completely CLOSED in a gentle :3 smile, soft blush cheeks
const LEFT_PET_BASE = [
  "................", // 0
  "....KKK.........", // 1
  "...KYYYK........", // 2
  "..KYYYYYK.......", // 3
  "..KYPPPYK.......", // 4: inner ear
  ".KYPPPPYK...KKKK", // 5: head top
  ".KYPPPPYKKKKYYYY", // 6
  ".KYYYYYYYYYYYYYY", // 7
  "KYYYYYYYYYYYYYYY", // 8
  "KYYYYYYYYYYYYYYY", // 9
  "KYYKUUUUKYYYYYYY", // 10: glasses top
  "KYUKKWWKUKYYYYYY", // 11: lens glint
  "KYUKWWWKUKYYUUUU", // 12: glasses bridge
  "KYUKKKKKUKYYYYYY", // 13: pupils
  "KYYKUUUUKYYYYYYY", // 14: glasses bottom
  "KYYYYYYYYYYYYYKK", // 15: nose in center (KKKK)
  "KYPPRPPYYYYYYYYY", // 16: cheeks (PPRPP)
  "KYPPRPPYYYYYYYYY", // 17: cheeks
  "KYYYYYYYYYYYYYYY", // 18: chin
  ".KKKKKKKKKKKKKKK", // 19: jawline outline separating head from chest
  "..KUUUUUUUUUUUUU", // 20: blue collar
  "...KKKKKKKKKRRKK", // 21: bowtie knot
  "...KYYYYYYYKRRRR", // 22: bowtie ribbon
  "..KYYYYYYYKKKKKK", // 23: body
  "..KYYYYYYKWWKCCC", // 24: paws holding study book
  "..KYYYYYYKWWKCCC", // 25
  "..KYYYYYYKKKKKKK", // 26
  "...KYYYYYYYYYYYY", // 27
  "....KYYYYYYYYYYY", // 28
  ".....KKKKKKKKKKK", // 29
  "................", // 30
  "................", // 31
];

// IDLE: closed mouth (neat 4px closed smile KKKK at row 17, no red, no open gap)
const LEFT_IDLE = [...LEFT_PET_BASE];
LEFT_IDLE[16] = "KYPPRPPYYYYYYYYY";
LEFT_IDLE[17] = "KYPPRPPYYYYYYYKK"; // closed smile
LEFT_IDLE[18] = "KYYYYYYYYYYYYYYY";

// TALK: clearly OPEN mouth with bright red interior and tooth (KRRWWWWWRRK)
const LEFT_TALK = [...LEFT_PET_BASE];
LEFT_TALK[16] = "KYPPRPPYYYYYYKKK"; // open mouth top
LEFT_TALK[17] = "KYPPRPPYYYYKRRWW"; // open red mouth with tooth
LEFT_TALK[18] = "KYYYYYYYYYYYKKKK"; // open mouth bottom

const SPRITE_PET_IDLE = LEFT_IDLE.map((r) => r + r.split("").reverse().join(""));
const SPRITE_PET_TALK = LEFT_TALK.map((r) => r + r.split("").reverse().join(""));

// Assets manifest
const ASSETS = [
  { name: "pet_study_idle.png", sprite: SPRITE_PET_IDLE, scale: 8 },
  { name: "pet_study_talk.png", sprite: SPRITE_PET_TALK, scale: 8 },
  { name: "tile_floor.png", sprite: SPRITE_TILE_FLOOR, scale: 4 },
  { name: "item_desk.png", sprite: SPRITE_ITEM_DESK, scale: 8 },
  { name: "item_bed.png", sprite: SPRITE_ITEM_BED, scale: 8 },
  { name: "item_lamp.png", sprite: SPRITE_ITEM_LAMP, scale: 8 },
  { name: "item_plant.png", sprite: SPRITE_ITEM_PLANT, scale: 8 },
  { name: "item_rug.png", sprite: SPRITE_ITEM_RUG, scale: 8 },
  { name: "item_cat.png", sprite: SPRITE_ITEM_CAT, scale: 8 },
];

function generate() {
  const outDir = path.resolve(__dirname, "../public/assets");
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  console.log(`Generating 9 pixel assets to ${outDir} ...\n`);

  for (const asset of ASSETS) {
    const { width, height, buffer } = scaleGrid(asset.sprite, asset.scale);
    const pngBuf = encodePNG(width, height, buffer);
    const outPath = path.join(outDir, asset.name);
    fs.writeFileSync(outPath, pngBuf);

    // Calculate transparency statistics
    let transparentCount = 0;
    const totalPixels = width * height;
    for (let i = 3; i < buffer.length; i += 4) {
      if (buffer[i] === 0) transparentCount++;
    }
    const transparentRatio = ((transparentCount / totalPixels) * 100).toFixed(1);

    console.log(
      `✓ ${asset.name.padEnd(20)}: ${width}x${height}px, ` +
      `transparent: ${transparentRatio}% (${transparentCount}/${totalPixels})`
    );
  }

  console.log("\nAll 9 assets successfully generated!");
}

generate();
