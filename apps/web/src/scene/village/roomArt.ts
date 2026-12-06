/** Pixel textures for the themed rooms (16 px per world unit). */
import { Painter, PAL, rng } from "./pixelArt";


export function paintConstellationWall(): HTMLCanvasElement {
  const p = new Painter(32, 32);
  const r = rng(77);
  p.rect(0, 0, 32, 32, "#27305f");
  for (let i = 0; i < 40; i++) p.px(Math.floor(r() * 32), Math.floor(r() * 32), r() < 0.5 ? "#2f3a70" : "#222a55");
  // faint stars
  for (let i = 0; i < 10; i++) p.px(Math.floor(r() * 32), Math.floor(r() * 32), "#6f7fc0");
  // a little constellation (dipper-like, original arrangement)
  const pts: [number, number][] = [
    [4, 6],
    [10, 4],
    [15, 8],
    [21, 7],
    [24, 13],
    [19, 17],
  ];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let k = 1; k < n; k += 2) p.px(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n, "#4d5aa0");
  }
  for (const [x, y] of pts) {
    p.px(x, y, "#ffe9a0");
    p.px(x - 1, y, "#8e9be0");
    p.px(x + 1, y, "#8e9be0");
    p.px(x, y - 1, "#8e9be0");
    p.px(x, y + 1, "#8e9be0");
  }
  // crescent
  p.disc(8, 24, 3, "#f4e7b0");
  p.disc(9.5, 23, 2.6, "#27305f");
  return p.toCanvas();
}

export function paintTileWall(): HTMLCanvasElement {
  const p = new Painter(16, 16);
  p.rect(0, 0, 16, 16, "#d9d2c2");
  for (let ty = 0; ty < 4; ty++)
    for (let tx = 0; tx < 4; tx++) {
      const c = (tx + ty) % 3 === 0 ? "#bfe0d2" : "#f3efe6";
      p.rect(tx * 4, ty * 4, 3, 3, c);
      p.px(tx * 4, ty * 4, "#ffffff");
    }
  return p.toCanvas();
}

export function paintCreamWall(): HTMLCanvasElement {
  const p = new Painter(16, 16);
  const r = rng(9);
  p.rect(0, 0, 16, 16, "#f3e4c4");
  for (let i = 0; i < 14; i++) p.px(Math.floor(r() * 16), Math.floor(r() * 16), r() < 0.5 ? "#ead6b0" : "#f8ecd2");
  // little lemon pattern
  p.rect(4, 4, 2, 2, "#f2c94c");
  p.px(6, 4, "#7fb36a");
  p.rect(12, 12, 2, 2, "#f2c94c");
  p.px(14, 12, "#7fb36a");
  return p.toCanvas();
}

export function paintChecker(a: string, b: string): HTMLCanvasElement {
  const p = new Painter(16, 16);
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) p.rect(x * 8, y * 8, 8, 8, (x + y) % 2 ? a : b);
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) p.rect(x * 8, y * 8, 8, 1, "#ffffff", 60);
  return p.toCanvas();
}

export function paintPlanksTinted(base: string[]): HTMLCanvasElement {
  const p = new Painter(16, 16);
  const r = rng(3);
  for (let row = 0; row < 4; row++) {
    const y = row * 4;
    p.rect(0, y, 16, 4, base[2]);
    p.rect(0, y, 16, 1, base[3]);
    p.rect(0, y + 3, 16, 1, base[0]);
    const seam = (row * 7 + 3) % 16;
    p.rect(seam, y, 1, 4, base[0]);
    p.px(Math.floor(r() * 16), y + 2, base[1]);
  }
  return p.toCanvas();
}

/** Weather room wallpaper (32 px): pale sky with little pixel clouds and raindrops. */
export function paintSkyWall(): HTMLCanvasElement {
  const p = new Painter(32, 32);
  const r = rng(31);
  p.rect(0, 0, 32, 32, "#cfe6f5");
  for (let i = 0; i < 30; i++) p.px(Math.floor(r() * 32), Math.floor(r() * 32), r() < 0.5 ? "#c3ddef" : "#dbeefa");
  const cloud = (x: number, y: number) => {
    p.rect(x + 1, y, 4, 1, "#ffffff");
    p.rect(x, y + 1, 7, 2, "#ffffff");
    p.rect(x, y + 3, 7, 1, "#e3eef7");
  };
  cloud(3, 4);
  cloud(19, 17);
  for (const [x, y] of [
    [24, 5],
    [7, 20],
    [14, 27],
  ]) {
    p.px(x, y, "#7fb6e0");
    p.px(x, y + 1, "#5d9bd0");
  }
  return p.toCanvas();
}

/** Rain on glass: a tileable 16×32 pattern of short streaks and beads. */
export function paintRainGlass(): HTMLCanvasElement {
  const p = new Painter(16, 32);
  const r = rng(77);
  for (let i = 0; i < 9; i++) {
    const x = Math.floor(r() * 16);
    const y = Math.floor(r() * 32);
    const len = 2 + Math.floor(r() * 4);
    for (let k = 0; k < len; k++) p.px(x, (y + k) % 32, "#e6f3ff", 170);
    p.px(x, (y + len) % 32, "#ffffff", 220);
  }
  return p.toCanvas();
}

/** Snow outside the window: a tileable 16×16 flake pattern. */
export function paintSnowGlass(): HTMLCanvasElement {
  const p = new Painter(16, 16);
  const r = rng(91);
  for (let i = 0; i < 10; i++) p.px(Math.floor(r() * 16), Math.floor(r() * 16), "#ffffff", 230);
  return p.toCanvas();
}

export function paintDrawers(): HTMLCanvasElement {
  const p = new Painter(16, 16);
  p.rect(0, 0, 16, 16, "#8fbfa8");
  p.rect(1, 1, 14, 6, "#a6d1bc");
  p.rect(1, 9, 14, 6, "#a6d1bc");
  p.rect(6, 3, 4, 1, PAL.brass[2]);
  p.rect(6, 11, 4, 1, PAL.brass[2]);
  p.rect(0, 8, 16, 1, "#6f9c86");
  return p.toCanvas();
}

/** 텃밭 부엌 (`theme_kitchen`): warm herb-wainscot + terracotta tile trim (32 px). */
export function paintKitchenWall(): HTMLCanvasElement {
  const p = new Painter(32, 32);
  p.rect(0, 0, 32, 32, "#f5e9d2");
  for (let ty = 0; ty < 4; ty++) {
    for (let tx = 0; tx < 8; tx++) {
      const tileCol = (tx + ty) % 3 === 0 ? "#eddcc0" : "#f9f1df";
      p.rect(tx * 4, ty * 4, 3, 3, tileCol);
    }
  }
  // hanging rosemary / basil herbs on wall pegs
  p.rect(0, 16, 32, 1, "#b88a5a");
  for (const hx of [5, 19]) {
    p.rect(hx, 15, 2, 2, "#8c5c38");
    p.rect(hx - 1, 18, 4, 5, "#68a862");
    p.rect(hx, 19, 2, 4, "#85c278");
    p.rect(hx - 2, 20, 1, 3, "#4e8a4a");
  }
  // warm wood dado band
  p.rect(0, 26, 32, 6, "#c98b58");
  p.rect(0, 26, 32, 1, "#9e6b43");
  return p.toCanvas();
}

/** 유리 온실 관측실 (`theme_greenhouse`): airy glasshouse panes + sage lattice mullions (32 px). */
export function paintGreenhouseWall(): HTMLCanvasElement {
  const p = new Painter(32, 32);
  p.rect(0, 0, 32, 32, "#d8f0ec");
  // sunlit glass panes with diagonal glint
  p.rect(1, 1, 14, 24, "#e6f7f5");
  p.rect(17, 1, 14, 24, "#e6f7f5");
  p.rect(4, 4, 3, 2, "#ffffff");
  p.rect(20, 7, 4, 2, "#ffffff");
  p.rect(8, 12, 2, 2, "#ffffff");
  // dark sage metal mullion frame
  p.rect(0, 0, 32, 1, "#5c8c7c");
  p.rect(0, 25, 32, 7, "#6fa390");
  p.rect(0, 25, 32, 1, "#4a7566");
  p.rect(15, 0, 2, 25, "#5c8c7c");
  p.rect(0, 0, 1, 25, "#5c8c7c");
  p.rect(31, 0, 1, 25, "#5c8c7c");
  // small hanging vine leaf clusters
  p.rect(2, 2, 5, 3, "#5ea368");
  p.rect(24, 3, 6, 3, "#72b876");
  return p.toCanvas();
}

/** 온실 바닥 (`theme_greenhouse`): pale cedar planks with soft moss tile seam (16 px). */
export function paintGreenhouseFloor(): HTMLCanvasElement {
  return paintPlanksTinted(["#829c82", "#9bb597", "#b7ccb0", "#cfe0c8"]);
}

