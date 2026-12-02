import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { encodePNG } from "./generate-pixel-assets.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Helper to decode an uncompressed/deflated RGBA PNG (or we can read our generated assets)
function decodePNG(filePath) {
  const buf = fs.readFileSync(filePath);
  let pos = 8; // skip signature
  let width = 0;
  let height = 0;
  const idatChunks = [];

  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.slice(pos + 4, pos + 8).toString("ascii");
    const data = buf.slice(pos + 8, pos + 8 + len);

    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
    } else if (type === "IDAT") {
      idatChunks.push(data);
    } else if (type === "IEND") {
      break;
    }
    pos += 12 + len;
  }

  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * 4;
  const rgbaBuffer = Buffer.alloc(width * height * 4);

  for (let y = 0; y < height; y++) {
    // filter byte is raw[y * (stride + 1)]
    raw.copy(rgbaBuffer, y * stride, y * (stride + 1) + 1, (y + 1) * (stride + 1));
  }

  return { width, height, buffer: rgbaBuffer };
}

// Composite src RGBA buffer over dst RGBA buffer
function blit(dst, dstW, dstH, src, srcW, srcH, dstX, dstY, srcX = 0, srcY = 0, w = srcW, h = srcH) {
  for (let y = 0; y < h; y++) {
    const dy = dstY + y;
    if (dy < 0 || dy >= dstH) continue;
    const sy = srcY + y;
    if (sy < 0 || sy >= srcH) continue;

    for (let x = 0; x < w; x++) {
      const dx = dstX + x;
      if (dx < 0 || dx >= dstW) continue;
      const sx = srcX + x;
      if (sx < 0 || sx >= srcW) continue;

      const sIdx = (sy * srcW + sx) * 4;
      const dIdx = (dy * dstW + dx) * 4;
      const sa = src[sIdx + 3];

      if (sa === 255) {
        dst[dIdx] = src[sIdx];
        dst[dIdx + 1] = src[sIdx + 1];
        dst[dIdx + 2] = src[sIdx + 2];
        dst[dIdx + 3] = 255;
      } else if (sa > 0) {
        const da = dst[dIdx + 3] / 255;
        const normSa = sa / 255;
        const outA = normSa + da * (1 - normSa);
        dst[dIdx] = Math.round((src[sIdx] * normSa + dst[dIdx] * da * (1 - normSa)) / outA);
        dst[dIdx + 1] = Math.round((src[sIdx + 1] * normSa + dst[dIdx + 1] * da * (1 - normSa)) / outA);
        dst[dIdx + 2] = Math.round((src[sIdx + 2] * normSa + dst[dIdx + 2] * da * (1 - normSa)) / outA);
        dst[dIdx + 3] = Math.round(outA * 255);
      }
    }
  }
}

function generateContactSheet() {
  const assetsDir = path.resolve(__dirname, "../public/assets");
  console.log(`Building contact sheet & 2x2 floor check from ${assetsDir} ...\n`);

  // 1. Tiling check for tile_floor.png (2x2 check -> 256x256)
  const floorTilePath = path.join(assetsDir, "tile_floor.png");
  if (!fs.existsSync(floorTilePath)) {
    throw new Error(`tile_floor.png not found at ${floorTilePath}`);
  }
  const floorTile = decodePNG(floorTilePath); // 128x128
  const checkWidth = 256;
  const checkHeight = 256;
  const checkBuf = Buffer.alloc(checkWidth * checkHeight * 4);

  for (let ty = 0; ty < 2; ty++) {
    for (let tx = 0; tx < 2; tx++) {
      blit(checkBuf, checkWidth, checkHeight, floorTile.buffer, floorTile.width, floorTile.height, tx * 128, ty * 128);
    }
  }

  const checkPng = encodePNG(checkWidth, checkHeight, checkBuf);
  const checkOutPath = path.join(assetsDir, "tile_floor_check.png");
  fs.writeFileSync(checkOutPath, checkPng);
  console.log(`✓ 2x2 floor tiling check generated: ${checkOutPath} (256x256px)`);

  // 2. Full Contact Sheet: 4 species x 8 columns (idle, talk, walk f0..f3, rest, celebrate)
  const species = ["cat", "dog", "owl", "rabbit"];
  const columns = [
    { state: "idle", frame: 0, label: "idle" },
    { state: "talk", frame: 0, label: "talk" },
    { state: "walk", frame: 0, label: "walk f0" },
    { state: "walk", frame: 1, label: "walk f1" },
    { state: "walk", frame: 2, label: "walk f2" },
    { state: "walk", frame: 3, label: "walk f3" },
    { state: "rest", frame: 0, label: "rest" },
    { state: "celebrate", frame: 0, label: "celebrate" },
  ];

  const cellW = 256;
  const cellH = 256;
  const cols = columns.length; // 8
  const rows = species.length; // 4
  const sheetW = cols * cellW; // 2048
  const sheetH = rows * cellH; // 1024

  const sheetBuf = Buffer.alloc(sheetW * sheetH * 4);

  // Fill entire sheet background with repeating tile_floor.png
  for (let y = 0; y < sheetH; y += floorTile.height) {
    for (let x = 0; x < sheetW; x += floorTile.width) {
      blit(sheetBuf, sheetW, sheetH, floorTile.buffer, floorTile.width, floorTile.height, x, y);
    }
  }

  // Composite each species column into its grid cell
  for (let r = 0; r < rows; r++) {
    const sp = species[r];
    for (let c = 0; c < cols; c++) {
      const colDef = columns[c];
      const filename = `pet_${sp}_${colDef.state}.png`;
      const filePath = path.join(assetsDir, filename);

      if (!fs.existsSync(filePath)) {
        console.warn(`Warning: file not found: ${filePath}`);
        continue;
      }

      const sprite = decodePNG(filePath);
      const srcX = colDef.frame * cellW;
      const dstX = c * cellW;
      const dstY = r * cellH;

      blit(
        sheetBuf,
        sheetW,
        sheetH,
        sprite.buffer,
        sprite.width,
        sprite.height,
        dstX,
        dstY,
        srcX,
        0,
        cellW,
        cellH
      );
    }
  }

  const sheetPng = encodePNG(sheetW, sheetH, sheetBuf);
  const sheetOutPath = path.join(assetsDir, "contact_sheet.png");
  fs.writeFileSync(sheetOutPath, sheetPng);
  console.log(`✓ Contact sheet successfully generated: ${sheetOutPath} (${sheetW}x${sheetH}px)`);
}

generateContactSheet();
