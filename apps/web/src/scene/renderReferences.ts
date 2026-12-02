import type { CreatorRenderReference } from "../lib/creatorStudio";

export interface VisualReferenceProfile {
  id: CreatorRenderReference;
  title: string;
  referenceSources: string;
  summary: string;
  /** Painted Kuwahara brush radius multiplier on distant 3D mountains/isles. */
  brushScale: number;
  /** Distance haze strength (0..0.45). */
  hazeStrength: number;
  /** Post-pass saturation multiplier (1.0 = neutral). */
  saturation: number;
  /** Warm storybook tint lift (-0.1..0.15). */
  warmth: number;
  /** Gentle highlight bloom glow intensity (0..0.35). */
  bloomLift: number;
  /** Subtle edge vignette intensity (0..0.35). */
  vignette: number;
  /** Sun light multiplier layered on top of clock lighting. */
  sunBoost: number;
  /** Ambient fill boost layered on top of clock lighting. */
  ambientBoost: number;
  /** Harbor sky fog density. */
  harborFogDensity: number;
  /** Recommended time-of-day minute when switching presets (null keeps current). */
  suggestedTimeMinute: number | null;
}

/**
 * Concrete art-direction reference profiles grounded in the existing re:spec visual pillars:
 * 1) Ghibli x Animal Crossing Coastal Storybook (default bright harbor diorama)
 * 2) Cozy Grove x Cats & Soup Pastel Sketch (creamy painted mist & softer brushwork)
 * 3) Octopath HD-2D Lantern Diorama (rich twilight contrast & glowing lanterns)
 */
export const VISUAL_REFERENCE_PROFILES: Record<
  CreatorRenderReference,
  VisualReferenceProfile
> = {
  ghibli_harbor: {
    id: "ghibli_harbor",
    title: "동화 해안 항구 (기본)",
    referenceSources: "지브리 해안 마을 × 동물의 숲 톤 · 따뜻한 캐러멜 잉크",
    summary: "투명한 에메랄드 바다, 또렷한 앞마당 캐릭터, 원경 산맥의 수채화 대기원근",
    brushScale: 1.0,
    hazeStrength: 0.24,
    saturation: 1.09,
    warmth: 0.035,
    bloomLift: 0.14,
    vignette: 0.11,
    sunBoost: 1.06,
    ambientBoost: 1.04,
    harborFogDensity: 0.0048,
    suggestedTimeMinute: 540,
  },
  cozy_grove_pastel: {
    id: "cozy_grove_pastel",
    title: "파스텔 그림책 스케치",
    referenceSources: "Cozy Grove × 고양이와 스프 · 크림 파스텔 & 수채화 번짐",
    summary: "부드러운 크림빛 채광과 짙은 수채화 붓터치, 포근한 꽃잎 대기감",
    brushScale: 1.38,
    hazeStrength: 0.31,
    saturation: 1.03,
    warmth: 0.075,
    bloomLift: 0.2,
    vignette: 0.08,
    sunBoost: 1.0,
    ambientBoost: 1.14,
    harborFogDensity: 0.0062,
    suggestedTimeMinute: 510,
  },
  hd2d_lantern: {
    id: "hd2d_lantern",
    title: "HD-2D 석양·등불 디오라마",
    referenceSources: "HD-2D 옥토패스 계열 · 깊은 음영 대비 & 따뜻한 가로등 글로우",
    summary: "선명한 그림자 대비와 황금빛 창문·등불 발광, 시네마틱 비네팅",
    brushScale: 0.82,
    hazeStrength: 0.19,
    saturation: 1.14,
    warmth: 0.055,
    bloomLift: 0.24,
    vignette: 0.22,
    sunBoost: 1.15,
    ambientBoost: 0.92,
    harborFogDensity: 0.0042,
    suggestedTimeMinute: 1095,
  },
};

export function resolveVisualReference(
  id?: CreatorRenderReference | null
): VisualReferenceProfile {
  if (id && id in VISUAL_REFERENCE_PROFILES) {
    return VISUAL_REFERENCE_PROFILES[id];
  }
  return VISUAL_REFERENCE_PROFILES.ghibli_harbor;
}
