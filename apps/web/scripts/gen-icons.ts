/**
 * Renders the PWA icons from the pixel engine (spirit pet on the cream/sage brand tile).
 * Run: npx tsx scripts/gen-icons.ts   (from apps/web)
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { composePetFrame, GRID_SIZE, type PetGenome } from "../../../packages/pixel-engine/src/index";

const OUT = path.resolve(__dirname, "../public/icons");

const GENOME: PetGenome = {
  species: "spirit",
  formStage: 2,
  paletteId: "default",
  rarity: "common",
  traits: { headGear: "none", tailBack: "tail_1", auraWing: "none", eyes: "default", effect: "none" },
  archetype: "",
};

function hex(c: string): [number, number, number] {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), Buffer.from(data)]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(width: number, height: number, rgba: Uint8ClampedArray): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", new Uint8Array()),
  ]);
}

/** size: output px. petFrac: how much of the canvas the 64px sprite grid spans. rounded: transparent corners. */
function render(size: number, petFrac: number, rounded: boolean): Buffer {
  const out = new Uint8ClampedArray(size * size * 4);
  const top = hex("#fbf7ec");
  const bottom = hex("#e6efe3");
  const glow = hex("#d7e8dc");
  const radius = rounded ? size * 0.22 : 0;
  const cx = size / 2;
  const cy = size * 0.54;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const t = y / size;
      let r = top[0] + (bottom[0] - top[0]) * t;
      let g = top[1] + (bottom[1] - top[1]) * t;
      let b = top[2] + (bottom[2] - top[2]) * t;
      // soft ground ellipse under the pet
      const dx = (x - cx) / (size * 0.3);
      const dy = (y - size * 0.8) / (size * 0.07);
      if (dx * dx + dy * dy < 1) {
        r = glow[0] - 18;
        g = glow[1] - 10;
        b = glow[2] - 16;
      } else {
        const d = Math.hypot(x - cx, y - cy) / (size * 0.42);
        if (d < 1) {
          const k = (1 - d) * 0.6;
          r += (glow[0] - r) * k;
          g += (glow[1] - g) * k;
          b += (glow[2] - b) * k;
        }
      }
      let a = 255;
      if (radius > 0) {
        const qx = Math.max(radius - x, x - (size - 1 - radius), 0);
        const qy = Math.max(radius - y, y - (size - 1 - radius), 0);
        const dist = Math.hypot(qx, qy);
        if (dist > radius) a = 0;
        else if (dist > radius - 1) a = Math.round(255 * (radius - dist));
      }
      const i = (y * size + x) * 4;
      out[i] = r;
      out[i + 1] = g;
      out[i + 2] = b;
      out[i + 3] = a;
    }
  }

  const sprite = composePetFrame(GENOME, { head: null, face: null, back: null }, "idle", 0, "front");
  const scale = Math.max(1, Math.floor((size * petFrac) / GRID_SIZE));
  const span = GRID_SIZE * scale;
  const ox = Math.round((size - span) / 2);
  const oy = Math.round((size - span) / 2 + size * 0.02);
  for (let sy = 0; sy < GRID_SIZE; sy += 1) {
    for (let sx = 0; sx < GRID_SIZE; sx += 1) {
      const si = (sy * GRID_SIZE + sx) * 4;
      const sa = sprite[si + 3] / 255;
      if (sa <= 0) continue;
      for (let py = 0; py < scale; py += 1) {
        for (let px = 0; px < scale; px += 1) {
          const x = ox + sx * scale + px;
          const y = oy + sy * scale + py;
          if (x < 0 || y < 0 || x >= size || y >= size) continue;
          const i = (y * size + x) * 4;
          out[i] = sprite[si] * sa + out[i] * (1 - sa);
          out[i + 1] = sprite[si + 1] * sa + out[i + 1] * (1 - sa);
          out[i + 2] = sprite[si + 2] * sa + out[i + 2] * (1 - sa);
        }
      }
    }
  }
  return png(size, size, out);
}

fs.mkdirSync(OUT, { recursive: true });
const files: [string, Buffer][] = [
  ["icon-192.png", render(192, 1.0, false)],
  ["icon-512.png", render(512, 1.0, false)],
  // maskable: keep the pet inside the 80% safe zone
  ["icon-maskable-512.png", render(512, 0.75, false)],
  ["apple-touch-icon.png", render(180, 1.05, false)],
  ["favicon-64.png", render(64, 1.0, true)],
];
for (const [name, buf] of files) {
  fs.writeFileSync(path.join(OUT, name), buf);
  console.log(`${name} ${buf.length} bytes`);
}
