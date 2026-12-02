import type { PetGenome, Rarity, SpeciesId } from "./types";

export type Rgba = readonly [number, number, number, number];

export interface PetPalette {
  outline: Rgba;
  bodyLight: Rgba;
  bodyMain: Rgba;
  bodyShadow: Rgba;
  bodyDeep: Rgba;
  accentLight: Rgba;
  accentMain: Rgba;
  accentShadow: Rgba;
  trimLight: Rgba;
  trimMain: Rgba;
  trimShadow: Rgba;
  eyeWhite: Rgba;
  eyeMain: Rgba;
  eyeGlow: Rgba;
  nose: Rgba;
  blush: Rgba;
  auraLight: Rgba;
  auraMain: Rgba;
  auraShadow: Rgba;
}

function hex(value: string): Rgba {
  const clean = value.startsWith("#") ? value.slice(1) : value;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b, 255];
}

function mix(a: Rgba, b: Rgba, t: number): Rgba {
  const clamped = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * clamped),
    Math.round(a[1] + (b[1] - a[1]) * clamped),
    Math.round(a[2] + (b[2] - a[2]) * clamped),
    255,
  ];
}

// Shared ink outline from repo pixel-art language (#222034)
export const INK_OUTLINE: Rgba = hex("#222034");

interface CoatRamp {
  bodyLight: Rgba;
  bodyMain: Rgba;
  bodyShadow: Rgba;
  bodyDeep: Rgba;
  accentLight: Rgba;
  accentMain: Rgba;
  accentShadow: Rgba;
  trimLight: Rgba;
  trimMain: Rgba;
  trimShadow: Rgba;
  eyeMain: Rgba;
  nose: Rgba;
}

const SPECIES_DEFAULT_RAMPS: Record<SpeciesId, CoatRamp> = {
  fox: {
    bodyLight: hex("#f59351"),
    bodyMain: hex("#e06838"),
    bodyShadow: hex("#ad4036"),
    bodyDeep: hex("#732934"),
    accentLight: hex("#fbf4e4"),
    accentMain: hex("#ead9bc"),
    accentShadow: hex("#bfa48c"),
    trimLight: hex("#ffea75"),
    trimMain: hex("#e6a83c"),
    trimShadow: hex("#9e5d2b"),
    eyeMain: hex("#3b5c78"),
    nose: hex("#362638"),
  },
  cat: {
    bodyLight: hex("#a8b6cf"),
    bodyMain: hex("#7c8aa8"),
    bodyShadow: hex("#535d7d"),
    bodyDeep: hex("#383e59"),
    accentLight: hex("#f6f2e9"),
    accentMain: hex("#ddd5c7"),
    accentShadow: hex("#a89fa1"),
    trimLight: hex("#f5c27a"),
    trimMain: hex("#cf8a4c"),
    trimShadow: hex("#854f3c"),
    eyeMain: hex("#4ba888"),
    nose: hex("#d97c84"),
  },
  owl: {
    bodyLight: hex("#b5815a"),
    bodyMain: hex("#8c5b43"),
    bodyShadow: hex("#5f3a38"),
    bodyDeep: hex("#3e262e"),
    accentLight: hex("#f7ebd0"),
    accentMain: hex("#e0cb9f"),
    accentShadow: hex("#b0926d"),
    trimLight: hex("#ffe073"),
    trimMain: hex("#de9f3a"),
    trimShadow: hex("#945b28"),
    eyeMain: hex("#f0a830"),
    nose: hex("#e09938"),
  },
  dragon: {
    bodyLight: hex("#63c49d"),
    bodyMain: hex("#3d9b7f"),
    bodyShadow: hex("#266a6b"),
    bodyDeep: hex("#1d4452"),
    accentLight: hex("#f7e8a4"),
    accentMain: hex("#dec16f"),
    accentShadow: hex("#a38246"),
    trimLight: hex("#ff9e6e"),
    trimMain: hex("#d65c4a"),
    trimShadow: hex("#8c313b"),
    eyeMain: hex("#e89c38"),
    nose: hex("#244c54"),
  },
  shiba: {
    bodyLight: hex("#f2b863"),
    bodyMain: hex("#de8f40"),
    bodyShadow: hex("#ad5b34"),
    bodyDeep: hex("#73382c"),
    accentLight: hex("#fcf7eb"),
    accentMain: hex("#ede0c7"),
    accentShadow: hex("#c2ad91"),
    trimLight: hex("#f0786c"),
    trimMain: hex("#c44949"),
    trimShadow: hex("#7c2b36"),
    eyeMain: hex("#362834"),
    nose: hex("#2e2436"),
  },
  lumi: {
    bodyLight: hex("#f7e3c0"),
    bodyMain: hex("#e8c58f"),
    bodyShadow: hex("#b98a62"),
    bodyDeep: hex("#7b5a4a"),
    accentLight: hex("#fff6e6"),
    accentMain: hex("#f4e6cd"),
    accentShadow: hex("#cdb99a"),
    trimLight: hex("#8ee6dc"),
    trimMain: hex("#4ab2ac"),
    trimShadow: hex("#2c7a7c"),
    eyeMain: hex("#3a3550"),
    nose: hex("#5a3d3d"),
  },
  spirit: {
    bodyLight: hex("#a4f0e4"),
    bodyMain: hex("#66cfc9"),
    bodyShadow: hex("#3e92a1"),
    bodyDeep: hex("#2c5d78"),
    accentLight: hex("#f5fffd"),
    accentMain: hex("#d3f2ee"),
    accentShadow: hex("#90c2c9"),
    trimLight: hex("#fff08a"),
    trimMain: hex("#e8ba48"),
    trimShadow: hex("#9e7234"),
    eyeMain: hex("#34446e"),
    nose: hex("#49a6b0"),
  },
};

// Evolution & Saju elemental palette overrides
const NAMED_COAT_RAMPS: Record<string, Partial<CoatRamp>> = {
  emerald: {
    bodyLight: hex("#72cf8d"),
    bodyMain: hex("#46a66e"),
    bodyShadow: hex("#2a7059"),
    bodyDeep: hex("#1d4745"),
    trimLight: hex("#ffe885"),
    trimMain: hex("#d9a941"),
  },
  jade: {
    bodyLight: hex("#8ae0c3"),
    bodyMain: hex("#52b59d"),
    bodyShadow: hex("#317d7b"),
    bodyDeep: hex("#214f59"),
    trimLight: hex("#f5e398"),
    trimMain: hex("#cca352"),
  },
  forest: {
    bodyLight: hex("#78ad68"),
    bodyMain: hex("#4e824d"),
    bodyShadow: hex("#315740"),
    bodyDeep: hex("#213834"),
    accentLight: hex("#efe8cc"),
    accentMain: hex("#d4c79e"),
  },
  ember: {
    bodyLight: hex("#ff9e5e"),
    bodyMain: hex("#e35e3b"),
    bodyShadow: hex("#a1333b"),
    bodyDeep: hex("#632233"),
    trimLight: hex("#fff08a"),
    trimMain: hex("#f2ae3d"),
  },
  crimson: {
    bodyLight: hex("#f06e7a"),
    bodyMain: hex("#c43d52"),
    bodyShadow: hex("#822544"),
    bodyDeep: hex("#521b36"),
    trimLight: hex("#ffe082"),
    trimMain: hex("#d99a3b"),
  },
  amber: {
    bodyLight: hex("#ffd06b"),
    bodyMain: hex("#e69c3a"),
    bodyShadow: hex("#ad622e"),
    bodyDeep: hex("#703926"),
  },
  ochre: {
    bodyLight: hex("#e8be6b"),
    bodyMain: hex("#bf8b45"),
    bodyShadow: hex("#855635"),
    bodyDeep: hex("#543429"),
  },
  cream: {
    bodyLight: hex("#fff8e8"),
    bodyMain: hex("#ebdcb9"),
    bodyShadow: hex("#bfa584"),
    bodyDeep: hex("#8a6e5c"),
  },
  sand: {
    bodyLight: hex("#f0d8a8"),
    bodyMain: hex("#cfa872"),
    bodyShadow: hex("#996f4d"),
    bodyDeep: hex("#664438"),
  },
  silver: {
    bodyLight: hex("#edf2fa"),
    bodyMain: hex("#b5c2d9"),
    bodyShadow: hex("#7683a3"),
    bodyDeep: hex("#4c5473"),
    trimLight: hex("#9ef0ff"),
    trimMain: hex("#58b6d9"),
  },
  starlight: {
    bodyLight: hex("#b8c8f5"),
    bodyMain: hex("#7e92d4"),
    bodyShadow: hex("#4d5b9e"),
    bodyDeep: hex("#323a6e"),
    trimLight: hex("#fff08a"),
    trimMain: hex("#e6b947"),
  },
  platinum: {
    bodyLight: hex("#f4f7fc"),
    bodyMain: hex("#cbd6eb"),
    bodyShadow: hex("#8997bd"),
    bodyDeep: hex("#576287"),
    trimLight: hex("#ffe68a"),
    trimMain: hex("#d9a944"),
  },
  midnight: {
    bodyLight: hex("#6e84bd"),
    bodyMain: hex("#43548c"),
    bodyShadow: hex("#2b3463"),
    bodyDeep: hex("#1d2142"),
    accentLight: hex("#d4e2ff"),
    accentMain: hex("#9bb2e0"),
    accentShadow: hex("#687cb0"),
    trimLight: hex("#ffea75"),
    trimMain: hex("#e0ac3f"),
  },
  cobalt: {
    bodyLight: hex("#6ea6eb"),
    bodyMain: hex("#4272bd"),
    bodyShadow: hex("#2b4987"),
    bodyDeep: hex("#1d2e5c"),
  },
  aurora: {
    bodyLight: hex("#8ef0d1"),
    bodyMain: hex("#53b5b5"),
    bodyShadow: hex("#466ea3"),
    bodyDeep: hex("#334473"),
    trimLight: hex("#f7a8e0"),
    trimMain: hex("#c46cb8"),
    trimShadow: hex("#7d3f85"),
  },
  teal: {
    bodyLight: hex("#7ce0d0"),
    bodyMain: hex("#45a8a3"),
    bodyShadow: hex("#2b6e7a"),
    bodyDeep: hex("#1e4657"),
  },
};

const RARITY_AURA: Record<Rarity, { light: Rgba; main: Rgba; shadow: Rgba }> = {
  common: {
    light: hex("#d4e4f7"),
    main: hex("#89a6cc"),
    shadow: hex("#536c94"),
  },
  rare: {
    light: hex("#9ef5ff"),
    main: hex("#52b6e8"),
    shadow: hex("#316ea6"),
  },
  epic: {
    light: hex("#f2b3ff"),
    main: hex("#b56ce6"),
    shadow: hex("#6f3ba3"),
  },
  shiny: {
    light: hex("#fff7a8"),
    main: hex("#ffbd4a"),
    shadow: hex("#d96b6b"),
  },
};

const EYE_TRAIT_COLORS: Record<string, { main: Rgba; glow: Rgba }> = {
  default: { main: hex("#2c2a42"), glow: hex("#ffffff") },
  bright: { main: hex("#3e7cd6"), glow: hex("#b8f0ff") },
  mystic: { main: hex("#8f52d9"), glow: hex("#f5b8ff") },
  radiant: { main: hex("#e0982b"), glow: hex("#fff6a3") },
  sharp: { main: hex("#c93e52"), glow: hex("#ffd1b3") },
};

/**
 * Resolves a harmonized 18-role pixel palette from genome species, paletteId, rarity, and eye traits.
 * All shadows shift cooler toward deep indigo; outlines use dark tinted ink instead of pure #000000.
 */
export function resolvePetPalette(genome: PetGenome): PetPalette {
  const base = SPECIES_DEFAULT_RAMPS[genome.species];
  const override =
    genome.paletteId && genome.paletteId !== "default"
      ? NAMED_COAT_RAMPS[genome.paletteId]
      : undefined;

  let ramp: CoatRamp = {
    ...base,
    ...override,
  };

  // Shiny rarity adds a warm celestial pearl-gold shift so shiny is always visually distinct
  if (genome.rarity === "shiny") {
    const pearl = hex("#fff4c4");
    const roseGold = hex("#f7a8b8");
    ramp = {
      ...ramp,
      bodyLight: mix(ramp.bodyLight, pearl, 0.42),
      bodyMain: mix(ramp.bodyMain, roseGold, 0.25),
      bodyShadow: mix(ramp.bodyShadow, hex("#7d4f8f"), 0.25),
      trimLight: hex("#fff8ad"),
      trimMain: hex("#ffc447"),
      trimShadow: hex("#c77038"),
    };
  } else if (genome.rarity === "epic") {
    ramp = {
      ...ramp,
      trimLight: hex("#f4bfff"),
      trimMain: hex("#b86ce6"),
      trimShadow: hex("#6e389c"),
    };
  } else if (genome.rarity === "rare") {
    ramp = {
      ...ramp,
      trimLight: hex("#b3f6ff"),
      trimMain: hex("#57bce6"),
      trimShadow: hex("#2e73a3"),
    };
  }

  const aura = RARITY_AURA[genome.rarity] ?? RARITY_AURA.common;
  const eyeChoice =
    genome.traits.eyes !== "default"
      ? EYE_TRAIT_COLORS[genome.traits.eyes]
      : undefined;

  const outline =
    genome.rarity === "shiny"
      ? hex("#382347")
      : genome.rarity === "epic"
        ? hex("#291e3d")
        : INK_OUTLINE;

  return {
    outline,
    bodyLight: ramp.bodyLight,
    bodyMain: ramp.bodyMain,
    bodyShadow: ramp.bodyShadow,
    bodyDeep: ramp.bodyDeep,
    accentLight: ramp.accentLight,
    accentMain: ramp.accentMain,
    accentShadow: ramp.accentShadow,
    trimLight: ramp.trimLight,
    trimMain: ramp.trimMain,
    trimShadow: ramp.trimShadow,
    eyeWhite: hex("#faf6eb"),
    eyeMain: eyeChoice ? eyeChoice.main : ramp.eyeMain,
    eyeGlow: eyeChoice ? eyeChoice.glow : hex("#ffffff"),
    nose: ramp.nose,
    blush: hex("#f29496"),
    auraLight: aura.light,
    auraMain: aura.main,
    auraShadow: aura.shadow,
  };
}

// Fixed harmonized wearable & effect swatches (non-black outlines, top-left lighting)
export const FIXED_SWATCHES = {
  beretLight: hex("#4d6ca3"),
  beretMain: hex("#314975"),
  beretShadow: hex("#213052"),
  goldLight: hex("#fff08a"),
  goldMain: hex("#e6b83d"),
  goldShadow: hex("#a87124"),
  headsetLight: hex("#6e82a3"),
  headsetMain: hex("#46556e"),
  headsetShadow: hex("#2c364a"),
  cyanGlow: hex("#72ebe0"),
  capLight: hex("#f08065"),
  capMain: hex("#d4644e"),
  capShadow: hex("#943c35"),
  creamLight: hex("#faf6eb"),
  creamShadow: hex("#d1c5b0"),
  ribbonLight: hex("#f59bb2"),
  ribbonMain: hex("#d66b88"),
  ribbonShadow: hex("#943d5e"),
  silverLight: hex("#94a7c4"),
  silverMain: hex("#4e5e7a"),
  silverShadow: hex("#2e394f"),
  glassesGlint: hex("#eef7ff"),
  sunglassDark: hex("#2a2f3a"),
  sunglassGlint: hex("#9cc2e6"),
  blushLight: hex("#faa7b0"),
  blushMain: hex("#e88894"),
  capeLight: hex("#586eb8"),
  capeMain: hex("#3b4e8f"),
  capeShadow: hex("#243063"),
  packLight: hex("#c98f5b"),
  packMain: hex("#9e6b43"),
  packShadow: hex("#6b432c"),
  bookLight: hex("#8c9fd9"),
  bookMain: hex("#6678b5"),
  bookShadow: hex("#3f4c82"),
  charmLight: hex("#eb7c67"),
  charmMain: hex("#c95b49"),
  charmJade: hex("#5da978"),
  emberLight: hex("#fff08a"),
  emberMain: hex("#ff8847"),
  emberShadow: hex("#d94444"),
  sparkLight: hex("#ffffff"),
  sparkMain: hex("#8ce8ff"),
  auroraLight: hex("#a3ffde"),
  auroraMain: hex("#70b5ff"),
  auroraPink: hex("#eb8cff"),
  sleepZ: hex("#b3d4ff"),
  sleepZShadow: hex("#6e8cc2"),
} as const;
