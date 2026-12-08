/**
 * Procedural 64px (and 44px) pixel-art thumbnails for collection entries, gifts,
 * house skins, and yard prop fallbacks.
 *
 * Uses a 20x20 logical pixel canvas (18x18 artwork + 1px dark-ink outline),
 * 3-tone hue-shifted ramps, top-left lighting, strictly binary alpha, and integer
 * nearest-neighbor scaling + pure-TS PNG encoding so thumbnails render identically
 * in browser, SSR, and Vitest without DOM canvas dependencies.
 *
 * NOTE: Keep this module free of server/Prisma imports (e.g. do NOT import lib/collections).
 */

const LOGICAL = 20;
const ART = 18;
const INK_HEX = "#241b30";

type Palette = Record<string, string>;

interface SpriteSpec {
  rows: readonly string[];
  palette: Palette;
  /** Optional alternate ink color for glowy night items. */
  ink?: string;
}

const SHARED_INK_RGB: [number, number, number] = [36, 27, 48];

function parseHex(hex: string): [number, number, number] {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  const n = Number.parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function addOutline(rgba: Uint8ClampedArray, w: number, h: number, ink: [number, number, number]): void {
  const opaque = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (rgba[i * 4 + 3] >= 128) opaque[i] = 1;
  }
  const [ir, ig, ib] = ink;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (opaque[idx]) continue;
      const touches =
        (x > 0 && opaque[idx - 1]) ||
        (x + 1 < w && opaque[idx + 1]) ||
        (y > 0 && opaque[idx - w]) ||
        (y + 1 < h && opaque[idx + w]);
      if (touches) {
        const i4 = idx * 4;
        rgba[i4] = ir;
        rgba[i4 + 1] = ig;
        rgba[i4 + 2] = ib;
        rgba[i4 + 3] = 255;
      }
    }
  }
}

/* ───────────────────────── Pure PNG encoder (stored DEFLATE, zero deps) ───────────────────────── */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Uint8Array, start = 0, end = buf.length): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(data: Uint8Array): number {
  let s1 = 1;
  let s2 = 0;
  for (let i = 0; i < data.length; i++) {
    s1 = (s1 + data[i]) % 65521;
    s2 = (s2 + s1) % 65521;
  }
  return ((s2 << 16) | s1) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out, 4, 8 + data.length), false);
  return out;
}

function encodeRgbaPng(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const stride = w * 4 + 1;
  const raw = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    const rowOff = y * stride;
    raw[rowOff] = 0; // filter: None
    raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), rowOff + 1);
  }

  // Zlib stream of uncompressed DEFLATE blocks (<= 65535 bytes each)
  const blockCount = Math.max(1, Math.ceil(raw.length / 65535));
  const zlen = 2 + raw.length + blockCount * 5 + 4;
  const zlib = new Uint8Array(zlen);
  let p = 0;
  zlib[p++] = 0x78;
  zlib[p++] = 0x01;
  let offset = 0;
  do {
    const len = Math.min(65535, raw.length - offset);
    const last = offset + len >= raw.length ? 1 : 0;
    zlib[p++] = last;
    zlib[p++] = len & 0xff;
    zlib[p++] = (len >>> 8) & 0xff;
    const nlen = (~len) & 0xffff;
    zlib[p++] = nlen & 0xff;
    zlib[p++] = (nlen >>> 8) & 0xff;
    zlib.set(raw.subarray(offset, offset + len), p);
    p += len;
    offset += len;
  } while (offset < raw.length);
  new DataView(zlib.buffer).setUint32(p, adler32(raw), false);

  const ihdr = new Uint8Array(13);
  const idv = new DataView(ihdr.buffer);
  idv.setUint32(0, w, false);
  idv.setUint32(4, h, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const c1 = pngChunk("IHDR", ihdr);
  const c2 = pngChunk("IDAT", zlib);
  const c3 = pngChunk("IEND", new Uint8Array(0));
  const full = new Uint8Array(sig.length + c1.length + c2.length + c3.length);
  let pos = 0;
  for (const part of [sig, c1, c2, c3]) {
    full.set(part, pos);
    pos += part.length;
  }
  return full;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

/* ───────────────────────── Saju / Memory card builder ───────────────────────── */

const CARD_SYMBOL_PALETTES = {
  wood: { bg1: "#d9f0dc", bg2: "#b4deb9", rim: "#2e7a57", s1: "#49a86b", s2: "#266e49", hi: "#f3fbed" },
  fire: { bg1: "#fde4d4", bg2: "#f7c2ab", rim: "#b9412c", s1: "#f06a3e", s2: "#ffd15c", hi: "#fff4d6" },
  earth: { bg1: "#f6ead1", bg2: "#e8d0a3", rim: "#8a5a18", s1: "#c98b44", s2: "#7a4e26", hi: "#fff7e2" },
  metal: { bg1: "#eef3f8", bg2: "#ccd7e4", rim: "#495c78", s1: "#8aa0bc", s2: "#f8fcff", hi: "#ffffff" },
  water: { bg1: "#d9ecfb", bg2: "#a8cfee", rim: "#28518a", s1: "#3d7cc9", s2: "#7ec8ef", hi: "#f0f9ff" },
  ipchun: { bg1: "#27335e", bg2: "#1c2345", rim: "#8fa6e8", s1: "#ffd763", s2: "#ff9cb8", hi: "#fff6cf" },
  rainy: { bg1: "#2d4859", bg2: "#213644", rim: "#72b0c2", s1: "#9ed9c8", s2: "#f4ede0", hi: "#eef9ff" },
  autumn: { bg1: "#442a3d", bg2: "#2f1b2b", rim: "#e08e55", s1: "#f7c85c", s2: "#e05a3e", hi: "#fff2be" },
  moon: { bg1: "#232852", bg2: "#171a3b", rim: "#d2b47c", s1: "#ffe375", s2: "#99b4f2", hi: "#fff9dc" },
};

function makeCardRows(inner6x10: readonly string[]): string[] {
  const rows: string[] = [
    "..................",
    "...RRRRRRRRRRRR...",
    "..RAAAAAAAAAAAAR..",
    "..RAAABBBBBBAABR..",
  ];
  for (let i = 0; i < 10; i++) {
    const mid = (inner6x10[i] ?? "BBBBBBBBBB").padEnd(10, "B").slice(0, 10);
    rows.push(`..RAB${mid}AR..`.slice(0, 18));
  }
  rows.push("..RAABBBBBBBBBBR..");
  rows.push("..RCCCCCCCCCCCCR..");
  rows.push("...RRRRRRRRRRRR...");
  rows.push("..................");
  return rows;
}

function cardSpec(
  colors: { bg1: string; bg2: string; rim: string; s1: string; s2: string; hi: string },
  inner: readonly string[]
): SpriteSpec {
  return {
    rows: makeCardRows(inner),
    palette: {
      R: colors.rim,
      A: colors.bg1,
      B: colors.bg1,
      C: colors.bg2,
      "1": colors.s1,
      "2": colors.s2,
      H: colors.hi,
    },
  };
}

/* ───────────────────────── 42+ Pixel Art Definitions ───────────────────────── */

const SPRITES: Record<string, SpriteSpec> = {
  // 1. CREATURES (5)
  crucian_carp: {
    rows: [
      "..................",
      "..................",
      "........HHH.......",
      "......HHLLLL......",
      ".....HLLBBBLLL....",
      "...TLLBBBBBBBBLL..",
      "..TTLLBBSSBBBBEL..",
      ".TTTBBBSSSSBBBEBL.",
      ".TTBBBBSSSSBBBBBB.",
      ".TTTBBBBBBBBBBBBB.",
      "..TTLBBSSSSSSSBBL.",
      "...TTLLSSSSSSLL...",
      ".....SSLLLLSS.....",
      ".......SSSS.......",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      H: "#f3f8fc",
      L: "#bfd4e4",
      B: "#7ea1be",
      S: "#4c6c8c",
      T: "#9bb7cd",
      E: "#1e2736",
    },
  },
  star_crab: {
    rows: [
      "..................",
      "..CC..........CC..",
      ".CHCC........CCHC.",
      ".CC.C........C.CC.",
      "....CC..EE..CC....",
      ".....CHHHHHHC.....",
      "....CHHHSSHHHC....",
      "...CHHHSSSSHHHC...",
      "...CCBBSSSSBBCC...",
      "..CCBBBBBBBBBBCC..",
      "..C.CSSSSSSSSC.C..",
      ".C..CCBBBBBBCC..C.",
      ".C..C.CCCCCC.C..C.",
      "....C........C....",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      H: "#ff8c78",
      C: "#e65345",
      B: "#f6d8b8",
      S: "#ffe478",
      E: "#1c202c",
    },
  },
  firefly_lantern: {
    rows: [
      "..................",
      ".....WW....WW.....",
      "....WWWW..WWWW....",
      "....WWLL..LLWW....",
      ".....WW.EE.WW.....",
      ".......BBBB.......",
      "......BBBBBB......",
      "......BBSSBB......",
      ".....BBGGGGGB.....",
      ".....BGGHHHGG.....",
      ".....BGGHHHGGB....",
      "......BGGGGGB.....",
      ".......GGGGG......",
      "........HHH.......",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      W: "#e9f6fc",
      L: "#a7d4e6",
      B: "#364066",
      S: "#586896",
      E: "#ffd66b",
      G: "#f7b538",
      H: "#fff6bd",
    },
  },
  golden_koi: {
    rows: [
      "..................",
      ".......HHH........",
      ".....HHGGGG.......",
      "....HGGRRGGGGG....",
      "...WWGGGRRGGGGGG..",
      "..WWWGGGGGGGGGEG..",
      ".WWWWGGRRGGGWWWEG.",
      ".WWWGGGRRGGWWWWGG.",
      "..WWGGGGGGGGGGGG..",
      "...WGGGGGGGGGGG...",
      ".....GGRRGGGG.....",
      "......GGGGWW......",
      ".......WWWW.......",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      H: "#fff2a8",
      G: "#f2a938",
      R: "#df4d36",
      W: "#fff8eb",
      E: "#1d1b28",
    },
  },
  snow_finch: {
    rows: [
      "..................",
      "........LLLL......",
      "......LLSSSS......",
      ".....LSSSEESSS....",
      ".....LSSWWWWSSBB..",
      "....LLSWWWWWWS....",
      "...LLSSWWWWWWWS...",
      "...LSSSWWWWWWWLL..",
      "...LLSSSWWWWWWLL..",
      "....LLSSWWWWWWL...",
      ".....LLLWWWWLL....",
      "......LLRRRRLL....",
      ".......LL..LL.....",
      ".......BB..BB.....",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      W: "#ffffff",
      L: "#cde0f0",
      S: "#6e88a8",
      E: "#1e2230",
      B: "#f29d3d",
      R: "#e25d5d",
    },
  },

  // 2. CONSTELLATIONS (5)
  star_dipper: {
    rows: [
      "..................",
      "....BBBBBBBBBB....",
      "...BNNNNNNNNNNB...",
      "..BNNHHNNNNNNNNB..",
      "..BNNNNDNNNNNNNB..",
      "..BNNNNNNHHNNNNB..",
      "..BNNNNNNNNDHHNB..",
      "..BNNNNDNNNNNNHB..",
      "..BNNHHDNNNNHHNB..",
      "..BNNNNDHHNNNNNB..",
      "...BNNNNNNNNNNB...",
      "....BDDDDDDDDB....",
      ".....BBBBBBBB.....",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      B: "#5a72ba",
      N: "#242c5c",
      D: "#4a5c9e",
      H: "#ffe478",
    },
  },
  star_chunbun: {
    rows: [
      "..................",
      ".....BBBBBBBB.....",
      "...BBTTTTTTTTBB...",
      "..BTTTTHHHHTTTTB..",
      "..BTTTPPPPPPPTTB..",
      ".BTTHHPTTTTPPHHTB.",
      ".BTTTPTTGGTTTPTTB.",
      ".BTTTPGGGGGGTPTTB.",
      ".BTTHHPTTTTPPHHTB.",
      "..BTTTPPPPPPPTTB..",
      "..BTTTTHHHHTTTTB..",
      "...BBTTTTTTTTBB...",
      ".....BBBBBBBB.....",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      B: "#4e9296",
      T: "#234a54",
      P: "#f59ec0",
      G: "#ffe275",
      H: "#fff6d6",
    },
  },
  star_vega: {
    rows: [
      "..................",
      "..................",
      "..PPPPPPPPPPPPPP..",
      "..PCCCCCCCCCCCCP..",
      "..PCCPPPPPPPPCCP..",
      "..PCCCPLHHLPCCCP..",
      "..PCCCCSHHSCCCCP..",
      "..PCCCCHSSHCLLCP..",
      "..PCCPPPSPPPPPCP..",
      "..PCPCCCCCCCCPCP..",
      "..PCCCCCCCCCCCCP..",
      "..PPPPPPPPPPPPPP..",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      P: "#c9badb",
      C: "#fbf4ea",
      S: "#58b7e8",
      H: "#fff7c8",
      L: "#9adcf7",
    },
  },
  star_orion: {
    rows: [
      "..................",
      "...BBBBBBBBBBBB...",
      "..BNNNNNNNNNNNNB..",
      "..BNNRRNNNNNNHNB..",
      "..BNNNNNNNNNNNNB..",
      "..BNNNNNSHNNNNNB..",
      "..BNNNNSHSNNNNNB..",
      "..BNNNSHSNNNNNNB..",
      "..BNNNNNNNNNNNNB..",
      "..BNNHHNNNNNNSSB..",
      "..BNNNNNNNNNNNNB..",
      "...BNNNNNNNNNNB...",
      "....BBBBBBBBBB....",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      B: "#6e92d4",
      N: "#1c2754",
      R: "#f2835b",
      S: "#7fd6ff",
      H: "#fff4bf",
    },
  },
  star_aurora: {
    rows: [
      "..................",
      "..........HHH.....",
      ".......GGMMMMG....",
      ".....GGGMMMAAAG...",
      "....GGMMAAAAAGG...",
      "...GMAAHHAAAGGG...",
      "...GMAAAAAAGGG....",
      "....GMMMMGGGG.....",
      ".....GGGGMMMGG....",
      "...H...GGMMMAAA...",
      "......GGAAAAAMMG..",
      ".....GGGMMMAAAGG..",
      "......GGGGGGGG....",
      ".......HHHH.......",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      G: "#4ed2a8",
      M: "#a2f4d3",
      A: "#9b7be6",
      H: "#fff5bd",
    },
  },

  // 3. SEASONAL (5)
  season_plum: {
    rows: [
      "..................",
      ".......PP.........",
      "......PHHP...PP...",
      ".......PP...PHHP..",
      "....KK......KPP...",
      "....WKK....KK.....",
      "..PPWWKKKKKK......",
      ".PHHP.KKWGG.......",
      "..PP..KK.WW.......",
      ".....WWKKKK.......",
      "....PPWWWWKK......",
      "...PHHP..WW.......",
      "....PP............",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      K: "#6f4b3b",
      W: "#946854",
      P: "#f597b6",
      H: "#ffe8f0",
      G: "#73b86b",
    },
  },
  season_lotus: {
    rows: [
      "..................",
      ".......GGGG.......",
      ".....GGLHHHGG.....",
      "...GGLGGGGGLLGG...",
      "..GGLLLLGGLLLLGG..",
      ".GGGGGGLLLLGGGGGG.",
      ".GSSSSGGGGGGSSSSG.",
      "..SSSSSSSSSSSSSS..",
      "........KK........",
      "........KK........",
      "........KK........",
      "........KK........",
      "........KK........",
      "........KKK.......",
      "........KK........",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      H: "#d6f7c2",
      L: "#82d480",
      G: "#3fa163",
      S: "#266e49",
      K: "#7c5238",
    },
  },
  season_maple: {
    rows: [
      "..................",
      "........RR........",
      "......RRHRR.......",
      "....RRORHORR......",
      "..RRRRROORRRRR....",
      "...ROOOOOOOOR.....",
      "..RRROOOOOOORRR...",
      "....ROOOOOOOR.....",
      ".....RRKKKRR......",
      ".......KKK........",
      ".......KKK........",
      "......TTTTT.......",
      "......TTT.T.......",
      "......T.T.T.......",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      H: "#ffd15c",
      O: "#f2813d",
      R: "#cc3b2b",
      K: "#87402b",
      T: "#e35454",
    },
  },
  season_patjuk: {
    rows: [
      "..................",
      ".......SSSS.......",
      "....SSSSSSSSSS....",
      "...SSPPWWWPWPSS...",
      "..SSPPWWWWPPPPSS..",
      "..SSPPPPPPPPPPSS..",
      "..BCCCCCCCCCCCCB..",
      "...BCCCCCCCCCCB...",
      "...BCCCCCCCCCCB...",
      "....BBCCCCCCBB....",
      ".....BBBBBBBB.....",
      "......DDDDDD......",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      P: "#8a2936",
      W: "#fff6e5",
      S: "#d8cbb8",
      B: "#5a7d7c",
      C: "#7ca29f",
      D: "#3c5858",
    },
  },
  season_lantern: {
    rows: [
      "..................",
      "........KK........",
      ".......BBBB.......",
      "......BGGGGGB.....",
      ".....RHHHHHHHB....",
      "....RRHHHHHHHRR...",
      "....RRHHHHHHHRR...",
      ".....RGGGGGGGB....",
      "......BBBBBBB.....",
      "........GGG.......",
      "........RGR.......",
      "........R.R.......",
      "........R.R.......",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      K: "#6f4e37",
      B: "#3e64a6",
      R: "#df5146",
      G: "#f7bf46",
      H: "#fff4be",
    },
  },

  // 4. FOOD (4)
  herb_basil: {
    rows: [
      "..................",
      "....LLL....LLL....",
      "...LHHHL..LHHHL...",
      "..LGGHGL..LGGHGL..",
      "..LGGGGL..LGGGGL..",
      "..LGGGGSLGGGGGS...",
      "...LGGGSLGGGGS....",
      "....LGGSSGGGS.....",
      ".....LGSSGGS......",
      "........KK........",
      "........KK........",
      "........KK........",
      "........KK........",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      H: "#c4f2a6",
      L: "#7fd468",
      G: "#43a353",
      S: "#266e3a",
      K: "#538243",
    },
  },
  sweet_tomato: {
    rows: [
      "..................",
      "........GG........",
      ".....GRRRRGG......",
      "....GRHRRRGRRG....",
      "...RRRRRRGRHRRR...",
      "...RRSRRRGRRRRR...",
      "..RRRRRRR.RRRRRR..",
      "..BBBBBBBBBBBBBB..",
      "..BWBBBBWWBBBBWB..",
      "..BBBBBBBBBBBBBB..",
      "...BWWWWBBBBWWB...",
      "...BBBBBBBBBBBB...",
      "....BBBBBBBBBB....",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      G: "#58a84f",
      H: "#ffb6a0",
      R: "#eb473b",
      S: "#b32a24",
      B: "#b57d47",
      W: "#deac72",
    },
  },
  persimmon_dry: {
    rows: [
      "..................",
      "........KK........",
      "......OWWWO.......",
      ".....OOWWWOO......",
      "......OOOOO.......",
      ".......KKK........",
      "......OWWWO.......",
      ".....OOWWWOO......",
      "......OOOOO.......",
      ".......KKK........",
      "......OWWWO.......",
      ".....OOWWWOO......",
      "......OOOOO.......",
      "........K.........",
      "........K.........",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      K: "#7a5233",
      O: "#e8782e",
      W: "#ffe6cf",
    },
  },
  citrus_yuja: {
    rows: [
      "..................",
      ".....RRRRRRRR.....",
      ".....RWWWWWWWR....",
      "......BBBBBB......",
      ".....BGGGGGGGB....",
      "....BGYYYYYYYG....",
      "....BGYHYYYYYG....",
      "....BGYOYYHYYG....",
      "....BGYYYYYYYG....",
      "....BGYHYYOYYG....",
      "....BGYYYYYYYG....",
      ".....BGGGGGGGB....",
      "......BBBBBBB.....",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      R: "#d6774d",
      W: "#f7dfb6",
      B: "#89bfd4",
      G: "#d6eff8",
      Y: "#f6be3c",
      H: "#fff2a8",
      O: "#e38a26",
    },
  },

  // 5. KEEPSAKES (4)
  shell_chime: {
    rows: [
      "..................",
      "..KKKKKKKKKKKKKK..",
      "...KKK.KKK.KKK....",
      "....T...T...T.....",
      "....T...T...T.....",
      "...PPP..T..CCC....",
      "..PHHPP.T.CHHCC...",
      "..PPPPP.T.CCCCC...",
      "...PPP.SSS.CCC....",
      "......SHHHS.......",
      "......SSSSS.......",
      ".......SSS........",
      "........T.........",
      "........B.........",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      K: "#8c6142",
      T: "#9bc4d8",
      P: "#f2a7bb",
      C: "#a3d8d1",
      S: "#f2ca8f",
      H: "#fff7e8",
      B: "#e8f4fb",
    },
  },
  pressed_clover: {
    rows: [
      "..................",
      "...BBBBBBBBBBBB...",
      "..BCCCCCCCCCCCCB..",
      "..BCGGGCCCCGGGCB..",
      "..BCGHGC..CGHGCB..",
      "..BCCGGGGGGEGCCB..",
      "..BCCGGGGGGEGCCB..",
      "..BCGHGCC..GHGCB..",
      "..BCGGGCCCCGGGCB..",
      "..BCCCCCGGCCCCCB..",
      "..BCCCCCGGCCCCCB..",
      "..BCCCCCCCCCCCCB..",
      "...BBBBBBBBBBBB...",
      "......RRRRR.......",
      "......RR.RR.......",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      B: "#cbb594",
      C: "#fbf4e3",
      G: "#4ba65d",
      H: "#a6e698",
      E: "#2e7340",
      R: "#77b589",
    },
  },
  weather_prism: {
    rows: [
      "..................",
      "........HH........",
      ".......HCC........",
      "......HCCBB.......",
      ".....HCCRROO......",
      "....HCCROYYGG.....",
      "....HCRYGGGBB.....",
      "...HCCRYGBBPP.....",
      "...HCCCBBBBBB.....",
      "....HCCCCCCCC.....",
      ".....BBBBBBB......",
      "......BBBBB.......",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      H: "#ffffff",
      C: "#bcebfb",
      B: "#68b3e3",
      R: "#ff7266",
      O: "#ffa748",
      Y: "#ffe463",
      G: "#6be09a",
      P: "#b287f5",
    },
  },
  starwood_pinecone: {
    rows: [
      "..................",
      "......GG..HH......",
      ".....GGGG.........",
      "......KKLL........",
      ".....KKHHLL.......",
      "....KLLHHLLK......",
      "....KKLLHHKK......",
      "...KKHHLLHHKK.....",
      "...KLLKKLLKKK.....",
      "....KKHHLLKK......",
      ".....KKKKKK.......",
      "......KKKK........",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      G: "#4c965c",
      H: "#fff29c",
      L: "#e6aa4b",
      K: "#96602d",
    },
  },

  // 6. SAJU CARDS (9)
  element_wood: cardSpec(CARD_SYMBOL_PALETTES.wood, [
    "....11....",
    "...1HH1...",
    "..111111..",
    "....22....",
    "..112211..",
    ".1HH22111.",
    "....22....",
    "....22....",
    "...2222...",
    "..........",
  ]),
  element_fire: cardSpec(CARD_SYMBOL_PALETTES.fire, [
    "....11....",
    "...1111...",
    "..112211..",
    "..12HH21..",
    ".112HH211.",
    ".11222211.",
    "..112211..",
    "...1111...",
    "....11....",
    "..........",
  ]),
  element_earth: cardSpec(CARD_SYMBOL_PALETTES.earth, [
    "..........",
    "....11....",
    "...1HH1...",
    "..111111..",
    ".11222211.",
    ".12222221.",
    "2222222222",
    "2222222222",
    "..........",
    "..........",
  ]),
  element_metal: cardSpec(CARD_SYMBOL_PALETTES.metal, [
    "...1111...",
    "..1HHHH1..",
    ".1HH22HH1.",
    ".1H2BB2H1.",
    ".1H2BB2H1.",
    ".1HH22HH1.",
    "..111111..",
    "...2222...",
    "....22....",
    "..........",
  ]),
  element_water: cardSpec(CARD_SYMBOL_PALETTES.water, [
    "....11....",
    "...1HH1...",
    "..11HH11..",
    "..122221..",
    "...1111...",
    ".22111122.",
    "1122222211",
    ".11111111.",
    "..222222..",
    "..........",
  ]),
  memory_ipchun_star: cardSpec(CARD_SYMBOL_PALETTES.ipchun, [
    "..11......",
    ".1HH1..22.",
    "..11..2HH2",
    ".......22.",
    "...11.....",
    "..1HH1....",
    "...11..1..",
    "......1H1.",
    ".......1..",
    "..........",
  ]),
  memory_rainy_tea: cardSpec(CARD_SYMBOL_PALETTES.rainy, [
    ".2..2..2..",
    "..........",
    "....H..H..",
    "...H......",
    "..111111..",
    "..1HHHH11.",
    "..111111..",
    "...1111...",
    "..222222..",
    "..........",
  ]),
  memory_autumn_lantern: cardSpec(CARD_SYMBOL_PALETTES.autumn, [
    "....11....",
    "...1HH1...",
    "..1HHHH1..",
    "..1HHHH1..",
    "...1111...",
    "....22....",
    "..22..2...",
    ".222......",
    "..........",
    "..........",
  ]),
  memory_full_moon: cardSpec(CARD_SYMBOL_PALETTES.moon, [
    "...1111...",
    "..1HHHH1..",
    ".1HHHHHH1.",
    ".1HHHHHH1.",
    "..111111..",
    ".22222222.",
    "22BBBBBB22",
    "...1..1...",
    "..........",
    "..........",
  ]),

  // 7. DEMO / FALLBACK KEYS IN gameModel.ts (5)
  winter_pinecone: {
    rows: [
      "..................",
      ".......WWWW.......",
      "......WWWWWW......",
      ".....WWKKKKWW.....",
      "....WWKKLLKKWW....",
      "....KKLLWWLLKK....",
      "...KKWWLLLLWWKK...",
      "...KKLLKKKKLLKK...",
      "....KKLLLLLLKK....",
      ".....KKKKKKKK.....",
      "......KKKKKK......",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      W: "#f4fbff",
      K: "#6f492c",
      L: "#a67144",
    },
  },
  star_compass: {
    rows: [
      "..................",
      ".......GGGG.......",
      ".....GGG..GGG.....",
      "....GGNNNNNNGG....",
      "...GNNNRRRNNNNG...",
      "...GNNNRHRNNNNG...",
      "..GNNNNNHNNNNNNG..",
      "..GNNNNHSHNNNNNG..",
      "..GNNNNNBNNNNNNG..",
      "...GNNNNBNNNNNG...",
      "...GNNNNBNNNNNG...",
      "....GGNNNNNNGG....",
      ".....GGGGGGGG.....",
      ".......GGGG.......",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      G: "#e5af42",
      N: "#24376e",
      R: "#eb5e4f",
      B: "#76c6f0",
      S: "#ffe475",
      H: "#fff9db",
    },
  },
  orion_dew: {
    rows: [
      "..................",
      ".......KKKK.......",
      ".......KKKK.......",
      "......CCCCCC......",
      ".......CGGC.......",
      "......CGHHGC......",
      ".....CGBBBBGC.....",
      "....CGBBBBBGGC....",
      "....CGBHBBBBGC....",
      "....CGBBBBBBGC....",
      ".....CGGGGGGC.....",
      "......CCCCCC......",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      K: "#9c6d45",
      C: "#cae8f6",
      G: "#85c7e8",
      B: "#427fe0",
      H: "#fff9db",
    },
  },
  warm_citron_tea: {
    rows: [
      "..................",
      "......S...S.......",
      ".......S.S........",
      "....WWWWWWWWWW....",
      "...WYYYYYYYYYYW...",
      "..WWWWWWWWWWWWWWW.",
      "..WWWWWWWWWWWW..W.",
      "..WWWWYYYYWWWWWW..",
      "..WWWWWWWWWWWW....",
      "...WWWWWWWWWW.....",
      "....DDDDDDDD......",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      S: "#ffffff",
      W: "#faf1e2",
      D: "#cfb89c",
      Y: "#f5b83d",
    },
  },
  winter_bell: {
    rows: [
      "..................",
      "........SS........",
      ".......GGGG.......",
      "......GHGGGS......",
      ".....GGGGGGGG.....",
      "....GHHGGGGGGG....",
      "....GGGGGGGGGG....",
      "...GGGGGGGGGGGG...",
      "....GGGGGGGGGG....",
      ".......RKKR.......",
      ".......RRRR.......",
      ".......RWWWR......",
      ".......RRRR.......",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      S: "#b4e1f5",
      G: "#e5af42",
      H: "#fff3b2",
      K: "#b37328",
      R: "#de5147",
      W: "#fff7ea",
    },
  },

  // 8. HOUSE SKINS (5)
  skin_default: {
    rows: [
      "..................",
      "........RR........",
      "......RRRRRR......",
      "....RRRRRRRRRR....",
      "..RRRRLLRRRRRRKK..",
      ".RRRRRRRRRRRRKKKK.",
      "..WWWWWWWWWWWWWW..",
      "..WWCCWWWWKKWWWW..",
      "..WWCCWWWWKKWWWW..",
      "..WWWWWWWWKKWWWW..",
      "..WWWWWWWWKKWWWW..",
      "..GGGGGGGGGGGGGG..",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      R: "#c46b4b",
      L: "#e68e6b",
      K: "#7c5338",
      W: "#f4e7d2",
      C: "#9fd8eb",
      G: "#6cae74",
    },
  },
  skin_starlight_roof: {
    rows: [
      "..................",
      "........BB..HH....",
      "......BBBBBB......",
      "....BBHBBBBBBB....",
      "..BBBBBHHBBBBBBB..",
      ".BBBBBBBBBBBBBBBB.",
      "..WWWWWWWWWWWWWW..",
      "..WWSSWWWWKKWWWW..",
      "..WWSSWWWWKKWWWW..",
      "..WWWWWWWWKKWWWW..",
      "..WWWWWWWWKKWWWW..",
      "..GGGGGGGGGGGGGG..",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      B: "#384b86",
      H: "#ffd966",
      W: "#e2e1f4",
      S: "#94c4f4",
      K: "#4c5c94",
      G: "#5d7ba8",
    },
  },
  skin_herb_cottage: {
    rows: [
      "............BB....",
      "........RR..BB....",
      "......RRRRRRBB....",
      "....RRRRRRRRRR....",
      "..RRRRLLRRRRRRRR..",
      ".RRRRRRRRRRRRRRRR.",
      "..WWWWWWWWWWWWWW..",
      "..WWCCWWWWKKWWWW..",
      "..WWGGWWWWKKWWWW..",
      "..WWKKKKWWKKWWWW..",
      "..WWWWWWWWKKWWWW..",
      "..GGGGGGGGGGGGGG..",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      B: "#9e4934",
      R: "#c96747",
      L: "#ee9874",
      W: "#f3e5cc",
      C: "#9fd6e6",
      G: "#5da978",
      K: "#6f4a34",
    },
  },
  skin_raindrop_glass: {
    rows: [
      "..................",
      ".......CCCC.......",
      ".....CCCHCCCC.....",
      "...CCCCHCCCCCCC...",
      "..CCCHCCCCCHCCCC..",
      ".CCCCCCCCCCCCCCCC.",
      "..TTTTGGTTGGTTTT..",
      "..TTGGGGGGGGGGTT..",
      "..TTGGGGKKGGGGTT..",
      "..TTCCGGKKGGTTTT..",
      "..TTTTTTKKTTTTTT..",
      "..SSSSSSSSSSSSSS..",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      H: "#ffffff",
      C: "#8dd0d9",
      T: "#599d99",
      G: "#52a874",
      K: "#3c6966",
      S: "#6ba8a1",
    },
  },
  skin_hanok_tile: {
    rows: [
      "..................",
      ".....TTTTTTTT.....",
      "..TTTTTTTTTTTTTT..",
      ".TTTLLLLTTTTTTLLL.",
      "..TTTTTTTTTTTTTT..",
      "...KKKKKKKKKKKK...",
      "...KWWHWWWWWHWK...",
      "...KWHWKKKKWHWK...",
      "...KWWHKHHKHWWK...",
      "...KKKKKHHKKKKK...",
      "...KSSSSSSSSSSK...",
      "..GGGGGGGGGGGGGG..",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      T: "#393f4b",
      L: "#626d80",
      K: "#785038",
      W: "#fbf3e3",
      H: "#e4d2b4",
      S: "#c5b59e",
      G: "#6d8c5d",
    },
  },

  // 9. YARD PROP SPRITE FALLBACKS (5)
  yard_bench: {
    rows: [
      "..................",
      "..................",
      "..LLLLLLLLLLLLLL..",
      "..KKKKKKKKKKKKKK..",
      "..LLLLLLLLLLLLLL..",
      "..SS..........SS..",
      "..KKKKKKKKKKKKKK..",
      ".LLLLLLLLLLLLLLLL.",
      ".SS..SS....SS..SS.",
      ".SS..SS....SS..SS.",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      L: "#d49a64",
      K: "#9c673c",
      S: "#4c5462",
    },
  },
  yard_lantern: {
    rows: [
      "..................",
      "........SS........",
      "......SSSSSS......",
      "....SSSSSSSSSS....",
      "......GGHHGG......",
      "......GHYYHG......",
      "......GGHHGG......",
      ".....SSSSSSSS.....",
      ".......SSSS.......",
      ".......SSSS.......",
      ".....SSSSSSSS.....",
      "....SSSSSSSSSS....",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      S: "#6e7785",
      G: "#ebb844",
      Y: "#ffe478",
      H: "#fff9db",
    },
  },
  yard_flower_arch: {
    rows: [
      "..................",
      "....GGGGGGGGGG....",
      "...GPGGPGGGPGGP...",
      "..GGKKKKKKKGGGG...",
      "..GKK.........KKG.",
      ".PPKK.........KKPP",
      ".GGKK.........KKGG",
      "..KK...........KK.",
      "..KK...........KK.",
      "..KK...........KK.",
      "..KK...........KK.",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      G: "#58ab74",
      P: "#eb7e9e",
      K: "#92623c",
    },
  },
  yard_mailbox: {
    rows: [
      "..................",
      "......RRRRRR......",
      ".....RRRRRRRR.....",
      "....RRRRRRRRRR....",
      "....RRHHHHHHGR....",
      "....RRRRRRRRRR....",
      ".....RRRRRRRR.....",
      ".......KKKK.......",
      ".......KKKK.......",
      ".......KKKK.......",
      "......KKKKKK......",
      ".....SSSSSSSS.....",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      R: "#df5448",
      H: "#fff2d9",
      G: "#ffd25c",
      K: "#9c6b42",
      S: "#6e7785",
    },
  },
  yard_pinwheel: {
    rows: [
      "..................",
      "....BBBB..RRRR....",
      "...BBBBB..RRRR....",
      "....BBYYYYYYR.....",
      ".....YYYYYYYY.....",
      "....GGGGYYYYBB....",
      "...GGGG....BBBB...",
      "...GGG..KK..BBB...",
      "........KK........",
      "........KK........",
      "........KK........",
      ".......KKKK.......",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      B: "#55a8df",
      R: "#ee6356",
      Y: "#f6c945",
      G: "#58b878",
      K: "#8c5c39",
    },
  },
  // Room themes (18x18 miniature isometric corner + prop previews)
  theme_study: {
    rows: [
      "..................",
      "..TTTTTTTTTTTTTT..",
      "..WWWWWWWWWWWWWW..",
      "..WWWWWBBBBWWWWW..",
      "..WWWWWBBBBWWWWW..",
      "..WWWWWSSSSWWWWW..",
      "..WWWWWWWWWWWWWW..",
      "..WOOOOOOOOOOOOW..",
      "..WK.RRRRGGGG.KW..",
      "..WK..YYYYYY..KW..",
      "..WWWWWWWWWWWWWW..",
      "..FFFFFFFFFFFFFF..",
      "...FFFFFFFFFFFF...",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      T: "#7f5534",
      W: "#c49b6c",
      B: "#8ec6eb",
      S: "#e8decb",
      O: "#9e6b43",
      K: "#66432b",
      R: "#c95f4e",
      G: "#5b9468",
      Y: "#f5ca5e",
      F: "#b6885a",
    },
  },
  theme_gym: {
    rows: [
      "..................",
      "..TTTTTTTTTTTTTT..",
      "..WWCCCCCCCCCCWW..",
      "..WWCBBBBBBBBCWW..",
      "..WWCBBBBBBBBCWW..",
      "..WWCCCCCCCCCCWW..",
      "..WWWWWWWWWWWWWW..",
      "..WSS......MMMMW..",
      "..WSBB....MMMMMW..",
      "..WSS......MMMMW..",
      "..WWWWWWWWWWWWWW..",
      "..FFFFFFFFFFFFFF..",
      "...FFFFFFFFFFFF...",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      T: "#4a6c82",
      W: "#cfd9e2",
      C: "#8da7ba",
      B: "#bfe6fa",
      S: "#55606e",
      M: "#4ca393",
      F: "#a6b5c4",
    },
  },
  theme_observatory: {
    rows: [
      "..................",
      "..TTTTTTTTTTTTTT..",
      "..NNNNNNNNNNNNNN..",
      "..NNNNYYYYYYNNNN..",
      "..NNNYBBBBBBYNNN..",
      "..NNNYBYYBBBYNNN..",
      "..NNNNYYYYYYNNNN..",
      "..NNNNNCCCCNNNNN..",
      "..NNNNCCCCCCNNNN..",
      "..NNNNNPPPPNNNNN..",
      "..NNNNPPPPPPNNNN..",
      "..FFFFFFFFFFFFFF..",
      "...FFFFFFFFFFFF...",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      T: "#b8934a",
      N: "#26335c",
      Y: "#f7de7e",
      B: "#182140",
      C: "#7b9be6",
      P: "#54487a",
      F: "#36446e",
    },
  },
  theme_rooftop: {
    rows: [
      "..................",
      "..TTTTTTTTTTTTTT..",
      "..SSSSSSSSSSSSSS..",
      "..SSSYYYYYYYYSSS..",
      "..SSYYYYYYYYYYSS..",
      "..SSSSSSSSSSSSSS..",
      "..WWWWWGGGGWWWWW..",
      "..WOO..CCCC..GGW..",
      "..WOO.CCCCCC.GGW..",
      "..WWWWWWWWWWWWWW..",
      "..FFFFFFFFFFFFFF..",
      "...FFFFFFFFFFFF...",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      T: "#6f8fa8",
      S: "#e8946f",
      Y: "#ffd778",
      W: "#7c8894",
      G: "#f3c15a",
      O: "#c78f4a",
      C: "#9e6b43",
      F: "#b6a999",
    },
  },
  theme_teahouse: {
    rows: [
      "..................",
      "..TTTTTTTTTTTTTT..",
      "..WWWKKKKKKKKWWW..",
      "..WWWKHHHHHHKWWW..",
      "..WWWKHKHHKHKWWW..",
      "..WWWKHHHHHHKWWW..",
      "..WWWKKKKKKKKWWW..",
      "..WWYYY....WWWW...",
      "..WWYYWCCCCWWWW...",
      "..WWWWWTTTTWWWW...",
      "..FFFFFFFFFFFFFF..",
      "...FFFFFFFFFFFF...",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      T: "#7d4f32",
      W: "#e5d5b5",
      K: "#66432b",
      H: "#fbf3df",
      Y: "#f0c975",
      C: "#b86342",
      F: "#c8b994",
    },
  },
  theme_cozy_loft: {
    rows: [
      "..................",
      "..TTTTTTTTTTTTTT..",
      "..WWWWBBBBBBWWWW..",
      "..WWWWBBBBBBWWWW..",
      "..WWWWBBOOBBWWWW..",
      "..WWWWBBOOBBWWWW..",
      "..WWWWBBBBBBWWWW..",
      "..WGG..RRRR..GGW..",
      "..WG..RRRRRR..GW..",
      "..WWWWWWWWWWWWWW..",
      "..FFFFFFFFFFFFFF..",
      "...FFFFFFFFFFFF...",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      T: "#8d6a4a",
      W: "#ecd7bd",
      B: "#9c6244",
      O: "#f59648",
      G: "#589e62",
      R: "#c96f53",
      F: "#c99765",
    },
  },
  theme_kitchen: {
    rows: [
      "..................",
      "..TTTTTTTTTTTTTT..",
      "..WWWWBBBBBBWWWW..",
      "..WWWWBBBBBBWWWW..",
      "..WWWWWWWWWWWWWW..",
      "..WWWWCCCCCCWWWW..",
      "..WSSSSOOOOSSSSW..",
      "..WSSSSBBBBSSSSW..",
      "..WSSSSSSSSSSSSW..",
      "..CFCFCFCFCFCFCF..",
      "..FCFCFCFCFCFCFC..",
      "...CFCFCFCFCFCF...",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      T: "#7fb39a",
      W: "#f2e7d2",
      B: "#9cd6ed",
      C: "#efe2c8",
      F: "#dca487",
      S: "#d4cec3",
      O: "#d96b45",
    },
  },
  theme_greenhouse: {
    rows: [
      "..................",
      "..TTTTTTTTTTTTTT..",
      "..GBBGBBGBBGBBGB..",
      "..GBBGBBGBBGBBGB..",
      "..GGGGGGGGGGGGGG..",
      "..GBBGBBGBBGBBGB..",
      "..WLL..LLLL..LLW..",
      "..WPPP.PPPP.PPPW..",
      "..WPPP.PPPP.PPPW..",
      "..FFFFFFFFFFFFFF..",
      "...FFFFFFFFFFFF...",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      T: "#5c8c7c",
      G: "#629c86",
      B: "#bee8f7",
      W: "#d8e9e4",
      L: "#5bb36d",
      P: "#c96b49",
      F: "#9ec9c5",
    },
  },
  // Room furniture sprites (fallback & SSR 64px icons)
  desk_oak: {
    rows: [
      "..................",
      "......CCCC........",
      ".....CCCCCC.......",
      "..OOOOOOOOOOOOOO..",
      ".OOOOOOOOOOOOOOOO.",
      ".KKKKKKKKKKKKKKKK.",
      "..KK........KKKK..",
      "..KK........KYYK..",
      "..KK........KKKK..",
      "..KK........KKKK..",
      "..KK........KK....",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      O: "#b57d50",
      K: "#6f492d",
      C: "#f4efe4",
      Y: "#d9b056",
    },
  },
  lamp_desk: {
    rows: [
      "..................",
      "......YYYYYY......",
      ".....YYYYYYYY.....",
      "....YYYYYYYYYY....",
      "....GGGGGGGGGG....",
      ".......WWWW.......",
      ".......BBBB.......",
      ".......BBBB.......",
      ".......BBBB.......",
      ".....BBBBBBBB.....",
      "....BBBBBBBBBB....",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      Y: "#f6d46c",
      G: "#dfae45",
      W: "#fff6cc",
      B: "#c8963e",
    },
  },
  bookshelf_tall: {
    rows: [
      "..................",
      "...KKKKKKKKKKKK...",
      "...KRRRRBBGGGPK...",
      "...KRRRRBBGGGPK...",
      "...KKKKKKKKKKKK...",
      "...KYYRRRBBGGPK...",
      "...KYYRRRBBGGPK...",
      "...KKKKKKKKKKKK...",
      "...KBBBYYRRRRGK...",
      "...KBBBYYRRRRGK...",
      "...KKKKKKKKKKKK...",
      "...K..........K...",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      K: "#855635",
      R: "#c95f4e",
      B: "#5a809c",
      G: "#5d9968",
      P: "#d88ea1",
      Y: "#dfb04f",
    },
  },
  chair_wood: {
    rows: [
      "..................",
      ".....KKKKKKKK.....",
      ".....KOOKKOOK.....",
      ".....KOOKKOOK.....",
      ".....KKKKKKKK.....",
      ".....KOOKKOOK.....",
      "....BBBBBBBBBB....",
      "...OOOOOOOOOOOO...",
      "...KK........KK...",
      "...KK........KK...",
      "...KK........KK...",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      K: "#6b452c",
      O: "#a16e45",
      B: "#7b91ab",
    },
  },
  books_stack: {
    rows: [
      "..................",
      ".....RRRRRRR......",
      ".....RWWWWWR......",
      ".....RRRRRRR......",
      "....GGGGGGGGG.....",
      "....GWWWWWWWG.....",
      "....GGGGGGGGG.....",
      "...BBBBBBBBBBB....",
      "...BWWWWWWWWWB....",
      "...BBBBBBBBBBB....",
      "..YYYYYYYYYYYYY...",
      "..YYYYYYYYYYYYY...",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      R: "#c95f4e",
      G: "#5b9468",
      B: "#5f7e94",
      Y: "#d6a449",
      W: "#f4ede0",
    },
  },
  bed_cozy: {
    rows: [
      "..................",
      "...KKKKKKKKKKKK...",
      "...KOOOOOOOOOOK...",
      "...KOCCCCCCCCOK...",
      "...KOCWWWWWWCOK...",
      "...KKKKKKKKKKKK...",
      "...BBBBBBBBBBBB...",
      "...BBBBBBBBBBBB...",
      "...BBBBBBBBBBBB...",
      "...KKKKKKKKKKKK...",
      "...KK........KK...",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      K: "#69452d",
      O: "#9e6b43",
      C: "#eee8da",
      W: "#fbf7ee",
      B: "#8597b0",
    },
  },
  rug_woven: {
    rows: [
      "..................",
      "..................",
      "...CCCCCCCCCCCC...",
      "..WRRRRRRRRRRRRW..",
      "..WRRYYRRRRYYRRW..",
      "..WRRRRRYYRRRRRW..",
      "..WRRRRRYYRRRRRW..",
      "..WRRYYRRRRYYRRW..",
      "..WRRRRRRRRRRRRW..",
      "...CCCCCCCCCCCC...",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      R: "#c96f53",
      Y: "#e8c074",
      C: "#b55c42",
      W: "#eadcc4",
    },
  },
  plant_monstera: {
    rows: [
      "..................",
      "....GGGG..GGGG....",
      "...GGGGGGGGGGGG...",
      "..GGGG.GGGG.GGGG..",
      "...GG..GGGG..GG...",
      ".......GGGG.......",
      "....TTTTTTTTTT....",
      ".....TTTTTTTT.....",
      ".....TTTTTTTT.....",
      "......TTTTTT......",
      "......TTTTTT......",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      G: "#52995d",
      T: "#b86342",
    },
  },
  dumbbell_rack: {
    rows: [
      "..................",
      ".....SSSSSSSS.....",
      "....SSDDDDDDSS....",
      "....SSDDDDDDSS....",
      "....SSSSSSSSSS....",
      "....SSCCCCCCSS....",
      "....SSCCCCCCSS....",
      "...SSSSSSSSSSSS...",
      "...SS........SS...",
      "..SSS........SSS..",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      S: "#55606e",
      D: "#9aa5b1",
      C: "#c0cbd6",
    },
  },
  yoga_mat: {
    rows: [
      "..................",
      "....GGGGGGGGGG....",
      "...GGGGGGGGGGGG...",
      "...GGLLLLLLLLGG...",
      "....GGGGGGGGGG....",
      "....GGGGGGGGGG....",
      "...GGGGGLLGGGGG...",
      "...GGGGGLLGGGGG...",
      "...GGGGGGGGGGGG...",
      "....GGGGGGGGGG....",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      G: "#4ca393",
      L: "#a7ded3",
    },
  },
  water_station: {
    rows: [
      "..................",
      ".......CCCC.......",
      "......CCCCCC......",
      ".....CCCCCCCC.....",
      ".....CCBBBBCC.....",
      ".....SSSSSSSS.....",
      ".....WWWWWWWW.....",
      ".....WWRWWBWW.....",
      ".....WWWWWWWW.....",
      ".....WWWWWWWW.....",
      ".....WWWWWWWW.....",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      C: "#75c1e0",
      B: "#a8e0f5",
      S: "#586370",
      W: "#e6edf2",
      R: "#d9574a",
    },
  },
  crystal_orb: {
    rows: [
      "..................",
      ".......CCCC.......",
      "......CCLLCC......",
      ".....CCCLLCCC.....",
      ".....CCCCCCCC.....",
      "......CCCCCC......",
      "......GGGGGG......",
      ".....SSSSSSSS.....",
      ".....SSSSSSSS.....",
      "....KKKKKKKKKK....",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      C: "#7b9be6",
      L: "#bfd5ff",
      G: "#cfa246",
      S: "#55606e",
      K: "#5d3e28",
    },
  },
  folding_screen: {
    rows: [
      "..................",
      "..KKK.KKK.KKK.KK..",
      "..KCK.KCK.KCK.KC..",
      "..KCK.KCK.KCK.KC..",
      "..KCK.KCK.KCK.KC..",
      "..KCK.KCK.KCK.KC..",
      "..KCK.KCK.KCK.KC..",
      "..KCK.KCK.KCK.KC..",
      "..KKK.KKK.KKK.KK..",
      "..K.K.K.K.K.K.KK..",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      K: "#7d4f32",
      C: "#ded2b6",
    },
  },
  tea_table: {
    rows: [
      "..................",
      "......TTT.........",
      ".....TTTTT...WW...",
      "......TTT....WW...",
      "..CCCCCCCCCCCCCC..",
      ".CCCCCCCCCCCCCCCC.",
      "..KK..........KK..",
      "..KK..........KK..",
      "..KK..........KK..",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      T: "#8e5542",
      W: "#ece6d8",
      C: "#9e6b43",
      K: "#66432b",
    },
  },
  lantern_paper: {
    rows: [
      "..................",
      ".......KKKK.......",
      ".....KKKKKKKK.....",
      "....KYYYYYYYYK....",
      "....KYHHHHHHYK....",
      "....KYHHHHHHYK....",
      "....KYYYYYYYYK....",
      "....KYYYYYYYYK....",
      ".....KKKKKKKK.....",
      ".....K......K.....",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      K: "#5c3b26",
      Y: "#f0c975",
      H: "#fff2bf",
    },
  },
  coffee_machine: {
    rows: [
      "..................",
      "....RRRRRRRRRR....",
      "....RRRRRRRRRR....",
      "....SSSSSSSSSS....",
      "....RRRRSSRRRR....",
      "....RRRRKKRRRR....",
      "....RRRR..RRRR....",
      "....RRRRWWWRRR....",
      "....RRRRWWWRRR....",
      "....SSSSSSSSSS....",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      R: "#c95348",
      S: "#8894a0",
      K: "#5a3a26",
      W: "#f4f1ea",
    },
  },
  camp_chair: {
    rows: [
      "..................",
      "....CCCCCCCCCC....",
      "....CCCCCCCCCC....",
      "....CCCCCCCCCC....",
      "...OCCCCCCCCCCO...",
      "...CCCCCCCCCCCC...",
      "....SS......SS....",
      ".....SS....SS.....",
      "......SSSSSS......",
      ".....SS....SS.....",
      "....SS......SS....",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      C: "#c78f4a",
      O: "#9e6b43",
      S: "#7c8996",
    },
  },
  globe_antique: {
    rows: [
      "..................",
      "......BBBBBB......",
      ".....BBGGBBGB.....",
      "....BBBGGGBBGB....",
      "....CBBBBBBBBY....",
      ".....CYBBBBYC.....",
      "......YYYYYY......",
      "........YY........",
      "........YY........",
      ".....KKKKKKKK.....",
      "....KKKKKKKKKK....",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      B: "#5b89a6",
      G: "#6ea877",
      Y: "#cfa246",
      C: "#cfa246",
      K: "#66432b",
    },
  },
  neon_sign: {
    rows: [
      "..................",
      "..................",
      "..SSSSSSSSSSSSSS..",
      "..SCCCCCCCCCCCCS..",
      "..SCLLLLLLLLLLCS..",
      "..SCLLLLLLLLLLCS..",
      "..SCCCCCCCCCCCCS..",
      "..SSSSSSSSSSSSSS..",
      "....SS......SS....",
      "...SSSSSSSSSSSS...",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      S: "#3f4957",
      C: "#62d2c8",
      L: "#bdf8f2",
    },
  },
  cushion_cat: {
    rows: [
      "..................",
      "....PP......PP....",
      "...PPPP....PPPP...",
      "...PPPPPPPPPPPP...",
      "..PPPPPPPPPPPPPP..",
      "..PPPHHHHHHHHPP...",
      "..PPPPPPPPPPPPPP..",
      "...PPPPPPPPPPPP...",
      "....PPPPPPPPPP....",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      P: "#d47d8c",
      H: "#ec9ead",
    },
  },
  herb_rack: {
    rows: [
      "..................",
      "...K.GGG..GGG.K...",
      "...K.TTT..TTT.K...",
      "...KKKKKKKKKKKK...",
      "...K.GGG..GGG.K...",
      "...K.TTT..TTT.K...",
      "...KKKKKKKKKKKK...",
      "...K..........K...",
      "...K..........K...",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      K: "#85583a",
      G: "#5d9e64",
      T: "#b86342",
    },
  },
  dining_table_wood: {
    rows: [
      "..................",
      "......CCCCCC......",
      "...WW.CCCCCC.WW...",
      "..OOOOOOOOOOOOOO..",
      ".OOOOOOOOOOOOOOOO.",
      ".KKKKKKKKKKKKKKKK.",
      "..KK...KKKK...KK..",
      "..KK..........KK..",
      "..KK..........KK..",
      "..KK..........KK..",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      O: "#b57d50",
      K: "#66432b",
      C: "#f4efe4",
      W: "#ece6dc",
    },
  },
  weather_vane: {
    rows: [
      "..................",
      "....YY......BB....",
      "....YYYYBBBBBB....",
      ".......SSSS.......",
      ".......SSSS.......",
      ".....YYYYYYYY.....",
      ".......SSSS.......",
      ".......SSSS.......",
      ".......SSSS.......",
      ".....KKKKKKKK.....",
      "....KKKKKKKKKK....",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      Y: "#cfa246",
      B: "#6f98b8",
      S: "#8894a0",
      K: "#55606e",
    },
  },
  rain_gauge: {
    rows: [
      "..................",
      "......YYYYYY......",
      "......KBBBBK......",
      "......KBCCBK......",
      "......KBCCBK......",
      "......KYYYYK......",
      "......KCCCCK......",
      "......KCCCCK......",
      ".....KKKKKKKK.....",
      "....KKKKKKKKKK....",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      Y: "#cfa246",
      K: "#6f492d",
      B: "#bfe7f7",
      C: "#6dbfe0",
    },
  },
  shelf_keepsake: {
    rows: [
      "..................",
      "...KKKKKKKKKKKK...",
      "...K.BB..TTTT.K...",
      "...K.BB..TTTT.K...",
      "...KKKKKKKKKKKK...",
      "...K.CC..YYYY.K...",
      "...K.CC..YYYY.K...",
      "...KKKKKKKKKKKK...",
      "...K..........K...",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      K: "#7d4f32",
      B: "#5b89a6",
      T: "#b86342",
      C: "#7b9be6",
      Y: "#cfa246",
    },
  },
  clover_star_globe: {
    rows: [
      "..................",
      "......YYYYYY......",
      "....YYCCCCCCYY....",
      "...YYCCLLLLCCYY...",
      "...YYCCCCCCCCYY...",
      "....YYCCCCCCYY....",
      "......YYYYYY......",
      "......SSSSSS......",
      "......SSSSSS......",
      "....KKKKKKKKKK....",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
      "..................",
    ],
    palette: {
      Y: "#cfa246",
      C: "#738ce8",
      L: "#c7d4ff",
      S: "#55606e",
      K: "#5d3e28",
    },
  },
};

export const COLLECTION_THUMBNAIL_KEYS: readonly string[] = [
  "crucian_carp",
  "star_crab",
  "firefly_lantern",
  "golden_koi",
  "snow_finch",
  "star_dipper",
  "star_chunbun",
  "star_vega",
  "star_orion",
  "star_aurora",
  "season_plum",
  "season_lotus",
  "season_maple",
  "season_patjuk",
  "season_lantern",
  "herb_basil",
  "sweet_tomato",
  "persimmon_dry",
  "citrus_yuja",
  "shell_chime",
  "pressed_clover",
  "weather_prism",
  "starwood_pinecone",
  "element_wood",
  "element_fire",
  "element_earth",
  "element_metal",
  "element_water",
  "memory_ipchun_star",
  "memory_rainy_tea",
  "memory_autumn_lantern",
  "memory_full_moon",
  "winter_pinecone",
  "star_compass",
  "orion_dew",
  "warm_citron_tea",
  "winter_bell",
];

export const HOUSE_SKIN_THUMBNAIL_KEYS: readonly string[] = [
  "skin_default",
  "skin_starlight_roof",
  "skin_herb_cottage",
  "skin_raindrop_glass",
  "skin_hanok_tile",
];

const ALL_KEYS_SET = new Set(Object.keys(SPRITES));

export function hasProceduralThumbnail(itemKey: string): boolean {
  return ALL_KEYS_SET.has(itemKey);
}

/**
 * Composes a crisp 20x20 logical RGBA pixel buffer (with 1px warm dark ink outline)
 * for any supported collection, gift, house skin, or yard prop key.
 */
export function composeProceduralThumbnailRgba(
  itemKey: string
): { width: number; height: number; rgba: Uint8ClampedArray } | null {
  const spec = SPRITES[itemKey];
  if (!spec) return null;

  const rgba = new Uint8ClampedArray(LOGICAL * LOGICAL * 4);
  const parsed = new Map<string, [number, number, number]>();
  for (const [ch, hex] of Object.entries(spec.palette)) {
    parsed.set(ch, parseHex(hex));
  }

  for (let y = 0; y < ART && y < spec.rows.length; y++) {
    const row = spec.rows[y];
    for (let x = 0; x < ART && x < row.length; x++) {
      const ch = row[x];
      if (ch === ".") continue;
      const rgb = parsed.get(ch);
      if (!rgb) continue;
      const idx = ((y + 1) * LOGICAL + (x + 1)) * 4;
      rgba[idx] = rgb[0];
      rgba[idx + 1] = rgb[1];
      rgba[idx + 2] = rgb[2];
      rgba[idx + 3] = 255;
    }
  }

  const ink = spec.ink ? parseHex(spec.ink) : SHARED_INK_RGB;
  addOutline(rgba, LOGICAL, LOGICAL, ink);
  return { width: LOGICAL, height: LOGICAL, rgba };
}

/**
 * Scales the 20x20 logical pixel art by an integer factor into a square `size x size`
 * PNG data URL with strictly binary alpha and nearest-neighbor pixels.
 */
export function renderProceduralThumbnailDataUrl(itemKey: string, size = 64): string | null {
  const base = composeProceduralThumbnailRgba(itemKey);
  if (!base) return null;

  const s = Math.max(20, Math.min(256, Math.round(size)));
  const scale = Math.max(1, Math.floor(s / LOGICAL));
  const dw = LOGICAL * scale;
  const dh = LOGICAL * scale;
  const ox = Math.floor((s - dw) / 2);
  const oy = Math.floor((s - dh) / 2);

  const out = new Uint8ClampedArray(s * s * 4);
  for (let ly = 0; ly < LOGICAL; ly++) {
    for (let lx = 0; lx < LOGICAL; lx++) {
      const si = (ly * LOGICAL + lx) * 4;
      const a = base.rgba[si + 3];
      if (a === 0) continue;
      const r = base.rgba[si];
      const g = base.rgba[si + 1];
      const b = base.rgba[si + 2];
      for (let sy = 0; sy < scale; sy++) {
        for (let sx = 0; sx < scale; sx++) {
          const di = ((oy + ly * scale + sy) * s + (ox + lx * scale + sx)) * 4;
          out[di] = r;
          out[di + 1] = g;
          out[di + 2] = b;
          out[di + 3] = 255;
        }
      }
    }
  }

  const png = encodeRgbaPng(out, s, s);
  return `data:image/png;base64,${bytesToBase64(png)}`;
}

export function getInkHex(): string {
  return INK_HEX;
}
