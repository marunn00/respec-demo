/**
 * Shared contracts between the v3 workstreams (app shell, 3D village, life engine, desktop).
 * Spec: docs/superpowers/specs/2026-12-05-respec-living-pets-design.md §9, §10.1, §10.2.
 * Change only by agreement: every workstream codes against these names.
 */
import type { PetCategory, TimePeriod } from "./types";

export type RoutineSlot = "sleep" | "wake" | "morning" | "meal" | "rest" | "evening";

export type VillageLocation = "home" | "plaza" | "garden" | "observatory" | "kitchen";

/** GET /api/pets/[id]/life-state?nickname= → { ok: true, state: PetLifeStateDto } */
export interface PetLifeStateDto {
  petId: number;
  mood: number; // 0..100
  energy: number; // 0..100
  routineSlot: RoutineSlot;
  location: VillageLocation;
  nextEvent: { slot: RoutineSlot; at: string } | null; // ISO
  lastContactAt: string | null;
  contactsToday: number;
  /** The pet's own plan for today (KST), written by the agent at wake time. */
  agenda?: { at: string; intent: string; done: boolean }[];
  /** Last thing the pet decided to do, with a short Korean reason ("왜 연락했는지"). */
  lastAction?: { tool: string; reason: string; at: string; source: "agent" | "rules" };
}

/** GET /api/inbox?nickname= → { ok: true, threads: InboxThreadDto[], unreadTotal: number } */
export interface InboxThreadDto {
  petId: number;
  petName: string;
  species: string;
  formStage: number;
  category: PetCategory;
  lastMessage: { id: number; content: string; isProactive: boolean; createdAt: string } | null;
  unread: number;
}

/** POST /api/inbox/read { nickname, petId } → { ok: true } (marks the pet's thread read) */

/** POST /api/push/subscribe { nickname, subscription: PushSubscriptionJSON } → { ok: true }
 *  GET  /api/push/public-key → { ok: true, publicKey: string | null } */

/** Dev clock (only when DEV_CLOCK=1). GET /api/dev/clock → { ok, at: ISO, overridden: boolean, enabled: boolean }
 *  POST /api/dev/clock { at: ISO | null } → same shape; also runs one life-engine evaluation immediately. */
export interface DevClockDto {
  at: string;
  overridden: boolean;
  enabled: boolean;
}

/** Input the app shell passes to the 3D engine for the village. */
export interface VillagePetInput {
  id: number;
  name: string;
  species: string;
  formStage: number;
  category: PetCategory;
  location: VillageLocation;
  routineSlot: RoutineSlot;
  hasUnread: boolean; // shows "!" above the pet
}

/** Public API of the 3D engine used by the app shell (implemented in src/scene/village/VillageApi.ts). */
export interface VillageEngineApi {
  setVillagePets(pets: VillagePetInput[]): void;
  focusHouse(petId: number): Promise<void>;
  enterRoom(petId: number): Promise<void>;
  exitRoom(): Promise<void>;
  onPetTap(cb: (petId: number) => void): () => void;
  onHouseTap(cb: (petId: number) => void): () => void;
  onEmptyLotTap(cb: () => void): () => void;
  setTimeOverride(period: TimePeriod | null): void;
  playReaction(petId: number, kind: "happy" | "eat" | "drink" | "levelup"): void;
  dispose(): void;
}

/** Category → recommended designer species (others remain selectable). */
export const RECOMMENDED_SPECIES: Partial<Record<PetCategory, string[]>> = {
  saju: ["spirit", "owl", "deer", "axolotl"],
  meal: ["panda", "koala", "penguin", "puppy"],
};

/** Max pets shown on the desktop at once (spec §10.2). */
export const MAX_DESKTOP_PETS = 2;
