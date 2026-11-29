export type SpeciesId = "fox" | "cat" | "owl" | "dragon" | "shiba" | "spirit";
export type FormStage = 1 | 2 | 3;
export type Rarity = "common" | "rare" | "epic" | "shiny";
export type AnimState = "idle" | "walk" | "talk" | "happy" | "rest";

export interface PetTraits {
  headGear: string;
  tailBack: string;
  auraWing: string;
  eyes: string;
  effect: string;
}

export interface PetGenome {
  species: SpeciesId;
  formStage: FormStage;
  paletteId: string;
  rarity: Rarity;
  traits: PetTraits;
  archetype: string;
}

export interface PetWearables {
  head: string | null;
  face: string | null;
  back: string | null;
}
