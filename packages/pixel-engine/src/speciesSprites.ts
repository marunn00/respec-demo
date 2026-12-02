import { FIXED_SWATCHES, type PetPalette, type Rgba } from "./palettes";
import {
  accentRamp,
  auraRamp,
  bodyRamp,
  PixelGrid,
  trimRamp,
  type ShadeRamp,
} from "./primitives";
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

interface DrawCtx {
  formStage: FormStage;
  view: FacingView;
  palette: PetPalette;
  motion: FrameMotion;
  behindBody: PixelGrid;
  torso: PixelGrid;
  head: PixelGrid;
  frontOver: PixelGrid;
}

const GOLD_RAMP: ShadeRamp = {
  light: FIXED_SWATCHES.goldLight,
  main: FIXED_SWATCHES.goldMain,
  shadow: FIXED_SWATCHES.goldShadow,
  deep: FIXED_SWATCHES.goldShadow,
};

function drawPawLegsFront(
  torso: PixelGrid,
  behind: PixelGrid,
  cx: number,
  hipY: number,
  footY: number,
  spread: number,
  legRx: number,
  ramp: ShadeRamp,
  pawColor: Rgba,
  stride: -1 | 0 | 1,
  view: FacingView
): void {
  const leftLift = stride === 1 ? -2 : 0;
  const rightLift = stride === -1 ? -2 : 0;
  const target = view === "back" ? behind : torso;
  const midY = (hipY + footY) * 0.5;
  const legRy = Math.max(3, (footY - hipY) * 0.56);

  // Left leg
  target.fillShadedEllipse(cx - spread, midY + leftLift, legRx, legRy, ramp, {
    dither: false,
  });
  target.fillShadedEllipse(
    cx - spread,
    footY - 1 + leftLift,
    legRx + 0.6,
    2.1,
    { light: pawColor, main: pawColor, shadow: ramp.shadow },
    { dither: false }
  );

  // Right leg
  target.fillShadedEllipse(cx + spread, midY + rightLift, legRx, legRy, ramp, {
    dither: false,
  });
  target.fillShadedEllipse(
    cx + spread,
    footY - 1 + rightLift,
    legRx + 0.6,
    2.1,
    { light: pawColor, main: pawColor, shadow: ramp.shadow },
    { dither: false }
  );
}

function drawPawLegsSide(
  torso: PixelGrid,
  behind: PixelGrid,
  hipX: number,
  hipY: number,
  footY: number,
  legRx: number,
  ramp: ShadeRamp,
  pawColor: Rgba,
  stride: -1 | 0 | 1
): void {
  const nearDx = stride === 1 ? 3 : stride === -1 ? -2 : 1;
  const nearLift = stride === 1 ? -2 : 0;
  const farDx = stride === -1 ? 3 : stride === 1 ? -2 : -2;
  const farLift = stride === -1 ? -2 : 0;

  const farRamp: ShadeRamp = {
    light: ramp.shadow,
    main: ramp.deep ?? ramp.shadow,
    shadow: ramp.deep ?? ramp.shadow,
  };
  const midY = (hipY + footY) * 0.5;
  const legRy = Math.max(3, (footY - hipY) * 0.56);

  // Far leg behind body
  behind.fillShadedEllipse(hipX + farDx, midY + farLift, legRx, legRy, farRamp, {
    dither: false,
  });
  behind.fillShadedEllipse(
    hipX + farDx + 0.8,
    footY - 1 + farLift,
    legRx + 0.8,
    1.8,
    farRamp,
    { dither: false }
  );

  // Near leg in foreground
  torso.fillShadedEllipse(hipX + nearDx, midY + nearLift, legRx, legRy, ramp, {
    dither: false,
  });
  torso.fillShadedEllipse(
    hipX + nearDx + 0.8,
    footY - 1 + nearLift,
    legRx + 0.9,
    2.0,
    { light: pawColor, main: pawColor, shadow: ramp.shadow },
    { dither: false }
  );
}

// ---------------------------------------------------------------------------
// 1. FOX (여우): Tall dark-tipped ears, pointed muzzle, fluffy bib, lush S-tail(s)
// ---------------------------------------------------------------------------
function drawFox(ctx: DrawCtx): DirectionalAnchors {
  const { formStage: f, view, palette: p, motion, behindBody, torso, head, frontOver } = ctx;
  const coat = bodyRamp(p);
  const cream = accentRamp(p);
  const trim = trimRamp(p);
  const sockRamp: ShadeRamp = {
    light: p.bodyShadow,
    main: p.bodyDeep,
    shadow: p.bodyDeep,
    deep: p.bodyDeep,
  };

  const dx = motion.bodyDx;
  const by = motion.bodyDy;
  const hy = motion.headDy;
  const tdx = motion.tailDx;
  const tdy = motion.tailDy;

  const headCy = (f === 1 ? 32 : f === 2 ? 28 : 25) + hy;
  const headRx = f === 1 ? 9.5 : f === 2 ? 10 : 10.5;
  const headRy = f === 1 ? 7.8 : f === 2 ? 8.2 : 8.6;
  const torsoCy = (f === 1 ? 46 : f === 2 ? 44 : 42) + by;
  const torsoRx = f === 1 ? 6.8 : f === 2 ? 7.6 : 8.4;
  const torsoRy = f === 1 ? 6.6 : f === 2 ? 7.8 : 8.8;
  const footY = 58 + by;
  const shoulderY = torsoCy - torsoRy + 2;

  if (view === "side") {
    const bx = 29 + dx;
    const hx = 34 + dx;

    // Lush fox tail(s) sweeping behind
    const tailLayer = behindBody;
    const drawTail = (ctrlX: number, ctrlY: number, tipX: number, tipY: number, r1: number, r2: number) => {
      tailLayer.drawThickCurve(
        [
          [bx - 4, torsoCy + 2],
          [ctrlX + tdx, ctrlY + tdy],
          [tipX + tdx, tipY + tdy],
        ],
        r1,
        r2,
        { ...coat, accentShadowFallback: p.accentShadow },
        { tipColor: p.accentMain, tipLight: p.accentLight, tipFrom: 0.68 }
      );
    };
    if (f === 3) {
      drawTail(bx - 16, torsoCy + 5, bx - 19, headCy + 2, 4.2, 2.2);
      drawTail(bx - 14, torsoCy - 8, bx - 11, headCy - 10, 4.0, 2.0);
    }
    drawTail(
      bx - (f === 1 ? 14 : 17),
      torsoCy - 1,
      bx - (f === 1 ? 15 : 17),
      headCy - (f === 1 ? 1 : 5),
      f === 1 ? 4.4 : 5.0,
      f === 1 ? 2.6 : 2.8
    );

    // Legs & torso
    drawPawLegsSide(torso, behindBody, bx, torsoCy + torsoRy - 2, footY, 2.3, sockRamp, p.bodyDeep, motion.legStride);
    torso.fillShadedEllipse(bx, torsoCy, torsoRx + 1.2, torsoRy, coat);
    // Fluffy cream chest ruff
    torso.fillShadedEllipse(bx + torsoRx - 1.4, torsoCy - 1.5, 3.6, f === 1 ? 4.0 : 5.0, cream, {
      dither: false,
    });

    // Fox head + unmistakable protruding pointed muzzle
    head.fillShadedEllipse(hx, headCy, headRx - 0.5, headRy, coat);
    // Pointed muzzle jutting right
    head.fillShadedPolygon(
      [
        [hx + 3, headCy - 1],
        [hx + 12, headCy + 2],
        [hx + 11, headCy + 4],
        [hx + 2, headCy + 6],
      ],
      cream
    );
    head.fillShadedPolygon(
      [
        [hx + 2, headCy - 3],
        [hx + 12, headCy + 1],
        [hx + 11, headCy + 2],
        [hx + 3, headCy + 1],
      ],
      coat
    );
    head.fillDisc(hx + 11.5, headCy + 1.5, 1.1, p.nose);

    // Tall sharp fox ear (near ear sweeping upward-back)
    const earTipY = headCy - headRy - (f === 1 ? 9 : f === 2 ? 10 : 11);
    head.fillShadedPolygon(
      [
        [hx - 5, headCy - 2],
        [hx - 7, earTipY],
        [hx + 1, headCy - headRy + 2],
      ],
      coat
    );
    // Dark fox ear tip
    head.fillShadedPolygon(
      [
        [hx - 6, earTipY + 4],
        [hx - 7, earTipY],
        [hx - 3, earTipY + 3],
      ],
      sockRamp
    );
    // Inner cream ear flare
    head.drawLine(hx - 4, earTipY + 4, hx - 2, headCy - 5, p.accentLight);

    if (f >= 2) {
      head.fillDisc(hx + 5, headCy - 4, 1.2, trim.light);
    }

    return {
      headX: hx,
      headTopY: headCy - headRy,
      eyeY: headCy - 1,
      leftEyeX: hx - 3,
      rightEyeX: hx + 2,
      sideEyeX: hx + 2,
      sideEyeY: headCy - 2,
      mouthX: hx + 9,
      mouthY: headCy + 4,
      cheekY: headCy + 2,
      shoulderY,
      backX: bx - 4,
      backY: torsoCy,
      tailX: bx - 7,
      tailY: torsoCy + 2,
    };
  }

  // FRONT or BACK view centered at x = 32
  const cx = 32 + dx;
  const isBack = view === "back";
  const tailLayer = isBack ? frontOver : behindBody;

  const drawFrontBackTail = (ctrlX: number, ctrlY: number, tipX: number, tipY: number, r1: number, r2: number) => {
    tailLayer.drawThickCurve(
      [
        [cx + (isBack ? 0 : -4), torsoCy + 4],
        [ctrlX + tdx, ctrlY + tdy],
        [tipX + tdx, tipY + tdy],
      ],
      r1,
      r2,
      { ...coat, accentShadowFallback: p.accentShadow },
      { tipColor: p.accentMain, tipLight: p.accentLight, tipFrom: 0.65 }
    );
  };

  if (f === 3) {
    // Graceful fanned triple kitsune tails around lower waist/sides (never poking vertically behind ear)
    drawFrontBackTail(cx + 16, torsoCy + 1, cx + 19, headCy + 6, 4.1, 2.2);
    drawFrontBackTail(cx - 17, torsoCy + 1, cx - 20, headCy + 6, 4.1, 2.2);
    drawFrontBackTail(cx - (isBack ? 6 : 12), torsoCy - 6, cx - (isBack ? 12 : 17), headCy - 1, 4.3, 2.3);
  } else {
    drawFrontBackTail(
      cx - (f === 1 ? 14 : 17),
      torsoCy - 1,
      cx - (f === 1 ? 12 : 14),
      headCy + (f === 1 ? 4 : 0),
      f === 1 ? 4.4 : 5.0,
      f === 1 ? 2.6 : 2.9
    );
  }

  // Legs + torso
  drawPawLegsFront(torso, behindBody, cx, torsoCy + torsoRy - 2, footY, f === 1 ? 3.8 : 4.2, 2.2, sockRamp, p.bodyDeep, motion.legStride, view);
  torso.fillShadedEllipse(cx, torsoCy, torsoRx, torsoRy, coat);
  if (!isBack) {
    torso.fillShadedEllipse(cx, torsoCy - 1, torsoRx * 0.64, torsoRy * 0.72, cream, { dither: false });
    if (f >= 2) {
      // Fluffy fox neck ruff
      torso.fillShadedEllipse(cx, shoulderY + 1, torsoRx + 1.5, 3.2, cream, { dither: false });
    }
    if (f === 3) {
      head.fillDisc(cx, shoulderY + 2, 1.7, trim.main);
      head.setPixel(cx, shoulderY + 1, trim.light);
    }
  }

  // Head + tall sharp fox ears with dark tips
  const earTop = headCy - headRy - (f === 1 ? 9 : f === 2 ? 10 : 11);
  const drawFoxEar = (side: -1 | 1) => {
    const outerBase = cx + side * (headRx - 1);
    const innerBase = cx + side * 3;
    const tipX = cx + side * (headRx + 2.5);
    head.fillShadedPolygon(
      [
        [outerBase, headCy - 2],
        [tipX, earTop],
        [innerBase, headCy - headRy + 1],
      ],
      coat
    );
    // Crisp dark ear tip
    head.fillShadedPolygon(
      [
        [tipX - side * 1.8, earTop + 4],
        [tipX, earTop],
        [tipX - side * 3.5, earTop + 3.5],
      ],
      sockRamp
    );
    if (!isBack) {
      head.fillShadedPolygon(
        [
          [outerBase - side * 1.5, headCy - 3],
          [tipX - side * 1.2, earTop + 3],
          [innerBase + side * 1.2, headCy - headRy + 2],
        ],
        cream,
        { dither: false }
      );
    }
  };
  drawFoxEar(-1);
  drawFoxEar(1);

  head.fillShadedEllipse(cx, headCy, headRx, headRy, coat);
  if (!isBack) {
    // Tapered cream fox cheek & muzzle mask
    head.fillShadedEllipse(cx - 4.2, headCy + 3.2, 4.4, 3.6, cream, { dither: false });
    head.fillShadedEllipse(cx + 4.2, headCy + 3.2, 4.4, 3.6, cream, { dither: false });
    head.fillShadedEllipse(cx, headCy + 4.0, 3.8, 3.3, cream, { dither: false });
    head.fillDisc(cx, headCy + 2.5, 1.1, p.nose);
    if (f >= 2) {
      // Forehead diamond crest
      head.fillDisc(cx, headCy - 4, 1.3, trim.light);
      if (f === 3) {
        head.setPixel(cx, headCy - 6, trim.main);
      }
    }
  } else {
    // Subtle dark nape fur shadow on back of head (no bright patch)
    head.fillRect(cx - 2, headCy + 6, 4, 1, p.bodyShadow);
  }

  return {
    headX: cx,
    headTopY: headCy - headRy,
    eyeY: headCy - 2,
    leftEyeX: cx - 5,
    rightEyeX: cx + 3,
    sideEyeX: cx + 3,
    sideEyeY: headCy - 2,
    mouthX: cx,
    mouthY: headCy + 4,
    cheekY: headCy + 2,
    shoulderY,
    backX: cx,
    backY: torsoCy,
    tailX: cx - 8,
    tailY: torsoCy + 4,
  };
}

// ---------------------------------------------------------------------------
// 2. CAT (고양이): Compact perky ears, crisp whiskers, bell collar, thin S-tail
// ---------------------------------------------------------------------------
function drawCat(ctx: DrawCtx): DirectionalAnchors {
  const { formStage: f, view, palette: p, motion, behindBody, torso, head, frontOver } = ctx;
  const coat = bodyRamp(p);
  const cream = accentRamp(p);
  const trim = trimRamp(p);

  const dx = motion.bodyDx;
  const by = motion.bodyDy;
  const hy = motion.headDy;
  const tdx = motion.tailDx;
  const tdy = motion.tailDy;

  const headCy = (f === 1 ? 33 : f === 2 ? 29 : 26) + hy;
  const headRx = f === 1 ? 9.6 : f === 2 ? 10 : 10.6;
  const headRy = f === 1 ? 7.6 : f === 2 ? 8.2 : 8.5;
  const torsoCy = (f === 1 ? 47 : f === 2 ? 45 : 43) + by;
  const torsoRx = f === 1 ? 6.4 : f === 2 ? 7.2 : 8.0;
  const torsoRy = f === 1 ? 6.5 : f === 2 ? 7.8 : 8.8;
  const footY = 58 + by;
  const shoulderY = torsoCy - torsoRy + 2;

  const drawBellCollar = (cx: number, y: number, w: number, isBackView: boolean, isSide: boolean) => {
    const target = frontOver;
    target.fillRect(cx - Math.round(w), y, Math.round(w * 2), 2, trim.main);
    target.fillRect(cx - Math.round(w), y, Math.round(w * 2), 1, trim.shadow);
    if (!isBackView) {
      const bellX = isSide ? cx + Math.round(w) - 1 : cx;
      target.fillDisc(bellX, y + 2, 1.5, GOLD_RAMP.main);
      target.setPixel(bellX - 1, y + 1, GOLD_RAMP.light);
      if (f >= 2) {
        target.setPixel(bellX - 2, y + 2, trim.light);
        target.setPixel(bellX + 2, y + 2, trim.light);
      }
    } else {
      // Neat collar bow/clasp at nape
      target.fillRect(cx - 2, y + 1, 4, 2, trim.light);
    }
  };

  if (view === "side") {
    const bx = 30 + dx;
    const hx = 33 + dx;

    // Slender high-curled cat S-tail (opposite of fox's huge bush)
    const drawCatTail = (offY: number, tipX: number) => {
      behindBody.drawThickCurve(
        [
          [bx - 4, torsoCy + 3],
          [bx - 13, torsoCy - 1 + offY + tdy],
          [bx - 14 + tdx, headCy - 2 + offY + tdy],
          [tipX + tdx, headCy - 6 + offY + tdy],
        ],
        2.1,
        1.5,
        coat,
        { tipColor: f >= 2 ? p.trimLight : p.accentLight, tipFrom: 0.82 }
      );
    };
    drawCatTail(0, bx - 10);
    if (f === 3) drawCatTail(4, bx - 15);

    drawPawLegsSide(torso, behindBody, bx, torsoCy + torsoRy - 2, footY, 2.0, coat, p.accentLight, motion.legStride);
    torso.fillShadedEllipse(bx, torsoCy, torsoRx + 0.6, torsoRy, coat);
    torso.fillShadedEllipse(bx + torsoRx - 1.5, torsoCy + 1, 2.8, torsoRy * 0.68, cream, { dither: false });

    // Round cat head + short blunt cute cat muzzle
    head.fillShadedEllipse(hx, headCy, headRx - 0.6, headRy, coat);
    head.fillShadedEllipse(hx + 6.5, headCy + 2.5, 3.5, 2.7, coat, { dither: false });
    head.fillShadedEllipse(hx + 7.5, headCy + 3.2, 2.5, 1.9, cream, { dither: false });
    head.setPixel(hx + 9, headCy + 1, FIXED_SWATCHES.ribbonLight);
    // Compact cat ear
    const earTop = headCy - headRy - 5;
    head.fillShadedPolygon(
      [
        [hx - 4, headCy - 3],
        [hx - 3, earTop],
        [hx + 2, headCy - headRy + 2],
      ],
      coat
    );
    head.fillDisc(hx - 2, earTop + 3, 1.0, FIXED_SWATCHES.ribbonLight);
    // Subtle whisker dots/tips extending cleanly from cheek
    head.drawLine(hx + 7, headCy + 2, hx + 11, headCy + 1, p.bodyDeep);
    head.drawLine(hx + 7, headCy + 4, hx + 11, headCy + 5, p.bodyDeep);

    drawBellCollar(hx - 1, shoulderY, 4.5, false, true);

    return {
      headX: hx,
      headTopY: headCy - headRy,
      eyeY: headCy - 1,
      leftEyeX: hx - 3,
      rightEyeX: hx + 2,
      sideEyeX: hx + 2,
      sideEyeY: headCy - 2,
      mouthX: hx + 8,
      mouthY: headCy + 4,
      cheekY: headCy + 2,
      shoulderY,
      backX: bx - 4,
      backY: torsoCy,
      tailX: bx - 6,
      tailY: torsoCy + 3,
    };
  }

  // FRONT or BACK view
  const cx = 32 + dx;
  const isBack = view === "back";
  const tailLayer = isBack ? frontOver : behindBody;

  const drawFrontCatTail = (side: -1 | 1, tipX: number, yShift: number) => {
    tailLayer.drawThickCurve(
      [
        [cx + side * (isBack ? 2 : 5), torsoCy + 4],
        [cx + side * (isBack ? 11 : 15), torsoCy - 1 + yShift + tdy],
        [cx + side * (isBack ? 12 : 17) + tdx, headCy + 4 + yShift + tdy],
        [tipX + tdx, headCy - 1 + yShift + tdy],
      ],
      2.1,
      1.5,
      coat,
      { tipColor: f >= 2 ? p.trimLight : p.accentLight, tipFrom: 0.82 }
    );
  };
  drawFrontCatTail(1, cx + (isBack ? 14 : 18), 0);
  if (f === 3) drawFrontCatTail(-1, cx - (isBack ? 14 : 18), 1);

  drawPawLegsFront(torso, behindBody, cx, torsoCy + torsoRy - 2, footY, f === 1 ? 3.4 : 3.9, 2.0, coat, p.accentLight, motion.legStride, view);
  torso.fillShadedEllipse(cx, torsoCy, torsoRx, torsoRy, coat);
  if (!isBack) {
    torso.fillShadedEllipse(cx, torsoCy + 0.5, torsoRx * 0.55, torsoRy * 0.72, cream, { dither: false });
    if (f === 3) {
      // Silky shoulder mantle
      torso.fillShadedEllipse(cx, shoulderY + 2, torsoRx + 2.5, 3.0, cream, { dither: false });
    }
  }

  // Compact perky equilateral cat ears (shorter/wider than fox)
  const earTop = headCy - headRy - 5.5;
  const drawCatEar = (side: -1 | 1) => {
    const outerX = cx + side * (headRx - 0.5);
    const innerX = cx + side * 3.2;
    const tipX = cx + side * (headRx - 1.5);
    head.fillShadedPolygon(
      [
        [outerX, headCy - 2],
        [tipX, earTop],
        [innerX, headCy - headRy + 1.5],
      ],
      coat
    );
    if (!isBack) {
      head.fillShadedPolygon(
        [
          [outerX - side * 1.5, headCy - 3.5],
          [tipX - side * 0.5, earTop + 2.5],
          [innerX + side * 1.2, headCy - headRy + 2.5],
        ],
        { light: FIXED_SWATCHES.ribbonLight, main: FIXED_SWATCHES.ribbonLight, shadow: FIXED_SWATCHES.ribbonMain },
        { dither: false }
      );
    }
  };
  drawCatEar(-1);
  drawCatEar(1);

  head.fillShadedEllipse(cx, headCy, headRx, headRy, coat);
  if (!isBack) {
    // Cute round muzzle pads + pink nose + crisp cat whiskers
    head.fillShadedEllipse(cx - 2.3, headCy + 3.2, 2.6, 2.0, cream, { dither: false });
    head.fillShadedEllipse(cx + 2.3, headCy + 3.2, 2.6, 2.0, cream, { dither: false });
    head.setPixel(cx, headCy + 2, FIXED_SWATCHES.ribbonLight);
    head.setPixel(cx - 1, headCy + 2, FIXED_SWATCHES.ribbonLight);
    // Crisp cat whiskers
    head.drawLine(cx - 11, headCy + 1, cx - 7, headCy + 2, p.outline);
    head.drawLine(cx - 11, headCy + 4, cx - 7, headCy + 4, p.outline);
    head.drawLine(cx + 7, headCy + 2, cx + 11, headCy + 1, p.outline);
    head.drawLine(cx + 7, headCy + 4, cx + 11, headCy + 4, p.outline);

    if (f === 2) {
      head.fillRect(cx - 1, headCy - 6, 2, 2, trim.light);
    } else if (f === 3) {
      // Crescent moon emblem
      head.fillDisc(cx, headCy - 5, 1.7, GOLD_RAMP.light);
      head.setPixel(cx + 1, headCy - 5, p.bodyMain);
    }
  }

  drawBellCollar(cx, shoulderY, torsoRx - 1, isBack, false);

  return {
    headX: cx,
    headTopY: headCy - headRy,
    eyeY: headCy - 2,
    leftEyeX: cx - 5,
    rightEyeX: cx + 3,
    sideEyeX: cx + 3,
    sideEyeY: headCy - 2,
    mouthX: cx,
    mouthY: headCy + 4,
    cheekY: headCy + 2,
    shoulderY,
    backX: cx,
    backY: torsoCy,
    tailX: cx + 6,
    tailY: torsoCy + 4,
  };
}

// ---------------------------------------------------------------------------
// 3. OWL (부엉이): Teardrop avian form, heart disc, hooked beak, feather wings, talons
// ---------------------------------------------------------------------------
function drawOwl(ctx: DrawCtx): DirectionalAnchors {
  const { formStage: f, view, palette: p, motion, behindBody, torso, head, frontOver } = ctx;
  const coat = bodyRamp(p);
  const cream = accentRamp(p);
  const trim = trimRamp(p);

  const dx = motion.bodyDx;
  const by = motion.bodyDy;
  const hy = motion.headDy;
  const footY = 58 + by;
  const hop = motion.legStride !== 0 ? -1 : 0;

  const headCy = (f === 1 ? 30 : f === 2 ? 26 : 23) + hy;
  const bodyCy = (f === 1 ? 42 : f === 2 ? 40 : 38) + by;
  const bodyRx = f === 1 ? 9.5 : f === 2 ? 11 : 12.2;
  const bodyRy = f === 1 ? 11.5 : f === 2 ? 13 : 14.5;
  const headRx = f === 1 ? 9.5 : f === 2 ? 10.6 : 11.5;
  const headRy = f === 1 ? 7.6 : f === 2 ? 8.4 : 9.0;
  const shoulderY = headCy + headRy - 2;

  const drawTalons = (cx: number, spread: number, sideMode: boolean) => {
    const drawFoot = (fx: number, lift: number) => {
      const y = footY - 1 + lift;
      // Short feathered ankle connecting smoothly to body
      torso.fillRect(fx - 1, y - 5, 3, 3, p.bodyShadow);
      torso.fillRect(fx - 1, y - 2, 2, 2, GOLD_RAMP.main);
      torso.setPixel(fx - 2, y, GOLD_RAMP.light);
      torso.setPixel(fx, y, GOLD_RAMP.main);
      torso.setPixel(fx + 2, y, GOLD_RAMP.shadow);
      if (sideMode) torso.setPixel(fx + 3, y, GOLD_RAMP.main);
    };
    drawFoot(cx - spread, motion.legStride === 1 ? -2 : 0);
    drawFoot(cx + spread, motion.legStride === -1 ? -2 : 0);
  };

  if (view === "side") {
    const bx = 30 + dx;
    const hx = 32 + dx;

    drawTalons(bx + 1, 2, true);

    // Short fanned bird tail feathers sticking out bottom-left
    behindBody.fillShadedPolygon(
      [
        [bx - 5, bodyCy + bodyRy - 4],
        [bx - 13, bodyCy + bodyRy + 2],
        [bx - 10, bodyCy + bodyRy - 7],
      ],
      coat
    );

    // Plump teardrop owl body + head
    torso.fillShadedEllipse(bx, bodyCy, bodyRx - 1, bodyRy, coat);
    torso.fillShadedEllipse(bx + 4, bodyCy + 1, bodyRx * 0.5, bodyRy * 0.72, cream, { dither: false });
    head.fillShadedEllipse(hx, headCy, headRx - 1, headRy, coat);
    head.fillShadedEllipse(hx + 3, headCy + 0.5, 4.5, 5.2, cream, { dither: false });

    // Sharp golden hooked beak protruding right
    head.fillShadedPolygon(
      [
        [hx + 6, headCy - 1],
        [hx + 12, headCy + 1],
        [hx + 8, headCy + 4],
      ],
      GOLD_RAMP
    );

    // Horned-owl ear plume (natural feathered tone with trim highlight)
    const plumeH = f === 1 ? 5 : f === 2 ? 8 : 10;
    head.fillShadedPolygon(
      [
        [hx - 2, headCy - headRy + 3],
        [hx - 7, headCy - headRy - plumeH],
        [hx + 2, headCy - headRy + 1],
      ],
      coat
    );
    if (f >= 2) {
      head.fillDisc(hx - 6, headCy - headRy - plumeH + 2, 1.0, trim.light);
    }

    // Sculpted layered side wing in foreground
    const wingSpread = f === 3 ? 3 : 1;
    frontOver.fillShadedEllipse(bx - 2 - wingSpread, bodyCy + 1 + hop, 5.2 + wingSpread, bodyRy * 0.72, coat);
    frontOver.drawLine(bx - 5, bodyCy - 2, bx - 1, bodyCy + 3, p.bodyDeep);
    if (f >= 2) {
      frontOver.drawLine(bx - 6, bodyCy + 2, bx - 2, bodyCy + 6, trim.light);
    }

    return {
      headX: hx,
      headTopY: headCy - headRy,
      eyeY: headCy - 1,
      leftEyeX: hx - 3,
      rightEyeX: hx + 2,
      sideEyeX: hx + 2,
      sideEyeY: headCy - 2,
      mouthX: hx + 9,
      mouthY: headCy + 4,
      cheekY: headCy + 2,
      shoulderY,
      backX: bx - 4,
      backY: bodyCy,
      tailX: bx - 9,
      tailY: bodyCy + bodyRy - 3,
    };
  }

  const cx = 32 + dx;
  const isBack = view === "back";

  drawTalons(cx, f === 1 ? 4 : 5, false);

  if (isBack) {
    // Short feathered fan tail at bottom back
    frontOver.fillShadedPolygon(
      [
        [cx - 4, bodyCy + bodyRy - 4],
        [cx + 4, bodyCy + bodyRy - 4],
        [cx + 6, bodyCy + bodyRy + 2],
        [cx - 6, bodyCy + bodyRy + 2],
      ],
      coat
    );
  }

  // Sculpted side wings flanking torso (tucked smoothly from shoulders)
  const wingSpread = f === 1 ? 0 : f === 2 ? 2.2 : 4.2;
  const wingLayer = isBack ? frontOver : behindBody;
  for (const side of [-1, 1] as const) {
    wingLayer.fillShadedEllipse(
      cx + side * (bodyRx - 2 + wingSpread * 0.55),
      bodyCy + 0.5 + hop,
      4.2 + wingSpread * 0.45,
      bodyRy * 0.72,
      coat
    );
    if (f >= 2) {
      wingLayer.setPixel(cx + side * (bodyRx + wingSpread - 1), bodyCy + 2, trim.light);
    }
  }

  // Round avian torso
  torso.fillShadedEllipse(cx, bodyCy, bodyRx, bodyRy, coat);
  if (!isBack) {
    torso.fillShadedEllipse(cx, bodyCy + 1, bodyRx * 0.66, bodyRy * 0.72, cream, { dither: false });
    // Scalloped chest feather markings
    for (const [fx, fy] of [
      [cx - 3, bodyCy - 1],
      [cx + 2, bodyCy - 1],
      [cx - 1, bodyCy + 3],
      [cx + 3, bodyCy + 3],
    ]) {
      torso.setPixel(fx, fy, p.accentShadow);
      torso.setPixel(fx + 1, fy + 1, p.accentShadow);
      torso.setPixel(fx + 2, fy, p.accentShadow);
    }
  } else {
    // Layered back plumage chevrons
    torso.drawLine(cx - 4, bodyCy - 3, cx, bodyCy, p.bodyDeep);
    torso.drawLine(cx + 4, bodyCy - 3, cx, bodyCy, p.bodyDeep);
    torso.drawLine(cx - 4, bodyCy + 2, cx, bodyCy + 5, p.bodyDeep);
    torso.drawLine(cx + 4, bodyCy + 2, cx, bodyCy + 5, p.bodyDeep);
  }

  // Horned owl ear tufts + V-brow crest (feathered coat tones + trim tips)
  const tuftH = f === 1 ? 5.5 : f === 2 ? 8.5 : 10.5;
  for (const side of [-1, 1] as const) {
    head.fillShadedPolygon(
      [
        [cx + side * 2, headCy - headRy + 3],
        [cx + side * (headRx + 2.5), headCy - headRy - tuftH],
        [cx + side * (headRx - 1), headCy - 2],
      ],
      coat
    );
    if (f >= 2) {
      head.fillDisc(
        cx + side * (headRx + 1.5),
        headCy - headRy - tuftH + 2,
        1.1,
        trim.light
      );
    }
  }

  // Head + heart-shaped facial disc + sharp hooked beak
  head.fillShadedEllipse(cx, headCy, headRx, headRy, coat);
  if (!isBack) {
    head.fillShadedEllipse(cx - 3.6, headCy, 4.4, 4.8, cream, { dither: false });
    head.fillShadedEllipse(cx + 3.6, headCy, 4.4, 4.8, cream, { dither: false });
    // Hooked golden beak centered between eyes
    head.fillShadedPolygon(
      [
        [cx - 2, headCy + 1],
        [cx + 2, headCy + 1],
        [cx, headCy + 5],
      ],
      GOLD_RAMP
    );
    if (f === 3) {
      head.fillDisc(cx, headCy - 5, 1.3, trim.light);
    }
  }

  return {
    headX: cx,
    headTopY: headCy - headRy,
    eyeY: headCy - 2,
    leftEyeX: cx - 5,
    rightEyeX: cx + 3,
    sideEyeX: cx + 2,
    sideEyeY: headCy - 2,
    mouthX: cx,
    mouthY: headCy + 5,
    cheekY: headCy + 2,
    shoulderY,
    backX: cx,
    backY: bodyCy,
    tailX: cx,
    tailY: bodyCy + bodyRy - 2,
  };
}

// ---------------------------------------------------------------------------
// 4. DRAGON (드래곤): Swept horns, snout, scalloped bat wings, ribbed belly, spiked tail
// ---------------------------------------------------------------------------
function drawDragon(ctx: DrawCtx): DirectionalAnchors {
  const { formStage: f, view, palette: p, motion, behindBody, torso, head, frontOver } = ctx;
  const coat = bodyRamp(p);
  const cream = accentRamp(p);
  const trim = trimRamp(p);

  const dx = motion.bodyDx;
  const by = motion.bodyDy;
  const hy = motion.headDy;
  const tdx = motion.tailDx;
  const tdy = motion.tailDy;

  const headCy = (f === 1 ? 31 : f === 2 ? 27 : 24) + hy;
  const headRx = f === 1 ? 8.8 : f === 2 ? 9.5 : 10.2;
  const headRy = f === 1 ? 7.2 : f === 2 ? 7.8 : 8.2;
  const torsoCy = (f === 1 ? 45 : f === 2 ? 43 : 41) + by;
  const torsoRx = f === 1 ? 7.0 : f === 2 ? 7.8 : 8.6;
  const torsoRy = f === 1 ? 7.0 : f === 2 ? 8.2 : 9.2;
  const footY = 58 + by;
  const shoulderY = torsoCy - torsoRy + 2;

  const drawBatWing = (
    layer: PixelGrid,
    ax: number,
    ay: number,
    dir: -1 | 1,
    spanW: number,
    spanH: number
  ) => {
    const hop = motion.legStride !== 0 ? -1 : 0;
    // Scalloped bat membrane
    layer.fillShadedPolygon(
      [
        [ax, ay + 1 + hop],
        [ax + dir * spanW, ay - spanH + hop],
        [ax + dir * (spanW * 0.88), ay + 2 + hop],
        [ax + dir * (spanW * 0.55), ay + 1 + hop],
        [ax + dir * (spanW * 0.4), ay + 5 + hop],
      ],
      trim
    );
    // Upper bone spar
    layer.drawLine(ax, ay + hop, ax + dir * spanW, ay - spanH + hop, p.bodyDeep);
    layer.drawLine(ax, ay + 1 + hop, ax + dir * spanW, ay - spanH + 1 + hop, p.bodyMain);
  };

  if (view === "side") {
    const bx = 29 + dx;
    const hx = 33 + dx;
    const wingW = f === 1 ? 9 : f === 2 ? 12 : 15;
    const wingH = f === 1 ? 7 : f === 2 ? 10 : 12;

    // Far bat wing + spiked dragon tail curving left
    drawBatWing(behindBody, bx - 3, shoulderY + 1, -1, wingW, wingH);
    behindBody.drawThickCurve(
      [
        [bx - 4, torsoCy + 4],
        [bx - 13, torsoCy + 5 + tdy],
        [bx - 18 + tdx, torsoCy - 2 + tdy],
      ],
      3.4,
      1.3,
      coat,
      { tipColor: trim.light, tipFrom: 0.8 }
    );
    // Dorsal tail spikes
    behindBody.fillDisc(bx - 12, torsoCy + 1 + tdy, 1.1, trim.main);
    behindBody.fillDisc(bx - 16 + tdx, torsoCy - 2 + tdy, 1.1, trim.light);

    // Legs & torso with horizontally ribbed belly plates
    drawPawLegsSide(torso, behindBody, bx, torsoCy + torsoRy - 2, footY, 2.5, coat, p.accentLight, motion.legStride);
    torso.fillShadedEllipse(bx, torsoCy, torsoRx + 0.8, torsoRy, coat);
    torso.fillShadedEllipse(bx + torsoRx - 1.5, torsoCy + 1, 3.3, torsoRy * 0.72, cream, { dither: false });
    for (let ry = torsoCy - 3; ry <= torsoCy + 5; ry += 3) {
      torso.drawLine(bx + 3, ry, bx + torsoRx + 0.5, ry, p.accentShadow);
    }

    // Near smaller wing/shoulder plate + dorsal spines
    if (f >= 2) {
      frontOver.fillShadedPolygon(
        [
          [bx - 5, headCy + 2],
          [bx - 8, headCy + 4],
          [bx - 5, headCy + 6],
        ],
        trim
      );
    }

    // Sculpted dragon head + unmistakable long reptilian snout + swept curved horns
    head.fillShadedEllipse(hx, headCy, headRx - 0.5, headRy, coat);
    head.fillShadedPolygon(
      [
        [hx + 3, headCy - 3],
        [hx + 13, headCy - 1],
        [hx + 13, headCy + 4],
        [hx + 3, headCy + 5],
      ],
      coat
    );
    head.fillRect(hx + 6, headCy + 3, 6, 2, cream.main);
    head.setPixel(hx + 11, headCy, p.outline); // dragon nostril

    // Swept-back curved ivory/gold horn
    const hornTipX = hx - (f === 1 ? 7 : f === 2 ? 10 : 12);
    const hornTipY = headCy - headRy - (f === 1 ? 6 : f === 2 ? 9 : 11);
    head.drawThickCurve(
      [
        [hx - 2, headCy - headRy + 3],
        [hx - 5, headCy - headRy - 2],
        [hornTipX, hornTipY],
      ],
      2.2,
      0.9,
      { light: p.accentLight, main: p.accentMain, shadow: p.trimShadow }
    );

    return {
      headX: hx,
      headTopY: headCy - headRy,
      eyeY: headCy - 2,
      leftEyeX: hx - 3,
      rightEyeX: hx + 2,
      sideEyeX: hx + 2,
      sideEyeY: headCy - 2,
      mouthX: hx + 10,
      mouthY: headCy + 4,
      cheekY: headCy + 2,
      shoulderY,
      backX: bx - 4,
      backY: torsoCy,
      tailX: bx - 7,
      tailY: torsoCy + 4,
    };
  }

  // FRONT or BACK
  const cx = 32 + dx;
  const isBack = view === "back";
  const wingW = f === 1 ? 10 : f === 2 ? 12.5 : 15.5;
  const wingH = f === 1 ? 8 : f === 2 ? 10.5 : 13;
  const wingLayer = isBack ? frontOver : behindBody;

  drawBatWing(wingLayer, cx - 4, shoulderY + 1, -1, wingW, wingH);
  drawBatWing(wingLayer, cx + 4, shoulderY + 1, 1, wingW, wingH);

  // Thick spiked dragon tail
  const tailLayer = isBack ? frontOver : behindBody;
  tailLayer.drawThickCurve(
    [
      [cx + (isBack ? 0 : -4), torsoCy + 4],
      [cx - (isBack ? 8 : 13), torsoCy + 6 + tdy],
      [cx - (isBack ? 14 : 18) + tdx, torsoCy - 2 + tdy],
    ],
    3.2,
    1.2,
    coat,
    { tipColor: trim.light, tipFrom: 0.78 }
  );
  if (isBack) {
    frontOver.fillDisc(cx, torsoCy - 3, 1.3, trim.main);
    frontOver.fillDisc(cx, torsoCy + 1, 1.3, trim.main);
  }

  drawPawLegsFront(torso, behindBody, cx, torsoCy + torsoRy - 2, footY, f === 1 ? 4.0 : 4.6, 2.4, coat, p.accentLight, motion.legStride, view);
  torso.fillShadedEllipse(cx, torsoCy, torsoRx, torsoRy, coat);
  if (!isBack) {
    torso.fillShadedEllipse(cx, torsoCy + 0.5, torsoRx * 0.62, torsoRy * 0.76, cream, { dither: false });
    // Ribbed horizontal belly scale plates
    for (let ry = torsoCy - 4; ry <= torsoCy + 5; ry += 3) {
      torso.drawLine(cx - 3, ry, cx + 3, ry, p.accentShadow);
    }
  }

  // Swept curved dragon horns
  const hornTop = headCy - headRy - (f === 1 ? 6 : f === 2 ? 9 : 11);
  for (const side of [-1, 1] as const) {
    head.drawThickCurve(
      [
        [cx + side * 4, headCy - headRy + 3],
        [cx + side * (headRx - 1), headCy - headRy - 2],
        [cx + side * (headRx + (f === 3 ? 4 : 2)), hornTop],
      ],
      2.1,
      0.8,
      { light: p.accentLight, main: p.accentMain, shadow: p.trimShadow }
    );
    // Reptilian horned cheek fins
    head.fillShadedPolygon(
      [
        [cx + side * (headRx - 1), headCy],
        [cx + side * (headRx + 3.5), headCy + 1],
        [cx + side * (headRx - 1), headCy + 3],
      ],
      coat
    );
  }

  // Dragon head + wider angular brow/snout + tiny white fangs
  head.fillShadedEllipse(cx, headCy, headRx, headRy, coat);
  if (!isBack) {
    head.fillShadedEllipse(cx, headCy + 3, headRx * 0.68, 3.6, coat, { dither: false });
    head.fillShadedEllipse(cx, headCy + 4.4, headRx * 0.5, 2.2, cream, { dither: false });
    // Brow ridges & distinct nostrils & cute fangs
    head.drawLine(cx - 6, headCy - 3, cx - 3, headCy - 2, p.bodyDeep);
    head.drawLine(cx + 3, headCy - 2, cx + 6, headCy - 3, p.bodyDeep);
    head.setPixel(cx - 2, headCy + 2, p.outline);
    head.setPixel(cx + 2, headCy + 2, p.outline);
    head.setPixel(cx - 3, headCy + 5, p.accentLight);
    head.setPixel(cx + 3, headCy + 5, p.accentLight);
    if (f === 3) {
      head.fillDisc(cx, headCy - 4, 1.4, trim.light);
    }
  }

  return {
    headX: cx,
    headTopY: headCy - headRy,
    eyeY: headCy - 2,
    leftEyeX: cx - 5,
    rightEyeX: cx + 3,
    sideEyeX: cx + 3,
    sideEyeY: headCy - 2,
    mouthX: cx,
    mouthY: headCy + 4,
    cheekY: headCy + 2,
    shoulderY,
    backX: cx,
    backY: torsoCy,
    tailX: cx - 8,
    tailY: torsoCy + 4,
  };
}

// ---------------------------------------------------------------------------
// 5. SHIBA (시바견): Chubby cream cheeks, maro eyebrows, crimson bandana, donut tail
// ---------------------------------------------------------------------------
function drawShiba(ctx: DrawCtx): DirectionalAnchors {
  const { formStage: f, view, palette: p, motion, behindBody, torso, head, frontOver } = ctx;
  const coat = bodyRamp(p);
  const cream = accentRamp(p);
  const bandana: ShadeRamp = {
    light: FIXED_SWATCHES.charmLight,
    main: FIXED_SWATCHES.capMain,
    shadow: FIXED_SWATCHES.capShadow,
    deep: FIXED_SWATCHES.capShadow,
  };

  const dx = motion.bodyDx;
  const by = motion.bodyDy;
  const hy = motion.headDy;
  const tdx = motion.tailDx;
  const tdy = motion.tailDy;

  const headCy = (f === 1 ? 33 : f === 2 ? 29 : 26) + hy;
  const headRx = f === 1 ? 10.2 : f === 2 ? 10.8 : 11.2;
  const headRy = f === 1 ? 8.0 : f === 2 ? 8.5 : 8.8;
  const torsoCy = (f === 1 ? 47 : f === 2 ? 45 : 43) + by;
  const torsoRx = f === 1 ? 7.2 : f === 2 ? 8.0 : 8.8;
  const torsoRy = f === 1 ? 6.5 : f === 2 ? 7.8 : 8.8;
  const footY = 58 + by;
  const shoulderY = torsoCy - torsoRy + 2;

  const drawBandana = (cx: number, y: number, w: number, isBackView: boolean, isSide: boolean) => {
    const target = frontOver;
    target.fillRect(cx - Math.round(w), y, Math.round(w * 2), 2, bandana.main);
    target.fillRect(cx - Math.round(w), y, Math.round(w * 2), 1, bandana.light);
    if (!isBackView) {
      const knotX = isSide ? cx + Math.round(w) - 1 : cx;
      target.fillShadedPolygon(
        [
          [knotX - 4, y + 1],
          [knotX + 4, y + 1],
          [knotX, y + (f === 3 ? 7 : 5)],
        ],
        bandana
      );
      if (f === 3) {
        // Golden temple bell on ceremonial collar
        target.fillDisc(knotX, y + 3, 1.8, GOLD_RAMP.main);
        target.setPixel(knotX - 1, y + 2, GOLD_RAMP.light);
      }
    } else {
      // Tied bandana tails at back of neck
      target.fillRect(cx - 2, y + 1, 4, 2, bandana.shadow);
      target.drawLine(cx - 1, y + 2, cx - 4, y + 5, bandana.main);
      target.drawLine(cx + 1, y + 2, cx + 4, y + 5, bandana.main);
    }
  };

  if (view === "side") {
    const bx = 29 + dx;
    const hx = 33 + dx;

    // Tightly curled Shiba cinnamon-roll donut tail sitting high on rump!
    behindBody.fillShadedEllipse(bx - 8 + tdx, torsoCy - 4 + tdy, f === 1 ? 4.4 : 5.0, f === 1 ? 4.4 : 5.0, coat);
    behindBody.fillDisc(bx - 8 + tdx, torsoCy - 4 + tdy, 1.5, p.bodyDeep);
    behindBody.fillDisc(bx - 9 + tdx, torsoCy - 5 + tdy, 1.4, p.accentLight);

    drawPawLegsSide(torso, behindBody, bx, torsoCy + torsoRy - 2, footY, 2.3, coat, p.accentLight, motion.legStride);
    torso.fillShadedEllipse(bx, torsoCy, torsoRx + 0.8, torsoRy, coat);
    torso.fillShadedEllipse(bx + torsoRx - 1.4, torsoCy + 0.5, 3.2, torsoRy * 0.74, cream, { dither: false });

    // Round chubby Shiba head + blunt rounded puppy muzzle + iconic Maro eyebrow!
    head.fillShadedEllipse(hx, headCy, headRx - 0.5, headRy, coat);
    head.fillShadedEllipse(hx + 7, headCy + 2.5, 4.2, 3.2, cream, { dither: false });
    head.fillDisc(hx + 10.5, headCy + 1.5, 1.2, p.nose);
    // Fluffy cream cheek mask on side
    head.fillShadedEllipse(hx + 2, headCy + 3.5, 4.8, 3.4, cream, { dither: false });
    // Iconic cream Maro eyebrow dot above eye!
    head.fillRect(hx + 1, headCy - 5, 2, 2, p.accentLight);

    // Short wide slightly forward-tilted dog ear
    const earTop = headCy - headRy - 4.5;
    head.fillShadedPolygon(
      [
        [hx - 5, headCy - 3],
        [hx - 1, earTop],
        [hx + 2, headCy - headRy + 2],
      ],
      coat
    );
    head.setPixel(hx - 1, earTop + 3, p.accentMain);

    drawBandana(hx - 1, shoulderY, 5.5, false, true);

    return {
      headX: hx,
      headTopY: headCy - headRy,
      eyeY: headCy - 1,
      leftEyeX: hx - 3,
      rightEyeX: hx + 2,
      sideEyeX: hx + 2,
      sideEyeY: headCy - 2,
      mouthX: hx + 9,
      mouthY: headCy + 4,
      cheekY: headCy + 2,
      shoulderY,
      backX: bx - 4,
      backY: torsoCy,
      tailX: bx - 8,
      tailY: torsoCy - 4,
    };
  }

  const cx = 32 + dx;
  const isBack = view === "back";

  if (isBack) {
    // Big fluffy cinnamon-roll donut tail centered proudly on rump!
    frontOver.fillShadedEllipse(cx + tdx, torsoCy - 3 + tdy, f === 1 ? 4.6 : 5.2, f === 1 ? 4.4 : 5.0, coat);
    frontOver.fillDisc(cx + tdx, torsoCy - 3 + tdy, 1.5, p.bodyDeep);
    frontOver.fillDisc(cx - 1 + tdx, torsoCy - 4 + tdy, 1.4, p.accentLight);
  } else {
    // Donut tail peeking happily above hip
    behindBody.fillShadedEllipse(cx - 9 + tdx, torsoCy - 3 + tdy, 4.0, 4.0, coat);
    behindBody.fillDisc(cx - 9 + tdx, torsoCy - 3 + tdy, 1.3, p.accentLight);
  }

  drawPawLegsFront(torso, behindBody, cx, torsoCy + torsoRy - 2, footY, f === 1 ? 3.8 : 4.3, 2.3, coat, p.accentLight, motion.legStride, view);
  torso.fillShadedEllipse(cx, torsoCy, torsoRx, torsoRy, coat);
  if (!isBack) {
    torso.fillShadedEllipse(cx, torsoCy + 0.5, torsoRx * 0.65, torsoRy * 0.74, cream, { dither: false });
    if (f >= 2) {
      torso.fillShadedEllipse(cx, shoulderY + 1, torsoRx + 2.0, 3.2, cream, { dither: false });
    }
  }

  // Short sturdy triangular Shiba ears
  const earTop = headCy - headRy - 4.5;
  for (const side of [-1, 1] as const) {
    head.fillShadedPolygon(
      [
        [cx + side * (headRx - 0.5), headCy - 3],
        [cx + side * (headRx - 1.5), earTop],
        [cx + side * 3.5, headCy - headRy + 2],
      ],
      coat
    );
    if (!isBack) {
      head.fillShadedPolygon(
        [
          [cx + side * (headRx - 2), headCy - 4],
          [cx + side * (headRx - 1.8), earTop + 2],
          [cx + side * 4.5, headCy - headRy + 3],
        ],
        cream,
        { dither: false }
      );
    }
  }

  head.fillShadedEllipse(cx, headCy, headRx, headRy, coat);
  if (!isBack) {
    // Chubby wide cream cheeks + snout + iconic Maro eyebrows!
    head.fillShadedEllipse(cx - 5.2, headCy + 2.8, 4.5, 3.8, cream, { dither: false });
    head.fillShadedEllipse(cx + 5.2, headCy + 2.8, 4.5, 3.8, cream, { dither: false });
    head.fillShadedEllipse(cx, headCy + 3.2, 4.2, 3.6, cream, { dither: false });
    head.fillDisc(cx, headCy + 1.8, 1.2, p.nose);
    // Iconic cream Maro eyebrows above eyes!
    head.fillRect(cx - 5, headCy - 5, 2, 2, p.accentLight);
    head.fillRect(cx + 3, headCy - 5, 2, 2, p.accentLight);
  } else {
    // Clean coat shadow at nape on back of head
    head.fillRect(cx - 2, headCy + 6, 4, 1, p.bodyShadow);
  }

  drawBandana(cx, shoulderY, torsoRx - 0.5, isBack, false);

  return {
    headX: cx,
    headTopY: headCy - headRy,
    eyeY: headCy - 2,
    leftEyeX: cx - 5,
    rightEyeX: cx + 3,
    sideEyeX: cx + 3,
    sideEyeY: headCy - 2,
    mouthX: cx,
    mouthY: headCy + 4,
    cheekY: headCy + 2,
    shoulderY,
    backX: cx,
    backY: torsoCy,
    tailX: cx - 8,
    tailY: torsoCy - 2,
  };
}

// ---------------------------------------------------------------------------
// 6. SPIRIT (별정령): Floating celestial wisp, halo ring, star core, flowing ribbons
// ---------------------------------------------------------------------------
function drawSpirit(ctx: DrawCtx): DirectionalAnchors {
  const { formStage: f, view, palette: p, motion, behindBody, torso, head, frontOver } = ctx;
  const coat = bodyRamp(p);
  const aura = auraRamp(p);
  const trim = trimRamp(p);

  const dx = motion.bodyDx;
  const by = motion.bodyDy;
  const hy = motion.headDy;
  const tdx = motion.tailDx;
  const tdy = motion.tailDy;

  const headCy = (f === 1 ? 30 : f === 2 ? 27 : 24) + hy;
  const headRx = f === 1 ? 8.8 : f === 2 ? 9.6 : 10.4;
  const headRy = f === 1 ? 8.0 : f === 2 ? 8.5 : 9.0;
  const cloakBottom = (f === 1 ? 50 : f === 2 ? 51 : 52) + by;
  const shoulderY = headCy + headRy - 2;

  const drawHalo = (cx: number, y: number, rx: number) => {
    behindBody.drawThickCurve(
      [
        [cx - rx, y],
        [cx, y - 3.5],
        [cx + rx, y],
      ],
      1.1,
      1.1,
      GOLD_RAMP
    );
    if (f === 3) {
      behindBody.fillDisc(cx, y - 4, 1.5, GOLD_RAMP.light);
      behindBody.fillDisc(cx - rx + 1, y - 1, 1.0, trim.light);
      behindBody.fillDisc(cx + rx - 1, y - 1, 1.0, trim.light);
    }
  };

  if (view === "side") {
    const cx = 31 + dx;
    drawHalo(cx - 1, headCy - headRy - 3, 7);

    // Twin flowing celestial ribbons streaming left behind the spirit
    behindBody.drawThickCurve(
      [
        [cx - 3, shoulderY + 3],
        [cx - 13, shoulderY + 5 + tdy],
        [cx - 20 + tdx, shoulderY + 1 + tdy],
      ],
      2.6,
      0.8,
      aura
    );
    if (f >= 2) {
      behindBody.drawThickCurve(
        [
          [cx - 4, shoulderY + 7],
          [cx - 12, cloakBottom - 1 + tdy],
          [cx - 17 + tdx, cloakBottom + 3 + tdy],
        ],
        2.0,
        0.7,
        trim
      );
    }

    // Soft curved floating ghost-wisp robe (seamless body to wavy hem)
    const bodyMidY = (shoulderY + cloakBottom) * 0.5;
    const bodyHalfH = Math.max(6, (cloakBottom - shoulderY) * 0.52);
    torso.fillShadedEllipse(cx, bodyMidY, 7.6, bodyHalfH, coat);
    torso.fillShadedEllipse(cx - 3.5, cloakBottom - 2, 3.2, 2.8, coat, { dither: false });
    torso.fillShadedEllipse(cx + 3.5, cloakBottom - 2, 3.2, 2.8, coat, { dither: false });
    torso.fillShadedEllipse(cx, cloakBottom - 1, 3.6, 3.0, aura, { dither: false });
    // Pointed backward-sweeping star hood wisp + curved ear wisp
    head.fillShadedEllipse(cx, headCy, headRx, headRy, coat);
    head.fillShadedPolygon(
      [
        [cx - 4, headCy - headRy + 2],
        [cx - 14, headCy - headRy - 4],
        [cx - 5, headCy - 1],
      ],
      aura
    );

    // Luminous inner star core crystal peeking on chest
    frontOver.fillDisc(cx + 5, shoulderY + 4, 2.3, GOLD_RAMP.light);
    frontOver.setPixel(cx + 5, shoulderY + 4, p.accentLight);

    if (f >= 2) {
      // Orbiting star mote
      frontOver.fillDisc(cx - 10, headCy + 2, 1.8, GOLD_RAMP.main);
      frontOver.setPixel(cx - 10, headCy + 2, GOLD_RAMP.light);
    }

    return {
      headX: cx,
      headTopY: headCy - headRy,
      eyeY: headCy - 1,
      leftEyeX: cx - 3,
      rightEyeX: cx + 2,
      sideEyeX: cx + 3,
      sideEyeY: headCy - 2,
      mouthX: cx + 6,
      mouthY: headCy + 3,
      cheekY: headCy + 2,
      shoulderY,
      backX: cx - 3,
      backY: shoulderY + 4,
      tailX: cx - 8,
      tailY: cloakBottom,
      hovering: true,
    };
  }

  // FRONT or BACK
  const cx = 32 + dx;
  const isBack = view === "back";
  drawHalo(cx, headCy - headRy - 3, f === 3 ? 9.5 : 7.5);

  // Flowing twin celestial ribbons flanking lower cloak
  const ribbonLayer = isBack ? frontOver : behindBody;
  for (const side of [-1, 1] as const) {
    ribbonLayer.drawThickCurve(
      [
        [cx + side * 6, shoulderY + 3],
        [cx + side * (f === 3 ? 16 : 13), shoulderY + 6 + tdy],
        [cx + side * (f === 3 ? 19 : 15) + tdx, cloakBottom + 1 + tdy],
      ],
      2.6,
      0.8,
      aura
    );
  }

  // Soft rounded bell-wisp cloak with seamless body and scalloped floating hem
  const bodyMidY = (shoulderY + cloakBottom) * 0.5;
  const bodyHalfH = Math.max(6.5, (cloakBottom - shoulderY) * 0.54);
  torso.fillShadedEllipse(cx, bodyMidY, f === 1 ? 8.0 : f === 2 ? 8.8 : 9.6, bodyHalfH, coat);
  torso.fillShadedEllipse(cx - 4.5, cloakBottom - 2, 3.4, 2.8, coat, { dither: false });
  torso.fillShadedEllipse(cx + 4.5, cloakBottom - 2, 3.4, 2.8, coat, { dither: false });
  torso.fillShadedEllipse(cx, cloakBottom - 1, 3.8, 3.2, coat, { dither: false });
  torso.fillShadedEllipse(cx, bodyMidY - 0.5, 5.0, bodyHalfH * 0.68, aura, { dither: false });

  // Soft curved star-ear wisps atop head
  for (const side of [-1, 1] as const) {
    head.fillShadedPolygon(
      [
        [cx + side * (headRx - 1), headCy - 2],
        [cx + side * (headRx + 4), headCy - headRy - (f === 1 ? 5 : 7)],
        [cx + side * 3, headCy - headRy + 2],
      ],
      coat
    );
  }

  head.fillShadedEllipse(cx, headCy, headRx, headRy, coat);

  if (!isBack) {
    // Glowing 4-point star crystal core on chest
    torso.fillDisc(cx, shoulderY + 4, 2.3, GOLD_RAMP.main);
    torso.drawLine(cx, shoulderY + 1, cx, shoulderY + 7, GOLD_RAMP.light);
    torso.drawLine(cx - 3, shoulderY + 4, cx + 3, shoulderY + 4, GOLD_RAMP.light);
    if (f >= 2) {
      head.fillDisc(cx, headCy - 5, 1.3, GOLD_RAMP.light);
    }
  } else {
    // Glowing crescent-star emblem on cloak back
    frontOver.fillDisc(cx, shoulderY + 5, 2.2, GOLD_RAMP.light);
    frontOver.setPixel(cx + 1, shoulderY + 4, p.bodyMain);
  }

  if (f >= 2) {
    // Orbiting twin celestial star-motes
    for (const side of [-1, 1] as const) {
      const mx = cx + side * (headRx + 6);
      const my = headCy + 2 + (side === 1 ? -1 : 1) * (motion.tailDy || 0);
      behindBody.fillDisc(mx, my, 1.7, GOLD_RAMP.main);
      behindBody.setPixel(mx, my, GOLD_RAMP.light);
    }
  }

  return {
    headX: cx,
    headTopY: headCy - headRy,
    eyeY: headCy - 2,
    leftEyeX: cx - 5,
    rightEyeX: cx + 3,
    sideEyeX: cx + 3,
    sideEyeY: headCy - 2,
    mouthX: cx,
    mouthY: headCy + 4,
    cheekY: headCy + 2,
    shoulderY,
    backX: cx,
    backY: shoulderY + 4,
    tailX: cx,
    tailY: cloakBottom,
    hovering: true,
  };
}

// ---------------------------------------------------------------------------
// 7. LUMI (루미): the single unified companion — round cream body, soft rounded
//    ears (neither dog nor cat), teal star badge, curled star-tip tail
// ---------------------------------------------------------------------------
function drawLumi(ctx: DrawCtx): DirectionalAnchors {
  const { formStage: f, view, palette: p, motion, behindBody, torso, head, frontOver } = ctx;
  const coat = bodyRamp(p);
  const cream = accentRamp(p);
  const teal = trimRamp(p);

  const dx = motion.bodyDx;
  const by = motion.bodyDy;
  const hy = motion.headDy;
  const tdx = motion.tailDx;
  const tdy = motion.tailDy;

  const headCy = (f === 1 ? 33 : f === 2 ? 29 : 26) + hy;
  const headRx = f === 1 ? 10.0 : f === 2 ? 10.6 : 11.0;
  const headRy = f === 1 ? 8.4 : f === 2 ? 8.8 : 9.2;
  const torsoCy = (f === 1 ? 47 : f === 2 ? 45 : 43) + by;
  const torsoRx = f === 1 ? 7.0 : f === 2 ? 7.8 : 8.6;
  const torsoRy = f === 1 ? 6.4 : f === 2 ? 7.6 : 8.6;
  const footY = 58 + by;
  const shoulderY = torsoCy - torsoRy + 2;
  const earTop = headCy - headRy - (f === 1 ? 3.5 : 4.5);

  const drawStarTail = (x: number, y: number) => {
    behindBody.fillShadedEllipse(x, y, f === 1 ? 3.6 : 4.2, f === 1 ? 3.6 : 4.2, coat);
    behindBody.fillDisc(x - 1, y - 3, 1.5, teal.main);
    behindBody.setPixel(x - 1, y - 3, teal.light);
  };

  if (view === "side") {
    const bx = 29 + dx;
    const hx = 33 + dx;

    drawStarTail(bx - 8 + tdx, torsoCy - 4 + tdy);
    drawPawLegsSide(torso, behindBody, bx, torsoCy + torsoRy - 2, footY, 2.3, coat, p.accentLight, motion.legStride);
    torso.fillShadedEllipse(bx, torsoCy, torsoRx + 0.8, torsoRy, coat);
    torso.fillShadedEllipse(bx + torsoRx - 1.4, torsoCy + 0.5, 3.0, torsoRy * 0.72, cream, { dither: false });

    head.fillShadedEllipse(hx, headCy, headRx - 0.5, headRy, coat);
    head.fillShadedEllipse(hx + 7, headCy + 2.5, 3.8, 3.0, cream, { dither: false });
    head.fillDisc(hx + 10, headCy + 1.5, 1.1, p.nose);
    head.fillShadedEllipse(hx + 2, headCy + 3.5, 4.4, 3.2, cream, { dither: false });

    head.fillShadedEllipse(hx - 2, earTop + 3.2, 3.2, 3.8, coat);
    head.setPixel(hx - 2, earTop + 3, p.accentMain);

    torso.fillDisc(bx + 3, shoulderY + 3, 1.6, teal.main);

    return {
      headX: hx,
      headTopY: headCy - headRy,
      eyeY: headCy - 1,
      leftEyeX: hx - 3,
      rightEyeX: hx + 2,
      sideEyeX: hx + 2,
      sideEyeY: headCy - 2,
      mouthX: hx + 9,
      mouthY: headCy + 4,
      cheekY: headCy + 2,
      shoulderY,
      backX: bx - 4,
      backY: torsoCy,
      tailX: bx - 8,
      tailY: torsoCy - 4,
    };
  }

  const cx = 32 + dx;
  const isBack = view === "back";

  if (isBack) {
    frontOver.fillShadedEllipse(cx + tdx, torsoCy - 3 + tdy, f === 1 ? 4.0 : 4.6, f === 1 ? 4.0 : 4.6, coat);
    frontOver.fillDisc(cx - 1 + tdx, torsoCy - 6 + tdy, 1.4, teal.main);
  } else {
    drawStarTail(cx - 9 + tdx, torsoCy - 3 + tdy);
  }

  drawPawLegsFront(torso, behindBody, cx, torsoCy + torsoRy - 2, footY, f === 1 ? 3.7 : 4.2, 2.3, coat, p.accentLight, motion.legStride, view);
  torso.fillShadedEllipse(cx, torsoCy, torsoRx, torsoRy, coat);
  if (!isBack) {
    torso.fillShadedEllipse(cx, torsoCy + 0.5, torsoRx * 0.62, torsoRy * 0.72, cream, { dither: false });
    torso.fillDisc(cx, shoulderY + 4, 1.8, teal.main);
    torso.setPixel(cx - 1, shoulderY + 3, teal.light);
  }

  for (const side of [-1, 1] as const) {
    head.fillShadedEllipse(cx + side * (headRx - 2.5), earTop + 3.6, 3.4, 4.2, coat);
    if (!isBack) {
      head.fillShadedEllipse(cx + side * (headRx - 2.5), earTop + 4, 1.8, 2.6, cream, { dither: false });
    }
  }

  head.fillShadedEllipse(cx, headCy, headRx, headRy, coat);
  if (!isBack) {
    head.fillShadedEllipse(cx - 4.8, headCy + 2.8, 4.2, 3.6, cream, { dither: false });
    head.fillShadedEllipse(cx + 4.8, headCy + 2.8, 4.2, 3.6, cream, { dither: false });
    head.fillShadedEllipse(cx, headCy + 3.2, 3.8, 3.4, cream, { dither: false });
    head.fillDisc(cx, headCy + 1.8, 1.1, p.nose);
  } else {
    head.fillRect(cx - 2, headCy + 6, 4, 1, p.bodyShadow);
  }

  return {
    headX: cx,
    headTopY: headCy - headRy,
    eyeY: headCy - 2,
    leftEyeX: cx - 5,
    rightEyeX: cx + 3,
    sideEyeX: cx + 3,
    sideEyeY: headCy - 2,
    mouthX: cx,
    mouthY: headCy + 4,
    cheekY: headCy + 2,
    shoulderY,
    backX: cx,
    backY: torsoCy,
    tailX: cx - 8,
    tailY: torsoCy - 2,
  };
}

export function drawSpeciesLayers(
  species: SpeciesId,
  formStage: FormStage,
  view: FacingView,
  palette: PetPalette,
  motion: FrameMotion
): SpeciesLayers {
  const behindBody = new PixelGrid();
  const torso = new PixelGrid();
  const head = new PixelGrid();
  const frontOver = new PixelGrid();
  const ctx: DrawCtx = {
    formStage,
    view,
    palette,
    motion,
    behindBody,
    torso,
    head,
    frontOver,
  };

  let anchors: DirectionalAnchors;
  switch (species) {
    case "fox":
      anchors = drawFox(ctx);
      break;
    case "cat":
      anchors = drawCat(ctx);
      break;
    case "owl":
      anchors = drawOwl(ctx);
      break;
    case "dragon":
      anchors = drawDragon(ctx);
      break;
    case "shiba":
      anchors = drawShiba(ctx);
      break;
    case "spirit":
      anchors = drawSpirit(ctx);
      break;
    case "lumi":
      anchors = drawLumi(ctx);
      break;
  }

  return { behindBody, torso, head, frontOver, anchors };
}

export function isHoveringSpecies(species: SpeciesId): boolean {
  return species === "spirit";
}
