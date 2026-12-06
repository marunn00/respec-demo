import type { CollectionEntryDto, RewardDto } from "../contracts";
import type { FiveElement } from "../saju";

export type ClashElement = FiveElement;

export type ClashCardSource =
  | "saju"
  | "meal"
  | "weather"
  | "collection"
  | "draft"
  | "challenger";

export interface ClashCardDto {
  id: string;
  key: string;
  name: string;
  element: ClashElement;
  baseStars: number;
  source: ClashCardSource;
  synergyTag: string;
  description: string;
}

export interface ClashEventDto {
  cardKey: string;
  cardName: string;
  side: "owner" | "challenger";
  effect: string;
  starsDelta: number;
  /** Korean <= 30 chars, no emoji. */
  text: string;
}

export interface ClashRoundDto {
  round: number;
  theme: string;
  ownerStars: number;
  challengerStars: number;
  events: ClashEventDto[];
}

export interface ClashResultDto {
  date: string;
  seed: string;
  challengerName: string;
  challengerPillar: string;
  deck: ClashCardDto[];
  challengerDeck: ClashCardDto[];
  rounds: ClashRoundDto[];
  ownerTotal: number;
  challengerTotal: number;
  outcome: "ahead" | "tied" | "behind";
  reward: RewardDto;
  unlockedCard: CollectionEntryDto | null;
}

export interface ClashTodayDto {
  date: string;
  hand: ClashCardDto[];
  offers: ClashCardDto[];
  benchOptions: ClashCardDto[];
  maxDeckSize: number;
  maxPerElement: number;
  alreadyPlayed: boolean;
  lastResult: ClashResultDto | null;
  challengerPreview: {
    name: string;
    pillar: string;
    element: ClashElement;
  };
}

export interface ClashSimulationContext {
  weatherElement: ClashElement;
  sajuElement: ClashElement;
  mealBalanced: boolean;
}

export interface ClashSimulationOutput {
  seed: string;
  challengerName: string;
  challengerPillar: string;
  rounds: ClashRoundDto[];
  ownerTotal: number;
  challengerTotal: number;
  outcome: "ahead" | "tied" | "behind";
}
