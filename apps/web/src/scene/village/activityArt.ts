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

/** Crisp cream speech bubble for pet-to-pet dialogueLine ping-pong. */
export function paintDialogueBubble(text: string): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  const ctx = cv.getContext("2d")!;
  const font = "bold 11px 'Galmuri11', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
  ctx.font = font;
  const tw = Math.min(168, Math.max(24, Math.ceil(ctx.measureText(text).width)));
  const w = tw + 16;
  const h = 25;
  cv.width = w;
  cv.height = h;
  ctx.imageSmoothingEnabled = false;
  // Crisp pixel border + cream body
  ctx.fillStyle = INK;
  ctx.fillRect(2, 0, w - 4, 19);
  ctx.fillRect(0, 2, w, 15);
  ctx.fillStyle = "#fffaf0";
  ctx.fillRect(2, 1, w - 4, 17);
  ctx.fillRect(1, 2, w - 2, 15);
  // Subtle warm bottom lip inside bubble
  ctx.fillStyle = "#f2e7d2";
  ctx.fillRect(2, 16, w - 4, 2);
  // Bottom-center tail
  const mx = Math.floor(w / 2);
  ctx.fillStyle = INK;
  ctx.fillRect(mx - 3, 19, 6, 2);
  ctx.fillRect(mx - 2, 21, 4, 2);
  ctx.fillRect(mx - 1, 23, 2, 2);
  ctx.fillStyle = "#fffaf0";
  ctx.fillRect(mx - 2, 18, 4, 2);
  ctx.fillRect(mx - 1, 20, 2, 2);
  ctx.font = font;
  ctx.fillStyle = "#2a2230";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, 9.5, tw);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    if (d[i] < 0xe0 && d[i] > 0x2a) {
      const ink = d[i] < 0x98;
      d[i] = ink ? 0x2a : 0xff;
      d[i + 1] = ink ? 0x22 : 0xfa;
      d[i + 2] = ink ? 0x30 : 0xf0;
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

/** Cloud-shaped thought bubble with a one-line Korean thought (crisp, binarised text). */
export function paintThought(text: string): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  const ctx = cv.getContext("2d")!;
  const font = "11px 'Galmuri11', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
  ctx.font = font;
  const tw = Math.min(150, Math.ceil(ctx.measureText(text).width));
  const w = tw + 16;
  const h = 24;
  cv.width = w;
  cv.height = h;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = INK;
  ctx.fillRect(3, 0, w - 6, 18);
  ctx.fillRect(1, 2, w - 2, 14);
  ctx.fillRect(0, 4, w, 10);
  ctx.fillStyle = "#f4f0ff";
  ctx.fillRect(3, 1, w - 6, 16);
  ctx.fillRect(1, 4, w - 2, 10);
  // trailing thought dots
  ctx.fillStyle = INK;
  ctx.fillRect(5, 19, 3, 3);
  ctx.fillRect(2, 22, 2, 2);
  ctx.fillStyle = "#f4f0ff";
  ctx.fillRect(6, 20, 1, 1);
  ctx.font = font;
  ctx.fillStyle = "#3a2e4a";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 8, 9.5, tw);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    // binarise anti-aliased glyph pixels against the bubble fill
    if (d[i] < 0xd0 && d[i] > 0x3a) {
      const ink = d[i] < 0x98;
      d[i] = ink ? 0x3a : 0xf4;
      d[i + 1] = ink ? 0x2e : 0xf0;
      d[i + 2] = ink ? 0x4a : 0xff;
    }
  }
  ctx.putImageData(img, 0, 0);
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
