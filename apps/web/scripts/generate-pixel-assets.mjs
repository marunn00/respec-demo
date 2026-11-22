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

export function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeAndData = Buffer.concat([typeBuf, data]);
  const crcVal = crc32(typeAndData);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crcVal, 0);
  return Buffer.concat([lenBuf, typeAndData, crcBuf]);
}

export function encodePNG(width, height, rgbaBuffer) {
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
export const PALETTE = {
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

export function scaleGrid(rows, scale) {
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

export function combineFrames(frames) {
  const h = frames[0].length;
  const res = [];
  for (let y = 0; y < h; y++) {
    let row = "";
    for (const f of frames) {
      row += f[y];
    }
    res.push(row);
  }
  return res;
}

export function shiftFrame(frame, dy) {
  const h = frame.length;
  const w = frame[0].length;
  const emptyRow = ".".repeat(w);
  const res = [];
  for (let y = 0; y < h; y++) {
    const srcY = y - dy;
    if (srcY >= 0 && srcY < h) {
      res.push(frame[srcY]);
    } else {
      res.push(emptyRow);
    }
  }
  return res;
}

// -------------------------------------------------------------
// SPRITE DEFINITIONS (LEGACY CONTRACT ASSETS: BYTE IDENTICAL)
// -------------------------------------------------------------

// 1. TILE FLOOR (32x32) -> 128x128 (scale 4)
const SPRITE_TILE_FLOOR = [
  "YYYYYYYYYYYYYYYYYYYYBYYYYYYYYYYY", // 0
  "YYYYYYYYYYYYYYYYYYYYBYYYYYYYYYYY", // 1
  "YYYYYYYYYYYYYYYYYYYYBYYYYYYYYYYY", // 2
  "OOOOOOOOOOOOOOOOOOOOBOOOOOOOOOOO", // 3: continuous horizontal grain line
  "YYYYYYYYYYYYYYYYYYYYBYYYYYYYYYYY", // 4
  "YYYYYYYYYYYYYYYYYYYYBYYYYYYYYYYY", // 5
  "YYYYYYYYYYYYYYYYYYYYBYYYYYYYYYYY", // 6
  "BBBBBBBBBBBBBBBBBBBBDBBBBBBBBBBB", // 7: thin horizontal groove
  "OOOOOOOOBOOOOOOOOOOOOOOOOOOOOOOO", // 8
  "OOOOOOOOBOOOOOOOOOOOOOOOOOOOOOOO", // 9
  "YYYYYYYYBYYYYYYYYYYYYYYYYYYYYYYY", // 10: continuous horizontal grain line
  "OOOOOOOOBOOOOOOOOOOOOOOOOOOOOOOO", // 11
  "OOOOOOOOBOOOOOOOOOOOOOOOOOOOOOOO", // 12
  "YYYYYYYYBYYYYYYYYYYYYYYYYYYYYYYY", // 13: grain line
  "OOOOOOOOBOOOOOOOOOOOOOOOOOOOOOOO", // 14
  "BBBBBBBDBBBBBBBBBBBBBBBBBBBBBBBB", // 15: thin horizontal groove
  "YYYYYYYYYYYYYYYYYYYYYYYYBYYYYYYY", // 16
  "YYYYYYYYYYYYYYYYYYYYYYYYBYYYYYYY", // 17
  "YYYYYYYYYYYYYYYYYYYYYYYYBYYYYYYY", // 18
  "OOOOOOOOOOOOOOOOOOOOOOOOBOOOOOOO", // 19: continuous horizontal grain line
  "YYYYYYYYYYYYYYYYYYYYYYYYBYYYYYYY", // 20
  "YYYYYYYYYYYYYYYYYYYYYYYYBYYYYYYY", // 21
  "YYYYYYYYYYYYYYYYYYYYYYYYBYYYYYYY", // 22
  "BBBBBBBBBBBBBBBBBBBBBBBBDBBBBBBB", // 23: thin horizontal groove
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

const LEFT_IDLE = [...LEFT_PET_BASE];
LEFT_IDLE[16] = "KYPPRPPYYYYYYYYY";
LEFT_IDLE[17] = "KYPPRPPYYYYYYYKK"; // closed smile
LEFT_IDLE[18] = "KYYYYYYYYYYYYYYY";

const LEFT_TALK = [...LEFT_PET_BASE];
LEFT_TALK[16] = "KYPPRPPYYYYYYKKK"; // open mouth top
LEFT_TALK[17] = "KYPPRPPYYYYKRRWW"; // open red mouth with tooth
LEFT_TALK[18] = "KYYYYYYYYYYYKKKK"; // open mouth bottom

const SPRITE_PET_IDLE = LEFT_IDLE.map((r) => r + r.split("").reverse().join(""));
const SPRITE_PET_TALK = LEFT_TALK.map((r) => r + r.split("").reverse().join(""));

// -------------------------------------------------------------
// NEW 4 SPECIES PET SPRITES (32x32 frames, horizontal strips)
// Cute, approachable, no teeth, distinct silhouettes, 16 colors
// -------------------------------------------------------------

// 1. CAT (Orange fur, Indigo glasses, Golden bell, Warm oak belly)
const CAT_BASE = [
  "................................", // 0
  "....KKK..................KKK....", // 1: pointed ear tips
  "...KYPKK................KKPYK...", // 2
  "..KYPPYK................KYPPYK..", // 3: inner peach ear
  "..KYPPPYK..............KYPPPYK..", // 4
  ".KYPPPPYKKKKKKKKKKKKKKKKPYPPPYK.", // 5: head top
  ".KYPPPPYKYOOOOOOOOOOOOYKYPPPPYK.", // 6: head top shading
  ".KYYYYYYYYYYYYYYYYYYYYYYYYYYYYK.", // 7
  "KYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYK", // 8
  "KYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYK", // 9
  "KYYKUUUUKYYYYYYYYYYYYYYKUUUUKYYK", // 10: glasses top rim
  "KYUKWWWKUKYYYYYYYYYYYYUKWWWKUKYK", // 11: lens glint
  "KYUKKKWKUKYYUUUUUUUUYYUKKKWKUKYK", // 12: eyes & glasses bridge
  "KYUKKKKKUKYYYYYYYYYYYYUKKKKKUKYK", // 13: pupils
  "KYYKUUUUKYYYYYYYYYYYYYYKUUUUKYYK", // 14: glasses bottom rim
  "KYYYYYYYYYYYYYYKKYYYYYYYYYYYYYYK", // 15: cute small nose (2px)
  "KYPPPYYYYYYYYYYYYYYYYYYYYYYPPPYK", // 16: blush cheeks
  "KYPPPYYYYYYYYYKYYKYYYYYYYYYPPPYK", // 17: gentle cute cat smile :3
  ".KYYYYYYYYYYYYYKKYYYYYYYYYYYYYK.", // 18: cute chin
  "..KKYYYYYYYYYYYYYYYYYYYYYYYYKK..", // 19: rounded chin
  "...KKKUUUUUUUUUUUUUUUUUUKKK.....", // 20: indigo collar
  ".....KUUUUUUUUULLUUUUUUK........", // 21: golden bell (LL) at center
  "....KYYYYYYYYYULLUYYYYYYK.......", // 22: golden bell
  "...KYYYYYYYYYYYKKYYYYYYYYK......", // 23: round body
  "..KYYKYYYYYYYYYYYYYYYYYYKYYK....", // 24: paws on the sides
  "..KYYKYYYYYYYOOOOYYYYYYYKYYK....", // 25: soft warm oak belly shading
  "..KYYKYYYYYYOOOOOOYYYYYYKYYK....", // 26: belly shading
  "..KKKKYYYYYYOOOOOOYYYYYYKKKK....", // 27: paws resting on sides
  "...KYYYYYYYYYYYYYYYYYYYYYYK.....", // 28: lower body
  "....KKKYYYYYYYYYYYYYYYYKKK......", // 29: feet
  "......KKKKKKKKKKKKKKKK..........", // 30: ground outline
  "................................", // 31
];

function buildCatFrames() {
  const base = CAT_BASE;

  // idle: 2 frames (base, blink)
  const idle1 = [...base];
  idle1[11] = "KYYKUUUUKYYYYYYYYYYYYYYKUUUUKYYK";
  idle1[12] = "KYUKKKKKUKYYUUUUUUUUYYUKKKKKUKYK"; // happy closed eye curve ^^
  idle1[13] = "KYYKUUUUKYYYYYYYYYYYYYYKUUUUKYYK";
  const idle = [base, idle1];

  // talk: 2 frames (base, open small mouth)
  const talk1 = [...base];
  talk1[17] = "KYPPPYYYYYYYYYKRRYYYYYYYYYYPPPYK"; // small 2px coral mouth
  talk1[18] = ".KYYYYYYYYYYYYYKKYYYYYYYYYYYYYK.";
  const talk = [base, talk1];

  // walk: 4 frames (alternating foot crossing + 2px vertical bob)
  const walk0 = [...base];
  walk0[27] = "..KYYKYYYYYYOOOOOOYYYYYYKKKK...."; // left paw forward
  walk0[28] = "...KKKYYYYYYYYYYYYYYYYYYYYK.....";
  walk0[29] = "....KYYYYKKKKYYYYYYYYYYKKK......"; // left foot forward
  walk0[30] = ".....KKKK..............KK......."; // ground step

  const walk1 = shiftFrame(base, 2);
  walk1[30] = "....KKKYYYYYYYYYYYYYYYYKKK......";
  walk1[31] = "......KKKKKKKKKKKKKKKK..........";

  const walk2 = [...base];
  walk2[27] = "..KKKKYYYYYYOOOOOOYYYYYYKYYK...."; // right paw forward
  walk2[28] = "...KYYYYYYYYYYYYYYYYYYYYKKK.....";
  walk2[29] = "....KKKYYYYYYYYYYKKKKYYYYK......"; // right foot forward
  walk2[30] = "......KK..............KKKK......"; // ground step

  const walk3 = shiftFrame(base, 2);
  walk3[30] = "....KKKYYYYYYYYYYYYYYYYKKK......";
  walk3[31] = "......KKKKKKKKKKKKKKKK..........";

  const walk = [walk0, walk1, walk2, walk3];

  // rest: 2 frames (sleeping cat with zzz)
  const rest0 = [...base];
  rest0[11] = "KYYKUUUUKYYYYYYYYYYYYYYKUUUUKYYK";
  rest0[12] = "KYUKKKKKUKYYUUUUUUUUYYUKKKKKUKYK";
  rest0[13] = "KYYKUUUUKYYYYYYYYYYYYYYKUUUUKYYK";

  const rest1 = [...rest0];
  rest1[2] = "...KYPKK................KKPYKKG.";
  rest1[3] = "..KYPPYK................KYPPYKGG";
  rest1[4] = "..KYPPPYK..............KYPPPYKKG";
  const rest = [rest0, rest1];

  // celebrate: 4 frames
  const cel0 = shiftFrame(base, 1);
  cel0[11] = "KYYKUUUUKYYYYYYYYYYYYYYKUUUUKYYK";
  cel0[12] = "KYUKKKKKUKYYUUUUUUUUYYUKKKKKUKYK";
  cel0[13] = "KYYKUUUUKYYYYYYYYYYYYYYKUUUUKYYK";

  const cel1 = shiftFrame(base, -2);
  cel1[11] = "KYYKUUUUKYYYYYYYYYYYYYYKUUUUKYYK";
  cel1[12] = "KYUKKKKKUKYYUUUUUUUUYYUKKKKKUKYK";
  cel1[13] = "KYYKUUUUKYYYYYYYYYYYYYYKUUUUKYYK";
  cel1[0] = "..KLK......................KLK..";
  cel1[1] = ".KLLLK..KKK..........KKK..KLLLK.";
  cel1[2] = "..KLK..KYPKK........KKPYK..KLK..";

  const cel2 = shiftFrame(base, -2);
  cel2[11] = "KYYKUUUUKYYYYYYYYYYYYYYKUUUUKYYK";
  cel2[12] = "KYUKKKKKUKYYUUUUUUUUYYUKKKKKUKYK";
  cel2[13] = "KYYKUUUUKYYYYYYYYYYYYYYKUUUUKYYK";
  cel2[0] = ".KLLLK....................KLLLK.";
  cel2[1] = "KLYYYLK.KKK..........KKK.KLYYYLK";
  cel2[2] = ".KLLLK.KYPKK........KKPYK.KLLLK.";

  const cel3 = [...base];
  cel3[11] = "KYYKUUUUKYYYYYYYYYYYYYYKUUUUKYYK";
  cel3[12] = "KYUKKKKKUKYYUUUUUUUUYYUKKKKKUKYK";
  cel3[13] = "KYYKUUUUKYYYYYYYYYYYYYYKUUUUKYYK";

  const celebrate = [cel0, cel1, cel2, cel3];

  return { idle, talk, walk, rest, celebrate };
}

// 2. DOG (Light cream/tan body, brown floppy ears, athletic red headband, tail)
const DOG_BASE = [
  "................................", // 0
  ".........KKKKKKKKKKKKKK.........", // 1
  ".......KKDCCCCCCCCCCCCDK........", // 2: cream head top with dark ear base
  "......KDBCCCCCCCCCCCCCCDDK......", // 3
  "....KKDBBCCCCCCCCCCCCCCBBDKK....", // 4: brown floppy ears (B/D)
  "...KDDDBCCKKKKKKKKKKKKCCBDDDK...", // 5
  "..KDDBBCCKRRRRRRRRRRRRKCCBBDDK..", // 6: red athletic headband
  "..KDDBBCCKRRRRRCCCCRRRRRKCCBBDDK", // 7: headband with white/cream emblem
  "..KDDBBCCKKKKKKKKKKKKKKKCCBBDDK.", // 8: headband bottom
  "..KDDBBCCCCCCCCCCCCCCCCCCCBBDDK.", // 9: cream face
  "..KDDBBCCKKKCCCCCCCCKKKCCCBBDDK.", // 10: puppy eyes top
  "..KDDBBCCKWWWKCCCCCCKWWWKCCBBDDK", // 11: eyes with bright white sparkle
  "..KDDBBCCKKKWKCCCCCCKKKWKCCBBDDK", // 12: pupil
  "..KDDBBCCKKKKCCCCCCCKKKKCCCBBDDK", // 13: eye bottom
  "...KDDBBCCCCCCCCCCCCCCCCCCBBDDK.", // 14: brown ears framing cheeks
  "....KDBBCCCCCCCKKCCCCCCCCBBDK...", // 15: cute small puppy button nose (KK)
  ".....KKKPPCCCCCCCCCCCCCCPPKKK...", // 16: soft blush cheeks (PP)
  ".....KCCPPCCCCKYYKCCCCCCPPCCK...", // 17: sweet :3 smile
  "......KCCCCCCCCKKCCCCCCCCCCK....", // 18: smile bottom curve
  ".......KKCCCCCCCCCCCCCCCCKK.....", // 19: rounded cream chin
  "......KKKSSSSSSSSSSSSSSKKK......", // 20: denim blue collar
  ".....KCCCCCCSSLLSSCCCCCCK.......", // 21: golden tag (LL)
  "....KCCCCCCCCCLLCCCCCCCCCK..KK..", // 22: cream body & wagging tail start
  "...KCCCCCCCCCCCCCCCCCCCCCCCKKOYK", // 23: tail curving up (golden/tan tip OY)
  "..KCCKCCCCCCCCCCCCCCCCCCKCCKKOYK", // 24: paws on sides & tail
  "..KCCKCCCCCCCOOOOCCCCCCKCCKKK...", // 25: warm tan tummy patch (O)
  "..KCCKCCCCCCCOOOOOCCCCCCKCCK....", // 26
  "..KKKKCCCCCCCOOOOOCCCCCCKKKK....", // 27: paws
  "...KCCCCCCCCCCCCCCCCCCCCCCK.....", // 28: lower body
  "....KKKCCCCCCCCCCCCCCCCKKK......", // 29: feet
  "......KKKKKKKKKKKKKKKK..........", // 30: ground outline
  "................................", // 31
];

function buildDogFrames() {
  const base = DOG_BASE;

  // idle: 2 frames (base, blink & tail wag)
  const idle1 = [...base];
  idle1[10] = "..KDDBBCCKKKCCCCCCCCKKKCCCBBDDK.";
  idle1[11] = "..KDDBBCCKKKKKCCCCCCKKKKKCCBBDDK"; // eyes closed happy curve ^^
  idle1[12] = "..KDDBBCCKKKCCCCCCCCKKKCCCBBDDK.";
  idle1[22] = "....KCCCCCCCCCLLCCCCCCCCCKKKK...";
  idle1[23] = "...KCCCCCCCCCCCCCCCCCCCCCCCKKOYK";
  const idle = [base, idle1];

  // talk: 2 frames (base, open small mouth)
  const talk1 = [...base];
  talk1[17] = ".....KCCPPCCCCKRRKCCCCCCPPCCK..."; // small coral mouth (RR)
  talk1[18] = "......KCCCCCCCCKKCCCCCCCCCCK....";
  const talk = [base, talk1];

  // walk: 4 frames (trot: alternating foot crossing + 2px vertical bob)
  const walk0 = [...base];
  walk0[27] = "..KCCKCCCCCCCOOOOOCCCCCCKKKK...."; // left paw forward
  walk0[28] = "...KKKCCCCCCCCCCCCCCCCCCCCK.....";
  walk0[29] = "....KCCCCKKKKCCCCCCCCCCKKK......"; // left foot forward
  walk0[30] = ".....KKKK..............KK.......";

  const walk1 = shiftFrame(base, 2);
  walk1[30] = "....KKKCCCCCCCCCCCCCCCCKKK......";
  walk1[31] = "......KKKKKKKKKKKKKKKK..........";

  const walk2 = [...base];
  walk2[22] = "....KCCCCCCCCCLLCCCCCCCCCK.KKK..";
  walk2[23] = "...KCCCCCCCCCCCCCCCCCCCCCCCKKOYK";
  walk2[27] = "..KKKKCCCCCCCOOOOOCCCCCCKCCK...."; // right paw forward
  walk2[28] = "...KCCCCCCCCCCCCCCCCCCCCKKK.....";
  walk2[29] = "....KKKCCCCCCCCCCKKKKCCCCK......"; // right foot forward
  walk2[30] = "......KK..............KKKK......";

  const walk3 = shiftFrame(base, 2);
  walk3[30] = "....KKKCCCCCCCCCCCCCCCCKKK......";
  walk3[31] = "......KKKKKKKKKKKKKKKK..........";

  const walk = [walk0, walk1, walk2, walk3];

  // rest: 2 frames
  const rest0 = [...base];
  rest0[10] = "..KDDBBCCKKKCCCCCCCCKKKCCCBBDDK.";
  rest0[11] = "..KDDBBCCKKKKKCCCCCCKKKKKCCBBDDK";
  rest0[12] = "..KDDBBCCKKKCCCCCCCCKKKCCCBBDDK.";

  const rest1 = [...rest0];
  rest1[2] = ".......KKDCCCCCCCCCCCCDK.....KG.";
  rest1[3] = "......KDBCCCCCCCCCCCCCCDDK..KGG.";
  rest1[4] = "....KKDBBCCCCCCCCCCCCCCBBDKK.KG.";
  const rest = [rest0, rest1];

  // celebrate: 4 frames
  const cel0 = shiftFrame(base, 1);
  cel0[11] = "..KDDBBCCKKKKKCCCCCCKKKKKCCBBDDK";

  const cel1 = shiftFrame(base, -2);
  cel1[11] = "..KDDBBCCKKKKKCCCCCCKKKKKCCBBDDK";
  cel1[0] = "..KLK......................KLK..";
  cel1[1] = ".KLLLK...KKKKKKKKKKKKKK...KLLLK.";

  const cel2 = shiftFrame(base, -2);
  cel2[11] = "..KDDBBCCKKKKKCCCCCCKKKKKCCBBDDK";
  cel2[0] = ".KLLLK....................KLLLK.";
  cel2[1] = "KLYYYLK..KKKKKKKKKKKKKK..KLYYYLK";

  const cel3 = [...base];
  cel3[11] = "..KDDBBCCKKKKKCCCCCCKKKKKCCBBDDK";

  const celebrate = [cel0, cel1, cel2, cel3];

  return { idle, talk, walk, rest, celebrate };
}

// 3. OWL (Dark brown body, feather horns, wise golden eyes, cream belly, yellow talons)
const OWL_BASE = [
  "................................", // 0
  "...KKK....................KKK...", // 1: pointed feather horns
  "..KDBKK..................KKBDK..", // 2
  ".KDBBKK..................KKBBDK.", // 3: dark feather tufts (D/B)
  ".KDBBBKKKKKKKKKKKKKKKKKKKKBBBDK.", // 4
  ".KDBBBDDDDDDDDDDDDDDDDDDDDBBBDK.", // 5: dark brown head top
  ".KDBBDBBBBBBBBBBBBBBBBBBBBDBBDK.", // 6: rich medium brown feathers
  ".KDBDBBBBBBBBBBBBBBBBBBBBBBBDK..", // 7
  "KDBDBBBBBKKKKKKYYKKKKKKBBBBBBDK.", // 8: eye top outline
  "KDBDBBKKYYWWYYKKYYWWYYKKBBBBBDK.", // 9: golden rim & top sparkle
  "KDBDBKYYKKWWKKYYKKWWKKYYKBBBBDK.", // 10: pupils (KK) with glint (WW)
  "KDBDBKYYKKKKKKYYKKKKKKYYKBBBBDK.", // 11: pupils
  "KDBDBBKKYYYYYYKKYYYYYYKKBBBBBDK.", // 12: eye bottom golden rim
  "KDBDBBBBBKKKKKKYYKKKKKKBBBBBBDK.", // 13: eye bottom outline
  "KDBDBBBBBBBBBBLLYYYYYYYYBBBBBDK.", // 14: golden beak top (LL)
  "KDBDBBBBBBBBBLLLLYYYYYYYBBBBBDK.", // 15: golden beak (LLLL)
  "KDBDBBBBBBBBBBLLYYYYYYYYBBBBBDK.", // 16: beak point (LL)
  "KDBBDBBBBBBBBBBBBBBBBBBBBBDBBDK.", // 17: round chin
  ".KDBBDBBBBBBBBBBBBBBBBBBBBDBBDK.", // 18
  ".KDBBBDDDDDDDDDDDDDDDDDDDDBBBDK.", // 19: dark brown chest boundary
  "..KDBBBDDDKKKKKKKKKKDDDBBBDK....", // 20
  "..KDBBBDKCCCCCCCCCCCCKDBBBDK....", // 21: CREAM CHEST (C) on brown body!
  "..KDBBBDKCCBKCCCCKBCCKDBBBDK....", // 22: brown feather chevrons (B)
  "..KDBBBDKCCCCBKKBCCCCKDBBBDK....", // 23: chevrons
  "...KDBBDKCCCCCCCCCCCCKDBBDK.....", // 24: cream chest
  "...KDBBDKCCBKCCCCKBCCKDBBDK.....", // 25: chevrons
  "....KDBDKCCCCBKKBCCCCKDBDK......", // 26
  "....KKKDKCCCCCCCCCCKDKKK........", // 27: lower chest
  ".....KDBBKKKKKKKKKKDBBK.........", // 28
  ".....KYYKYYYYKYYKYYYYKYYK.......", // 29: cute yellow talons (Y)
  "......KKKYYYYKKKKYYYYKKK........", // 30: talons
  "................................", // 31
];

function buildOwlFrames() {
  const base = OWL_BASE;

  // idle: 2 frames (base, wise blink)
  const idle1 = [...base];
  idle1[9]  = "KDBDBBKKKKKKKKKKKKKKKKKKBBBBBDK.";
  idle1[10] = "KDBDBKKKKKKKKKKKKKKKKKKKKBBBBDK."; // eyes closed calm happy slit ^^
  idle1[11] = "KDBDBBKKKKKKKKKKKKKKKKKKBBBBBDK.";
  const idle = [base, idle1];

  // talk: 2 frames (base, beak open hoot)
  const talk1 = [...base];
  talk1[14] = "KDBDBBBBBBBBBBLLYYYYYYYYBBBBBDK.";
  talk1[15] = "KDBDBBBBBBBBBKOLLOKYYYYYBBBBBDK."; // open hoot beak (KOLLOK)
  talk1[16] = "KDBDBBBBBBBBBBLLYYYYYYYYBBBBBDK.";
  const talk = [base, talk1];

  // walk: 4 frames (owl waddle: alternating foot step + wing lift + 2px bob)
  const walk0 = [...base];
  walk0[7]  = "KDBDBBBBBBBBBBBBBBBBBBBBBBBDK..."; // left wing spreads slightly
  walk0[28] = "..KDBBKKKKKKKKKKDBBK............";
  walk0[29] = "..KYYKYYYYKYYKYYYYKYYK.........."; // left talons stepping forward
  walk0[30] = "...KKKYYYYKKKKYYYYKKK...........";

  const walk1 = shiftFrame(base, 2);
  walk1[30] = ".....KYYKYYYYKYYKYYYYKYYK.......";
  walk1[31] = "......KKKYYYYKKKKYYYYKKK........";

  const walk2 = [...base];
  walk2[7]  = "...KDBDBBBBBBBBBBBBBBBBBBBBBBBDK"; // right wing spreads slightly
  walk2[28] = "............KDBBKKKKKKKKKKDBBK..";
  walk2[29] = "..........KYYKYYYYKYYKYYYYKYYK.."; // right talons stepping forward
  walk2[30] = "...........KKKYYYYKKKKYYYYKKK...";

  const walk3 = shiftFrame(base, 2);
  walk3[30] = ".....KYYKYYYYKYYKYYYYKYYK.......";
  walk3[31] = "......KKKYYYYKKKKYYYYKKK........";

  const walk = [walk0, walk1, walk2, walk3];

  // rest: 2 frames
  const rest0 = [...base];
  rest0[9]  = "KDBDBBKKKKKKKKKKKKKKKKKKBBBBBDK.";
  rest0[10] = "KDBDBKKKKKKKKKKKKKKKKKKKKBBBBDK.";
  rest0[11] = "KDBDBBKKKKKKKKKKKKKKKKKKBBBBBDK.";

  const rest1 = [...rest0];
  rest1[1] = "...KKK....................KKK.KG";
  rest1[2] = "..KDBKK..................KKBDKGG";
  rest1[3] = ".KDBBKK..................KKBBDKG";
  const rest = [rest0, rest1];

  // celebrate: 4 frames
  const cel0 = shiftFrame(base, 1);
  cel0[10] = "KDBDBKKKKKKKKKKKKKKKKKKKKBBBBDK.";

  const cel1 = shiftFrame(base, -2);
  cel1[10] = "KDBDBKKKKKKKKKKKKKKKKKKKKBBBBDK.";
  cel1[0] = "..KLK......................KLK..";
  cel1[1] = ".KLLLK...KKK........KKK...KLLLK.";

  const cel2 = shiftFrame(base, -2);
  cel2[10] = "KDBDBKKKKKKKKKKKKKKKKKKKKBBBBDK.";
  cel2[0] = ".KLLLK....................KLLLK.";
  cel2[1] = "KLYYYLK..KKK........KKK..KLYYYLK";

  const cel3 = [...base];
  cel3[10] = "KDBDBKKKKKKKKKKKKKKKKKKKKBBBBDK.";

  const celebrate = [cel0, cel1, cel2, cel3];

  return { idle, talk, walk, rest, celebrate };
}

// 4. RABBIT (Pure White, Tall Upright Ears, Rosy Cheeks, Cotton Tail)
const RABBIT_BASE = [
  ".....KK................KK.......", // 0: TALL EARS reach row 0!
  "....KWWK..............KWWK......", // 1
  "...KWWPPK............KWWPPK.....", // 2: inner peach ear (P)
  "...KWWPPK............KWWPPK.....", // 3
  "..KWWWPPPK..........KWWWPPPK....", // 4
  "..KWWWPPPK..........KWWWPPPK....", // 5
  "..KWWWPPPK..........KWWWPPPK....", // 6
  "..KWWWPPPK..........KWWWPPPK....", // 7
  "..KWWWWPPK.KKKKKKKK.KWWWWPPK....", // 8: head top between ears
  "..KWWWWWPKKWWWWWWWWKKWWWWWPK....", // 9
  "...KKWWWWKWWWWWWWWWWKWWWWKK.....", // 10: base of ears joining head
  "....KWWWWWWWWWWWWWWWWWWWWK......", // 11
  "...KWWWWWWWWWWWWWWWWWWWWWWK.....", // 12
  "..KWWWWKKKWWWWWWWWWWKKKWWWWK....", // 13: eyes top
  "..KWWWWKWWKWWWWWWWWKWWKWWWWK....", // 14: bright bunny eyes with white glint
  "..KWWWWKKKKWWWRRWWWKKKKWWWWK....", // 15: coral pink button nose (RR)
  ".KWWPPWWWWWWKKWWKKWWWWWWPPWWK...", // 16: soft rosy blush cheeks & smile top
  ".KWWPPWWWWWWWWKKWWWWWWWWPPWWK...", // 17: gentle cute bunny smile :3
  ".KWWWWWWWWWWWWWWWWWWWWWWWWWWK...", // 18: round cheeks
  "..KWWWWWWWWWWWWWWWWWWWWWWWWK....", // 19: chin
  "...KKKWWWWWWWWWWWWWWWWWWKKK.....", // 20: neck
  "....KWWWWWWWWWWWWWWWWWWWWK......", // 21: body
  "...KWWWWWWWWWWWWWWWWWWWWWWK.....", // 22: chubby body
  "..KWWWWWWWWWWWWWWWWWWWWWWWWK....", // 23
  "..KWWKWWWWWWWWWWWWWWWWWWKWWK.KK.", // 24: paws & cute fluffy tail (KK)
  "..KWWKWWWWWWCCCCCCWWWWWWKWWKKWWK", // 25: cream tummy & tail
  "..KWWKWWWWWCCCCCCCCWWWWWKWWKKWWK", // 26: tail (WW)
  "..KKKKWWWWWCCCCCCCCWWWWWKKKK.KK.", // 27: paws
  "...KWWWWWWWWWWWWWWWWWWWWWWK.....", // 28: feet
  "....KKKWWWWWWWWWWWWWWWWKKK......", // 29
  "......KKKKKKKKKKKKKKKK..........", // 30: ground outline
  "................................", // 31
];

function buildRabbitFrames() {
  const base = RABBIT_BASE;

  // idle: 2 frames (base, left ear tip twitch & blink)
  const idle1 = [...base];
  idle1[0] = "....KK.................KK.......";
  idle1[1] = "...KWWK...............KWWK......";
  idle1[2] = "..KWWPPK.............KWWPPK.....";
  idle1[13] = "..KWWWWKKKWWWWWWWWWWKKKWWWWK....";
  idle1[14] = "..KWWWWKKKKWWWWWWWWKKKKWWWWK...."; // eyes closed happy curve ^^
  idle1[15] = "..KWWWWKKKKWWWRRWWWKKKKWWWWK....";
  const idle = [base, idle1];

  // talk: 2 frames (base, small nibble talk)
  const talk1 = [...base];
  talk1[16] = ".KWWPPWWWWWWKKRRKKWWWWWWPPWWK..."; // small coral mouth (RR)
  talk1[17] = ".KWWPPWWWWWWWWKKWWWWWWWWPPWWK...";
  const talk = [base, talk1];

  // walk: 4 frames (bunny hop: crouch, airborne leap UP 2px, stretch, touchdown)
  const walk0 = shiftFrame(base, 2);
  walk0[30] = "....KKKWWWWWWWWWWWWWWWWKKK......";
  walk0[31] = "......KKKKKKKKKKKKKKKK..........";

  const walk1 = shiftFrame(base, -2);
  walk1[26] = "..KWWKWWWWWCCCCCCCCWWWWWKKKKKK..";
  walk1[27] = "..KKKKWWWWWCCCCCCCCWWWWKWWKKWWK."; // paws reaching forward
  walk1[28] = "...KWWWWWWWWWWWWWWWWWWWKWWKKWWK.";

  const walk2 = shiftFrame(base, -2);
  walk2[26] = "..KWWKWWWWWCCCCCCCCWWWWWKWWKKWWK";
  walk2[27] = "..KKKKWWWWWCCCCCCCCWWWWWKWWKKWWK";
  walk2[28] = "...KWWWWWWWWWWWWWWWWWWWWWWK.KK..";
  walk2[29] = "....KKKWWWWWWWWWWWWWWWWKKK......";

  const walk3 = [...base];
  walk3[28] = "...KWWWWWWWWWWWWWWWWWWWWWWK.....";
  walk3[29] = "....KKKWWWWWWWWWWWWWWWWKKK......";
  walk3[30] = "......KKKKKKKKKKKKKKKK..........";

  const walk = [walk0, walk1, walk2, walk3];

  // rest: 2 frames (loaf)
  const rest0 = [...base];
  rest0[14] = "..KWWWWKKKKWWWWWWWWKKKKWWWWK....";
  const rest1 = [...rest0];
  rest1[1] = "....KWWK..............KWWK....KG";
  rest1[2] = "...KWWPPK............KWWPPK..KGG";
  rest1[3] = "...KWWPPK............KWWPPK...KG";
  const rest = [rest0, rest1];

  // celebrate: 4 frames (bunny binky)
  const cel0 = shiftFrame(base, 1);
  cel0[14] = "..KWWWWKKKKWWWWWWWWKKKKWWWWK....";

  const cel1 = shiftFrame(base, -2);
  cel1[14] = "..KWWWWKKKKWWWWWWWWKKKKWWWWK....";
  cel1[0] = "KLK..KK................KK....KLK";
  cel1[1] = "KLLLKWWK..............KWWK..KLLK";

  const cel2 = shiftFrame(base, -2);
  cel2[14] = "..KWWWWKKKKWWWWWWWWKKKKWWWWK....";
  cel2[0] = "KLLLK.KK...............KK..KLLLK";
  cel2[1] = "KLYYLKWWK.............KWWKKLYYLK";

  const cel3 = [...base];
  cel3[14] = "..KWWWWKKKKWWWWWWWWKKKKWWWWK....";

  const celebrate = [cel0, cel1, cel2, cel3];

  return { idle, talk, walk, rest, celebrate };
}

// -------------------------------------------------------------
// SCENE PIECES (Sized for 390-wide viewport at integer scale)
// -------------------------------------------------------------

// 1. scene_wall (390 x 254)
function generateSceneWall() {
  const width = 390;
  const height = 254;
  const rows = [];

  for (let y = 0; y < height; y++) {
    let row = "";
    if (y === 0 || y === 1) {
      row = "K".repeat(width);
    } else if (y >= 2 && y <= 4) {
      row = "D".repeat(width);
    } else if (y >= 5 && y <= 6) {
      row = y === 5 ? "O".repeat(width) : "B".repeat(width);
    } else if (y >= 7 && y <= 244) {
      const chars = [];
      for (let x = 0; x < width; x++) {
        const mod = x % 14;
        if (mod === 0) chars.push("G");
        else if (mod === 1) chars.push("W");
        else chars.push("C");
      }
      row = chars.join("");
    } else if (y >= 245 && y <= 246) {
      row = "D".repeat(width);
    } else if (y >= 247 && y <= 251) {
      row = y === 248 ? "O".repeat(width) : "B".repeat(width);
    } else {
      row = "K".repeat(width);
    }
    rows.push(row);
  }
  return scaleGrid(rows, 1);
}

// 2. scene_window (80 x 104) -> 40x52 grid scaled 2x
const SPRITE_SCENE_WINDOW_40x52 = [
  "KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK", // 0
  "KDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDK", // 1: top frame
  "KDSSSSSSSSSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 2: sky & mullion
  "KDSSWWSSSSSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 3: window glint
  "KDSSSWWSSSSSSSSSSSSDDDDSSSWWSSSSSSSSSSSD", // 4: diagonal glint & cloud
  "KDSSSSWWSSSSSSSSSSSDDDDSSWWWWWWSSSSSSSSSD", // 5: cloud
  "KDSSSSSSSSSSSSSSSSSDDDDScWWWWWWWWSSSSSSD", // 6
  "KDSSSSSSSSSSSSSSSSSDDDDSSSCWWWWWWSSSSSSD", // 7
  "KDSSSSSSSSSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 8
  "KDSSSSSSSSSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 9
  "KDSSSSSSSSSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 10
  "KDSSSSSSSSSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 11
  "KDSSSSSSSSSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 12
  "KDSSSSSSSSSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 13
  "KDSSGGSSSSSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 14: sky gradient
  "KDSSGGGGSSSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 15
  "KDSSGGGGGGSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 16
  "KDSSCCCCCCCCSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 17: horizon haze
  "KDSSCCCCCCCCSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 18
  "KDSSCCCCCCCCSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 19
  "KDSSCCCCCCCCSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 20
  "KDSSCCCCCCCCSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 21
  "KDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDK", // 22: horizontal mullion top
  "KBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBK", // 23: horizontal mullion
  "KDSSSSSSSSSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 24: bottom panes
  "KDSSWWSSSSSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 25: glint
  "KDSSSWWSSSSSSSSSSSSDDDDSSSWWSSSSSSSSSSSD", // 26: glint
  "KDSSSSWWSSSSSSSSSSSDDDDSSWWWWWWSSSSSSSSSD", // 27: cloud
  "KDSSSSSSSSSSSSSSSSSDDDDScWWWWWWWWSSSSSSD", // 28
  "KDSSSSSSSSSSSSSSSSSDDDDSSSCWWWWWWSSSSSSD", // 29
  "KDSSSSSSSSSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 30
  "KDSSSSSSSSSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 31
  "KDSSSSSSSSSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 32
  "KDSSSSSSSSSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 33
  "KDSSSSSSSSSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 34
  "KDSSSSSSSSSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 35
  "KDSSGGSSSSSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 36
  "KDSSGGGGSSSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 37
  "KDSSGGGGGGSSSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 38
  "KDSSCCCCCCCCSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 39
  "KDSSCCCCCCCCSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 40
  "KDSSCCCCCCCCSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 41
  "KDSSCCCCCCCCSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 42
  "KDSSCCCCCCCCSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 43
  "KDSSCCCCCCCCSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 44
  "KDSSCCCCCCCCSSSSSSSDDDDSSSSSSSSSSSSSSSSD", // 45
  "KDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDK", // 46: frame bottom
  "KOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOK", // 47: window sill highlight
  "KBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBK", // 48: window sill
  "KBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBK", // 49: window sill
  "KDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDK", // 50: sill shadow
  "KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK", // 51: sill bottom
].map(r => r.toUpperCase());

// 3. scene_shelf (88 x 24) -> 44x12 grid scaled 2x
const SPRITE_SCENE_SHELF_44x12 = [
  "............................................", // 0
  ".....KKK...KK....................KKK........", // 1: book tops & plant top
  "....KRRK..KSSK...KKKKK...KKK....KMMMKK......", // 2: books: Red, Denim, Gold, Indigo & Succulent
  "...KRRRK..KSSK..KYYYYK..KUUUK..KMMMMMKK.....", // 3
  "..KRRWWK..KSSK..KYYRWK..KUUUK..KNMMMMNK.....", // 4: page edges (W) & ribbon (R)
  "..KRRWWK..KSSK..KYYRWK..KUUUK..KKNNNNKK.....", // 5
  "..KRRWWK..KSSK..KYYRWK..KUUUK...KTTTTK......", // 6: terracotta pot (T)
  "..KRRWWK..KSSK..KYYYYK..KUUUK...KTTBTK......", // 7
  "..KRRRRK..KSSK..KYYYYK..KUUUK...KBBBBK......", // 8: pot base
  "KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK", // 9: shelf top outline
  "KOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOK", // 10: wood shelf surface
  "KBBBBBBBBBDDDBBBBBBBBBBBBBBBBBDDDBBBBBBBBBBK", // 11: wood shelf with bracket shadows (D)
];

// 4. scene_frame (56 x 64) -> 28x32 grid scaled 2x
const SPRITE_SCENE_FRAME_28x32 = [
  ".KKKKKKKKKKKKKKKKKKKKKKKKKK.", // 0
  "KDDDDDDDDDDDDDDDDDDDDDDDDDDK", // 1: wood frame
  "KDBBBBBBBBBBBBBBBBBBBBBBBBDK", // 2
  "KDBKCCCCCCCCCCCCCCCCCCCCKBBDK", // 3: cream matting
  "KDBKCCCCCCCCCCCCCCCCCCCCKBBDK", // 4
  "KDBKCCCCCCCCCKKCCCCCCCCCKBBDK", // 5: star top
  "KDBKCCCCCCCCKLLKCCCCCCCCKBBDK", // 6: golden star (LL)
  "KDBKCCCCCCCKLLLLKCCCCCCCKBBDK", // 7: golden star (LLLL)
  "KDBKCCCCCCCCKLLKCCCCCCCCKBBDK", // 8: star bottom
  "KDBKCCCCCCCCCKKCCCCCCCCCKBBDK", // 9
  "KDBKCCCCCCCCCSCCCCCCCCCCKBBDK", // 10: dawn sky
  "KDBKCCCCCCCCSSCCCCCCCCCCKBBDK", // 11
  "KDBKCCCCCCCSSSKKCCCCCCCCKBBDK", // 12: snow mountain summit (W)
  "KDBKCCCCCCSSSWWWKCCCCCCCKBBDK", // 13: summit crest
  "KDBKCCCCCSSSWWWUUKCCCCCCKBBDK", // 14: mountain slope (S) & ridge shadow (U)
  "KDBKCCCCSSSWWWUUUUKCCCCCKBBDK", // 15
  "KDBKCCCSSSSWWUUUUUUKCCCCKBBDK", // 16
  "KDBKCCSSSSSWUUUUUUUUKCCCKBBDK", // 17
  "KDBKCSSSSSSWUUUUUUUUUKCCKBBDK", // 18
  "KDBKSSSSSSSWUUUUUUUUUUKCKBBDK", // 19
  "KDBKSSSSSSSWUUUUUUUUUUUKKBBDK", // 20
  "KDBKSSSSSSSWUUUUUUUUUUUKKBBDK", // 21
  "KDBKSSSSSSSWUUUUUUUUUUUKKBBDK", // 22
  "KDBKSSSSSSSWUUUUUUUUUUUKKBBDK", // 23
  "KDBKSSSSSSSWUUUUUUUUUUUKKBBDK", // 24
  "KDBKSSSSSSSWUUUUUUUUUUUKKBBDK", // 25
  "KDBKCCCCCCCCCCCCCCCCCCCCKBBDK", // 26: bottom mat
  "KDBKCCCCCCCCCCCCCCCCCCCCKBBDK", // 27
  "KDBBBBBBBBBBBBBBBBBBBBBBBBDK", // 28: frame bottom
  "KDDDDDDDDDDDDDDDDDDDDDDDDDDK", // 29
  "KDDDDDDDDDDDDDDDDDDDDDDDDDDK", // 30
  ".KKKKKKKKKKKKKKKKKKKKKKKKKK.", // 31
];

// -------------------------------------------------------------
// 11 HUD ICONS (32x32 each, 16x16 grid scaled 2x)
// -------------------------------------------------------------

const ICON_TASKS = [
  "......KKKK......", // 0
  ".....KGGGGK.....", // 1: clip
  "..KKKKKKKKKKKK..", // 2: board top
  ".KBBKWWWWWWKBBK.", // 3: white paper
  ".KBKWWWWWWWWKBK.", // 4
  ".KBKWMKWUUUWKBK.", // 5: check 1 (M) & line (U)
  ".KBKWKWKWWWWKBK.", // 6
  ".KBKWMKWUUUWKBK.", // 7: check 2 (M) & line (U)
  ".KBKWKWKWWWWKBK.", // 8
  ".KBKWMKWUUUWKBK.", // 9: check 3 (M) & line (U)
  ".KBKWKWKWWWWKBK.", // 10
  ".KBKWWWWWWWWKBK.", // 11
  ".KBKWWWWWWWWKBK.", // 12
  ".KBBKKKKKKKKBBK.", // 13: board bottom
  "..KKKKKKKKKKKK..", // 14
  "................", // 15
];

const ICON_CHAT = [
  "................", // 0
  "...KKKKKKKKKK...", // 1
  "..KWWWWWWWWWWK..", // 2: white bubble
  ".KWWWWWWWWWWWWK.", // 3
  ".KWWWWWWWWWWWWK.", // 4
  ".KWWKUKWKUKWKUK.", // 5: 3 indigo dots (U)
  ".KWWKUKWKUKWKUK.", // 6
  ".KWWWWWWWWWWWWK.", // 7
  ".KWWWWWWWWWWWWK.", // 8
  "..KWWWWWWWWWWK..", // 9
  "...KKKWWWWKKKK..", // 10: tail start
  ".....KWWK.......", // 11: tail
  "....KWWK........", // 12
  "...KKKK.........", // 13: tail tip
  "................", // 14
  "................", // 15
];

const ICON_PLAN = [
  ".......KK.......", // 0
  "......KLLK......", // 1: gold star
  ".......KK.......", // 2: pole
  ".......KRKKKK...", // 3: red flag waving
  ".......KRRRRK...", // 4
  ".......KRKKKK...", // 5
  ".......KK.......", // 6: pole
  ".......KK.......", // 7
  "......KKKK......", // 8: mountain peak
  ".....KWWUUK.....", // 9: snow crest & shadow
  "....KSWWUUUUK...", // 10: mountain slope
  "...KSSWWUUUUUK..", // 11
  "..KSSSWWUUUUUUK.", // 12
  ".KSSSSWWUUUUUUUK", // 13
  ".KKKKKKKKKKKKKKK", // 14: base
  "................", // 15
];

const ICON_DECORATE = [
  ".....KKKKKK.....", // 0
  "....KBBOOBBK....", // 1: chair back
  "....KBBKKBBK....", // 2: slats
  "....KBBKKBBK....", // 3
  "..KKKKKKKKKKKK..", // 4: cushion frame
  ".KRRRRRRRRRRRRK.", // 5: coral cushion (R)
  ".KRPPPPPPPPPPRK.", // 6: highlight (P)
  ".KRRRRRRRRRRRRK.", // 7
  ".KKKKKKKKKKKKKK.", // 8: cushion bottom
  "...KBK....KBK...", // 9: wood legs centered
  "...KBK....KBK...", // 10
  "...KBK....KBK...", // 11
  "...KDK....KDK...", // 12: dark feet
  "...KKK....KKK...", // 13
  "................", // 14
  "................", // 15
];

const ICON_FRIENDS = [
  ".......KK.......", // 0
  ".....KRRKRRK....", // 1: coral heart (R)
  ".....KRRRRRK....", // 2
  "......KRRRK.....", // 3: heart point
  ".......KK.......", // 4
  "..KKKK.....KKKK.", // 5: heads
  ".KSSSSK...KOOOOK", // 6: blue friend & oak friend
  ".KSCCSK...KOCCOK", // 7: faces (C)
  ".KSSSKK...KOOOKK", // 8
  "KSSSSSSK.KOOOOOO", // 9: bodies
  "KSSSSSSK.KOOOOOO", // 10
  "KSSSSSSK.KOOOOOO", // 11
  ".KSSSKKK.KOOOKKK", // 12
  "..KKK.....KKK...", // 13
  "................", // 14
  "................", // 15
];

const ICON_POINTS = [
  "......KKKK......", // 0
  "....KKYYYYKK....", // 1: coin rim
  "...KOYYYYYYOK...", // 2
  "..KOYYLLYYYYOK..", // 3: gold shine (LL)
  ".KOYYLKKKYYYYOK.", // 4: 'P' top
  ".KOYYLKBKYYYYOK.", // 5: 'P' loop
  ".KOYYLKKKYYYYOK.", // 6
  ".KOYYLKBKYYYYOK.", // 7: 'P' stem
  ".KOYYLKBKYYYYOK.", // 8
  ".KOYYLKKKYYYYOK.", // 9
  "..KOYYYYYYYYOK..", // 10
  "...KOYYYYYYOK...", // 11
  "....KKYYYYKK....", // 12
  "......KKKK......", // 13
  "................", // 14
  "................", // 15
];

const ICON_STREAK = [
  ".......KK.......", // 0
  "......KLLK......", // 1: flame tip (LL)
  ".....KLYYYK.....", // 2: bright yellow
  ".....KYYYYK.....", // 3
  "....KYYOOYYK....", // 4: orange mid-flame
  "...KYYOOOOYYK...", // 5
  "..KYYOOLLOOYYK..", // 6: hot core
  ".KYYOOLWWLOOYYK.", // 7: white-hot center (WW)
  ".KROOOLWWLOOORK.", // 8: coral red base (R)
  ".KROOOLLLLOOORK.", // 9
  ".KRRROOOOOORRRK.", // 10
  "..KRRRRRRRRRRK..", // 11
  "...KRRRRRRRRK...", // 12
  "....KKKKKKKK....", // 13
  "................", // 14
  "................", // 15
];

const ICON_CLOSE = [
  ".....KKKKKK.....", // 0
  "...KKRRRRRRKK...", // 1: coral red badge (R)
  "..KRRRRRRRRRRK..", // 2
  ".KRRWWKRRRRKWWK.", // 3: white 'X' top (WW)
  ".KRRKWWKRRKWWKR.", // 4
  "KRRRRKWWKKWWKRRK", // 5: 'X' cross
  "KRRRRRKWWWWKRRRK", // 6: 'X' center
  "KRRRRRKWWWWKRRRK", // 7: 'X' center
  "KRRRRKWWKKWWKRRK", // 8: 'X' cross
  ".KRRKWWKRRKWWKR.", // 9
  ".KRRWWKRRRRKWWK.", // 10: 'X' bottom
  "..KRRRRRRRRRRK..", // 11
  "...KKRRRRRRKK...", // 12
  ".....KKKKKK.....", // 13
  "................", // 14
  "................", // 15
];

const ICON_CHECK = [
  ".....KKKKKK.....", // 0
  "...KKNNNNNNKK...", // 1: dark green rim
  "..KNNMMMMMMNNK..", // 2: vibrant green fill
  ".KNMMMMMMMMMMNK.", // 3
  ".KNMMMMMMMWWKNK.", // 4: white checkmark tip (WW)
  "KNMMMMMMMWWWKKMK", // 5
  "KNMMMMMMWWWWKNMK", // 6: checkmark body
  "KNMMMMMWWWWKNMMK", // 7
  "KNKWWKWWWWKNMMMK", // 8: checkmark bend
  ".KKWWWWWWKNMMNK.", // 9
  ".KNKWWWWKNMMMNK.", // 10
  "..KNKWWKNMMMNK..", // 11: checkmark point
  "...KKNNNNNNKK...", // 12
  ".....KKKKKK.....", // 13
  "................", // 14
  "................", // 15
];

const ICON_LOG = [
  ".....KKRRKK.....", // 0: ribbon top
  "..KKKKKRRKKKKK..", // 1
  ".KBBBKKRRKKUUUK.", // 2: spine (B), ribbon (R), indigo cover (U)
  ".KBBKWWWWWWKUUUK", // 3: cream/white pages
  ".KBKWWGWWWWKWUUK", // 4: page text lines (G)
  ".KBKWWWWWWWWKWUK", // 5
  ".KBKWGWWGWWWKWUK", // 6: text lines
  ".KBKWWWWWWWWKWUK", // 7
  ".KBKWGWWWWWWKWUK", // 8
  ".KBKWWWWWWWWKWUK", // 9
  ".KBBKWWWWWWKUUUK", // 10
  ".KBBBKKKKKKUUUUK", // 11
  "..KKKUUUUUUUKKK.", // 12: cover bottom
  "....KKKRRRKK....", // 13: ribbon tail (RRR)
  "......KRRK......", // 14
  ".......KK.......", // 15
];

const ICON_PLUS = [
  ".....KKKKKK.....", // 0
  "...KKYYYYYYKK...", // 1: gold badge
  "..KYLLYYYYYYYK..", // 2: highlight (LL)
  ".KYLYYYKKYYYYYK.", // 3: plus top
  ".KYLYYYKKYYYYYK.", // 4
  "KYLYYKKKKKKYYYOK", // 5: plus bar (KKKKKK)
  "KYLYYKKKKKKYYYOK", // 6
  ".KYLYYYKKYYYYYK.", // 7
  ".KYLYYYKKYYYYYK.", // 8: plus stem
  ".KYLYYYKKYYYYYK.", // 9
  "..KYYYYYYYYYYK..", // 10
  "...KKYYYYYYKK...", // 11
  ".....KKKKKK.....", // 12
  "................", // 13
  "................", // 14
  "................", // 15
];

// -------------------------------------------------------------
// MANIFEST BUILDER
// -------------------------------------------------------------

export function buildAllAssets() {
  const assets = [
    // 1-9: Legacy assets (byte identical)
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

  // 10-29: 4 Species x 5 Animation states (horizontal strips, scale 8)
  const speciesList = [
    { name: "cat", builder: buildCatFrames },
    { name: "dog", builder: buildDogFrames },
    { name: "owl", builder: buildOwlFrames },
    { name: "rabbit", builder: buildRabbitFrames },
  ];

  for (const sp of speciesList) {
    const states = sp.builder();
    for (const [stateName, frames] of Object.entries(states)) {
      const strip = combineFrames(frames);
      assets.push({
        name: `pet_${sp.name}_${stateName}.png`,
        sprite: strip,
        scale: 8,
      });
    }
  }

  // 30-33: Scene pieces
  assets.push({
    name: "scene_wall.png",
    custom: () => generateSceneWall(),
  });
  assets.push({
    name: "scene_window.png",
    sprite: SPRITE_SCENE_WINDOW_40x52,
    scale: 2,
  });
  assets.push({
    name: "scene_shelf.png",
    sprite: SPRITE_SCENE_SHELF_44x12,
    scale: 2,
  });
  assets.push({
    name: "scene_frame.png",
    sprite: SPRITE_SCENE_FRAME_28x32,
    scale: 2,
  });

  // 34-44: 11 HUD icons (32x32)
  const hudIcons = [
    ["icon_tasks.png", ICON_TASKS],
    ["icon_chat.png", ICON_CHAT],
    ["icon_plan.png", ICON_PLAN],
    ["icon_decorate.png", ICON_DECORATE],
    ["icon_friends.png", ICON_FRIENDS],
    ["icon_points.png", ICON_POINTS],
    ["icon_streak.png", ICON_STREAK],
    ["icon_close.png", ICON_CLOSE],
    ["icon_check.png", ICON_CHECK],
    ["icon_log.png", ICON_LOG],
    ["icon_plus.png", ICON_PLUS],
  ];

  for (const [iconName, iconSprite] of hudIcons) {
    assets.push({
      name: iconName,
      sprite: iconSprite,
      scale: 2,
    });
  }

  return assets;
}

export function generate() {
  const outDir = path.resolve(__dirname, "../public/assets");
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  const assets = buildAllAssets();
  console.log(`Generating ${assets.length} pixel assets to ${outDir} ...\n`);

  for (const asset of assets) {
    let width, height, buffer;
    if (asset.custom) {
      const res = asset.custom();
      width = res.width;
      height = res.height;
      buffer = res.buffer;
    } else {
      const res = scaleGrid(asset.sprite, asset.scale);
      width = res.width;
      height = res.height;
      buffer = res.buffer;
    }

    const pngBuf = encodePNG(width, height, buffer);
    const outPath = path.join(outDir, asset.name);
    fs.writeFileSync(outPath, pngBuf);

    let transparentCount = 0;
    const totalPixels = width * height;
    for (let i = 3; i < buffer.length; i += 4) {
      if (buffer[i] === 0) transparentCount++;
    }
    const transparentRatio = ((transparentCount / totalPixels) * 100).toFixed(1);

    console.log(
      `✓ ${asset.name.padEnd(25)}: ${width}x${height}px, ` +
      `transparent: ${transparentRatio}% (${transparentCount}/${totalPixels})`
    );
  }

  console.log(`\nAll ${assets.length} assets successfully generated!`);
}

generate();
