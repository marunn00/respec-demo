import {
  ANIMATION_FRAME_COUNTS,
  GRID_SIZE,
  type AnimState,
  type PetGenome,
  type PetWearables,
} from "./types";
import { resolvePetPalette } from "./palettes";
import {
  buildPaletteTokenMap,
  drawAuraWingTrait,
  drawBackWearable,
  drawFaceExpression,
  drawFaceWearable,
  drawForegroundEffects,
  drawHeadGearTrait,
  drawHeadWearable,
  drawTailBackTrait,
  getBaseSpriteSpec,
  PixelGrid,
  resolveFrameMotion,
} from "./parts";

export function getAnimationFrameCount(state: AnimState): number {
  return ANIMATION_FRAME_COUNTS[state] ?? 2;
}

/**
 * Composes a 48x48 RGBA Uint8ClampedArray frame for the given pet genome,
 * wearables, animation state, and frame index. Strictly binary alpha (0 or 255).
 */
export function composePetFrame(
  genome: PetGenome,
  wearables: PetWearables,
  state: AnimState,
  frameIndex: number
): Uint8ClampedArray {
  const palette = resolvePetPalette(genome);
  const tokenMap = buildPaletteTokenMap(palette);
  const spec = getBaseSpriteSpec(genome.species, genome.formStage);
  const motion = resolveFrameMotion(state, frameIndex, Boolean(spec.anchors.hovering));

  // 1. Back layer: wings, back wearables, and evolution tail extras
  const backLayer = new PixelGrid(GRID_SIZE);
  drawAuraWingTrait(
    backLayer,
    genome.traits.auraWing,
    spec.anchors,
    palette,
    motion.bodyDx,
    motion.bodyDy
  );
  drawBackWearable(
    backLayer,
    wearables.back,
    spec.anchors,
    motion.bodyDx,
    motion.bodyDy
  );
  drawTailBackTrait(
    backLayer,
    genome.traits.tailBack,
    spec.anchors,
    palette,
    motion.bodyDx + motion.tailDx,
    motion.bodyDy + motion.tailDy
  );
  backLayer.applyOutline(palette.outline);

  // 2. Body layer: species x form silhouette with per-frame breathing & walk stride
  const bodyLayer = new PixelGrid(GRID_SIZE);
  const footStart = spec.anchors.footRowStart ?? 99;
  const shoulderY = spec.anchors.shoulderY;

  for (let ry = 0; ry < spec.rows.length; ry++) {
    const row = spec.rows[ry];
    const absY = spec.offsetY + ry;
    const isHeadZone = absY < shoulderY;
    const isFootZone = absY >= footStart;

    for (let rx = 0; rx < row.length; rx++) {
      const ch = row[rx];
      if (ch === "." || ch === " ") continue;
      const color = tokenMap[ch];
      if (!color) continue;

      const absX = spec.offsetX + rx;
      let dy = motion.bodyDy;
      if (isHeadZone) {
        dy = motion.headDy;
      } else if (isFootZone && motion.legStride !== 0) {
        const isLeftHalf = absX < spec.anchors.headX;
        if ((motion.legStride === 1 && isLeftHalf) || (motion.legStride === -1 && !isLeftHalf)) {
          dy = motion.bodyDy - 1;
        }
      }
      bodyLayer.setPixel(absX + motion.bodyDx, absY + dy, color);

      // Bridge 1px neck continuity if head lifts upward during talk frame
      if (isHeadZone && absY === shoulderY - 1 && motion.headDy < motion.bodyDy) {
        bodyLayer.setPixel(absX + motion.bodyDx, absY + motion.bodyDy, color);
      }
    }
  }
  bodyLayer.applyOutline(palette.outline);

  // 3. Facial expression & face wearables
  drawFaceExpression(bodyLayer, spec.anchors, palette, genome.traits.eyes, motion);
  drawFaceWearable(
    bodyLayer,
    wearables.face,
    spec.anchors,
    motion.bodyDx,
    motion.headDy
  );

  // 4. Composite Back -> Body -> Headgear -> Effects
  const finalGrid = new PixelGrid(GRID_SIZE);
  finalGrid.blitFrom(backLayer);
  finalGrid.blitFrom(bodyLayer);

  drawHeadGearTrait(
    finalGrid,
    genome.traits.headGear,
    spec.anchors,
    palette,
    motion.bodyDx,
    motion.headDy
  );
  drawHeadWearable(
    finalGrid,
    wearables.head,
    spec.anchors,
    palette,
    motion.bodyDx,
    motion.headDy
  );

  drawForegroundEffects(
    finalGrid,
    genome.traits.effect,
    palette,
    motion,
    frameIndex
  );

  return finalGrid.data;
}

/** Nearest-neighbor integer scaling for RGBA buffers (preserves crisp pixel edges). */
export function scaleRgbaNearest(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  scale: number
): Uint8ClampedArray {
  const s = Math.max(1, Math.floor(scale));
  if (s === 1) return rgba;
  const dstW = width * s;
  const dstH = height * s;
  const out = new Uint8ClampedArray(dstW * dstH * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const srcIdx = (y * width + x) * 4;
      const r = rgba[srcIdx];
      const g = rgba[srcIdx + 1];
      const b = rgba[srcIdx + 2];
      const a = rgba[srcIdx + 3];
      for (let dy = 0; dy < s; dy++) {
        const oy = y * s + dy;
        for (let dx = 0; dx < s; dx++) {
          const ox = x * s + dx;
          const dstIdx = (oy * dstW + ox) * 4;
          out[dstIdx] = r;
          out[dstIdx + 1] = g;
          out[dstIdx + 2] = b;
          out[dstIdx + 3] = a;
        }
      }
    }
  }
  return out;
}

/**
 * Renders the composed 48x48 pet sprite onto a 2D canvas context with nearest-neighbor scaling.
 */
export function renderPetToCanvas(
  ctx: CanvasRenderingContext2D,
  genome: PetGenome,
  wearables: PetWearables,
  state: AnimState,
  frameIndex: number,
  scale = 1
): void {
  const intScale = Math.max(1, Math.floor(scale));
  const rgba = composePetFrame(genome, wearables, state, frameIndex);

  if (typeof document !== "undefined") {
    const scratch = document.createElement("canvas");
    scratch.width = GRID_SIZE;
    scratch.height = GRID_SIZE;
    const sctx = scratch.getContext("2d");
    if (sctx) {
      const imgData = new ImageData(
        new Uint8ClampedArray(rgba),
        GRID_SIZE,
        GRID_SIZE
      );
      sctx.putImageData(imgData, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        scratch,
        0,
        0,
        GRID_SIZE * intScale,
        GRID_SIZE * intScale
      );
      return;
    }
  }

  if (typeof ImageData !== "undefined" && typeof ctx.putImageData === "function") {
    const scaled = scaleRgbaNearest(rgba, GRID_SIZE, GRID_SIZE, intScale);
    const dstSize = GRID_SIZE * intScale;
    ctx.putImageData(
      new ImageData(new Uint8ClampedArray(scaled), dstSize, dstSize),
      0,
      0
    );
  }
}

// ---------------------------------------------------------------------------
// PURE-TS PNG ENCODER FALLBACK (zero node:zlib / DOM dependencies for SSR/Node)
// ---------------------------------------------------------------------------

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32Bytes(buf: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function adler32Bytes(buf: Uint8Array): number {
  let a = 1;
  let b = 0;
  const MOD = 65521;
  for (let i = 0; i < buf.length; i++) {
    a = (a + buf[i]) % MOD;
    b = (b + a) % MOD;
  }
  return ((b << 16) | a) >>> 0;
}

function writeU32BE(target: Uint8Array, offset: number, value: number): void {
  target[offset] = (value >>> 24) & 0xff;
  target[offset + 1] = (value >>> 16) & 0xff;
  target[offset + 2] = (value >>> 8) & 0xff;
  target[offset + 3] = value & 0xff;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  writeU32BE(chunk, 0, data.length);
  chunk[4] = type.charCodeAt(0);
  chunk[5] = type.charCodeAt(1);
  chunk[6] = type.charCodeAt(2);
  chunk[7] = type.charCodeAt(3);
  chunk.set(data, 8);
  const crc = crc32Bytes(chunk.subarray(4, 8 + data.length));
  writeU32BE(chunk, 8 + data.length, crc);
  return chunk;
}

/**
 * Encodes an RGBA pixel buffer as a valid PNG byte array using uncompressed
 * DEFLATE stored blocks (RFC 1950/1951) with zero external dependencies.
 */
function encodeRgbaToPngBytes(
  width: number,
  height: number,
  rgba: Uint8ClampedArray
): Uint8Array {
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = new Uint8Array(13);
  writeU32BE(ihdr, 0, width);
  writeU32BE(ihdr, 4, height);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = new Uint8Array(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }

  // Zlib stream: CMF/FLG (0x78, 0x01) + stored DEFLATE blocks (max 65535 bytes each) + Adler32
  const MAX_BLOCK = 65535;
  const numBlocks = Math.max(1, Math.ceil(raw.length / MAX_BLOCK));
  const zlibBuf = new Uint8Array(2 + numBlocks * 5 + raw.length + 4);
  zlibBuf[0] = 0x78;
  zlibBuf[1] = 0x01;
  let pos = 2;
  for (let offset = 0; offset < raw.length || offset === 0; offset += MAX_BLOCK) {
    const end = Math.min(offset + MAX_BLOCK, raw.length);
    const len = end - offset;
    const isFinal = end === raw.length;
    zlibBuf[pos++] = isFinal ? 0x01 : 0x00;
    zlibBuf[pos++] = len & 0xff;
    zlibBuf[pos++] = (len >>> 8) & 0xff;
    const nlen = (~len) & 0xffff;
    zlibBuf[pos++] = nlen & 0xff;
    zlibBuf[pos++] = (nlen >>> 8) & 0xff;
    zlibBuf.set(raw.subarray(offset, end), pos);
    pos += len;
    if (raw.length === 0) break;
  }
  writeU32BE(zlibBuf, pos, adler32Bytes(raw));

  const ihdrChunk = makePngChunk("IHDR", ihdr);
  const idatChunk = makePngChunk("IDAT", zlibBuf);
  const iendChunk = makePngChunk("IEND", new Uint8Array(0));

  const out = new Uint8Array(
    sig.length + ihdrChunk.length + idatChunk.length + iendChunk.length
  );
  let p = 0;
  out.set(sig, p);
  p += sig.length;
  out.set(ihdrChunk, p);
  p += ihdrChunk.length;
  out.set(idatChunk, p);
  p += idatChunk.length;
  out.set(iendChunk, p);
  return out;
}

const BASE64_CHARS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function uint8ToBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_CHARS[(triple >>> 18) & 0x3f];
    out += BASE64_CHARS[(triple >>> 12) & 0x3f];
    out += i + 1 < bytes.length ? BASE64_CHARS[(triple >>> 6) & 0x3f] : "=";
    out += i + 2 < bytes.length ? BASE64_CHARS[triple & 0x3f] : "=";
  }
  return out;
}

/**
 * Generates a PNG data URL (`data:image/png;base64,...`) of the composed pet sprite.
 * Uses `<canvas>` in browser/Electron renderers and falls back to a pure-TS PNG encoder in Node/SSR.
 */
export function createPetSpriteDataUrl(
  genome: PetGenome,
  wearables: PetWearables,
  state: AnimState,
  frameIndex: number,
  scale = 1
): string {
  const intScale = Math.max(1, Math.floor(scale));

  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = GRID_SIZE * intScale;
    canvas.height = GRID_SIZE * intScale;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      renderPetToCanvas(ctx, genome, wearables, state, frameIndex, intScale);
      return canvas.toDataURL("image/png");
    }
  }

  const rgba = composePetFrame(genome, wearables, state, frameIndex);
  const scaled = scaleRgbaNearest(rgba, GRID_SIZE, GRID_SIZE, intScale);
  const pngBytes = encodeRgbaToPngBytes(
    GRID_SIZE * intScale,
    GRID_SIZE * intScale,
    scaled
  );
  return `data:image/png;base64,${uint8ToBase64(pngBytes)}`;
}
