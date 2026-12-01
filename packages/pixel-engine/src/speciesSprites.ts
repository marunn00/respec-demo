import { FIXED_SWATCHES, type PetPalette, type Rgba } from "./palettes";
import { accentRamp, bodyRamp, PixelGrid, type ShadeRamp } from "./primitives";
import type { FacingView, FormStage, SpeciesId } from "./types";

export interface DirectionalAnchors {
  headX: number;
  headTopY: number;
  eyeY: number;
  leftEyeX: number;
  rightEyeX: number;
  sideEyeX: number;
  sideEyeY: number;
  mouthX: number;
  mouthY: number;
  cheekY: number;
  shoulderY: number;
  backX: number;
  backY: number;
  tailX: number;
  tailY: number;
  hovering?: boolean;
}

export interface FrameMotion {
  bodyDx: number;
  bodyDy: number;
  headDy: number;
  legStride: -1 | 0 | 1;
  tailDx: number;
  tailDy: number;
  eyeMode: "open" | "happy" | "rest" | "blink";
  mouthMode: "closed" | "open" | "smile";
  extraSparkle: number;
  sleepZPhase: number;
}

export interface SpeciesLayers {
  behindBody: PixelGrid;
  torso: PixelGrid;
  head: PixelGrid;
  frontOver: PixelGrid;
  anchors: DirectionalAnchors;
}

type Point = readonly [number, number];
type Paint = ShadeRamp | Rgba;

function ramp(paint: Paint): ShadeRamp {
  return "main" in paint ? paint : { light: paint, main: paint, shadow: paint };
}

// Coordinates are drawn at Form II size. Head and body grow around separate pivots.
class Brush {
  constructor(
    readonly grid: PixelGrid,
    readonly x: number,
    readonly y: number,
    readonly sx: number,
    readonly sy = sx
  ) {}

  oval(x: number, y: number, w: number, h: number, paint: Paint) {
    this.grid.fillShadedEllipse(
      this.x + x * this.sx,
      this.y + y * this.sy,
      w * Math.abs(this.sx),
      h * this.sy,
      ramp(paint),
      { dither: false }
    );
  }

  patch(points: readonly Point[], paint: Paint) {
    this.grid.fillShadedPolygon(
      points.map(([x, y]) => [this.x + x * this.sx, this.y + y * this.sy] as const),
      ramp(paint)
    );
  }

  stitch(x: number, y: number, endX: number, endY: number, color: Rgba) {
    this.grid.drawLine(
      this.x + x * this.sx,
      this.y + y * this.sy,
      this.x + endX * this.sx,
      this.y + endY * this.sy,
      color
    );
  }

  across(sign: number) {
    return new Brush(this.grid, this.x, this.y, sign * this.sx, this.sy);
  }
}

const gold = {
  light: FIXED_SWATCHES.goldLight,
  main: FIXED_SWATCHES.goldMain,
  shadow: FIXED_SWATCHES.goldShadow
};
const scarf = {
  light: FIXED_SWATCHES.capLight,
  main: FIXED_SWATCHES.kerchiefRed,
  shadow: FIXED_SWATCHES.ribbonShadow
};

function foxPlume(b: Brush, p: PetPalette) {
  b.patch(
    [
      [-4, 6],
      [-10, 8],
      [-17, 7],
      [-23, 3],
      [-26, -2],
      [-26, -10],
      [-24, -14],
      [-26, -18],
      [-22, -20],
      [-16, -20],
      [-12, -18],
      [-11, -14],
      [-14, -10],
      [-14, -5],
      [-9, -1],
      [-4, 0]
    ],
    bodyRamp(p)
  );
  b.patch(
    [
      [-26, -18],
      [-22, -20],
      [-16, -20],
      [-12, -18],
      [-11, -14],
      [-14, -10],
      [-16, -11],
      [-18, -7],
      [-20, -10],
      [-23, -9],
      [-23, -13],
      [-25, -12],
      [-24, -16]
    ],
    accentRamp(p)
  );
  b.stitch(-24, 0, -21, 4, p.bodyShadow);
}

function catTail(b: Brush, p: PetPalette, grand: boolean) {
  b.patch(
    [
      [4, 5],
      [10, 4],
      [15, 2],
      [17, -2],
      [17, -7],
      [15, -12],
      [15, -16],
      [17, -20],
      [20, -22],
      [23, -21],
      [24, -19],
      [22, -17],
      [19, -17],
      [18, -14],
      [20, -9],
      [21, -4],
      [20, 1],
      [17, 5],
      [12, 8],
      [6, 9]
    ],
    bodyRamp(p)
  );
  b.patch(
    [
      [15, -16],
      [17, -20],
      [20, -22],
      [23, -21],
      [23, -19],
      [20, -20],
      [18, -18],
      [17, -15]
    ],
    p.bodyLight
  );
  if (grand) {
    b.stitch(16, -13, 19, -15, p.bodyDeep);
    b.stitch(18, -9, 20, -10, p.bodyDeep);
  }
}

function shibaCurl(b: Brush, p: PetPalette) {
  b.oval(-10, 1, 6.7, 6.2, bodyRamp(p));
  b.oval(-12, 0, 3.8, 4.1, accentRamp(p));
  b.patch(
    [
      [-13, -2],
      [-10, -2],
      [-8, 0],
      [-9, 3],
      [-12, 4],
      [-11, 2],
      [-10, 1],
      [-11, 0],
      [-13, 0]
    ],
    p.bodyShadow
  );
}

function dragonWing(b: Brush, p: PetPalette, grand: boolean) {
  const tip = grand ? 25 : 23;
  b.patch(
    [
      [6, -1],
      [9, -8],
      [14, -13],
      [17, -15],
      [20, -13],
      [tip, -8],
      [tip + 1, -5],
      [tip - 2, -6],
      [tip - 4, -5],
      [tip - 5, -1],
      [tip - 8, -3],
      [12, -1],
      [11, 3],
      [8, 1],
      [6, 4]
    ],
    bodyRamp(p)
  );
  b.patch(
    [
      [10, -5],
      [16, -12],
      [18, -12],
      [tip - 1, -7],
      [tip - 3, -8],
      [tip - 5, -4],
      [tip - 8, -6],
      [12, -2]
    ],
    accentRamp(p)
  );
  b.stitch(17, -12, 15, -6, p.bodyShadow);
}

function tails(species: SpeciesId, b: Brush, p: PetPalette, form: FormStage, side: boolean) {
  switch (species) {
    case "fox":
      if (form === 3) {
        const plume = new Brush(b.grid, b.x, b.y + 2, -b.sx * 0.82, b.sy * 0.82);
        foxPlume(plume, p);
      }
      foxPlume(b, p);
      break;
    case "cat":
      catTail(b.across(side ? -1 : 1), p, form === 3);
      break;
    case "shiba":
      shibaCurl(form === 3 ? new Brush(b.grid, b.x, b.y - 2, b.sx * 1.2, b.sy * 1.2) : b, p);
      break;
    case "dragon":
      b.patch(
        [
          [-3, 6],
          [-10, 7],
          [-16, 5],
          [-20, 1],
          [-20, -4],
          [-18, -6],
          [-17, -3],
          [-15, 0],
          [-9, 2],
          [-3, 0]
        ],
        bodyRamp(p)
      );
      b.patch(
        [
          [-20, -4],
          [-18, -8],
          [-16, -6],
          [-17, -4],
          [-16, -2]
        ],
        gold
      );
      break;
  }
}

function ears(
  b: Brush,
  species: SpeciesId,
  p: PetPalette,
  back: boolean,
  side: boolean,
  form: FormStage
) {
  const coat = bodyRamp(p);
  // The silhouette of each ear, horn or fin carries through to the rear view.
  for (const sign of [-1, 1]) {
    let e = b.across(sign);
    if (side && sign > 0)
      e = new Brush(b.grid, b.x + 3 * b.sx, b.y + 1.5 * b.sy, b.sx * 0.52, b.sy * 0.88);
    if (species === "owl") {
      const h = form === 3 ? -16 : -13;
      e.patch(
        [
          [5, -8],
          [10, -10],
          [14, h],
          [14, -8],
          [12, -3]
        ],
        coat
      );
    } else if (species === "dragon") {
      e.patch(
        [
          [6, -8],
          [8, -12],
          [11, form === 3 ? -19 : -16],
          [13, -16],
          [13, -10],
          [10, -6]
        ],
        gold
      );
      e.patch(
        [
          [11, -6],
          [15, -9],
          [17, -8],
          [16, -3],
          [13, 0]
        ],
        coat
      );
    } else if (species === "spirit") {
      e.patch(
        [
          [6, -6],
          [10, -9],
          [16, -14],
          [16, -9],
          [14, -4],
          [11, -1]
        ],
        coat
      );
      if (!back) e.stitch(10, -6, 14, -10, p.accentLight);
    } else {
      const tip = species === "fox" ? 14 : species === "cat" ? 12 : 11;
      const height = (species === "fox" ? -22 : species === "cat" ? -17 : -16) - (form === 3 ? 1 : 0);
      e.patch(
        [
          [4, -7],
          [5, -12],
          [tip - 2, height],
          [tip, height],
          [tip + 1, height + 5],
          [tip + 1, -8],
          [tip, -3],
          [8, -3]
        ],
        coat
      );
      if (!back && (!side || sign < 0)) {
        e.patch(
          [
            [7, -9],
            [tip - 1, height + 3],
            [tip, height + 6],
            [tip - 1, -8],
            [10, -6]
          ],
          species === "cat" ? p.blush : p.accentLight
        );
        if (species === "fox") e.stitch(tip - 1, height + 5, tip - 2, -11, p.blush);
      }
    }
  }
}

function halo(b: Brush, p: PetPalette, grand: boolean) {
  const w = Math.round((grand ? 10 : 8) * b.sx);
  const x = Math.round(b.x),
    y = Math.round(b.y - 18 * b.sy);
  // An integer aperture survives both the one-pixel outline and the baby scale.
  b.grid.drawLine(x - w + 2, y - 3, x + w - 2, y - 3, gold.light);
  b.grid.drawLine(x - w + 2, y + 3, x + w - 2, y + 3, gold.shadow);
  b.grid.drawLine(x - w + 2, y + 2, x + w - 2, y + 2, gold.main);
  for (const sign of [-1, 1]) {
    b.grid.drawLine(x + sign * (w - 2), y - 3, x + sign * w, y - 1, gold.main);
    b.grid.drawLine(x + sign * w, y - 1, x + sign * w, y + 1, gold.main);
    b.grid.drawLine(x + sign * w, y + 1, x + sign * (w - 2), y + 3, gold.shadow);
  }
  b.grid.drawLine(x - w + 3, y - 3, x - 1, y - 3, p.eyeWhite);
}

function headMarkings(b: Brush, species: SpeciesId, p: PetPalette, form: FormStage, side: boolean) {
  const cream = accentRamp(p);
  if (species === "fox" || species === "shiba") {
    // The scalloped cream marking follows the cheeks and folds under the chin.
    b.patch(
      [
        [-14, 2],
        [-11, 2],
        [-8, 4],
        [-5, 4],
        [-3, 2],
        [0, 2],
        [3, 2],
        [5, 4],
        [8, 4],
        [11, 2],
        [14, 2],
        [13, 5],
        [10, 8],
        [6, 10],
        [-1, 11],
        [-7, 10],
        [-12, 7]
      ],
      cream
    );
    if (species === "shiba") {
      for (const sign of [-1, 1]) b.oval(sign * 6, -4, 2, 1.25, p.accentLight);
    }
  } else if (species === "cat") {
    b.oval(side ? 10 : 0, 5, side ? 4.8 : 5.6, 3.5, cream);
    for (const i of [-1, 0, 1]) {
      const x = i * 4 + (side ? 2 : 0);
      b.stitch(x, -9, x - i, i === 0 ? -5 : -7, p.bodyShadow);
      b.stitch(x + 1, -9, x + 1, -8, p.bodyShadow);
    }
    for (const sign of side ? [-1] : [-1, 1]) {
      const cheek = b.across(sign);
      cheek.stitch(10, 4, 15, 3, p.bodyDeep);
      cheek.stitch(11, 6, 14, 7, p.bodyDeep);
    }
  } else if (species === "owl") {
    for (const sign of [-1, 1]) b.oval(sign * 6, 0, 6.9, 7.4, cream);
    b.patch(
      [
        [-7, 4],
        [-1, 1],
        [6, 4],
        [2, 8],
        [0, 10],
        [-3, 7]
      ],
      cream
    );
  } else if (species === "dragon") {
    b.patch(
      [
        [-2, -9],
        [0, -13],
        [2, -13],
        [3, -9],
        [1, -7]
      ],
      gold
    );
    if (form === 3) {
      b.stitch(-5, -8, -4, -10, p.accentLight);
      b.stitch(4, -8, 6, -10, p.accentLight);
    }
  } else {
    b.patch(
      [
        [-2, -6],
        [0, -9],
        [2, -6],
        [0, -3]
      ],
      gold
    );
  }
}

function portrait(b: Brush, species: SpeciesId, p: PetPalette, form: FormStage, view: FacingView) {
  const side = view === "side",
    back = view === "back";
  ears(b, species, p, back, side, form);
  if (form === 3 && (species === "cat" || species === "owl")) {
    b.patch(
      [
        [-5, -9],
        [-4, -12],
        [-1, -11],
        [1, -15],
        [3, -13],
        [4, -9]
      ],
      bodyRamp(p)
    );
  }
  const coat = bodyRamp(p);
  const furry = species === "fox" || species === "cat";
  const width = species === "owl" ? 14 : species === "shiba" ? 14.9 : 14.2;
  b.oval(0, 0, width, 11.4, coat);
  if (furry) {
    for (const sign of [-1, 1]) {
      const e = b.across(sign);
      e.patch(
        [
          [10, -2],
          [13, -2],
          [15, 1],
          [14, 2],
          [16, 4],
          [13, 6],
          [9, 7]
        ],
        species === "fox" && !back ? accentRamp(p) : coat
      );
    }
  }
  if (side) {
    if (species === "owl") {
      b.oval(6, 0, 7.3, 7.2, accentRamp(p));
    } else if (species === "shiba" || species === "fox") {
      b.oval(9, 4, 6, 4.2, accentRamp(p));
      if (species === "shiba") b.oval(6, -4, 2, 1.2, p.accentLight);
    } else headMarkings(b, species, p, form, true);
  } else if (!back) {
    headMarkings(b, species, p, form, false);
  } else if (species === "cat" || species === "owl") {
    for (const sign of [-1, 1]) {
      const e = b.across(sign);
      e.stitch(2, -7, 3, -4, p.bodyShadow);
      e.stitch(5, -6, 6, -4, p.bodyShadow);
    }
  }
  if (species === "spirit") halo(b, p, form === 3);
}

function breast(b: Brush, species: SpeciesId, p: PetPalette, side: boolean) {
  const cx = side ? 4 : 0,
    cream = accentRamp(p);
  if (species === "dragon") {
    b.oval(cx, 0, side ? 5 : 7.1, 8.7, cream);
    for (const y of [-3, 1, 5]) {
      const w = side ? 3 : 5;
      b.stitch(cx - w, y, cx - 1, y + 1, p.accentShadow);
      b.stitch(cx, y + 1, cx + w, y, p.accentShadow);
    }
  } else if (species === "owl") {
    b.oval(cx, 0, side ? 5 : 8, 8, cream);
    for (const [x, y] of [
      [-3, -2],
      [2, -3],
      [0, 1],
      [-3, 4],
      [3, 4]
    ]) {
      b.stitch(cx + x - 1, y, cx + x, y + 1, p.accentShadow);
      b.stitch(cx + x, y + 1, cx + x + 1, y, p.accentShadow);
    }
  } else if (species === "spirit") {
    b.patch(
      [
        [cx - 4, -5],
        [cx, -4],
        [cx + 4, -5],
        [cx + 2, -2],
        [cx, 0],
        [cx - 2, -2]
      ],
      gold
    );
  } else {
    b.oval(cx, 0, side ? 4.8 : 6.2, 7.8, cream);
    if (species === "fox") {
      b.patch(
        [
          [-8, -7],
          [-4, -9],
          [4, -9],
          [8, -7],
          [7, -2],
          [5, -3],
          [4, 2],
          [2, 1],
          [0, 5],
          [-2, 2],
          [-4, 2],
          [-5, -2],
          [-7, -1]
        ],
        cream
      );
    }
  }
}

function neckwear(b: Brush, species: SpeciesId, p: PetPalette, side: boolean, back: boolean) {
  if (species === "cat") {
    b.patch(
      [
        [-8, -6],
        [8, -6],
        [7, -3],
        [2, -2],
        [-5, -2],
        [-8, -3]
      ],
      scarf
    );
    const x = side ? 5 : 0;
    if (!back) {
      b.oval(x, 0, 2.45, 2.5, gold);
      b.stitch(x - 1, -1, x, -1, p.accentLight);
      b.stitch(x, 1, x + 1, 1, FIXED_SWATCHES.goldShadow);
    }
  } else if (species === "shiba") {
    if (back) {
      b.patch(
        [
          [-8, -6],
          [8, -6],
          [7, -3],
          [2, -4],
          [0, -1],
          [-3, -4],
          [-6, -3]
        ],
        scarf
      );
      return;
    }
    b.patch(
      [
        [-9, -7],
        [9, -7],
        [8, -3],
        [side ? 5 : 1, 2],
        [-5, -1],
        [-8, -4]
      ],
      scarf
    );
    b.patch(
      [
        [-8, -6],
        [-10, -6],
        [-12, -2],
        [-9, -2],
        [-10, 1],
        [-6, -2],
        [-6, -5]
      ],
      scarf
    );
    b.stitch(-6, -6, -3, -5, FIXED_SWATCHES.capLight);
  }
}

function paws(
  b: Brush,
  species: SpeciesId,
  p: PetPalette,
  stride: number,
  side: boolean,
  back: boolean
) {
  const feather = species === "owl",
    flying = species === "spirit";
  const coat = bodyRamp(p);
  for (const sign of [-1, 1]) {
    const lift = stride === sign ? -2 : 0;
    const x = sign * (side ? 4 : feather ? 5 : 5.7) + (side ? sign * stride : 0);
    const y = (flying ? 7 : 9) + lift;
    if (feather) {
      b.oval(x, y, 3.2, 1.8, gold);
      b.stitch(x, y, x, y + 1, FIXED_SWATCHES.goldShadow);
    } else {
      b.oval(x, y - 2, 3.1, flying ? 3 : 4, coat);
      b.oval(
        x,
        y + 0.6,
        3,
        1.8,
        species === "cat" || species === "shiba"
          ? accentRamp(p)
          : species === "fox"
            ? p.bodyDeep
            : p.bodyLight
      );
      if (!back && !flying) b.stitch(x + 2, y - 2, x + 2, y, p.bodyShadow);
    }
  }
}

export function drawSpeciesLayers(
  species: SpeciesId,
  formStage: FormStage,
  view: FacingView,
  palette: PetPalette,
  motion: FrameMotion
): SpeciesLayers {
  const behindBody = new PixelGrid(),
    torso = new PixelGrid(),
    head = new PixelGrid(),
    frontOver = new PixelGrid();
  const baby = formStage === 1,
    grand = formStage === 3,
    side = view === "side",
    back = view === "back";
  const headScale = baby ? 0.81 : grand ? 1.09 : 1;
  const bodyScale = baby ? 0.72 : grand ? 1.12 : 1;
  const cx = (species === "fox" ? 34 : 32) + motion.bodyDx;
  const tallCrown = grand && (species === "fox" || species === "spirit") ? 5 : 0;
  const bodyY =
    Math.min(tallCrown, 3) +
    (baby ? 48 : grand ? 44 : 46) +
    motion.bodyDy -
    (species === "spirit" ? 2 : 0);
  const headY =
    tallCrown + (baby ? 35 : grand ? 26 : 30) + motion.headDy - (species === "spirit" ? 2 : 0);
  const headX = cx + (side ? 3 : 0),
    bodyX = cx - (side ? 1 : 0);
  const h = new Brush(head, headX, headY, headScale * (side ? 0.86 : 1), headScale);
  const b = new Brush(torso, bodyX, bodyY, bodyScale);
  const rear = new Brush(behindBody, bodyX, bodyY, bodyScale);
  const tail = new Brush(
    back ? frontOver : behindBody,
    bodyX + motion.tailDx,
    bodyY + motion.tailDy,
    bodyScale
  );
  const p = palette,
    coat = bodyRamp(p);
  tails(species, tail, p, formStage, side);
  if (species === "dragon") {
    for (const sign of side ? [-1] : [-1, 1]) dragonWing(rear.across(sign), p, grand);
  }

  const girth = species === "owl" ? 11 : species === "shiba" ? 10.8 : species === "spirit" ? 7.4 : 9.5;
  b.oval(0, 0, girth, species === "spirit" ? 7.4 : 9.4, coat);
  if (!back) breast(b, species, p, side);
  for (const sign of side ? [-1] : [-1, 1]) {
    const arm = b.across(sign);
    if (species === "owl") {
      arm.patch(
        [
          [7, -6],
          [10, -6],
          [13, -1],
          [14, 4],
          [12, 6],
          [10, 5],
          [9, 6],
          [7, 3],
          [6, -1]
        ],
        coat
      );
      arm.stitch(10, 0, 12, 3, p.bodyShadow);
    } else if (species === "dragon" || species === "spirit") {
      arm.patch(
        [
          [5, -5],
          [8, -5],
          [12, -1],
          [12, 1],
          [10, 2],
          [7, 1],
          [5, -1]
        ],
        coat
      );
    } else {
      arm.oval(8, 3, 3.5, 4.6, coat);
    }
  }
  paws(b, species, p, motion.legStride, side, back);
  neckwear(b, species, p, side, back);
  portrait(h, species, p, formStage, view);
  if (species === "spirit") {
    for (const sign of [-1, 1]) {
      const spark = rear.across(sign),
        x = grand ? 20 : 18;
      spark.patch(
        [
          [x, -10],
          [x + 1, -7],
          [x + 4, -6],
          [x + 1, -5],
          [x, -2],
          [x - 1, -5],
          [x - 4, -6],
          [x - 1, -7]
        ],
        gold
      );
      spark.oval(x, -6, 1, 1, p.eyeWhite);
    }
  }
  const eyeSpacing = (species === "owl" ? 6.2 : 6) * headScale;
  const eyeY = Math.round(headY - headScale);
  const mouthX = side ? headX + Math.round(10 * headScale) : headX;
  return {
    behindBody,
    torso,
    head,
    frontOver,
    anchors: {
      headX,
      headTopY: Math.round(headY - 10.5 * headScale),
      eyeY,
      leftEyeX: Math.round(headX - eyeSpacing - 1.5),
      rightEyeX: Math.round(headX + eyeSpacing - 1.5),
      sideEyeX: Math.round(headX + 3 * headScale),
      sideEyeY: eyeY,
      mouthX,
      mouthY: Math.round(headY + 5.7 * headScale),
      cheekY: eyeY + 4,
      shoulderY: Math.round(bodyY - 6 * bodyScale),
      backX: side ? bodyX - 4 : bodyX,
      backY: bodyY,
      tailX: bodyX - Math.round(12 * bodyScale),
      tailY: bodyY + 5,
      hovering: species === "spirit"
    }
  };
}

export function isHoveringSpecies(species: SpeciesId): boolean {
  return species === "spirit";
}
