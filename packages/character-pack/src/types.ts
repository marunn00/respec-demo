import type {
  AnimState,
  FacingDirection,
  FormStage,
  PetWearables,
  Rarity,
} from "@respec/pixel-engine";

export type CharacterMode =
  | "pet_care"
  | "health_watch"
  | "training"
  | "study_focus";

export interface LumiConfig {
  mode: CharacterMode;
  formStage: FormStage;
  rarity: Rarity;
  archetype?: string;
  extraWearables?: Partial<PetWearables>;
}

export interface LumiModeMeta {
  mode: CharacterMode;
  labelKo: string;
  propSummaryKo: string;
  calmToneRequired: boolean;
  defaultAnim: AnimState;
}

export interface LumiBehaviorStats {
  petObservationLogs: number;
  trainingCompleted: number;
  studyImmersionSessions: number;
  cramRescueCompletions: number;
  activeDays: number;
}

export interface LumiEvolutionDecision {
  eligible: boolean;
  nextStage?: FormStage;
  archetype: string;
  rarityHint: Rarity;
  reasonKo: string;
}

export type { AnimState, FacingDirection, FormStage, PetWearables, Rarity };
