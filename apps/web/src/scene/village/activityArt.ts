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

/** Props are painted on 12×12 (or rod 16×16) grids; bottom-centre is the anchor. */
export function paintProp(id: PropId): HTMLCanvasElement {
  const p = new Painter(id === "rod" ? 22 : 12, id === "rod" ? 22 : 12);
  switch (id) {
    case "bowl":
      p.rect(3, 4, 6, 2, "#fbf6ec");
      p.px(4, 3, "#fbf6ec");
      p.px(7, 3, "#fbf6ec");
      p.px(6, 3, "#e8a040");
      p.rect(2, 6, 8, 1, INK);
      p.rect(2, 7, 8, 2, "#e2674f");
      p.rect(3, 9, 6, 1, "#b9473a");
      p.rect(4, 10, 4, 1, INK);
      break;
    case "pan":
      p.rect(1, 7, 7, 1, INK);
      p.rect(1, 8, 7, 2, "#3a3a44");
      p.rect(2, 10, 5, 1, INK);
      p.rect(8, 8, 4, 1, "#7a5236");
      p.rect(2, 6, 2, 1, "#f2c94c");
      p.rect(5, 6, 2, 1, "#7fbf5a");
      break;
    case "can":
      p.rect(2, 5, 6, 6, "#5fa8c8");
      p.rect(2, 5, 6, 1, "#8fd0e8");
      p.rect(8, 6, 3, 1, "#5fa8c8");
      p.px(10, 5, "#5fa8c8");
      p.rect(3, 3, 4, 1, INK);
      p.px(3, 4, INK);
      p.px(6, 4, INK);
      p.rect(2, 11, 6, 1, INK);
      break;
    case "rod":
      // long bamboo rod with a darker grip and a line dropping from the tip
      for (let i = 0; i < 18; i++) {
        p.px(2 + i, 20 - i, i < 4 ? "#7a5236" : i % 5 === 0 ? "#8a6a3a" : "#c89a62");
        if (i < 4) p.px(3 + i, 20 - i, "#5a3a24");
      }
      for (let y = 3; y < 12; y++) p.px(20, y, "#e8eef5");
      break;
    case "bobber":
      p.rect(5, 6, 2, 2, "#e1483a");
      p.rect(5, 8, 2, 1, "#fbf6ec");
      p.px(5, 5, INK);
      break;
    case "book":
      p.rect(2, 4, 8, 6, INK);
      p.rect(3, 5, 3, 4, "#fbf6ec");
      p.rect(6, 5, 3, 4, "#efe3c6");
      p.rect(6, 4, 1, 6, "#7a5236");
      p.rect(3, 6, 2, 1, "#8c8c96");
      p.rect(7, 6, 2, 1, "#8c8c96");
      break;
    case "broom":
      for (let i = 0; i < 7; i++) p.px(8 - Math.floor(i / 2), 1 + i, "#a07a52");
      p.rect(2, 8, 5, 3, "#e8c46a");
      p.rect(2, 10, 5, 1, "#c89a3a");
      break;
    case "fishCatch":
      p.rect(3, 4, 6, 4, "#7fb6e0");
      p.rect(4, 3, 4, 1, "#7fb6e0");
      p.rect(4, 8, 4, 1, "#7fb6e0");
      p.rect(9, 3, 2, 1, "#5d8fc0");
      p.rect(9, 7, 2, 1, "#5d8fc0");
      p.rect(9, 4, 1, 3, "#5d8fc0");
      p.px(4, 5, INK);
      p.px(6, 6, "#e9f6ff");
      break;
    case "drop":
      p.px(6, 4, "#9fd6ff");
      p.rect(5, 5, 3, 2, "#6cb4ee");
      break;
    case "star":
      p.px(6, 3, "#fff6d0");
      p.rect(5, 4, 3, 1, "#ffe08a");
      p.px(6, 5, "#fff6d0");
      break;
    case "dumbbell":
      p.rect(1, 6, 2, 4, INK);
      p.rect(9, 6, 2, 4, INK);
      p.rect(3, 7, 6, 2, "#8c8c96");
      break;
    case "cup":
      p.rect(3, 5, 5, 5, "#fbf6ec");
      p.rect(8, 6, 2, 2, "#fbf6ec");
      p.rect(4, 5, 3, 1, "#a8723f");
      p.rect(3, 10, 5, 1, INK);
      break;
  }
  return p.toCanvas();
}

/** Tiny pixel umbrella (18×14) held over a pet in the rain; colour varies per pet. */
export function paintUmbrella(hue: "red" | "yellow" | "teal"): HTMLCanvasElement {
  const pal = { red: ["#e2674f", "#b9473a", "#f59a7f"], yellow: ["#f2c94c", "#c99a2a", "#ffe08a"], teal: ["#4fa8a8", "#2f7f80", "#86d0c8"] }[hue];
  const p = new Painter(18, 14);
  // canopy: a scalloped dome
  for (let y = 0; y < 6; y++) {
    const half = Math.round(Math.sqrt(Math.max(0, 36 - (6 - y) * (6 - y))) * 1.4);
    p.rect(9 - half, 1 + y, half * 2, 1, y < 2 ? pal[2] : pal[0]);
  }
  for (let x = 1; x < 17; x += 4) p.rect(x, 7, 3, 1, pal[1]);
  // panel seams
  p.rect(5, 2, 1, 5, pal[1]);
  p.rect(12, 2, 1, 5, pal[1]);
  p.px(9, 0, INK);
  // handle
  p.rect(9, 8, 1, 5, "#5a3a24");
  p.px(8, 13, "#5a3a24");
  p.outline(INK);
  return p.toCanvas();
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
