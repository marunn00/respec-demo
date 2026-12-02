import {
  composePetFrame,
  GRID_SIZE,
  scaleRgbaNearest,
  type AnimState,
  type FacingDirection,
  type PetGenome,
  type PetWearables,
} from "@respec/pixel-engine";
import type { CharacterMode, LumiConfig, LumiModeMeta } from "./types";

type Rgba = readonly [number, number, number, number];

const INK: Rgba = [34, 32, 52, 255];
const WHITE: Rgba = [248, 246, 240, 255];
const CREAM: Rgba = [240, 224, 192, 255];
const CORAL_L: Rgba = [248, 152, 128, 255];
const CORAL_M: Rgba = [224, 104, 88, 255];
const TEAL_L: Rgba = [152, 234, 224, 255];
const TEAL_M: Rgba = [74, 178, 172, 255];
const TEAL_S: Rgba = [44, 122, 124, 255];
const GOLD_L: Rgba = [255, 236, 132, 255];
const GOLD_M: Rgba = [232, 176, 62, 255];
const GOLD_S: Rgba = [164, 108, 42, 255];
const NAVY_L: Rgba = [118, 146, 208, 255];
const NAVY_M: Rgba = [66, 88, 146, 255];
const FEATHER_L: Rgba = [255, 196, 128, 255];
const FEATHER_M: Rgba = [232, 134, 78, 255];

export const LUMI_MODE_META: Record<CharacterMode, LumiModeMeta> = {
  pet_care: {
    mode: "pet_care",
    labelKo: "반려 일상·일기",
    propSummaryKo: "발바닥 스카프와 따뜻한 산책·돌봄 엠블럼",
    calmToneRequired: false,
    defaultAnim: "happy",
  },
  health_watch: {
    mode: "health_watch",
    labelKo: "건강 관찰·안심",
    propSummaryKo: "차분한 청록 관찰 메모패드 (과장 이펙트 억제)",
    calmToneRequired: true,
    defaultAnim: "talk",
  },
  training: {
    mode: "training",
    labelKo: "훈련·행동 코치",
    propSummaryKo: "긍정강화 간식 파우치 또는 낚싯대 소품",
    calmToneRequired: false,
    defaultAnim: "walk",
  },
  study_focus: {
    mode: "study_focus",
    labelKo: "학습 일정·집중",
    propSummaryKo: "안경과 부유 모래시계 (저자극 집중 자세)",
    calmToneRequired: false,
    defaultAnim: "rest",
  },
};

function setPx(buf: Uint8ClampedArray, x: number, y: number, c: Rgba): void {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || ix >= GRID_SIZE || iy < 0 || iy >= GRID_SIZE) return;
  const idx = (iy * GRID_SIZE + ix) * 4;
  buf[idx] = c[0];
  buf[idx + 1] = c[1];
  buf[idx + 2] = c[2];
  buf[idx + 3] = 255;
}

function drawStamp(
  buf: Uint8ClampedArray,
  ox: number,
  oy: number,
  rows: readonly string[],
  legend: Record<string, Rgba>
): void {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === ".") continue;
      const color = legend[ch];
      if (color) setPx(buf, ox + c, oy + r, color);
    }
  }
}

export function buildLumiGenome(config: LumiConfig): PetGenome {
  const isCalm = config.mode === "health_watch";
  const stageTraits =
    config.formStage === 3
      ? { headGear: "crown_leaf", tailBack: "tail_star", auraWing: isCalm ? "none" : "wing_light", effect: isCalm ? "none" : "starlight" }
      : config.formStage === 2
        ? { headGear: "none", tailBack: "tail_ribbon", auraWing: "none", effect: isCalm ? "none" : "spark" }
        : { headGear: "none", tailBack: "none", auraWing: "none", effect: "none" };

  return {
    species: "lumi",
    formStage: config.formStage,
    paletteId: "default",
    rarity: config.rarity,
    traits: {
      headGear: stageTraits.headGear,
      tailBack: stageTraits.tailBack,
      auraWing: stageTraits.auraWing,
      eyes: config.mode === "health_watch" ? "calm" : "bright",
      effect: stageTraits.effect,
    },
    archetype: config.archetype ?? "균형 잡힌 동반자",
  };
}

export function resolveLumiWearables(config: LumiConfig): PetWearables {
  const base: PetWearables =
    config.mode === "study_focus"
      ? { head: null, face: "glasses_round", back: "back_book" }
      : config.mode === "training"
        ? { head: "hat_cap", face: null, back: "back_backpack" }
        : config.mode === "pet_care"
          ? { head: null, face: "face_blush", back: "back_charm" }
          : { head: null, face: null, back: null };

  return {
    head: config.extraWearables?.head ?? base.head,
    face: config.extraWearables?.face ?? base.face,
    back: config.extraWearables?.back ?? base.back,
  };
}

function drawModePropOverlay(
  buf: Uint8ClampedArray,
  config: LumiConfig,
  frameIndex: number,
  facing: FacingDirection
): void {
  const bob = frameIndex % 2 === 1 ? -1 : 0;
  const mirrored = facing === "left";
  const propX = mirrored ? 8 : 47;

  if (config.mode === "pet_care") {
    // Cozy paw-badge scarf on chest (front/side) + floating paw emblem
    if (facing !== "back") {
      drawStamp(
        buf,
        25,
        39 + bob,
        [
          ".KKKKKKKKKKKK.",
          "KLLLLMMMMMLLLK",
          "KMMMWWMMWWMMMK",
          ".KKKMMWWMMKKK.",
          "....KMMMMK....",
          "....KKKKKK....",
        ],
        { K: INK, L: CORAL_L, M: CORAL_M, W: WHITE }
      );
    }
    drawStamp(
      buf,
      propX,
      14 + bob,
      [
        ".K.K.K.",
        "KGKGKGK",
        ".KGGGK.",
        "KGGGGGK",
        ".KKKKK.",
      ],
      { K: INK, G: GOLD_L }
    );
    return;
  }

  if (config.mode === "health_watch") {
    // Calm teal observation clipboard + quiet pulse dot (no noisy sparkles)
    drawStamp(
      buf,
      propX,
      18,
      [
        "..KKKK..",
        ".KGGGGK.",
        "KTTTTTTK",
        "KTWWWWWK",
        "KTWTTWWK",
        "KTWWWWWK",
        "KTWTTTWK",
        "KTWWWWWK",
        "KSSSSSSK",
        ".KKKKKK.",
      ],
      { K: INK, G: GOLD_M, T: TEAL_M, S: TEAL_S, W: WHITE }
    );
    setPx(buf, propX + 3, 15, TEAL_L);
    return;
  }

  if (config.mode === "training") {
    // Treat pouch plus a feather wand: the same Lumi coaches dogs and cats
    drawStamp(
      buf,
      propX,
      16 + bob,
      [
        ".KKKKKK.",
        "KLLLLLLK",
        "KLGGGGMK",
        "KLMGGMMK",
        "KMMMMMMK",
        ".KKKKKK.",
      ],
      { K: INK, L: GOLD_L, M: GOLD_S, G: WHITE }
    );
    drawStamp(
      buf,
      propX,
      8 + bob,
      [
        "..KFK.",
        ".KFMK.",
        "..KK..",
      ],
      { K: INK, F: FEATHER_L, M: FEATHER_M }
    );
    return;
  }

  // study_focus: floating golden hourglass beside Lumi
  drawStamp(
    buf,
    propX,
    13 + bob,
    [
      "KKKKKKKK",
      "KGGGGGGK",
      ".KWWWWK.",
      "..KCCK..",
      "...KK...",
      "..KGGK..",
      ".KGGGGK.",
      "KGGGGGGK",
      "KKKKKKKK",
    ],
    { K: INK, G: GOLD_M, W: WHITE, C: CREAM, N: NAVY_L, M: NAVY_M }
  );
  // Subtle desk-lamp aura dot
  setPx(buf, propX + 3, 10 + bob, GOLD_L);
  setPx(buf, propX + 4, 10 + bob, GOLD_L);
}

/**
 * Composes a 64x64 RGBA Uint8ClampedArray frame for the unified character Lumi.
 * Keeps strictly binary alpha (0 or 255) and overlays mode-specific props
 * onto the shared 168-frame base without multiplying base sprite sheets.
 */
export function composeLumiFrame(
  config: LumiConfig,
  state: AnimState,
  frameIndex: number,
  facing: FacingDirection = "front"
): Uint8ClampedArray {
  const genome = buildLumiGenome(config);
  const wearables = resolveLumiWearables(config);
  const raw = composePetFrame(genome, wearables, state, frameIndex, facing);
  const buf = new Uint8ClampedArray(raw);
  drawModePropOverlay(buf, config, frameIndex, facing);
  return buf;
}

export { GRID_SIZE, scaleRgbaNearest };
