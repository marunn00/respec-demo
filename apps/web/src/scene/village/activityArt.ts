/**
 * Pixel art for life-sim activities: emote icons (inside a speech bubble), held/placed props
 * and a thought bubble with text. Original art, painted on small grids; drawn 1 px = 1 RT px.
 */
import * as THREE from "three";
import { Painter } from "./pixelArt";

export type EmoteId = "food" | "book" | "zzz" | "star" | "heart" | "music" | "leaf" | "fish" | "sparkle" | "sweat" | "dots";
export type PropId = "bowl" | "pan" | "can" | "rod" | "bobber" | "book" | "broom" | "fishCatch" | "drop" | "star" | "dumbbell" | "cup";

const INK = "#2a2230";

function icon(id: EmoteId, p: Painter, ox: number, oy: number): void {
  const px = (x: number, y: number, c: string) => p.px(ox + x, oy + y, c);
  const rect = (x: number, y: number, w: number, h: number, c: string) => p.rect(ox + x, oy + y, w, h, c);
  switch (id) {
    case "food": // rice bowl
      rect(2, 2, 6, 2, "#fbf6ec");
      px(3, 1, "#fbf6ec");
      px(5, 1, "#fbf6ec");
      rect(1, 4, 8, 1, INK);
      rect(1, 5, 8, 2, "#e2674f");
      rect(2, 7, 6, 1, "#b9473a");
      rect(3, 8, 4, 1, INK);
      break;
    case "book":
      rect(1, 2, 8, 6, INK);
      rect(2, 3, 3, 4, "#9bb6ff");
      rect(5, 3, 3, 4, "#7f98e6");
      rect(5, 2, 1, 6, "#fbf6ec");
      break;
    case "zzz":
      rect(1, 1, 4, 1, "#5d6cbb");
      px(3, 2, "#5d6cbb");
      px(2, 3, "#5d6cbb");
      rect(1, 4, 4, 1, "#5d6cbb");
      rect(5, 4, 3, 1, "#8292d8");
      px(6, 5, "#8292d8");
      rect(5, 6, 3, 1, "#8292d8");
      break;
    case "star":
      rect(4, 1, 2, 7, "#f2b632");
      rect(1, 3, 8, 2, "#f2b632");
      rect(2, 5, 2, 2, "#f2b632");
      rect(6, 5, 2, 2, "#f2b632");
      px(4, 2, "#fff3c2");
      break;
    case "heart":
      rect(1, 2, 3, 3, "#ff6f91");
      rect(6, 2, 3, 3, "#ff6f91");
      rect(1, 3, 8, 2, "#ff6f91");
      rect(2, 5, 6, 1, "#ff6f91");
      rect(3, 6, 4, 1, "#ff6f91");
      rect(4, 7, 2, 1, "#ff6f91");
      px(2, 2, "#ffc2d1");
      break;
    case "music":
      rect(6, 1, 1, 6, INK);
      rect(3, 1, 4, 1, INK);
      rect(3, 1, 1, 5, INK);
      rect(1, 5, 3, 2, "#e2674f");
      rect(4, 6, 3, 2, "#e2674f");
      break;
    case "leaf":
      rect(3, 1, 4, 1, "#56984d");
      rect(2, 2, 6, 3, "#71b45a");
      rect(3, 5, 4, 1, "#56984d");
      rect(4, 2, 1, 5, "#3f7a42");
      px(4, 7, "#3f7a42");
      break;
    case "fish":
      rect(2, 3, 5, 3, "#7fb6e0");
      rect(3, 2, 3, 1, "#7fb6e0");
      rect(3, 6, 3, 1, "#7fb6e0");
      rect(7, 2, 2, 1, "#5d8fc0");
      rect(7, 6, 2, 1, "#5d8fc0");
      rect(7, 3, 1, 3, "#5d8fc0");
      px(3, 3, INK);
      break;
    case "sparkle":
      rect(4, 0, 1, 9, "#ffe08a");
      rect(0, 4, 9, 1, "#ffe08a");
      rect(3, 3, 3, 3, "#fff6d0");
      break;
    case "sweat":
      px(5, 1, "#9fd6ff");
      rect(4, 2, 3, 2, "#9fd6ff");
      rect(3, 4, 5, 3, "#6cb4ee");
      px(4, 4, "#e9f6ff");
      rect(4, 7, 3, 1, "#3d86c6");
      break;
    case "dots":
      for (const x of [1, 4, 7]) rect(x, 4, 2, 2, INK);
      break;
  }
}

/** 14×14 speech bubble with a tail, icon (10×9) inside. */
export function paintEmoteBubble(id: EmoteId): HTMLCanvasElement {
  const p = new Painter(14, 15);
  p.rect(1, 0, 12, 12, INK);
  p.rect(0, 1, 14, 10, INK);
  p.rect(1, 1, 12, 10, "#fffaf0");
  p.px(1, 1, INK);
  p.px(12, 1, INK);
  p.px(1, 10, INK);
  p.px(12, 10, INK);
  // tail
  p.rect(5, 12, 4, 1, INK);
  p.rect(6, 12, 2, 1, "#fffaf0");
  p.rect(6, 13, 2, 1, INK);
  p.px(6, 11, "#fffaf0");
  p.px(7, 11, "#fffaf0");
  icon(id, p, 2, 2);
  return p.toCanvas();
}

/** Props are painted on 16×16 (or rod 24×24) grids with crisp dark outlines; bottom-centre is the anchor. */
export function paintProp(id: PropId): HTMLCanvasElement {
  const p = new Painter(id === "rod" ? 24 : 16, id === "rod" ? 24 : 16);
  switch (id) {
    case "bowl":
      p.rect(4, 6, 8, 2, "#fbf6ec");
      p.px(5, 5, "#fffaf0");
      p.px(9, 5, "#e8a040");
      p.px(7, 5, "#7fbf5a");
      p.rect(3, 8, 10, 1, INK);
      p.rect(3, 9, 10, 3, "#e2674f");
      p.rect(4, 12, 8, 1, "#b9473a");
      p.rect(5, 13, 6, 1, INK);
      p.rect(2, 9, 1, 2, INK);
      p.rect(13, 9, 1, 2, INK);
      break;
    case "pan":
      p.rect(2, 9, 8, 1, INK);
      p.rect(2, 10, 8, 3, "#3a3a44");
      p.rect(3, 13, 6, 1, INK);
      p.rect(10, 10, 5, 2, "#7a5236");
      p.rect(10, 10, 5, 1, "#a87e58");
      p.rect(3, 8, 3, 1, "#f2c94c");
      p.rect(6, 8, 3, 1, "#7fbf5a");
      p.px(4, 7, "#fff3b0");
      break;
    case "can":
      p.rect(3, 6, 8, 8, "#5fa8c8");
      p.rect(3, 6, 8, 2, "#8fd0e8");
      p.rect(3, 12, 8, 2, "#3d86c6");
      p.rect(11, 7, 4, 2, "#5fa8c8");
      p.px(14, 6, "#8fd0e8");
      p.rect(4, 3, 6, 1, INK);
      p.rect(4, 4, 1, 2, INK);
      p.rect(9, 4, 1, 2, INK);
      p.rect(2, 7, 1, 5, INK);
      p.rect(3, 14, 8, 1, INK);
      break;
    case "rod":
      for (let i = 0; i < 20; i++) {
        p.px(2 + i, 21 - i, i < 5 ? "#7a5236" : i % 5 === 0 ? "#8a6a3a" : "#c89a62");
        if (i < 5) p.px(3 + i, 21 - i, "#5a3a24");
      }
      for (let y = 3; y < 14; y++) p.px(22, y, "#e8eef5");
      break;
    case "bobber":
      p.rect(6, 6, 4, 3, "#e1483a");
      p.rect(6, 9, 4, 2, "#fbf6ec");
      p.px(7, 6, "#ff9a8a");
      p.rect(7, 4, 2, 2, INK);
      p.rect(6, 11, 4, 1, INK);
      break;
    case "book":
      p.rect(2, 4, 12, 9, INK);
      p.rect(3, 5, 4, 7, "#fbf6ec");
      p.rect(9, 5, 4, 7, "#efe3c6");
      p.rect(7, 4, 2, 9, "#7a5236");
      p.rect(4, 7, 2, 1, "#8c8c96");
      p.rect(10, 7, 2, 1, "#8c8c96");
      p.rect(4, 9, 2, 1, "#8c8c96");
      break;
    case "broom":
      for (let i = 0; i < 9; i++) {
        p.px(10 - Math.floor(i / 2), 1 + i, "#a07a52");
        p.px(11 - Math.floor(i / 2), 1 + i, "#7a5236");
      }
      p.rect(3, 10, 7, 4, "#e8c46a");
      p.rect(3, 13, 7, 2, "#c89a3a");
      p.rect(2, 11, 1, 3, INK);
      p.rect(10, 11, 1, 3, INK);
      p.rect(3, 15, 7, 1, INK);
      break;
    case "fishCatch":
      p.rect(4, 5, 8, 5, "#7fb6e0");
      p.rect(5, 4, 6, 1, "#cfe8ff");
      p.rect(5, 10, 6, 1, "#5d8fc0");
      p.rect(12, 4, 2, 2, "#5d8fc0");
      p.rect(12, 9, 2, 2, "#5d8fc0");
      p.rect(11, 6, 1, 3, "#5d8fc0");
      p.px(5, 6, INK);
      p.px(8, 8, "#e9f6ff");
      p.outline(INK);
      break;
    case "drop":
      p.rect(7, 3, 2, 2, "#9fd6ff");
      p.rect(6, 5, 4, 3, "#6cb4ee");
      p.rect(5, 8, 6, 3, "#3d86c6");
      p.px(7, 6, "#e9f6ff");
      p.outline("#244a7a");
      break;
    case "star":
      p.rect(7, 3, 2, 9, "#ffe08a");
      p.rect(4, 6, 8, 3, "#ffe08a");
      p.rect(7, 5, 2, 4, "#fff6d0");
      p.outline("#9a6a1c");
      break;
    case "dumbbell":
      p.rect(1, 7, 3, 6, INK);
      p.rect(2, 8, 1, 4, "#5d5f6b");
      p.rect(12, 7, 3, 6, INK);
      p.rect(13, 8, 1, 4, "#5d5f6b");
      p.rect(4, 9, 8, 2, "#aab0ba");
      p.rect(4, 9, 8, 1, "#dce3ec");
      break;
    case "cup":
      p.rect(4, 6, 7, 7, "#fbf6ec");
      p.rect(11, 7, 2, 4, "#fbf6ec");
      p.px(11, 8, INK);
      p.rect(5, 6, 5, 2, "#a8723f");
      p.rect(4, 13, 7, 1, INK);
      p.outline(INK);
      break;
  }
  return p.toCanvas();
}

/** Pixel umbrella (26×20) held over a pet in the rain; colour varies per pet. */
export function paintUmbrella(hue: "red" | "yellow" | "teal"): HTMLCanvasElement {
  const pal = { red: ["#e2674f", "#b9473a", "#f59a7f"], yellow: ["#f2c94c", "#c99a2a", "#ffe08a"], teal: ["#4fa8a8", "#2f7f80", "#86d0c8"] }[hue];
  const p = new Painter(26, 20);
  // Canopy: wider scalloped dome so it stands cleanly above pet ears
  for (let y = 0; y < 9; y++) {
    const half = Math.round(Math.sqrt(Math.max(0, 81 - (9 - y) * (9 - y))) * 1.32);
    p.rect(13 - half, 2 + y, half * 2, 1, y < 3 ? pal[2] : pal[0]);
  }
  for (let x = 2; x < 24; x += 5) p.rect(x, 11, 4, 1, pal[1]);
  // Panel seams
  p.rect(7, 4, 1, 7, pal[1]);
  p.rect(13, 2, 1, 9, pal[1]);
  p.rect(18, 4, 1, 7, pal[1]);
  p.rect(12, 1, 2, 1, INK);
  // Handle
  p.rect(13, 12, 1, 6, "#5a3a24");
  p.rect(11, 18, 2, 1, "#5a3a24");
  p.outline(INK);
  return p.toCanvas();
}

export const BUBBLE_FONT_PX = 12;
export const BUBBLE_LINE_HEIGHT = 16;
export const BUBBLE_GLYPH_ASCENT = 11;
export const BUBBLE_GLYPH_DESCENT = 2;
export const BUBBLE_PAD_X = 8;
export const BUBBLE_PAD_TOP = 5;
export const BUBBLE_PAD_BOTTOM = 6;
export const BUBBLE_MAX_LINE_PX = 168;

let pixelFontVersion = 0;
let loadedDirectFace = false;
let fontLoadPromise: Promise<void> | null = null;

/** Current monotonic counter bumped once Galmuri11 webfont resolves so active bubbles repaint cleanly. */
export function getPixelFontVersion(): number {
  return pixelFontVersion;
}

/** Resolve the live Next.js local Galmuri11 family (via CSS var) before falling back to system Korean fonts. */
export function resolvePixelFontFamily(): string {
  if (typeof window !== "undefined" && typeof document !== "undefined" && document.body && typeof getComputedStyle === "function") {
    const varFamily = getComputedStyle(document.body).getPropertyValue("--font-galmuri11").trim();
    if (varFamily) {
      return loadedDirectFace
        ? `'Galmuri11', ${varFamily}, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif`
        : `${varFamily}, 'Galmuri11', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif`;
    }
  }
  return `'Galmuri11', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif`;
}

/** Regular 400 weight at Galmuri11 native grid step avoids synthetic bold horizontal smearing. */
export function buildBubbleFont(sizePx = BUBBLE_FONT_PX): string {
  return `400 ${sizePx}px ${resolvePixelFontFamily()}`;
}

/** Preload Galmuri11 Hangul glyphs (via next/font var or direct WOFF2 FontFace) and trigger one repaint when ready. */
export function ensurePixelFontLoaded(): Promise<void> {
  if (typeof document === "undefined" || !("fonts" in document)) return Promise.resolve();
  if (fontLoadPromise) return fontLoadPromise;
  const fonts = document.fonts;
  const sample = "한글의외장딱화궤";
  const primary = resolvePixelFontFamily().split(",")[0]?.trim() || "Galmuri11";
  const needDirectLoad = async (): Promise<boolean> => {
    try {
      const loaded = await fonts.load(`400 ${BUBBLE_FONT_PX}px ${primary}`, sample);
      if (loaded.length > 0 && loaded.some((f) => f.status === "loaded")) return false;
    } catch {
      // fall through to direct FontFace load
    }
    return true;
  };
  fontLoadPromise = (async () => {
    const missing = await needDirectLoad();
    let changed = false;
    if (!missing) {
      changed = true;
    } else if (typeof FontFace !== "undefined") {
      try {
        const direct = new FontFace("Galmuri11", "url(/fonts/Galmuri11.woff2)", { weight: "400", style: "normal" });
        const loaded = await direct.load();
        fonts.add(loaded);
        loadedDirectFace = true;
        changed = true;
      } catch {
        // offline or missing static asset — leave fallback
      }
    }
    try {
      await fonts.ready;
    } catch {
      // ignore
    }
    if (changed) pixelFontVersion++;
  })();
  return fontLoadPromise;
}

/** Wrap Korean lines to fit within `maxLinePx` without horizontal squishing, capped at `maxLines`. */
export function wrapBubbleLines(
  rawText: string,
  measureWidth: (s: string) => number,
  maxLinePx = BUBBLE_MAX_LINE_PX,
  maxLines = 3
): string[] {
  const clean = rawText.replace(/\s+/g, " ").trim();
  if (!clean) return [""];
  const words = clean.split(" ");
  const lines: string[] = [];
  let cur = "";
  let truncated = false;

  const pushLine = (line: string): boolean => {
    if (lines.length < maxLines) {
      lines.push(line);
      return true;
    }
    truncated = true;
    return false;
  };

  for (let wi = 0; wi < words.length; wi++) {
    const word = words[wi];
    const cand = cur ? `${cur} ${word}` : word;
    if (measureWidth(cand) <= maxLinePx) {
      cur = cand;
      continue;
    }
    if (cur) {
      if (!pushLine(cur)) break;
      cur = "";
    }
    if (measureWidth(word) <= maxLinePx) {
      cur = word;
      continue;
    }
    // Break long unbroken token cleanly at character boundaries
    let piece = "";
    for (const ch of word) {
      const next = piece + ch;
      if (piece && measureWidth(next) > maxLinePx) {
        if (!pushLine(piece)) {
          cur = "";
          break;
        }
        piece = ch;
      } else {
        piece = next;
      }
    }
    if (truncated) break;
    cur = piece;
  }
  if (!truncated && cur && !pushLine(cur)) {
    truncated = true;
  }
  if (!lines.length) lines.push(clean.slice(0, 1));
  if (truncated) {
    const lastIdx = lines.length - 1;
    let last = lines[lastIdx];
    while (last.length > 1 && measureWidth(`${last}…`) > maxLinePx) {
      last = last.slice(0, -1);
    }
    lines[lastIdx] = `${last}…`;
  }
  return lines;
}

function paintCrispTextLines(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  lineWidths: number[],
  w: number,
  h: number,
  baseline0: number,
  inkHex: string,
  font: string
): void {
  const textCv = document.createElement("canvas");
  textCv.width = w;
  textCv.height = h;
  const tctx = textCv.getContext("2d");
  if (!tctx || typeof tctx.getImageData !== "function" || typeof ctx.getImageData !== "function") {
    ctx.font = font;
    ctx.fillStyle = inkHex;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    for (let i = 0; i < lines.length; i++) {
      const lx = Math.max(BUBBLE_PAD_X, Math.floor((w - lineWidths[i]) / 2));
      const ly = baseline0 + i * BUBBLE_LINE_HEIGHT;
      ctx.fillText(lines[i], lx, ly);
    }
    return;
  }
  tctx.imageSmoothingEnabled = false;
  tctx.font = font;
  tctx.fillStyle = inkHex;
  tctx.textAlign = "left";
  tctx.textBaseline = "alphabetic";
  for (let i = 0; i < lines.length; i++) {
    const lx = Math.max(BUBBLE_PAD_X, Math.floor((w - lineWidths[i]) / 2));
    const ly = baseline0 + i * BUBBLE_LINE_HEIGHT;
    tctx.fillText(lines[i], lx, ly);
  }
  const src = tctx.getImageData(0, 0, w, h).data;
  const dstImg = ctx.getImageData(0, 0, w, h);
  const dst = dstImg.data;
  const r = Number.parseInt(inkHex.slice(1, 3), 16);
  const g = Number.parseInt(inkHex.slice(3, 5), 16);
  const b = Number.parseInt(inkHex.slice(5, 7), 16);
  for (let i = 0; i < dst.length; i += 4) {
    if (src[i + 3] >= 96) {
      dst[i] = r;
      dst[i + 1] = g;
      dst[i + 2] = b;
      dst[i + 3] = 255;
    }
  }
  ctx.putImageData(dstImg, 0, 0);
}

function makeBubbleMeasure(ctx: CanvasRenderingContext2D, font: string): (s: string) => number {
  ctx.font = font;
  return (s: string): number => {
    if (typeof ctx.measureText === "function") {
      const measured = ctx.measureText(s)?.width;
      if (typeof measured === "number" && Number.isFinite(measured)) return measured;
    }
    return s.length * BUBBLE_FONT_PX;
  };
}

/** Crisp cream speech bubble for pet-to-pet dialogueLine ping-pong. */
export function paintDialogueBubble(text: string, maxLinePx = BUBBLE_MAX_LINE_PX): HTMLCanvasElement {
  void ensurePixelFontLoaded();
  const cv = document.createElement("canvas");
  const ctx = cv.getContext("2d")!;
  const font = buildBubbleFont();
  const measureWidth = makeBubbleMeasure(ctx, font);
  const lines = wrapBubbleLines(text, measureWidth, maxLinePx, 3);
  const lineWidths = lines.map((line) => Math.max(1, Math.ceil(measureWidth(line))));
  const maxLineW = Math.max(24, ...lineWidths);
  const rawW = maxLineW + BUBBLE_PAD_X * 2 + 2;
  const w = rawW % 2 === 0 ? rawW : rawW + 1;
  const boxH = BUBBLE_PAD_TOP + BUBBLE_GLYPH_ASCENT + (lines.length - 1) * BUBBLE_LINE_HEIGHT + 7;
  const h = boxH + 6;
  cv.width = w;
  cv.height = h;
  ctx.imageSmoothingEnabled = false;
  // Crisp airtight pixel border + cream body
  ctx.fillStyle = INK;
  ctx.fillRect(2, 0, w - 4, boxH);
  ctx.fillRect(1, 1, w - 2, boxH - 2);
  ctx.fillRect(0, 2, w, boxH - 4);
  ctx.fillStyle = "#fffaf0";
  ctx.fillRect(2, 1, w - 4, boxH - 2);
  ctx.fillRect(1, 2, w - 2, boxH - 4);
  // Subtle warm bottom lip strictly below descenders
  ctx.fillStyle = "#f2e7d2";
  ctx.fillRect(2, boxH - 3, w - 4, 2);
  // Bottom-center tail
  const mx = w / 2;
  ctx.fillStyle = INK;
  ctx.fillRect(mx - 3, boxH, 6, 2);
  ctx.fillRect(mx - 2, boxH + 2, 4, 2);
  ctx.fillRect(mx - 1, boxH + 4, 2, 2);
  ctx.fillStyle = "#fffaf0";
  ctx.fillRect(mx - 2, boxH - 1, 4, 2);
  ctx.fillRect(mx - 1, boxH + 1, 2, 2);
  paintCrispTextLines(ctx, lines, lineWidths, w, h, BUBBLE_PAD_TOP + BUBBLE_GLYPH_ASCENT, "#2a2230", font);
  return cv;
}

/** Cloud-shaped thought bubble with crisp Galmuri11 Korean text wrapped onto integer pixels. */
export function paintThought(text: string, maxLinePx = BUBBLE_MAX_LINE_PX): HTMLCanvasElement {
  void ensurePixelFontLoaded();
  const cv = document.createElement("canvas");
  const ctx = cv.getContext("2d")!;
  const font = buildBubbleFont();
  const measureWidth = makeBubbleMeasure(ctx, font);
  const lines = wrapBubbleLines(text, measureWidth, maxLinePx, 3);
  const lineWidths = lines.map((line) => Math.max(1, Math.ceil(measureWidth(line))));
  const maxLineW = Math.max(24, ...lineWidths);
  const rawW = maxLineW + BUBBLE_PAD_X * 2 + 2;
  const w = rawW % 2 === 0 ? rawW : rawW + 1;
  const boxH = BUBBLE_PAD_TOP + BUBBLE_GLYPH_ASCENT + (lines.length - 1) * BUBBLE_LINE_HEIGHT + BUBBLE_PAD_BOTTOM;
  const h = boxH + 6;
  cv.width = w;
  cv.height = h;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = INK;
  ctx.fillRect(3, 0, w - 6, boxH);
  ctx.fillRect(2, 1, w - 4, boxH - 2);
  ctx.fillRect(1, 2, w - 2, boxH - 4);
  ctx.fillRect(0, 4, w, Math.max(2, boxH - 8));
  ctx.fillStyle = "#f4f0ff";
  ctx.fillRect(3, 1, w - 6, boxH - 2);
  ctx.fillRect(2, 2, w - 4, boxH - 4);
  ctx.fillRect(1, 4, w - 2, Math.max(2, boxH - 8));
  // trailing thought dots below cloud box
  ctx.fillStyle = INK;
  ctx.fillRect(5, boxH + 1, 3, 3);
  ctx.fillRect(2, boxH + 4, 2, 2);
  ctx.fillStyle = "#f4f0ff";
  ctx.fillRect(6, boxH + 2, 1, 1);
  paintCrispTextLines(ctx, lines, lineWidths, w, h, BUBBLE_PAD_TOP + BUBBLE_GLYPH_ASCENT, "#2a2230", font);
  return cv;
}

export function nearestTexture(cv: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const EMOTES = new Set<string>(["food", "book", "zzz", "star", "heart", "music", "leaf", "fish", "sparkle", "sweat", "dots"]);
export function toEmoteId(v: string | null | undefined): EmoteId | null {
  return v && EMOTES.has(v) ? (v as EmoteId) : null;
}
