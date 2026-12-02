export type Season = "spring" | "summer" | "autumn" | "winter";
export type TimeBand = "morning" | "day" | "evening" | "night";
export type PetSpecies = "dog" | "cat" | "none";
export type PersonalitySubtype = "gentle_observer" | "playful_pacer";
export type ReviewStatus = "draft_medical" | "vet_verified" | "general_safe";

export type ChipActionType =
  | "rag_card"
  | "open_health_log_form"
  | "propose_training_routine"
  | "start_study_block"
  | "adjust_study_load"
  | "focus_input";

export interface DialogueChip {
  label: string;
  intentId: string;
  actionType: ChipActionType;
  payload?: Record<string, string | number | boolean>;
}

export interface AmbientScript {
  scriptId: string;
  domain: "pet" | "study";
  species: PetSpecies | "any";
  seasons: readonly (Season | "any")[];
  timeBands: readonly (TimeBand | "any")[];
  subtype: PersonalitySubtype;
  reviewStatus: ReviewStatus;
  checkedBy?: string;
  cooldownDays: number;
  openingTemplate: string;
  promptLead: string;
  chips: readonly DialogueChip[];
}

export interface DialogueContext {
  nickname: string;
  petSpecies: PetSpecies;
  petRealName?: string;
  now: Date;
  daysSinceLastVisit?: number;
  examDday?: number | null;
  favoriteSubject?: string;
  recentMood?: "calm" | "tired" | "focused";
  allowUnverifiedMedical?: boolean;
}

export interface ShownDialogueRecord {
  scriptId: string;
  shownAt: Date;
}

export interface AmbientTurnResult {
  scriptId: string;
  domain: "pet" | "study";
  subtype: PersonalitySubtype;
  reviewStatus: ReviewStatus;
  openingText: string;
  promptLead: string;
  chips: readonly DialogueChip[];
  recommendedMode: "pet_care" | "health_watch" | "training" | "study_focus";
}

export interface CompletedDomainActivity {
  kind: "pet_walk" | "cat_play" | "study_session";
  minutes: number;
  subject?: string;
}

export interface DisambiguationOption {
  label: string;
  intentId: string;
}

export interface DisambiguationPrompt {
  question: string;
  options: [DisambiguationOption, DisambiguationOption];
}
