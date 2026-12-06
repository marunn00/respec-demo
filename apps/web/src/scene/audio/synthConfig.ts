/**
 * Pure Web Audio synthesis presets for CozyAudio (no external audio assets).
 */
import type { SpeciesId } from "../../lib/types";

export type FoleyKind = "wood" | "ceramic" | "fabric" | "water" | "grass";

export interface VoiceProfile {
  baseHz: number;
  endHz: number;
  wave: OscillatorType;
  syllables: number;
  stepMs: number;
}

/** C5 major pentatonic scale (C5, D5, E5, G5, A5, C6, D6, E6) for cozy UI pops. */
export const PENTATONIC_HZ: readonly number[] = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

const DEFAULT_VOICE: VoiceProfile = { baseHz: 460, endHz: 560, wave: "triangle", syllables: 2, stepMs: 65 };

export const SPECIES_VOICE: Record<SpeciesId, VoiceProfile> = {
  spirit: { baseHz: 680, endHz: 840, wave: "sine", syllables: 3, stepMs: 58 },
  owl: { baseHz: 340, endHz: 290, wave: "sine", syllables: 2, stepMs: 90 },
  deer: { baseHz: 520, endHz: 620, wave: "triangle", syllables: 2, stepMs: 72 },
  axolotl: { baseHz: 610, endHz: 740, wave: "sine", syllables: 3, stepMs: 55 },
  penguin: { baseHz: 540, endHz: 660, wave: "triangle", syllables: 2, stepMs: 60 },
  redpanda: { baseHz: 500, endHz: 600, wave: "triangle", syllables: 3, stepMs: 60 },
  cat: { baseHz: 590, endHz: 710, wave: "triangle", syllables: 2, stepMs: 68 },
  tiger: { baseHz: 280, endHz: 240, wave: "triangle", syllables: 2, stepMs: 85 },
  panda: { baseHz: 370, endHz: 440, wave: "sine", syllables: 2, stepMs: 75 },
  koala: { baseHz: 320, endHz: 360, wave: "sine", syllables: 2, stepMs: 85 },
  puppy: { baseHz: 490, endHz: 630, wave: "triangle", syllables: 3, stepMs: 55 },
  fox: { baseHz: 560, endHz: 690, wave: "triangle", syllables: 2, stepMs: 62 },
  dragon: { baseHz: 300, endHz: 390, wave: "triangle", syllables: 3, stepMs: 74 },
  shiba: { baseHz: 440, endHz: 560, wave: "triangle", syllables: 2, stepMs: 64 },
};

export function voiceProfileFor(species: string): VoiceProfile {
  return SPECIES_VOICE[species as SpeciesId] ?? DEFAULT_VOICE;
}

export function foleyForItem(itemId: string): FoleyKind {
  const id = itemId.toLowerCase();
  if (id.includes("water") || id.includes("fountain") || id.includes("pond")) return "water";
  if (id.includes("plant") || id.includes("flower") || id.includes("fern") || id.includes("monstera") || id.includes("herb")) return "grass";
  if (id.includes("bed") || id.includes("cushion") || id.includes("rug") || id.includes("sofa") || id.includes("pillow") || id.includes("curtain")) return "fabric";
  if (id.includes("orb") || id.includes("crystal") || id.includes("lamp") || id.includes("ceramic") || id.includes("tea_set") || id.includes("vase") || id.includes("globe")) return "ceramic";
  return "wood";
}
