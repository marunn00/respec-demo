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
  /** Pet's own plan for today (agent). Optional until W4 lands. */
  agenda?: { at: string; intent: string; why?: string; done: boolean }[];
  /** Last autonomous action and why (agent transparency). */
  lastAction?: { tool: string; reason: string; at: string; source: "agent" | "rules" };
  /** Current life-sim activity and needs (optional until the activity system lands). */
  activity?: PetActivityDto | null;
  needs?: PetNeedsDto;
}

/** GET /api/inbox?nickname= → { ok: true, threads: InboxThreadDto[], unreadTotal: number } */
export interface InboxThreadDto {
  petId: number;
  petName: string;
  species: string;
  formStage: number;
  category: PetCategory;
  lastMessage: {
    id: number;
    content: string;
    isProactive: boolean;
    createdAt: string;
    reason?: string | null;
  } | null;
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
  /** Current life-sim activity (from PetLifeStateDto.activity) for the engine to animate. */
  activity?: {
    kind: PetActivityKind;
    spot: ActivitySpot;
    emote?: string | null;
    thought?: string | null;
    withPetId?: number | null;
  } | null;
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
  // UX spec §12.5 — P0
  /** Screen position of the pet. x,y = visual centre of the pet's body (CSS px); radius = half the
   *  on-screen sprite height (CSS px) so the action ring can sit around the body without covering it. */
  getPetScreenAnchor(petId: number): { x: number; y: number; visible: boolean; radius?: number } | null;
  /** Highlight one pet (null = none): engine hides its own name tag for it while the app shows the ring. */
  setPetFocus?(petId: number | null): void;
  /** Floating UI covers these CSS-px bands of the full-bleed canvas. Frame the island in the free area
   *  (e.g. camera.setViewOffset) instead of resizing the canvas. getPetScreenAnchor stays in canvas px. */
  setViewInsets?(insets: { top: number; right: number; bottom: number; left: number }): void;
  panToPet(petId: number, screenYRatio?: number): Promise<void>;
  playHouseBuild(petId: number): Promise<void>;
  // Room decorating (P0: grid + highlight, P1: ghost mesh)
  setDecorMode(on: boolean): void;
  setDecorGhost(
    g: { itemId: string; x: number; y: number; rotation: 0 | 90 | 180 | 270; valid: boolean } | null
  ): void;
  setDecorPreview(draft: {
    themeId: string | null;
    items: { key: string; itemId: string; x: number; y: number; rotation: 0 | 90 | 180 | 270 }[];
  }): void;
  selectDecorItem(key: string | null): void;
  onDecorTileTap(cb: (x: number, y: number) => void): () => void;
  onDecorItemTap(cb: (key: string) => void): () => void;
  // P1
  setHouseDecor?(
    petId: number,
    decor: { skinId: string; yard?: { itemId: string; x: number; z: number; rotation: number }[] }
  ): void;
}

/** Chat message items (GET /api/pets/[id]/chat) gain optional agent transparency fields (UX §12.1). */
export interface AgentReasonFields {
  agentReason?: string | null;
  agentSource?: "agent" | "rules" | null;
}

/** Category → recommended designer species (others remain selectable). */
export const RECOMMENDED_SPECIES: Partial<Record<PetCategory, string[]>> = {
  saju: ["spirit", "owl", "deer", "axolotl"],
  meal: ["panda", "koala", "penguin", "puppy"],
};

/** Max pets shown on the desktop at once (spec §10.2). */
export const MAX_DESKTOP_PETS = 2;

/** Pet life-sim activities (spec addendum 2026-12-05: pets live their own life in village and room). */
export type PetActivityKind =
  | "sleep" | "nap" | "cook" | "eat" | "tidy_home" | "decorate"
  | "garden" | "water_plants" | "fish" | "read" | "stargaze" | "stroll"
  | "chat_friend" | "visit_friend" | "exercise" | "daydream";

/** Named interaction spots the 3D engine places props at. "room:*" spots are inside the pet's room. */
export type ActivitySpot =
  | "home_door" | "kitchen_stove" | "garden_bed" | "well" | "pier" | "bench" | "plaza_fountain"
  | "observatory_scope" | "beach" | "flower_field" | "friend_door"
  | "room:bed" | "room:table" | "room:stove" | "room:desk" | "room:center";

export interface PetActivityDto {
  kind: PetActivityKind;
  /** Short Korean present-tense label for UI, e.g. "텃밭에 물 주는 중" */
  label: string;
  /** Where it happens: village spot or inside the pet's room. */
  spot: ActivitySpot;
  startedAt: string; // ISO
  endsAt: string; // ISO
  withPetId?: number | null;
  /** Pixel emote id shown above the pet: food|book|zzz|star|heart|music|leaf|fish|sparkle|sweat */
  emote?: string | null;
  /** Optional one-line inner thought (반말, ≤24 chars) */
  thought?: string | null;
  source: "agent" | "rules";
}

export interface PetNeedsDto {
  hunger: number; // 0..100 (100 = full)
  energy: number;
  fun: number;
  social: number;
}

/** GET /api/pets/[id]/diary?nickname=&limit= → { ok, entries: PetDiaryEntryDto[] } */
export interface PetDiaryEntryDto {
  id: number;
  at: string;
  kind: PetActivityKind | "user_event";
  text: string; // Korean, third person: "콩이가 텃밭에 물을 줬어"
}
