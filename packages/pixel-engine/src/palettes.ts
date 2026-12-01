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

// Cocoa ink gives cream, pastel and orange coats a common contour.
export const INK_OUTLINE: Rgba = hex("#382428");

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
    bodyLight: hex("#ffab62"),
    bodyMain: hex("#f08643"),
    bodyShadow: hex("#cc6641"),
    bodyDeep: hex("#995047"),
    accentLight: hex("#fff2d9"),
    accentMain: hex("#f8dfbc"),
    accentShadow: hex("#e7bd98"),
    trimLight: hex("#ffe6a1"),
    trimMain: hex("#e7b357"),
    trimShadow: hex("#b17c42"),
    eyeMain: hex("#443037"),
    nose: hex("#482c30"),
  },
  cat: {
    bodyLight: hex("#aeb9df"),
    bodyMain: hex("#8c98c2"),
    bodyShadow: hex("#7380a8"),
    bodyDeep: hex("#545c82"),
    accentLight: hex("#fdf1e3"),
    accentMain: hex("#eddfd9"),
    accentShadow: hex("#c9bac4"),
    trimLight: hex("#f28f82"),
    trimMain: hex("#c75456"),
    trimShadow: hex("#923c49"),
    eyeMain: hex("#403042"),
    nose: hex("#724450"),
  },
  owl: {
    bodyLight: hex("#b8845c"),
    bodyMain: hex("#8f5d42"),
    bodyShadow: hex("#794d40"),
    bodyDeep: hex("#5b3937"),
    accentLight: hex("#fff0ce"),
    accentMain: hex("#f5dcac"),
    accentShadow: hex("#dbb789"),
    trimLight: hex("#ffe699"),
    trimMain: hex("#ecb955"),
    trimShadow: hex("#c58448"),
    eyeMain: hex("#40292d"),
    nose: hex("#d79345"),
  },
  dragon: {
    bodyLight: hex("#7ddbc6"),
    bodyMain: hex("#54bfaa"),
    bodyShadow: hex("#399c92"),
    bodyDeep: hex("#28777b"),
    accentLight: hex("#ffe99e"),
    accentMain: hex("#f2cf77"),
    accentShadow: hex("#d5a259"),
    trimLight: hex("#ffeaa7"),
    trimMain: hex("#e8bc6e"),
    trimShadow: hex("#ba874b"),
    eyeMain: hex("#413141"),
    nose: hex("#3d4750"),
  },
  shiba: {
    bodyLight: hex("#f8be72"),
    bodyMain: hex("#e89c4c"),
    bodyShadow: hex("#cc7c44"),
    bodyDeep: hex("#975f40"),
    accentLight: hex("#fff4dd"),
    accentMain: hex("#f7e3c4"),
    accentShadow: hex("#e4c6a6"),
    trimLight: hex("#ef856d"),
    trimMain: hex("#be4c49"),
    trimShadow: hex("#913945"),
    eyeMain: hex("#443032"),
    nose: hex("#4d3130"),
  },
  spirit: {
    bodyLight: hex("#bcf1ff"),
    bodyMain: hex("#87ddf5"),
    bodyShadow: hex("#65bdde"),
    bodyDeep: hex("#5295b7"),
    accentLight: hex("#edfcff"),
    accentMain: hex("#d1f2f9"),
    accentShadow: hex("#a2dae9"),
    trimLight: hex("#fff1a0"),
    trimMain: hex("#efc862"),
    trimShadow: hex("#c89945"),
    eyeMain: hex("#423445"),
    nose: hex("#805566"),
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
  bright: { main: hex("#524047"), glow: hex("#b8f0ff") },
  mystic: { main: hex("#60415f"), glow: hex("#f5b8ff") },
  radiant: { main: hex("#644438"), glow: hex("#fff6a3") },
  sharp: { main: hex("#5e3841"), glow: hex("#ffd1b3") },
};

/**
 * Resolves a harmonized 18-role pixel palette from genome species, paletteId, rarity, and eye traits.
 * Coat shadows retain their hue family and outlined details share a warm dark ink.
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
      bodyLight: mix(ramp.bodyLight, hex("#d4f3f6"), 0.30),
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
      ? hex("#48303d")
      : genome.rarity === "epic"
        ? hex("#3c2935")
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
    eyeWhite: hex("#fff9ee"),
    eyeMain: eyeChoice ? eyeChoice.main : ramp.eyeMain,
    eyeGlow: eyeChoice ? eyeChoice.glow : hex("#ffffff"),
    nose: ramp.nose,
    blush: hex("#f28d96"),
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
  kerchiefRed: hex("#b8424a"),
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
