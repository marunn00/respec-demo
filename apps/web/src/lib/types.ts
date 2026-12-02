export type {
  SpeciesId,
  FormStage,
  Rarity,
  AnimState,
  PetTraits,
  PetGenome,
  PetWearables,
} from "@respec/pixel-engine";

export type { DialogueChip } from "@respec/dialogue-director";

export type PetTrack = "goal" | "life";
export type GoalCategory =
  | "study"
  | "schedule"
  | "cert"
  | "diet"
  | "travel"
  | "bucket"
  | "custom";
export type LifeCategory = "companion" | "saju" | "compat" | "love" | "custom_life";

export type CompanionPetSpecies = "dog" | "cat" | "none";

export interface CompanionProfile {
  petSpecies: CompanionPetSpecies;
  petName?: string;
  favoriteSubject?: string;
}

export interface ScheduleProfile {
  timetableSummary?: string;
  focusSubjects?: string;
  fileName?: string;
  filePath?: string;
}
export type PetCategory = GoalCategory | LifeCategory;
export type TimePeriod = "morning" | "day" | "sunset" | "night";

export type UserEventType =
  | "task_completed"
  | "pet_evolved"
  | "pet_updated"
  | "room_updated"
  | "desktop_toggled"
  | "proactive_message";

export interface UserEvent {
  type: UserEventType;
  nickname: string;
  petId?: number;
  payload?: Record<string, unknown>;
  ts: string;
}

export type CatalogItemType = "room_theme" | "furniture" | "wearable";
export type WearableSlot = "head" | "face" | "back";

export interface CatalogItem {
  id: string;
  name: string;
  type: CatalogItemType;
  price: number;
  category: PetCategory | "all";
  description: string;
  slot?: WearableSlot;
  emitsLight?: boolean;
  paletteHex?: string;
}

export interface StarterFurniturePlacement {
  itemId: string;
  x: number;
  y: number;
  rotation: 0 | 90 | 180 | 270;
}

export interface StarterRoomConfig {
  themeId: string;
  furniture: StarterFurniturePlacement[];
}
