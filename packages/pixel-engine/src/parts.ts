import { FIXED_SWATCHES, resolvePetPalette, type PetPalette } from "./palettes";
import { PixelGrid } from "./primitives";
import type { DirectionalAnchors, FrameMotion } from "./speciesSprites";
import type { AnimState, FacingView } from "./types";

export type { DirectionalAnchors, FrameMotion };
export type PetAnchors = DirectionalAnchors;
export { PixelGrid };

export function resolveFrameMotion(
  state: AnimState,
  frameIndex: number,
  hovering = false
): FrameMotion {
  const f = Math.abs(Math.floor(frameIndex));
  switch (state) {
    case "idle": {
      const idx = f % 2;
      return {
        bodyDx: 0,
        bodyDy: hovering ? (idx === 0 ? 0 : -1) : 0,
        headDy: idx === 1 ? 1 : 0,
        legStride: 0,
        tailDx: idx === 1 ? -1 : 0,
        tailDy: idx === 1 ? -1 : 0,
        eyeMode: "open",
        mouthMode: "closed",
        extraSparkle: 0,
        sleepZPhase: 0,
      };
    }
    case "walk": {
      const idx = f % 4;
      const strideMap: Array<-1 | 0 | 1> = [0, 1, 0, -1];
      const bobMap = [0, -1, 0, -1];
      const hoverDx = hovering ? [0, 1, 0, -1][idx] : 0;
      const tailWag = [0, -1, 0, 1][idx];
      return {
        bodyDx: hoverDx,
        bodyDy: bobMap[idx],
        headDy: bobMap[idx],
        legStride: strideMap[idx],
        tailDx: tailWag,
        tailDy: bobMap[idx],
        eyeMode: "open",
        mouthMode: "closed",
        extraSparkle: 0,
        sleepZPhase: 0,
      };
    }
    case "talk": {
      const idx = f % 2;
      return {
        bodyDx: 0,
        bodyDy: 0,
        headDy: idx === 1 ? -1 : 0,
        legStride: 0,
        tailDx: idx === 1 ? 1 : 0,
        tailDy: 0,
        eyeMode: "open",
        mouthMode: idx === 1 ? "open" : "closed",
        extraSparkle: 0,
        sleepZPhase: 0,
      };
    }
    case "happy": {
      const idx = f % 4;
      const jumpMap = [1, -2, -3, 0];
      return {
        bodyDx: 0,
        bodyDy: jumpMap[idx],
        headDy: jumpMap[idx],
        legStride: idx === 1 || idx === 2 ? 1 : 0,
        tailDx: idx % 2 === 1 ? -1 : 1,
        tailDy: jumpMap[idx],
        eyeMode: "happy",
        mouthMode: "smile",
        extraSparkle: idx + 1,
        sleepZPhase: 0,
      };
    }
    case "rest": {
      const idx = f % 2;
      return {
        bodyDx: 0,
        bodyDy: hovering ? 1 + idx : 2,
        headDy: hovering ? 1 + idx : 2 + idx,
        legStride: 0,
        tailDx: 0,
        tailDy: 2,
        eyeMode: "rest",
        mouthMode: "closed",
        extraSparkle: 0,
        sleepZPhase: idx + 1,
      };
    }
  }
}

function buildTraitMap(p: PetPalette) {
  return {
    K: p.outline,
    L: p.bodyLight,
    M: p.bodyMain,
    S: p.bodyShadow,
    D: p.bodyDeep,
    H: p.accentLight,
    A: p.accentMain,
    T: p.trimLight,
    U: p.trimMain,
    V: p.trimShadow,
    Q: p.auraLight,
    R: p.auraMain,
    Z: p.auraShadow,
    G: p.eyeGlow,
  };
}

/** Draws evolution `tailBack` extras behind body (front/side) or over back (back). */
export function drawTailBackTrait(
  grid: PixelGrid,
  tailBack: string,
  anchors: DirectionalAnchors,
  palette: PetPalette,
  dx: number,
  dy: number,
  view: FacingView = "front"
): void {
  const tx = Math.round(anchors.tailX + dx);
  const ty = Math.round(anchors.tailY + dy);
  const map = buildTraitMap(palette);

  if (tailBack === "tail_2") {
    const ox = view === "back" ? tx - 4 : tx - 9;
    grid.drawStamp(
      ox,
      ty - 8,
      [
        ".TT.....",
        "TTLL....",
        ".LMSM...",
        "..LMSM..",
        "...SSDD.",
      ],
      map
    );
  } else if (tailBack === "tail_3") {
    const ox = view === "back" ? tx - 5 : tx - 10;
    grid.drawStamp(
      ox,
      ty - 11,
      [
        "..TT.......",
        ".TTLL......",
        "..LMMS.TT..",
        "...LMSSLL..",
        ".TT.SSMM...",
        "TTLL..SS...",
        ".LMMS......",
        "..SSDD.....",
      ],
      map
    );
  } else if (
    tailBack === "ribbon_1" ||
    tailBack === "ribbon_2" ||
    tailBack === "ribbon_3"
  ) {
    const sw = FIXED_SWATCHES;
    const ribMap = {
      R: sw.ribbonLight,
      M: sw.ribbonMain,
      S: sw.ribbonShadow,
      G: sw.goldLight,
    };
    const rx = view === "side" ? tx - 7 : tx - 5;
    if (tailBack === "ribbon_1") {
      grid.drawStamp(rx, ty - 5, ["RRG.RR", "MMGGMM", "SS..SS"], ribMap);
    } else if (tailBack === "ribbon_2") {
      grid.drawStamp(
        rx - 1,
        ty - 6,
        ["RR..G..RR", "MMRRGRRMM", ".SSMMMSS.", "..SS..SS."],
        ribMap
      );
    } else {
      grid.drawStamp(
        rx - 2,
        ty - 8,
        [
          "RR...GG...RR",
          "MMRRGGGGMMSS",
          ".SSMMMMMMSS.",
          "..SS....SS..",
          ".RR......MM.",
          ".SS......SS.",
        ],
        ribMap
      );
    }
  }
}

/** Draws evolution `auraWing` behind shoulders (front/side) or over back (back). */
export function drawAuraWingTrait(
  grid: PixelGrid,
  auraWing: string,
  anchors: DirectionalAnchors,
  palette: PetPalette,
  dx: number,
  dy: number,
  view: FacingView = "front"
): void {
  if (!auraWing || auraWing === "none") return;
  const map = buildTraitMap(palette);
  const cy = Math.round(anchors.shoulderY + dy - 6);
  const cx = Math.round(anchors.headX + dx);

  if (view === "side") {
    const wx = Math.round(anchors.backX + dx - 8);
    if (auraWing === "wing_1") {
      grid.drawStamp(wx, cy, ["QQQ...", "QRRS..", ".RRZRR", "..ZZZZ"], map);
    } else if (auraWing === "wing_2") {
      grid.drawStamp(
        wx - 2,
        cy - 1,
        ["QQQQ....", "QRRRR...", ".RRRRZ..", "..RRZZRR", "...ZZZZZ"],
        map
      );
    } else {
      grid.drawStamp(
        wx - 4,
        cy - 2,
        [
          "TTQQQ....",
          "QQRRRR...",
          ".QRRRRZ..",
          "..RRRRZZ.",
          "..RRRZZRR",
          "...ZZZZZZ",
        ],
        map
      );
    }
    return;
  }

  const lx = cx - 17;
  const rx = cx + 10;

  if (auraWing === "wing_1") {
    grid.drawStamp(lx, cy, ["QQQ...", "QRRS..", ".RRZRR", "..ZZZZ"], map);
    grid.drawStamp(rx, cy, ["...QQQ", "..SRRQ", "RRZRR.", "ZZZZ.."], map);
  } else if (auraWing === "wing_2") {
    grid.drawStamp(
      lx - 2,
      cy - 1,
      ["QQQQ....", "QRRRR...", ".RRRRZ..", "..RRZZRR", "...ZZZZZ"],
      map
    );
    grid.drawStamp(
      rx,
      cy - 1,
      ["....QQQQ", "...RRRRQ", "..ZRRRR.", "RRZZRR..", "ZZZZZ..."],
      map
    );
  } else if (auraWing === "wing_3") {
    grid.drawStamp(
      lx - 3,
      cy - 2,
      [
        "TTQQQ....",
        "QQRRRR...",
        ".QRRRRZ..",
        "..RRRRZZ.",
        "..RRRZZRR",
        "...ZZZZZZ",
      ],
      map
    );
    grid.drawStamp(
      rx,
      cy - 2,
      [
        "....QQQTT",
        "...RRRRQQ",
        "..ZRRRRQ.",
        ".ZZRRRR..",
        "RRZZRRR..",
        "ZZZZZZ...",
      ],
      map
    );
  }
}

/** Draws catalog `back` wearables (`cape_star`, `back_backpack`, `back_book`, `back_charm`). */
export function drawBackWearable(
  grid: PixelGrid,
  wearableId: string | null,
  anchors: DirectionalAnchors,
  dx: number,
  dy: number,
  view: FacingView = "front",
  outlineColor?: readonly [number, number, number, number]
): void {
  if (!wearableId) return;
  const sw = FIXED_SWATCHES;
  const sx = Math.round(anchors.headX + dx);
  const sy = Math.round(anchors.shoulderY + dy);
  const bx = Math.round(anchors.backX + dx);
  const by = Math.round(anchors.backY + dy);
  const k = outlineColor;

  switch (wearableId) {
    case "cape_star": {
      const capeMap = {
        L: sw.capeLight,
        M: sw.capeMain,
        S: sw.capeShadow,
        G: sw.goldLight,
        K: k,
      };
      if (view === "back") {
        grid.drawStamp(
          bx - 10,
          sy - 3,
          [
            "...KKKKKKKKKKKKKK...",
            "..KLLLLLLLLLLLLLLK..",
            ".KLMMGMMMMMMMMGMMMK.",
            ".KLMMMMMMMMMMMMMMMK.",
            "KLMMMMMMMMGMMMMMMMMS",
            "KLMMMMMMMMMMMMMMMMMS",
            "KSMMMGMMMMMMMMGMMMMS",
            "KSMMMMMMMMMMMMMMMMMS",
            ".KSSSSSSSSSSSSSSSSK.",
          ],
          capeMap
        );
      } else if (view === "side") {
        grid.drawStamp(
          bx - 8,
          sy - 1,
          [
            "...KKLLK",
            "..KLMMMK",
            ".KLMMGMK",
            "KLMMMMMK",
            "KSMMMGMK",
            "KSSSSSSK",
          ],
          capeMap
        );
      } else {
        grid.drawStamp(
          sx - 13,
          sy - 1,
          [
            "..LLLL..........LLLL..",
            ".LMMMMS........SMMMMS.",
            ".LMGMSSS......SSSMGMS.",
            "LMMMMMSS......SSMMMMMS",
            "SSSSSSSS......SSSSSSSS",
          ],
          capeMap
        );
      }
      break;
    }
    case "back_backpack": {
      const packMap = {
        L: sw.packLight,
        M: sw.packMain,
        S: sw.packShadow,
        G: sw.goldMain,
        K: k,
      };
      if (view === "back") {
        grid.drawStamp(
          bx - 5,
          sy,
          [
            "..KKKKKKKK..",
            ".KLLLLLLLLK.",
            ".KLMMMMMMMK.",
            "KLMGGGGGGMMK",
            "KLMMMMMMMMSK",
            "KLMMMMMMMMSS",
            "KSSSSSSSSSSK",
            ".KKKKKKKKKK.",
          ],
          packMap
        );
      } else if (view === "side") {
        grid.drawStamp(
          bx - 7,
          sy,
          [
            ".KKKKKK.",
            "KLLLLLLK",
            "KLMMMMMK",
            "KLMGGMMK",
            "KLMMMMMK",
            "KSSSSSSK",
            ".KKKKKK.",
          ],
          packMap
        );
      } else {
        // Neat shoulder strap hints hugging torso chest
        grid.drawStamp(
          sx - 6,
          sy + 1,
          [
            "KM........MK",
            "KS........SK",
            "KM........MK",
          ],
          packMap
        );
      }
      break;
    }
    case "back_book": {
      const bookX = view === "side" ? bx - 12 : sx + 10;
      const bookY = sy - 11;
      grid.drawStamp(
        bookX,
        bookY,
        [
          ".LLLLLL.",
          "LMMGGMMS",
          "LMGGGGMS",
          "LCCCCCCM",
          "LMMMMMMS",
          ".SSSSSS.",
        ],
        {
          L: sw.bookLight,
          M: sw.bookMain,
          S: sw.bookShadow,
          G: sw.goldLight,
          C: sw.creamLight,
        }
      );
      break;
    }
    case "back_charm": {
      const charmX = view === "side" ? bx - 2 : view === "back" ? bx + 2 : sx + 9;
      const charmY = view === "back" ? by - 2 : sy;
      grid.drawStamp(
        charmX,
        charmY,
        [
          ".LL.",
          "LMM.",
          ".JJ.",
          "JGGJ",
          ".JJ.",
          ".GG.",
          "LMM.",
          "MMS.",
          "S.S.",
        ],
        {
          L: sw.charmLight,
          M: sw.charmMain,
          S: sw.capShadow,
          J: sw.charmJade,
          G: sw.goldMain,
        }
      );
      break;
    }
    case "clover_rain_cape": {
      const capeMap = {
        L: [158, 224, 245, 255] as const,
        M: [114, 183, 217, 255] as const,
        S: [66, 128, 173, 255] as const,
        R: sw.capLight,
        G: sw.goldLight,
        K: k,
      };
      if (view === "back") {
        grid.drawStamp(
          bx - 9,
          sy - 2,
          [
            "..KKKKKKKKKKKKK..",
            ".KLLLLLLLLLLLLLK.",
            ".KLMMMMMMMMMMMMK.",
            "KLMRRMMMMGGGMMMSS",
            "KLMLLMMMMMMMMMMSS",
            "KSMMMGGGGMMMMMMMS",
            "KSSSSSSSSSSSSSSSS",
            ".KKKKKKKKKKKKKKK.",
          ],
          capeMap
        );
      } else if (view === "side") {
        grid.drawStamp(
          bx - 8,
          sy - 1,
          [
            "..KKLLK",
            ".KLMMMK",
            "KLMRMGK",
            "KLMLLMK",
            "KSSSSSK",
          ],
          capeMap
        );
      } else {
        grid.drawStamp(
          sx - 12,
          sy - 1,
          [
            "..LLLL........LLLL..",
            ".LMMGMS......SMGMMS.",
            "SMMMMMSS....SSMMMMMS",
            "SSSSSSSS....SSSSSSSS",
          ],
          capeMap
        );
      }
      break;
    }
  }
}

/** Draws expressive 3x3 (front) or 2x3 (side) pet eyes & mouth. Skipped on back view. */
export function drawFaceExpression(
  grid: PixelGrid,
  anchors: DirectionalAnchors,
  palette: PetPalette,
  eyeTrait: string,
  motion: FrameMotion,
  view: FacingView = "front",
  isAvian = false
): void {
  if (view === "back" || anchors.customFace) return;

  // Chibi sticker face (v2): small dark oval eyes set wide and low,
  // a white glint, always-on pink cheeks and a tiny "w" mouth.
  const ink = palette.outline;
  const isSharp = eyeTrait === "sharp";
  const glint =
    eyeTrait === "mystic" || eyeTrait === "radiant"
      ? palette.eyeGlow
      : palette.eyeWhite;

  const drawEye = (ex: number, ey: number, caretShift: number) => {
    if (motion.eyeMode === "rest" || motion.eyeMode === "blink") {
      grid.fillRect(ex, ey + 2, 2, 1, ink);
      return;
    }
    if (motion.eyeMode === "happy") {
      const cx = ex + caretShift;
      grid.setPixel(cx, ey + 2, ink);
      grid.setPixel(cx + 1, ey + 1, ink);
      grid.setPixel(cx + 2, ey + 2, ink);
      return;
    }
    grid.fillRect(ex, ey, 2, 3, palette.eyeMain);
    grid.setPixel(ex, ey, glint);
    if (eyeTrait === "bright" || eyeTrait === "radiant") {
      grid.setPixel(ex + 1, ey + 2, palette.eyeGlow);
    }
    if (eyeTrait === "mystic") {
      grid.setPixel(ex + 1, ey - 1, palette.auraMain);
    }
    if (isSharp) {
      grid.setPixel(ex - 1, ey - 1, ink);
      grid.setPixel(ex, ey - 1, ink);
    }
  };

  if (view === "side") {
    const sx = Math.round(anchors.sideEyeX);
    const sy = Math.round(anchors.sideEyeY);
    drawEye(sx, sy, 0);
    grid.fillRect(sx - 1, sy + 4, 3, 2, palette.blush);
    if (!isAvian) {
      const mx = Math.round(anchors.mouthX);
      const my = Math.round(anchors.mouthY);
      if (motion.mouthMode === "open") {
        grid.setPixel(mx, my, ink);
        grid.setPixel(mx, my + 1, palette.blush);
      } else {
        grid.setPixel(mx, my, ink);
        grid.setPixel(mx - 1, my + 1, ink);
      }
    }
    return;
  }

  const lx = Math.round(anchors.leftEyeX);
  const rx = Math.round(anchors.rightEyeX);
  const ey = Math.round(anchors.eyeY);
  const mx = Math.round(anchors.mouthX);
  const my = Math.round(anchors.mouthY);

  drawEye(lx, ey, -1);
  drawEye(rx, ey, 0);

  // cheeks: always on, a little wider when happy
  const wide = motion.eyeMode === "happy" ? 1 : 0;
  grid.fillRect(lx - 2 - wide, ey + 4, 3 + wide, 2, palette.blush);
  grid.fillRect(rx + 1, ey + 4, 3 + wide, 2, palette.blush);

  if (isAvian) {
    if (motion.mouthMode === "open") {
      grid.setPixel(mx, my + 1, palette.blush);
    }
    return;
  }

  if (motion.mouthMode === "open") {
    grid.setPixel(mx - 1, my, ink);
    grid.setPixel(mx + 1, my, ink);
    grid.setPixel(mx, my, palette.blush);
    grid.setPixel(mx, my + 1, palette.blush);
    grid.setPixel(mx - 1, my + 1, ink);
    grid.setPixel(mx + 1, my + 1, ink);
    grid.setPixel(mx, my + 2, ink);
  } else {
    // tiny "w"
    grid.setPixel(mx - 2, my, ink);
    grid.setPixel(mx - 1, my + 1, ink);
    grid.setPixel(mx, my, ink);
    grid.setPixel(mx + 1, my + 1, ink);
    grid.setPixel(mx + 2, my, ink);
  }
}

/** Draws catalog `face` wearables. Hidden on back view. */
export function drawFaceWearable(
  grid: PixelGrid,
  wearableId: string | null,
  anchors: DirectionalAnchors,
  view: FacingView = "front"
): void {
  if (!wearableId || view === "back") return;
  const sw = FIXED_SWATCHES;

  if (view === "side") {
    const sx = Math.round(anchors.sideEyeX);
    const sy = Math.round(anchors.sideEyeY);
    const cy = Math.round(anchors.cheekY);

    switch (wearableId) {
      case "glasses_round": {
        grid.drawStamp(
          sx - 1,
          sy - 1,
          [
            ".FFF.",
            "FG..M",
            "M...S",
            ".SSS.",
          ],
          {
            F: sw.silverLight,
            M: sw.silverMain,
            S: sw.silverShadow,
            G: sw.glassesGlint,
          }
        );
        grid.drawLine(sx - 6, sy + 1, sx - 2, sy + 1, sw.silverMain);
        break;
      }
      case "glasses_sunglasses": {
        grid.drawStamp(
          sx - 1,
          sy - 1,
          [
            "DDDDD",
            "DGDDD",
            "DDDDD",
            ".DDD.",
          ],
          { D: sw.sunglassDark, G: sw.sunglassGlint }
        );
        grid.drawLine(sx - 6, sy, sx - 2, sy, sw.sunglassDark);
        break;
      }
      case "face_blush": {
        grid.setPixel(sx - 1, cy + 1, sw.blushLight);
        grid.setPixel(sx, cy + 1, sw.blushMain);
        grid.setPixel(sx + 1, cy + 1, sw.blushMain);
        break;
      }
      case "face_monocle": {
        grid.drawStamp(
          sx - 1,
          sy - 1,
          [
            ".GGG.",
            "G...M",
            "M...S",
            ".SSS.",
            "...S.",
            "...M.",
            "...S.",
          ],
          { G: sw.goldLight, M: sw.goldMain, S: sw.goldShadow }
        );
        break;
      }
    }
    return;
  }

  const lx = Math.round(anchors.leftEyeX);
  const rx = Math.round(anchors.rightEyeX);
  const ey = Math.round(anchors.eyeY);
  const cy = Math.round(anchors.cheekY);

  switch (wearableId) {
    case "glasses_round": {
      const map = {
        F: sw.silverLight,
        M: sw.silverMain,
        S: sw.silverShadow,
        G: sw.glassesGlint,
      };
      const ring = [
        ".FFF.",
        "FG..M",
        "M...S",
        ".SSS.",
      ];
      grid.drawStamp(lx - 1, ey - 1, ring, map);
      grid.drawStamp(rx - 1, ey - 1, ring, map);
      grid.fillRect(lx + 4, ey + 1, Math.max(1, rx - lx - 5), 1, sw.silverMain);
      break;
    }
    case "glasses_sunglasses": {
      const map = { D: sw.sunglassDark, G: sw.sunglassGlint };
      grid.drawStamp(
        lx - 1,
        ey - 1,
        [
          "DDDDDDDDDDDDD",
          "DGDDGDDDGDDGD",
          "DDDDD.D.DDDDD",
          ".DDD.....DDD.",
        ],
        map
      );
      break;
    }
    case "face_blush": {
      grid.fillRect(lx - 1, cy + 1, 2, 1, sw.blushMain);
      grid.setPixel(lx, cy + 1, sw.blushLight);
      grid.fillRect(rx + 2, cy + 1, 2, 1, sw.blushMain);
      grid.setPixel(rx + 2, cy + 1, sw.blushLight);
      break;
    }
    case "face_monocle": {
      grid.drawStamp(
        rx - 1,
        ey - 1,
        [
          ".GGG.",
          "G...M",
          "M...S",
          "M...S",
          ".SSS.",
          "...S.",
          "...M.",
          "...S.",
        ],
        {
          G: sw.goldLight,
          M: sw.goldMain,
          S: sw.goldShadow,
        }
      );
      break;
    }
  }
}

/** Draws evolution `headGear` (`band_1`, `crown_band`, `horn_1`, `horn_2`, `halo_crown`). */
export function drawHeadGearTrait(
  grid: PixelGrid,
  headGear: string,
  anchors: DirectionalAnchors,
  palette: PetPalette,
  view: FacingView = "front"
): void {
  if (!headGear || headGear === "none") return;
  const cx = Math.round(anchors.headX);
  const topY = Math.round(anchors.headTopY);
  const map = buildTraitMap(palette);

  switch (headGear) {
    case "band_1": {
      if (view === "side") {
        grid.drawStamp(
          cx - 5,
          topY,
          [
            "KTTTTTTTTK",
            "KUUUHHUUUK",
          ],
          map
        );
      } else {
        grid.drawStamp(
          cx - 6,
          topY,
          [
            "KTTTTTTTTTTK",
            "KUUUUHHUUUUK",
          ],
          map
        );
      }
      break;
    }
    case "crown_band": {
      grid.drawStamp(
        cx - 5,
        topY - 2,
        [
          "..T.TT.T..",
          ".KUUUUUUK.",
          ".KVVGGVVK.",
        ],
        map
      );
      break;
    }
    case "horn_1": {
      if (view === "side") {
        grid.drawStamp(cx - 2, topY - 4, ["KT.", "KUS", ".KV"], map);
      } else {
        grid.drawStamp(cx - 6, topY - 4, ["KT.", "KUS", ".KV"], map);
        grid.drawStamp(cx + 3, topY - 4, [".TK", "SUK", "VK."], map);
      }
      break;
    }
    case "horn_2": {
      if (view === "side") {
        grid.drawStamp(
          cx - 3,
          topY - 6,
          ["TT..", "TUS.", ".UVK", "..VK"],
          map
        );
      } else {
        grid.drawStamp(
          cx - 7,
          topY - 6,
          ["TT..", "TUS.", ".UVK", "..VK"],
          map
        );
        grid.drawStamp(
          cx + 3,
          topY - 6,
          ["..TT", ".SUT", "KVU.", "KV.."],
          map
        );
      }
      break;
    }
    case "halo_crown": {
      grid.drawStamp(
        cx - 5,
        topY - 7,
        [
          "..TTTTTT..",
          ".TQQQQQQT.",
          "..UUUUUU..",
        ],
        map
      );
      break;
    }
  }
}

/** Draws catalog `head` wearables (`hat_beret`, `hat_crown`, `hat_headset`, `hat_cap`, `hat_ribbon`). */
export function drawHeadWearable(
  grid: PixelGrid,
  wearableId: string | null,
  anchors: DirectionalAnchors,
  palette: PetPalette,
  view: FacingView = "front"
): void {
  if (!wearableId) return;
  const sw = FIXED_SWATCHES;
  const cx = Math.round(anchors.headX);
  const topY = Math.round(anchors.headTopY);
  const k = palette.outline;

  switch (wearableId) {
    case "hat_beret": {
      const map = {
        K: k,
        L: sw.beretLight,
        M: sw.beretMain,
        S: sw.beretShadow,
      };
      if (view === "side") {
        grid.drawStamp(
          cx - 6,
          topY - 5,
          [
            "....KKK......",
            "..KKLLLKK....",
            ".KLLLLMMMK...",
            "KLLMMMMSSSK..",
            "KMMSSSSSSSK..",
            ".KKKKKKKKK...",
          ],
          map
        );
      } else {
        grid.drawStamp(
          cx - 7,
          topY - 5,
          [
            ".....KKK......",
            "..KKKLLLKKK...",
            ".KLLLLMMMMMK..",
            "KLLMMMMSSSSSK.",
            "KMMSSSSSSSSSK.",
            ".KKKKKKKKKKK..",
          ],
          map
        );
      }
      break;
    }
    case "hat_crown": {
      grid.drawStamp(
        cx - 5,
        topY - 5,
        [
          ".K..KK..K.",
          ".KLKLLKLK.",
          ".KLMGMLMK.",
          ".KMSSSSMK.",
          "..KKKKKK..",
        ],
        {
          K: k,
          L: sw.goldLight,
          M: sw.goldMain,
          S: sw.goldShadow,
          G: sw.cyanGlow,
        }
      );
      break;
    }
    case "hat_headset": {
      const map = {
        K: k,
        L: sw.headsetLight,
        M: sw.headsetMain,
        S: sw.headsetShadow,
        G: sw.cyanGlow,
      };
      if (view === "side") {
        grid.drawStamp(
          cx - 4,
          topY - 3,
          [
            "..KKKKK..",
            ".KLLLLLK.",
            ".KMK.KSK.",
            ".KMK.....",
            "KMGSK....",
            "KSSSK....",
            ".KKK.....",
          ],
          map
        );
      } else {
        grid.drawStamp(
          cx - 11,
          topY - 3,
          [
            "...KKKKKKKKKKKKKKKK...",
            "..KLLLLLLLLLLLLLLLLK..",
            ".KLK..............KSK.",
            "KMMK..............KSSK",
            "KMGS..............KSGK",
            "KSSK..............KSSK",
            ".KK................KK.",
          ],
          map
        );
      }
      break;
    }
    case "hat_cap": {
      const map = {
        K: k,
        L: sw.capLight,
        M: sw.capMain,
        S: sw.capShadow,
        C: sw.creamLight,
      };
      if (view === "side") {
        grid.drawStamp(
          cx - 4,
          topY - 4,
          [
            "..KKKKKKK.....",
            ".KLLMMMMCK....",
            "KMMMCCCCCMK...",
            "KKKKKKKKKKKKKK",
            ".KSSSSSSSSSSK.",
          ],
          map
        );
      } else if (view === "back") {
        grid.drawStamp(
          cx - 6,
          topY - 4,
          [
            "..KKKKKKK...",
            ".KLLMMMMMK..",
            ".KMMSSSSSK..",
            "KMMCCCCCMMK.",
            ".KKKKKKKKK..",
          ],
          map
        );
      } else {
        grid.drawStamp(
          cx - 6,
          topY - 4,
          [
            "..KKKKKKK...",
            ".KLLCCCMMK..",
            ".KMMCCCMMS..",
            "KKKKKKKKKKK.",
            ".KSSSSSSSSK.",
          ],
          map
        );
      }
      break;
    }
    case "hat_ribbon": {
      const rx = view === "side" ? cx - 2 : cx + 2;
      grid.drawStamp(
        rx,
        topY - 3,
        [
          ".KK...KK.",
          "KLLK.KMMK",
          "KLMKGKMSK",
          "KSSK.KSSK",
          ".KK...KK.",
        ],
        {
          K: k,
          L: sw.ribbonLight,
          M: sw.ribbonMain,
          S: sw.ribbonShadow,
          G: sw.goldLight,
        }
      );
      break;
    }
    case "clover_crown_leaf": {
      grid.drawStamp(
        cx - 6,
        topY - 3,
        [
          "..LL.LL..LL.LL..",
          ".KLLMKKLLKKMMLK.",
          ".KMMMGMMMMGMMMK.",
          "..KSSSSSSSSSSK..",
        ],
        {
          K: k,
          L: [148, 224, 152, 255] as const,
          M: [95, 181, 115, 255] as const,
          S: [55, 122, 74, 255] as const,
          G: sw.goldLight,
        }
      );
      break;
    }
  }
}

const ICON_ANCHORS: DirectionalAnchors = {
  headX: 32,
  headTopY: 26,
  leftEyeX: 25,
  rightEyeX: 36,
  eyeY: 31,
  mouthX: 32,
  mouthY: 36,
  cheekY: 35,
  sideEyeX: 35,
  sideEyeY: 31,
  shoulderY: 33,
  backX: 32,
  backY: 38,
  tailX: 32,
  tailY: 46,
};

/**
 * Renders any catalog wearable (`head`, `face`, or `back`) isolated on a clean 64×64 RGBA buffer
 * with zero WebGL dependencies, used by the catalog item thumbnailer.
 */
export function composeWearableIcon(wearableId: string): Uint8ClampedArray | null {
  if (!wearableId) return null;
  const grid = new PixelGrid(64);
  const palette = resolvePetPalette({
    species: "fox",
    formStage: 1,
    paletteId: "default",
    rarity: "common",
    traits: { headGear: "none", tailBack: "tail_1", auraWing: "none", eyes: "default", effect: "none" },
    archetype: "default",
  });
  drawHeadWearable(grid, wearableId, ICON_ANCHORS, palette, "front");
  drawFaceWearable(grid, wearableId, ICON_ANCHORS, "front");
  drawBackWearable(grid, wearableId, ICON_ANCHORS, 0, 0, "back", palette.outline);

  let opaque = 0;
  for (let i = 3; i < grid.data.length; i += 4) {
    if (grid.data[i] > 0) opaque++;
  }
  return opaque > 0 ? grid.data : null;
}

/** Draws clustered (2px+ connected, zero 1px orphan) foreground effects + happy/rest particles. */
export function drawForegroundEffects(
  grid: PixelGrid,
  effect: string,
  palette: PetPalette,
  motion: FrameMotion,
  frameIndex: number
): void {
  const phase = Math.abs(Math.floor(frameIndex)) % 2;
  const sw = FIXED_SWATCHES;

  if (effect && effect !== "none") {
    switch (effect) {
      case "ember": {
        const ey = phase === 0 ? 18 : 16;
        grid.drawStamp(8, ey, [".L.", "LML", ".S."], {
          L: sw.emberLight,
          M: sw.emberMain,
          S: sw.emberShadow,
        });
        grid.drawStamp(52, ey + 9, ["LL", "MS"], {
          L: sw.emberLight,
          M: sw.emberMain,
          S: sw.emberShadow,
        });
        break;
      }
      case "spark": {
        const yOff = phase === 0 ? 0 : -2;
        grid.drawStamp(8, 17 + yOff, [".L.", "LML", ".L."], {
          L: sw.sparkLight,
          M: sw.sparkMain,
        });
        grid.drawStamp(51, 26 - yOff, ["LM", "ML"], {
          L: sw.sparkLight,
          M: sw.sparkMain,
        });
        break;
      }
      case "starlight": {
        const yOff = phase === 0 ? 0 : -1;
        grid.drawStamp(9, 13 + yOff, [".L.", "LML", ".L."], {
          L: palette.auraLight,
          M: palette.trimMain,
        });
        grid.drawStamp(51, 17 - yOff, [".L.", "LML", ".L."], {
          L: sw.goldLight,
          M: palette.auraMain,
        });
        break;
      }
      case "aurora": {
        const xShift = phase === 0 ? 0 : 2;
        grid.drawStamp(7 + xShift, 11, ["LLMM", ".MMSS"], {
          L: sw.auroraLight,
          M: sw.auroraMain,
          S: sw.auroraPink,
        });
        grid.drawStamp(49 - xShift, 14, ["SSMM", ".MMLL"], {
          L: sw.auroraLight,
          M: sw.auroraMain,
          S: sw.auroraPink,
        });
        break;
      }
      case "constellation": {
        const yOff = phase === 0 ? 0 : -1;
        grid.drawStamp(8, 11 + yOff, ["LL.", ".MM", "..LL"], {
          L: sw.goldLight,
          M: palette.auraMain,
        });
        grid.drawStamp(50, 13 - yOff, [".LL", "MM.", "LL."], {
          L: sw.goldLight,
          M: palette.auraMain,
        });
        break;
      }
    }
  }

  // Happy state celebration clusters (always >=2px clusters)
  if (motion.extraSparkle > 0) {
    const sy = motion.extraSparkle % 2 === 0 ? 10 : 12;
    grid.drawStamp(12, sy, [".L.", "LML", ".L."], {
      L: sw.goldLight,
      M: sw.goldMain,
    });
    grid.drawStamp(49, sy + 2, [".L.", "LML", ".L."], {
      L: palette.auraLight,
      M: palette.auraMain,
    });
  }

  // Rest state floating Zzz clusters
  if (motion.sleepZPhase > 0) {
    const zy = motion.sleepZPhase === 1 ? 12 : 10;
    const zx = motion.sleepZPhase === 1 ? 45 : 47;
    grid.drawStamp(zx, zy, ["LLL", ".S.", "LLL"], {
      L: sw.sleepZ,
      S: sw.sleepZShadow,
    });
  }
}
