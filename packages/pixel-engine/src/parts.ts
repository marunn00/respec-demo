import type { AnimState, FormStage, SpeciesId } from "./types";
import type { PetPalette, Rgba } from "./palettes";
import { FIXED_SWATCHES } from "./palettes";

export interface PetAnchors {
  headX: number;
  headTopY: number;
  eyeY: number;
  leftEyeX: number;
  rightEyeX: number;
  mouthY: number;
  cheekY: number;
  shoulderY: number;
  backX: number;
  backY: number;
  tailX: number;
  tailY: number;
  hovering?: boolean;
  footRowStart?: number;
}

export interface BaseSpriteSpec {
  offsetX: number;
  offsetY: number;
  rows: readonly string[];
  anchors: PetAnchors;
}

/**
 * 48x48 pixel buffer helper enforcing strictly binary alpha (0 or 255) and hard pixel edges.
 */
export class PixelGrid {
  readonly size: number;
  readonly data: Uint8ClampedArray;

  constructor(size = 48) {
    this.size = size;
    this.data = new Uint8ClampedArray(size * size * 4);
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && x < this.size && y >= 0 && y < this.size;
  }

  getAlpha(x: number, y: number): number {
    if (!this.inBounds(x, y)) return 0;
    return this.data[(y * this.size + x) * 4 + 3];
  }

  setPixel(x: number, y: number, color: Rgba): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (!this.inBounds(ix, iy)) return;
    if (color[3] === 0) return;
    const idx = (iy * this.size + ix) * 4;
    this.data[idx] = color[0];
    this.data[idx + 1] = color[1];
    this.data[idx + 2] = color[2];
    this.data[idx + 3] = 255;
  }

  fillRect(x: number, y: number, w: number, h: number, color: Rgba): void {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        this.setPixel(x + dx, y + dy, color);
      }
    }
  }

  drawStamp(
    offsetX: number,
    offsetY: number,
    rows: readonly string[],
    paletteMap: Record<string, Rgba | undefined>
  ): void {
    for (let ry = 0; ry < rows.length; ry++) {
      const row = rows[ry];
      for (let rx = 0; rx < row.length; rx++) {
        const ch = row[rx];
        if (ch === "." || ch === " ") continue;
        const color = paletteMap[ch];
        if (color) {
          this.setPixel(offsetX + rx, offsetY + ry, color);
        }
      }
    }
  }

  /**
   * Composites another PixelGrid on top of this one, optionally shifting by (dx, dy)
   * or applying a wavy breathing/walk offset.
   */
  blitFrom(src: PixelGrid, dx = 0, dy = 0): void {
    for (let y = 0; y < src.size; y++) {
      for (let x = 0; x < src.size; x++) {
        const idx = (y * src.size + x) * 4;
        if (src.data[idx + 3] === 255) {
          this.setPixel(x + dx, y + dy, [
            src.data[idx],
            src.data[idx + 1],
            src.data[idx + 2],
            255,
          ]);
        }
      }
    }
  }

  /**
   * Adds a clean 1px orthogonal dark tinted outline around all opaque pixels
   * that are currently bordered by transparency.
   */
  applyOutline(outlineColor: Rgba): void {
    const toOutline: Array<[number, number]> = [];
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        if (this.getAlpha(x, y) !== 0) continue;
        if (
          this.getAlpha(x - 1, y) === 255 ||
          this.getAlpha(x + 1, y) === 255 ||
          this.getAlpha(x, y - 1) === 255 ||
          this.getAlpha(x, y + 1) === 255
        ) {
          toOutline.push([x, y]);
        }
      }
    }
    for (const [x, y] of toOutline) {
      this.setPixel(x, y, outlineColor);
    }
  }
}

export function buildPaletteTokenMap(p: PetPalette): Record<string, Rgba> {
  return {
    K: p.outline,
    L: p.bodyLight,
    M: p.bodyMain,
    S: p.bodyShadow,
    D: p.bodyDeep,
    H: p.accentLight,
    A: p.accentMain,
    B: p.accentShadow,
    T: p.trimLight,
    U: p.trimMain,
    V: p.trimShadow,
    W: p.eyeWhite,
    E: p.eyeMain,
    G: p.eyeGlow,
    N: p.nose,
    P: p.blush,
    Q: p.auraLight,
    R: p.auraMain,
    Z: p.auraShadow,
  };
}

// ---------------------------------------------------------------------------
// 18 BASE SPECIES x FORM STAGE SPRITES (48x48 coordinate space, ground y = 43)
// ---------------------------------------------------------------------------
// Note: Outer outline is added via applyOutline(), while 'K' inside stamps marks
// intentional inner creases (chin line, collar, folded wing).

const BASE_SPRITES: Record<SpeciesId, Record<FormStage, BaseSpriteSpec>> = {
  fox: {
    1: {
      offsetX: 9,
      offsetY: 22,
      anchors: {
        headX: 24,
        headTopY: 24,
        eyeY: 29,
        leftEyeX: 21,
        rightEyeX: 26,
        mouthY: 32,
        cheekY: 31,
        shoulderY: 34,
        backX: 24,
        backY: 34,
        tailX: 16,
        tailY: 38,
        footRowStart: 40,
      },
      rows: [
        ".........SS........SS.........",
        "........SLMS......SMSS........",
        "........LAAS......SAAS........",
        "........LAMS......SAMS........",
        ".......LLLLMMMMMMMMSSSS.......",
        "......LLMMMMMMMMMMMMSSSS......",
        "......LMMMMMMMMMMMMMMSSS......",
        "......LMHHHHHHHHHHHHMMSS......",
        "......LLHHHHHHHHHHHHMSS.......",
        ".......LHHAHHNNHHAHHSS........",
        "........KKKKHHHHHKKKK.........",
        "........LLLLHHHHHSSSS.........",
        "..HHH....LLMMHHHMMSS..........",
        ".HHHHH...LMMMHHMMMSS..........",
        ".HHLLMM..LMMMHHMMSSS..........",
        ".LLMSSMM.LMMMHHMMSSS..........",
        "..LMSDDMMMKKKKKKKKSD..........",
        "...SSDDMMMMMM..SMMSD..........",
        "....SSDDMMMMM..SMMSD..........",
        ".....SSDDMMM....SMSD..........",
        "......HH..HH....HH.HH.........",
      ],
    },
    2: {
      offsetX: 7,
      offsetY: 18,
      anchors: {
        headX: 24,
        headTopY: 20,
        eyeY: 26,
        leftEyeX: 21,
        rightEyeX: 26,
        mouthY: 29,
        cheekY: 28,
        shoulderY: 31,
        backX: 24,
        backY: 32,
        tailX: 15,
        tailY: 36,
        footRowStart: 39,
      },
      rows: [
        "..........TT..........TT..........",
        ".........SLMS........SMSS.........",
        ".........LAMS........SAMS.........",
        "........LLAMSS......SSAMSS........",
        "........LLLLMMMMMMMMMMSSSS........",
        ".......LLMMMMMMTTMMMMMMSSSS.......",
        ".......LMMMMMMMMMMMMMMMMSSS.......",
        ".......LMHHHHHHHHHHHHHHMMSS.......",
        ".......LLHHHHHHHHHHHHHHMSS........",
        "........LHHAHHHNNHHHAHHSS.........",
        "........KKKHHHHHHHHHHKKK..........",
        ".TT......LLLLHHHHHHSSSS...........",
        "TTTT.....LLMMHHHHHHMMSS...........",
        "TLLMSS....LMMMHHHHMMMSS...........",
        ".LLMSSM...LMMMHHHHMMMSS...........",
        "..LMSSMM..LMMMHHHHMMSSS...........",
        "..TTSSMMM.LMMMHHHHMMSSS...........",
        ".TTLLMSSMMMKKKKKKKKKSSD...........",
        "..LLMSSSDMMMMMHHMMMMMSD...........",
        "...SSSDDDMMMMMHHMMMMSSD...........",
        "....SSSDDDMMMMMMMMMSSD............",
        "......SDDMMM.MMM.MMSD.............",
        ".......SDMMM.MMM.MMSD.............",
        ".......SDMM..MMM..MSD.............",
        ".......HHH...HHH..HHH.............",
      ],
    },
    3: {
      offsetX: 5,
      offsetY: 13,
      anchors: {
        headX: 24,
        headTopY: 15,
        eyeY: 21,
        leftEyeX: 21,
        rightEyeX: 26,
        mouthY: 24,
        cheekY: 23,
        shoulderY: 27,
        backX: 24,
        backY: 29,
        tailX: 14,
        tailY: 35,
        footRowStart: 39,
      },
      rows: [
        "............TT............TT..........",
        "...........SLMS..........SMSS.........",
        "...........LAMS..........SAMS.........",
        "..........LLAMSS........SSAMSS........",
        "..........LLLLMMTTTTTTTTMMSSSS........",
        ".........LLMMMMMMTTTTTTMMMMSSSS.......",
        ".........LMMMMMMMMTTMMMMMMMMSSS.......",
        ".........LMMHHHHHHHHHHHHHHHHMSS.......",
        ".........LLHHHHHHHHHHHHHHHHHMSS.......",
        "..........LHHAHHHHNNHHHHAHHHSS........",
        "..........KKKHHHHHHHHHHHHKKK..........",
        "..TTT.......LLUUHHHHHHUUSS......TTT...",
        ".TTTTT......LLLUHHHHHHUUSS.....TTTTT..",
        ".TTLMSS....LLLMMHHHHHHMMSSS...SSMMTTT.",
        "..LLMSSMM..LLMMMHHHHHHMMSSS..SSMMSS...",
        ".TTLMSSMMM.LLMMMMHHHHMMMSSS.SSMMSS....",
        "TTLLMSSSMMMLMMMMMHHHHMMMSSSSSMMSS.....",
        ".LLMMSSSSMMMMKKKKKKKKKKKKSSMMMSS......",
        "..TTMMSSSSMMMMMMMMHHMMMMMMMMMSS.......",
        ".TTLMSSSSSDMMMMMMMHHMMMMMMMSSD........",
        "..LLMSSSDDDMMMMMMMHHMMMMMMSSD.........",
        "...SSSDDDDDMMMMMMMMMMMMMMSSD..........",
        ".....SSDDDMMMMMMM..MMMMMMSSD..........",
        ".......SDDMMMMMM....MMMMMSD...........",
        "........SDMMMMM......MMMMMSD..........",
        "........SDMMMM........MMMMSD..........",
        "........SDMMM..........MMSD...........",
        "........SDMM............MSD...........",
        "........HHH.............HHH...........",
        "........HHH.............HHH...........",
      ],
    },
  },

  cat: {
    1: {
      offsetX: 9,
      offsetY: 23,
      anchors: {
        headX: 24,
        headTopY: 25,
        eyeY: 29,
        leftEyeX: 21,
        rightEyeX: 26,
        mouthY: 32,
        cheekY: 31,
        shoulderY: 34,
        backX: 24,
        backY: 34,
        tailX: 16,
        tailY: 38,
        footRowStart: 40,
      },
      rows: [
        "........SS..........SS........",
        ".......SLMS........SMSS.......",
        ".......LAMS........SAMS.......",
        ".......LLLLMMMMMMMMSSSS.......",
        "......LLMMMMMMMMMMMMSSSS......",
        ".....LLLMMMMMMMMMMMMMSSSS.....",
        "......LLMMMMMMMMMMMMMSSS......",
        "......LMMAHHHHHHHHHAMMSS......",
        ".......LMAAHHNNHHHAAMSS.......",
        "........KKKKHHHHHHKKKK........",
        "........LLLLHHHHHHSSSS........",
        "...LL....LLMMHHHHMMSS.........",
        "..LLMM...LMMMHHHHMMSS.........",
        "..LMSD...LMMMMHHMMMSSS........",
        "...MSD...LMMMMHHMMMSSS........",
        "...MSDDMMMKKKKKKKKKSSD........",
        "....SSDDMMMMMM..SMMSSD........",
        ".....SSDDMMMM....SMSSD........",
        "......SDDMMM......SMSD........",
        "......HH..HH......HH.HH.......",
      ],
    },
    2: {
      offsetX: 8,
      offsetY: 18,
      anchors: {
        headX: 24,
        headTopY: 20,
        eyeY: 25,
        leftEyeX: 21,
        rightEyeX: 26,
        mouthY: 28,
        cheekY: 27,
        shoulderY: 30,
        backX: 24,
        backY: 31,
        tailX: 15,
        tailY: 36,
        footRowStart: 39,
      },
      rows: [
        ".........SS............SS.......",
        "........SLMS..........SMSS......",
        "........LAMS..........SAMS......",
        "........LLLLMMMMMMMMMMSSSS......",
        ".......LLMMMMMMMMMMMMMMSSSS.....",
        "......LLLMMMMMMTTMMMMMMMSSSS....",
        ".......LLMMMMMMMMMMMMMMMSSS.....",
        ".......LMMAHHHHHHHHHHHAMMSS.....",
        "........LMAAHHHNNHHHHAAMSS......",
        "........KKKHHHHHHHHHHKKK........",
        "..LL.....LLMMUUUUUUMMSS.........",
        ".LLMM....LLMMUTTTTUMMSS.........",
        ".LMSS.....LMMMHHHHMMSS..........",
        ".LMSD.....LMMMHHHHMMSSS.........",
        "..MSD.....LMMMMHHMMMSSS.........",
        "..MSDD....LMMMMHHMMMSSS.........",
        "...MSDDMMMMKKKKKKKKKSSD.........",
        "...SSSDDDMMMMMMHHMMMMSSD........",
        "....SSSDDMMMMMMHHMMMMSSD........",
        "......SDDMMMMM.MM.MMMSSD........",
        "......SDDMMMM..MM..MMSD.........",
        "......SDMM.MM..MM..MMSD.........",
        "......SDMM.MM..MM..MMSD.........",
        "......HHH..HH..HH...HHH.........",
      ],
    },
    3: {
      offsetX: 6,
      offsetY: 13,
      anchors: {
        headX: 24,
        headTopY: 15,
        eyeY: 21,
        leftEyeX: 21,
        rightEyeX: 26,
        mouthY: 24,
        cheekY: 23,
        shoulderY: 27,
        backX: 24,
        backY: 29,
        tailX: 14,
        tailY: 34,
        footRowStart: 39,
      },
      rows: [
        "...........TT..........TT...........",
        "..........SLMS........SMSS..........",
        "..........LAMS........SAMS..........",
        "..........LLLLMMMMMMMMSSSS..........",
        ".........LLMMMMMMTTMMMMSSSS.........",
        "........LLLMMMMMTTTTMMMMSSSS........",
        ".........LLMMMMMMTTMMMMMSSS.........",
        ".........LMMAHHHHHHHHHHAMSS.........",
        "..........LMAAHHNNHHHAAMSS..........",
        "..........KKKHHHHHHHHHHKKK..........",
        "..TT.......LLMMUUUUUUMMSS.......TT..",
        ".LLMM......LLUUTTTTTTUUSS......MMSS.",
        ".LMSS.....LLLMMMHHHHMMMSSS.....SSMS.",
        ".LMSD.....LLMMMMHHHHMMMMSS.....SMSD.",
        "..MSD.....LLMMMMHHHHMMMMSS.....SMSD.",
        "..MSDD....LLMMMMHHHHMMMMSS....SSMSD.",
        "...MSDD...LLMMMMHHHHMMMMSS...SSMSD..",
        "...SSSDDMMMMKKKKKKKKKKKKSSSSSMSD....",
        "....SSSDDDMMMMMMMHHMMMMMMMSSD.......",
        ".....SSSDDMMMMMMMHHMMMMMMSSD........",
        ".......SDDMMMMMMMHHMMMMMMSD.........",
        ".......SDDMMMMMMM..MMMMMMSD.........",
        ".......SDMMMMMMM....MMMMMSD.........",
        ".......SDMMMMMM......MMMMMD.........",
        ".......SDMMMMM........MMMSD.........",
        ".......SDMMMM..........MMSD.........",
        ".......SDMMM............MSD.........",
        ".......SDMM.............MSD.........",
        ".......HHH..............HHH.........",
        ".......HHH..............HHH.........",
        "....................................",
      ],
    },
  },

  owl: {
    1: {
      offsetX: 12,
      offsetY: 22,
      anchors: {
        headX: 24,
        headTopY: 23,
        eyeY: 28,
        leftEyeX: 20,
        rightEyeX: 26,
        mouthY: 31,
        cheekY: 30,
        shoulderY: 33,
        backX: 24,
        backY: 34,
        tailX: 24,
        tailY: 40,
        footRowStart: 40,
      },
      rows: [
        "..LL................SS..",
        "..LLMS............SMSS..",
        "...LLLLMMMMMMMMMMSSSS...",
        "...LLMMMMMMMMMMMMMMSS...",
        "..LLMMHHHHHHHHHHHHMMSS..",
        "..LMHHHHHHHHHHHHHHHHSS..",
        "..LMHHHHHHNNNNHHHHHHSS..",
        "..LMHHHHHHNNNNHHHHHHSS..",
        "..SMHHHHHHHNNHHHHHHHSS..",
        "..SKKKKKKKKKKKKKKKKKSS..",
        ".LLMKHHHHHHHHHHHHHHKMSS.",
        ".LLMKHHAAHHHHHHAAHHKMSS.",
        ".LMSKHHBBBBHHBBBBHHKMSD.",
        ".LMSKHHHHAAHHAAHHHHKMSD.",
        ".SMSKHHBBBBHHBBBBHHKMSD.",
        "..SSKHHHHHHHHHHHHHHKSD..",
        "...SDKKKKKKKKKKKKKKSD...",
        "....SDDMMMM..MMMMSSD....",
        ".....SSUUU....UUUSS.....",
        ".....UUUU......UUUU.....",
        "........................",
      ],
    },
    2: {
      offsetX: 10,
      offsetY: 17,
      anchors: {
        headX: 24,
        headTopY: 19,
        eyeY: 24,
        leftEyeX: 20,
        rightEyeX: 26,
        mouthY: 27,
        cheekY: 26,
        shoulderY: 30,
        backX: 24,
        backY: 32,
        tailX: 24,
        tailY: 39,
        footRowStart: 40,
      },
      rows: [
        ".TT....................TT...",
        "..LLMS..............SMSS....",
        "...LLLMS..........SMSSS.....",
        "...LLLLLMMMMMMMMMMSSSSS.....",
        "....LLMMMMMMMMMMMMMMSSS.....",
        "...LLMMHHHHHHHHHHHHMMSS.....",
        "...LMHHHHHHHHHHHHHHHHSS.....",
        "...LMHHHHHHNNNNHHHHHHSS.....",
        "...LMHHHHHHNNNNHHHHHHSS.....",
        "...SMHHHHHHHNNHHHHHHHSS.....",
        "...SKKKKKKKKKKKKKKKKKSS.....",
        "..LLMKHHHHHUUUUHHHHHKMSS....",
        ".LLLMKHHAAHUTTUHAAHHKMSSS...",
        ".LLMKSKHHBBHHHHBBHHKSKMSS...",
        ".LMSKSKHHHHAAHHAAHHKSKMSD...",
        ".LMSKSKHHBBBBHHBBBBKSKMSD...",
        ".SMSKSKHHHHHHHHHHHHKSKMSD...",
        "..SSKSKKKKKKKKKKKKKKSKSD....",
        "...SSSDDDDDDDDDDDDDDSSD.....",
        "....SDDMMMMM..MMMMMSSD......",
        ".....SDMMMMM..MMMMMSS.......",
        "......SDMMMM..MMMMSS........",
        "......UUUUU....UUUUU........",
        ".....UUUUUU....UUUUUU.......",
      ],
    },
    3: {
      offsetX: 8,
      offsetY: 13,
      anchors: {
        headX: 24,
        headTopY: 15,
        eyeY: 21,
        leftEyeX: 20,
        rightEyeX: 26,
        mouthY: 24,
        cheekY: 23,
        shoulderY: 27,
        backX: 24,
        backY: 29,
        tailX: 24,
        tailY: 39,
        footRowStart: 40,
      },
      rows: [
        ".TT..........................TT.",
        "..LLTT....................TTSS..",
        "...LLMS..................SMSS...",
        "....LLLLLMMMMMMMMMMMMMMSSSSS....",
        "....LLMMMMMMMTTTTTTMMMMMMSSS....",
        "....LLMMHHHHHHHHHHHHHHHHMMSS....",
        "....LMHHHHHHHHHHHHHHHHHHHHSS....",
        "....LMHHHHHHHHNNNNHHHHHHHHSS....",
        "....LMHHHHHHHHNNNNHHHHHHHHSS....",
        "....SMHHHHHHHHHNNHHHHHHHHHSS....",
        "....SKKKKKKKKKKKKKKKKKKKKKSS....",
        "..LLMKMMUUUUHHHHHHHHUUUUMMKMSS..",
        ".LLLMKMMUTTTUUUUUUUUTTTUMMKMSSS.",
        "LLLMKSKHHHHAAUUUUUUAAHHHHKSKMSSS",
        "LLMSKSKHHBBBBHUTTUHBBBBHHKSKMSSD",
        "LMSDKSKHHHHAAHHUUHHAAHHHHKSKMSD.",
        "SMSDKSKHHBBBBHHHHHHBBBBHHKSKMSD.",
        ".SSDKSKHHHHHHHHHHHHHHHHHHKSKSD..",
        "..SSKSKKKKKKKKKKKKKKKKKKKKSD....",
        "...SSSDDDDDDDDDDDDDDDDDDSSD.....",
        "....SDDMMMMMMM..MMMMMMMSSD......",
        ".....SDDMMMMMM..MMMMMMSS........",
        "......SDMMMMMM..MMMMMMSS........",
        ".......SDMMMMM..MMMMMSD.........",
        ".......UUUUUU....UUUUUU.........",
        "......UUUUUUU....UUUUUUU........",
        "................................",
      ],
    },
  },

  dragon: {
    1: {
      offsetX: 8,
      offsetY: 21,
      anchors: {
        headX: 24,
        headTopY: 23,
        eyeY: 27,
        leftEyeX: 21,
        rightEyeX: 26,
        mouthY: 30,
        cheekY: 29,
        shoulderY: 32,
        backX: 24,
        backY: 33,
        tailX: 15,
        tailY: 38,
        footRowStart: 40,
      },
      rows: [
        "..........TT........TT..........",
        "..........UU........UU..........",
        ".........SLMS......SMSS.........",
        ".........LLLLMMMMMMSSSS.........",
        "........LLMMMMMMMMMMMMSS........",
        "........LMMMMMMMMMMMMMMSS.......",
        "........LMMAHHHHHHHHAMMSS.......",
        "........LMMANNHHHHNNAMMSS.......",
        ".........KKKKHHHHHHKKKK.........",
        ".....UU..LLLLHHHHHHSSSS..UU.....",
        "....UUMM..LMMHHHHHHMMSS..MMSS...",
        "....UMSS..LMMAAHHAAHMSS..SMSD...",
        ".....MSD..LMMBBBBBBHMSS..SSD....",
        "..........LMMHHHHHHMMSS.........",
        ".TT.......LMMBBBBBBMMSS.........",
        "TTTT......LMMMMMMMMMMSS.........",
        ".LLMSS....SMMMMMMM..SMSD........",
        "..LMSSMM..SMMMMMM...SMSD........",
        "...SSSDDMMMMM.MM....MM.SD.......",
        ".....SSDDMMM..MM....MM.SD.......",
        "......HHH..HH......HH..HH.......",
      ],
    },
    2: {
      offsetX: 6,
      offsetY: 17,
      anchors: {
        headX: 24,
        headTopY: 19,
        eyeY: 24,
        leftEyeX: 21,
        rightEyeX: 26,
        mouthY: 27,
        cheekY: 26,
        shoulderY: 30,
        backX: 24,
        backY: 31,
        tailX: 14,
        tailY: 37,
        footRowStart: 39,
      },
      rows: [
        "...........TT............TT.........",
        "...........UU............UU.........",
        "..........SLMS..........SMSS........",
        "..........LLLLMMMMMMMMMMSSSS........",
        ".........LLMMMMMMTTTTMMMMSSSS.......",
        ".........LMMMMMMMMMMMMMMMMSSS.......",
        ".........LMMAHHHHHHHHHHHAMMSS.......",
        ".........LMMANNHHHHHHNNAMMMSS.......",
        "..........KKKKHHHHHHHHKKKK..........",
        "....UUU...LLLLHHHHHHHHSSSS...UUU....",
        "...UUMMM..LLMMHHHHHHHHMMSS..MMMSS...",
        "..UUMSSMMMLLMMAAHHHHAAHMSSMMMMSMSS..",
        "..UMSSSDMMLLMMBBBBBBBBHMSSMMSSSSSD..",
        "...SSSD...LLMMHHHHHHHHMMSS...SSD....",
        "..........LLMMBBBBBBBBMMSS..........",
        ".TT.......LLMMMMMMMMMMMMSS..........",
        "TTTT......LLMMMMMMMMMMMMSS..........",
        ".LLMSS....SMMMMMMMHHMMMMMSD.........",
        "..LMSSMM..SMMMMMMMHHMMMMSSD.........",
        "...SSSDDMMMMMMM.MMMM.MMMSSD.........",
        ".....SSDDMMMMMM.MMMM.MMSSD..........",
        ".......SDMMMM...MMMM..MMSD..........",
        ".......SDMMM....MMMM..MMSD..........",
        "........HHH.....HHHH..HHH...........",
      ],
    },
    3: {
      offsetX: 4,
      offsetY: 12,
      anchors: {
        headX: 24,
        headTopY: 14,
        eyeY: 20,
        leftEyeX: 21,
        rightEyeX: 26,
        mouthY: 23,
        cheekY: 22,
        shoulderY: 26,
        backX: 24,
        backY: 29,
        tailX: 13,
        tailY: 36,
        footRowStart: 39,
      },
      rows: [
        "...........TT................TT.........",
        "..........TTUU..............UUTT........",
        "..........UUSS..............SSUU........",
        "...........SLMS............SMSS.........",
        "...........LLLLMMMMMMMMMMMMSSSS.........",
        "..........LLMMMMMMMTTTTMMMMMSSSS........",
        "..........LMMMMMMMMMMMMMMMMMMSSS........",
        "..........LMMAHHHHHHHHHHHHAMMMSS........",
        "..........LMMANNHHHHHHHHNNAMMMSS........",
        "...........KKKKHHHHHHHHHHKKKK...........",
        "....UUUU...LLLLHHHHHHHHHHSSSS...UUUU....",
        "...UUMMMMM.LLMMHHHHHHHHHHMMSS.MMMMMSS...",
        "..UUMSSMMMMLLMMAAHHTTHHAAHMSSMMMMSSMSS..",
        ".UUMSSSDMMMLLMMBBBBTTBBBBHMSSMMMSSSSSD..",
        ".UMSSSD....LLMMHHHHHHHHHHMMSS....SSSD...",
        "..SSSD.....LLMMBBBBBBBBBBMMSS.....SD....",
        "...........LLMMMMMMMMMMMMMMSS...........",
        ".TTT.......LLMMMMMMMMMMMMMMSS...........",
        "TTTTT......LLMMMMMMMMMMMMMMSS...........",
        ".LLMSS.....SMMMMMMMMHHMMMMMMSD..........",
        "..LMSSMM...SMMMMMMMMHHMMMMMSSD..........",
        "...SSSDDMMMMMMMMMM.MMMM.MMMSSD..........",
        ".....SSDDMMMMMMMMM.MMMM.MMSSD...........",
        ".......SDDMMMMMMM..MMMM..MMSD...........",
        "........SDMMMMMM...MMMM..MMSD...........",
        "........SDMMMM.....MMMM..MMSD...........",
        "........SDMMM......MMMM...MSD...........",
        "........HHH........HHHH...HHH...........",
        "........HHH........HHHH...HHH...........",
      ],
    },
  },

  shiba: {
    1: {
      offsetX: 9,
      offsetY: 23,
      anchors: {
        headX: 24,
        headTopY: 24,
        eyeY: 29,
        leftEyeX: 21,
        rightEyeX: 26,
        mouthY: 32,
        cheekY: 31,
        shoulderY: 34,
        backX: 24,
        backY: 34,
        tailX: 15,
        tailY: 36,
        footRowStart: 40,
      },
      rows: [
        "........SS..........SS........",
        ".......SLMS........SMSS.......",
        ".......LAMS........SAMS.......",
        ".......LLLLMMMMMMMMSSSS.......",
        "......LLMMMMMMMMMMMMSSSS......",
        "......LMMAHHHHHHHHHAMMSS......",
        "......LMHHHHHHHHHHHHHMSS......",
        "......LLHHHHHHNNHHHHHMSS......",
        ".......LHHHHHHNNHHHHHSS.......",
        "........KKKKHHHHHHKKKK........",
        "........LLUUUHHHHUUUSS........",
        "..LLHH...LMMMHHHHMMSS.........",
        ".LLMMHH..LMMMHHHHMMSSS........",
        ".LMMSHH..LMMMHHHHMMSSS........",
        "..MMSD...LMMMMHHMMMSSS........",
        "...MSDMMMMKKKKKKKKKSSD........",
        "....SSDDMMMMMM..SMMSSD........",
        ".....SSDDMMMM....SMSSD........",
        "......SDDMMM......SMSD........",
        "......HH..HH......HH.HH.......",
      ],
    },
    2: {
      offsetX: 8,
      offsetY: 18,
      anchors: {
        headX: 24,
        headTopY: 20,
        eyeY: 25,
        leftEyeX: 21,
        rightEyeX: 26,
        mouthY: 28,
        cheekY: 27,
        shoulderY: 30,
        backX: 24,
        backY: 31,
        tailX: 14,
        tailY: 34,
        footRowStart: 39,
      },
      rows: [
        ".........SS............SS.......",
        "........SLMS..........SMSS......",
        "........LAMS..........SAMS......",
        "........LLLLMMMMMMMMMMSSSS......",
        ".......LLMMMMMMMMMMMMMMSSSS.....",
        ".......LMMAHHHHHHHHHHHAMMSS.....",
        ".......LMHHHHHHHHHHHHHHHMSS.....",
        ".......LLHHHHHHHNNHHHHHHMSS.....",
        "........LHHHHHHHNNHHHHHHSS......",
        "........KKKHHHHHHHHHHKKK........",
        "........LLUUUUUUUUUUUUSS........",
        "..LLHH...LUUUTTTTTTUUUSS........",
        ".LLMMHH..LLMMHHHHHHMMSSS........",
        ".LMMSHH..LLMMHHHHHHMMSSS........",
        ".LMSD....LLMMMHHHHMMMSSS........",
        "..MSD....LLMMMHHHHMMMSSS........",
        "...MSD...LLMMMHHHHMMMSSS........",
        "...SSSDDMMMMKKKKKKKKKSSD........",
        "....SSSDDDMMMMMMHHMMMMSSD.......",
        ".....SSSDDMMMMMMHHMMMMSSD.......",
        ".......SDDMMMMM.MM.MMMSSD.......",
        ".......SDDMMMM..MM..MMSD........",
        ".......SDMM.MM..MM..MMSD........",
        ".......HHH..HH..HH...HHH........",
      ],
    },
    3: {
      offsetX: 6,
      offsetY: 13,
      anchors: {
        headX: 24,
        headTopY: 15,
        eyeY: 20,
        leftEyeX: 21,
        rightEyeX: 26,
        mouthY: 23,
        cheekY: 22,
        shoulderY: 26,
        backX: 24,
        backY: 29,
        tailX: 13,
        tailY: 32,
        footRowStart: 39,
      },
      rows: [
        "..........SS............SS...........",
        ".........SLMS..........SMSS..........",
        ".........LAMS..........SAMS..........",
        ".........LLLLMMMMMMMMMMSSSS..........",
        "........LLMMMMMMTTTTMMMMSSSS.........",
        "........LMMAHHHHHHHHHHHHAMSS.........",
        "........LMHHHHHHHHHHHHHHHHSS.........",
        "........LLHHHHHHHNNHHHHHHMSS.........",
        ".........LHHHHHHHNNHHHHHHSS..........",
        ".........KKKHHHHHHHHHHHHKKK..........",
        "...LLHH...LLMMUUUUUUUUMMSS...........",
        "..LLMMHH..LLUUTTTTTTTTUUSS...........",
        ".LLMMSSHH.LLUUHHUUUUHHUUSS...........",
        ".LLMSSSD..LLMMHHHHHHHHMMSSS..........",
        "..LMSSD...LLMMHHHHHHHHMMSSS..........",
        "..LMSD....LLMMMHHHHHHMMMSSS..........",
        "...MSD....LLMMMHHHHHHMMMSSS..........",
        "...SSSD...LLMMMHHHHHHMMMSSS..........",
        "....SSSDMMMMKKKKKKKKKKKKSSD..........",
        ".....SSSDDDMMMMMMMHHMMMMMSSD.........",
        "......SSSDDMMMMMMMHHMMMMMSSD.........",
        "........SDDMMMMMMM..MMMMMSSD.........",
        "........SDDMMMMMM....MMMMSSD.........",
        "........SDMMMMMM......MMMSD..........",
        "........SDMMMMM........MMSD..........",
        "........SDMMMM..........MSD..........",
        "........SDMMM...........MSD..........",
        "........HHH.............HHH..........",
        "........HHH.............HHH..........",
      ],
    },
  },

  spirit: {
    1: {
      offsetX: 11,
      offsetY: 20,
      anchors: {
        headX: 24,
        headTopY: 22,
        eyeY: 27,
        leftEyeX: 21,
        rightEyeX: 26,
        mouthY: 30,
        cheekY: 29,
        shoulderY: 32,
        backX: 24,
        backY: 32,
        tailX: 24,
        tailY: 38,
        hovering: true,
      },
      rows: [
        "............LL............",
        "...........LLMS...........",
        "..........LLMMSS..........",
        ".........LLMMMMSS.........",
        "........LLMMMMMMSS........",
        "........LMMHHHHMMSS.......",
        ".......LLMHHHHHHMMSS......",
        ".......LLMHHHHHHMMSS......",
        ".......LMMHHHHHHMMSS......",
        "..QQ....LMHHHHHHMSS...QQ..",
        "..QR....LLMMTTMMMSS...QR..",
        "..RR....LLMMUUMMMSS...RR..",
        "........SMMMVVMMMSD.......",
        "........SMMMMMMMSSD.......",
        ".........SMMMMMSSD........",
        "..........SMMMSSD.........",
        "...........SMMSD..........",
        "............SSD...........",
        ".............D............",
      ],
    },
    2: {
      offsetX: 9,
      offsetY: 14,
      anchors: {
        headX: 24,
        headTopY: 16,
        eyeY: 22,
        leftEyeX: 21,
        rightEyeX: 26,
        mouthY: 25,
        cheekY: 24,
        shoulderY: 27,
        backX: 24,
        backY: 29,
        tailX: 24,
        tailY: 38,
        hovering: true,
      },
      rows: [
        ".............TT...............",
        "............LLMS..............",
        "...........LLMMSS.............",
        ".........SSLLMMSSSS...........",
        "........SLMMMMMMMMSS..........",
        "........LLMMMMMMMMSS..........",
        ".......LLMMHHHHHHMMSS.........",
        ".......LLMHHHHHHHHMSS.........",
        ".......LLMHHHHHHHHMSS.........",
        ".QQQ...LMMHHHHHHHHMSS...QQQ...",
        ".QRR...LLMMTTTTTTMMSS...QRR...",
        ".RRZ...LLMMUTTTTUMMSS...RRZ...",
        ".......LLMMUUVVVUMMSS.........",
        ".......LLMMMMMMMMMMSS.........",
        "......LLLMMMMMMMMMMSSS........",
        "......LLSMMMMMMMMMMSSS........",
        ".......SSSMMMMMMMMSSD.........",
        "........SSMMMMMMMMSSD.........",
        ".........SSMMMMMMSSD..........",
        "..........SSMMMMSSD...........",
        "...........SSMMSSD............",
        "............SSSSD.............",
        ".............SSD..............",
        "..............D...............",
      ],
    },
    3: {
      offsetX: 6,
      offsetY: 9,
      anchors: {
        headX: 24,
        headTopY: 12,
        eyeY: 18,
        leftEyeX: 21,
        rightEyeX: 26,
        mouthY: 21,
        cheekY: 20,
        shoulderY: 24,
        backX: 24,
        backY: 27,
        tailX: 24,
        tailY: 38,
        hovering: true,
      },
      rows: [
        "..............TTTT................",
        "............TT....TT..............",
        ".............LLMMSS...............",
        "...........SSLLMMSSSS.............",
        "..........SLMMMMMMMMSS............",
        "..........LLMMMMMMMMSS............",
        ".........LLMMHHHHHHMMSS...........",
        ".........LLMHHHHHHHHMSS...........",
        ".........LLMHHHHHHHHMSS...........",
        "..QQQ....LMMHHHHHHHHMSS....QQQ....",
        "..QRR...LLLMMTTTTTTMMSSS...QRR....",
        "..RRZ..LLLLMMUTTTTUMMSSSS..RRZ....",
        "......LLLMMMMUUVVVUMMMMSSS........",
        ".....LLLMMMMMUUUUUUMMMMMSSS.......",
        ".....LLMMMMMMMMMMMMMMMMMMSS.......",
        "......LLMMMMMMMMMMMMMMMMSS........",
        ".......SSMMMMMMMMMMMMMMSSD........",
        "........SSMMMMMMMMMMMMSSD.........",
        ".........SSMMMMMMMMMMSSD..........",
        "..........SSMMMMMMMMSSD...........",
        "...........SSMMMMMMSSD............",
        "............SSMMMMSSD.............",
        ".............SSMMSSD..............",
        "..............SSSSD...............",
        "...............SSD................",
        "................D.................",
      ],
    },
  },
};

export function getBaseSpriteSpec(species: SpeciesId, formStage: FormStage): BaseSpriteSpec {
  return BASE_SPRITES[species][formStage];
}

// ---------------------------------------------------------------------------
// ANIMATION FRAME TRANSFORMS
// ---------------------------------------------------------------------------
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
      return {
        bodyDx: hoverDx,
        bodyDy: bobMap[idx],
        headDy: bobMap[idx],
        legStride: strideMap[idx],
        tailDx: idx % 2 === 1 ? -1 : 0,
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

// ---------------------------------------------------------------------------
// MODULAR LAYER DRAWERS
// ---------------------------------------------------------------------------

/** Draws evolution `tailBack` extras behind the pet body. */
export function drawTailBackTrait(
  grid: PixelGrid,
  tailBack: string,
  anchors: PetAnchors,
  palette: PetPalette,
  dx: number,
  dy: number
): void {
  const tx = anchors.tailX + dx;
  const ty = anchors.tailY + dy;

  if (tailBack === "tail_2") {
    grid.drawStamp(
      tx - 9,
      ty - 8,
      [
        ".TT....",
        "TTLL...",
        ".LMSM..",
        "..LMSM.",
        "...SSDD",
      ],
      buildPaletteTokenMap(palette)
    );
  } else if (tailBack === "tail_3") {
    grid.drawStamp(
      tx - 10,
      ty - 11,
      [
        "..TT......",
        ".TTLL.....",
        "..LMMS.TT.",
        "...LMSSLL.",
        ".TT.SSMM..",
        "TTLL..SS..",
        ".LMMS.....",
        "..SSDD....",
      ],
      buildPaletteTokenMap(palette)
    );
  } else if (tailBack === "ribbon_1" || tailBack === "ribbon_2" || tailBack === "ribbon_3") {
    const sw = FIXED_SWATCHES;
    const ribMap = {
      R: sw.ribbonLight,
      M: sw.ribbonMain,
      S: sw.ribbonShadow,
      G: sw.goldLight,
    };
    if (tailBack === "ribbon_1") {
      grid.drawStamp(tx - 9, ty - 6, ["RRG.RR", "MMGGMM", "SS..SS"], ribMap);
    } else if (tailBack === "ribbon_2") {
      grid.drawStamp(
        tx - 10,
        ty - 8,
        ["RR..G..RR", "MMRRGRRMM", ".SSMMMSS.", "..SS..SS."],
        ribMap
      );
    } else {
      grid.drawStamp(
        tx - 11,
        ty - 10,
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

/** Draws evolution `auraWing` behind the shoulders. */
export function drawAuraWingTrait(
  grid: PixelGrid,
  auraWing: string,
  anchors: PetAnchors,
  palette: PetPalette,
  dx: number,
  dy: number
): void {
  if (!auraWing || auraWing === "none") return;
  const map = buildPaletteTokenMap(palette);
  const cy = anchors.shoulderY + dy - 5;
  const lx = anchors.headX + dx - 13;
  const rx = anchors.headX + dx + 7;

  if (auraWing === "wing_1") {
    grid.drawStamp(
      lx,
      cy,
      [
        "QQQ...",
        "QRRS..",
        ".RRZRR",
        "..ZZZZ",
      ],
      map
    );
    grid.drawStamp(
      rx,
      cy,
      [
        "...QQQ",
        "..SRRQ",
        "RRZRR.",
        "ZZZZ..",
      ],
      map
    );
  } else if (auraWing === "wing_2") {
    grid.drawStamp(
      lx - 2,
      cy - 1,
      [
        "QQQQ....",
        "QRRRR...",
        ".RRRRZ..",
        "..RRZZRR",
        "...ZZZZZ",
      ],
      map
    );
    grid.drawStamp(
      rx,
      cy - 1,
      [
        "....QQQQ",
        "...RRRRQ",
        "..ZRRRR.",
        "RRZZRR..",
        "ZZZZZ...",
      ],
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

/** Draws catalog `back` wearables behind body (`cape_star`, `back_backpack`, `back_book`, `back_charm`). */
export function drawBackWearable(
  grid: PixelGrid,
  wearableId: string | null,
  anchors: PetAnchors,
  dx: number,
  dy: number
): void {
  if (!wearableId) return;
  const sw = FIXED_SWATCHES;
  const sx = anchors.headX + dx;
  const sy = anchors.shoulderY + dy;

  switch (wearableId) {
    case "cape_star": {
      grid.drawStamp(
        sx - 10,
        sy - 1,
        [
          "...LLLLLLLLLLLLLL...",
          "..LLMMMMMMMMMMMMSS..",
          "..LMGMMMMMMMMMMMSS..",
          ".LLMMMMMMMMMMGMMMMS.",
          ".LMMMMMMMMMMMMMMMMSS",
          ".SMMMGMMMMMMMMMMMMSS",
          ".SSSSSSSSSSSSSSSSSS.",
        ],
        {
          L: sw.capeLight,
          M: sw.capeMain,
          S: sw.capeShadow,
          G: sw.goldLight,
        }
      );
      break;
    }
    case "back_backpack": {
      grid.drawStamp(
        sx - 12,
        sy - 2,
        [
          ".LLLL...",
          "LMMMMS..",
          "LGGGGS..",
          "LMMMMS..",
          "LSSSSS..",
          ".SSSS...",
        ],
        {
          L: sw.packLight,
          M: sw.packMain,
          S: sw.packShadow,
          G: sw.goldMain,
        }
      );
      break;
    }
    case "back_book": {
      // Floating open/closed arcane tome to upper-right behind shoulder
      grid.drawStamp(
        sx + 8,
        sy - 10,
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
      // Traditional Korean norigae knot & jade pendant hanging on right/left side
      grid.drawStamp(
        sx + 7,
        sy - 1,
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
  }
}

/** Draws pet eyes & mouth expressions aligned to per-species anchors. */
export function drawFaceExpression(
  grid: PixelGrid,
  anchors: PetAnchors,
  palette: PetPalette,
  eyeTrait: string,
  motion: FrameMotion
): void {
  const lx = anchors.leftEyeX + motion.bodyDx;
  const rx = anchors.rightEyeX + motion.bodyDx;
  const ey = anchors.eyeY + motion.headDy;
  const mx = anchors.headX + motion.bodyDx;
  const my = anchors.mouthY + motion.headDy;

  if (motion.eyeMode === "rest") {
    // Peaceful closed curved eyes
    grid.setPixel(lx, ey + 1, palette.outline);
    grid.setPixel(lx + 1, ey + 1, palette.outline);
    grid.setPixel(rx, ey + 1, palette.outline);
    grid.setPixel(rx + 1, ey + 1, palette.outline);
  } else if (motion.eyeMode === "happy") {
    // Crisp ^ ^ joyful arches + cheek blush
    grid.setPixel(lx, ey + 1, palette.outline);
    grid.setPixel(lx + 1, ey, palette.outline);
    grid.setPixel(lx + 2, ey + 1, palette.outline);
    grid.setPixel(rx - 1, ey + 1, palette.outline);
    grid.setPixel(rx, ey, palette.outline);
    grid.setPixel(rx + 1, ey + 1, palette.outline);
    grid.fillRect(lx - 1, ey + 2, 2, 1, palette.blush);
    grid.fillRect(rx + 1, ey + 2, 2, 1, palette.blush);
  } else {
    // Expressive eyes customized by traits.eyes
    // Left eye (2x2 or 2x3)
    const isSharp = eyeTrait === "sharp";
    const isMystic = eyeTrait === "mystic" || eyeTrait === "radiant";

    // Eye base
    grid.fillRect(lx, ey, 2, 2, palette.eyeMain);
    grid.fillRect(rx, ey, 2, 2, palette.eyeMain);

    // Top-left white/glow highlight
    grid.setPixel(lx, ey, isMystic ? palette.eyeGlow : palette.eyeWhite);
    grid.setPixel(rx, ey, isMystic ? palette.eyeGlow : palette.eyeWhite);

    if (eyeTrait === "bright" || eyeTrait === "radiant") {
      grid.setPixel(lx + 1, ey + 1, palette.eyeGlow);
      grid.setPixel(rx + 1, ey + 1, palette.eyeGlow);
    }
    if (isSharp) {
      // Determined angled brow pixel above outer corners
      grid.setPixel(lx, ey - 1, palette.outline);
      grid.setPixel(rx + 1, ey - 1, palette.outline);
    }
    if (eyeTrait === "mystic") {
      // Lower mystic underline glint
      grid.setPixel(lx + 1, ey + 2, palette.auraMain);
      grid.setPixel(rx, ey + 2, palette.auraMain);
    }
  }

  // Mouth animation
  if (motion.mouthMode === "open") {
    grid.setPixel(mx - 1, my, palette.outline);
    grid.setPixel(mx, my, palette.blush);
    grid.setPixel(mx, my + 1, palette.outline);
  } else if (motion.mouthMode === "smile") {
    grid.setPixel(mx - 1, my, palette.outline);
    grid.setPixel(mx, my, palette.outline);
  }
}

/** Draws catalog `face` wearables (`glasses_round`, `glasses_sunglasses`, `face_blush`, `face_monocle`). */
export function drawFaceWearable(
  grid: PixelGrid,
  wearableId: string | null,
  anchors: PetAnchors,
  dx: number,
  dy: number
): void {
  if (!wearableId) return;
  const sw = FIXED_SWATCHES;
  const lx = anchors.leftEyeX + dx;
  const rx = anchors.rightEyeX + dx;
  const ey = anchors.eyeY + dy;
  const cy = anchors.cheekY + dy;

  switch (wearableId) {
    case "glasses_round": {
      const map = { F: sw.silverLight, M: sw.silverMain, S: sw.silverShadow, G: sw.glassesGlint };
      // Left ring around [lx..lx+1, ey..ey+1]
      grid.drawStamp(
        lx - 1,
        ey - 1,
        [
          ".FF.",
          "FG.M",
          "M..S",
          ".SS.",
        ],
        map
      );
      // Right ring
      grid.drawStamp(
        rx - 1,
        ey - 1,
        [
          ".FF.",
          "FG.M",
          "M..S",
          ".SS.",
        ],
        map
      );
      // Bridge
      grid.setPixel(lx + 3, ey, sw.silverMain);
      grid.setPixel(lx + 4, ey, sw.silverShadow);
      break;
    }
    case "glasses_sunglasses": {
      // Bold shades covering eyes with crisp diagonal specular glint
      const map = { D: sw.sunglassDark, G: sw.sunglassGlint };
      grid.drawStamp(
        lx - 1,
        ey - 1,
        [
          "DDDDDDDDDDD",
          "DGDDGDDDGDD",
          "DDDD.D.DDDD",
          ".DD.....DD.",
        ],
        map
      );
      break;
    }
    case "face_blush": {
      grid.setPixel(lx - 1, cy, sw.blushLight);
      grid.setPixel(lx, cy, sw.blushMain);
      grid.setPixel(rx + 1, cy, sw.blushMain);
      grid.setPixel(rx + 2, cy, sw.blushLight);
      break;
    }
    case "face_monocle": {
      grid.drawStamp(
        rx - 1,
        ey - 1,
        [
          ".GG.",
          "G..M",
          "M..S",
          ".SS.",
          "...S",
          "...M",
          "...S",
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
  anchors: PetAnchors,
  palette: PetPalette,
  dx: number,
  dy: number
): void {
  if (!headGear || headGear === "none") return;
  const cx = anchors.headX + dx;
  const topY = anchors.headTopY + dy;
  const map = buildPaletteTokenMap(palette);

  switch (headGear) {
    case "band_1": {
      grid.drawStamp(
        cx - 5,
        topY - 1,
        [
          "KTTTTTTTTK",
          "KUUUHHUUUK",
        ],
        map
      );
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
      grid.drawStamp(cx - 5, topY - 4, ["KT.", "KUS", ".KV"], map);
      grid.drawStamp(cx + 2, topY - 4, [".TK", "SUK", "VK."], map);
      break;
    }
    case "horn_2": {
      grid.drawStamp(
        cx - 6,
        topY - 6,
        [
          "TT..",
          "TUS.",
          ".UVK",
          "..VK",
        ],
        map
      );
      grid.drawStamp(
        cx + 2,
        topY - 6,
        [
          "..TT",
          ".SUT",
          "KVU.",
          "KV..",
        ],
        map
      );
      break;
    }
    case "halo_crown": {
      grid.drawStamp(
        cx - 5,
        topY - 6,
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
  anchors: PetAnchors,
  palette: PetPalette,
  dx: number,
  dy: number
): void {
  if (!wearableId) return;
  const sw = FIXED_SWATCHES;
  const cx = anchors.headX + dx;
  const topY = anchors.headTopY + dy;
  const k = palette.outline;

  switch (wearableId) {
    case "hat_beret": {
      grid.drawStamp(
        cx - 6,
        topY - 4,
        [
          "....KKK.....",
          "..KKLLLKK...",
          ".KLLMMMMMK..",
          ".KMMSSSSSK..",
          "..KKKKKKK...",
        ],
        {
          K: k,
          L: sw.beretLight,
          M: sw.beretMain,
          S: sw.beretShadow,
        }
      );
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
      grid.drawStamp(
        cx - 8,
        topY - 2,
        [
          "...KKKKKKKKKK...",
          "..KLLLLLLLLLLK..",
          ".KLK........KSK.",
          "KMMK........KSSK",
          "KMGS........KSGK",
          "KSSK........KSSK",
          ".KK..........KK.",
        ],
        {
          K: k,
          L: sw.headsetLight,
          M: sw.headsetMain,
          S: sw.headsetShadow,
          G: sw.cyanGlow,
        }
      );
      break;
    }
    case "hat_cap": {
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
        {
          K: k,
          L: sw.capLight,
          M: sw.capMain,
          S: sw.capShadow,
          C: sw.creamLight,
        }
      );
      break;
    }
    case "hat_ribbon": {
      grid.drawStamp(
        cx + 1,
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
  }
}

/** Draws clustered (2px+ connected, zero 1px orphan) foreground effects + happy/rest state particles. */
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
        const ey = phase === 0 ? 15 : 13;
        grid.drawStamp(6, ey, [".L.", "LML", ".S."], {
          L: sw.emberLight,
          M: sw.emberMain,
          S: sw.emberShadow,
        });
        grid.drawStamp(39, ey + 7, ["LL", "MS"], {
          L: sw.emberLight,
          M: sw.emberMain,
          S: sw.emberShadow,
        });
        break;
      }
      case "spark": {
        const yOff = phase === 0 ? 0 : -2;
        grid.drawStamp(6, 14 + yOff, [".L.", "LML", ".L."], {
          L: sw.sparkLight,
          M: sw.sparkMain,
        });
        grid.drawStamp(38, 22 - yOff, ["LM", "ML"], {
          L: sw.sparkLight,
          M: sw.sparkMain,
        });
        break;
      }
      case "starlight": {
        const yOff = phase === 0 ? 0 : -1;
        grid.drawStamp(7, 10 + yOff, [".L.", "LML", ".L."], {
          L: palette.auraLight,
          M: palette.trimMain,
        });
        grid.drawStamp(38, 14 - yOff, [".L.", "LML", ".L."], {
          L: sw.goldLight,
          M: palette.auraMain,
        });
        break;
      }
      case "aurora": {
        const xShift = phase === 0 ? 0 : 2;
        grid.drawStamp(5 + xShift, 9, ["LLMM", ".MMSS"], {
          L: sw.auroraLight,
          M: sw.auroraMain,
          S: sw.auroraPink,
        });
        grid.drawStamp(35 - xShift, 12, ["SSMM", ".MMLL"], {
          L: sw.auroraLight,
          M: sw.auroraMain,
          S: sw.auroraPink,
        });
        break;
      }
      case "constellation": {
        const yOff = phase === 0 ? 0 : -1;
        grid.drawStamp(6, 9 + yOff, ["LL.", ".MM", "..LL"], {
          L: sw.goldLight,
          M: palette.auraMain,
        });
        grid.drawStamp(37, 11 - yOff, [".LL", "MM.", "LL."], {
          L: sw.goldLight,
          M: palette.auraMain,
        });
        break;
      }
    }
  }

  // Happy state celebration clusters (always >=2px clusters)
  if (motion.extraSparkle > 0) {
    const sy = motion.extraSparkle % 2 === 0 ? 8 : 10;
    grid.drawStamp(10, sy, [".L.", "LML", ".L."], {
      L: sw.goldLight,
      M: sw.goldMain,
    });
    grid.drawStamp(35, sy + 2, [".L.", "LML", ".L."], {
      L: palette.auraLight,
      M: palette.auraMain,
    });
  }

  // Rest state floating Zzz clusters
  if (motion.sleepZPhase > 0) {
    const zy = motion.sleepZPhase === 1 ? 11 : 9;
    const zx = motion.sleepZPhase === 1 ? 33 : 35;
    grid.drawStamp(
      zx,
      zy,
      [
        "LLL",
        ".S.",
        "LLL",
      ],
      { L: sw.sleepZ, S: sw.sleepZShadow }
    );
  }
}
