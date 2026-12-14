/**
 * Village pet actors: designer sprite billboards that walk tile paths between routine
 * spots, keep a little distance from each other, and show a bobbing "!" when unread.
 */
import * as THREE from "three";
import type { FormStage, PetGenome, PetTraits, PetWearables, Rarity, SpeciesId, TimePeriod } from "../../lib/types";
import type { VillageLocation, VillagePetInput } from "../../lib/contracts";
import { composePetFrame } from "@respec/pixel-engine";
import { PetActor, type WanderBounds } from "../petBillboard";
import type { TextureRegistry } from "../textures";
import { findPath, isRoomSpot, isWalkable, resolveVillageSpot, type TilePoint, type VillageLayout } from "./layout";
import { getBuildTexture } from "./pixelArt";
import {
  BUBBLE_FONT_PX,
  BUBBLE_GLYPH_ASCENT,
  BUBBLE_LINE_HEIGHT,
  BUBBLE_PAD_X,
  buildBubbleFont,
  ensurePixelFontLoaded,
  getPixelFontVersion,
  nearestTexture,
  wrapBubbleLines,
} from "./activityArt";
import { ActivityPlayer, DEFAULT_EMOTE, EmoteBubble, toEmoteId } from "./activities";
import type { Bursts } from "./effects";
import { WATER_Y } from "./terrain";
import { surfaceY, tileToWorld, worldToTile } from "./terrain";
import { paintIcon, pixelTexture } from "./pixelArt";

const FALLBACK_SPECIES: Record<string, SpeciesId> = { saju: "spirit", meal: "shiba" };
const VALID_RARITIES = new Set<Rarity>(["common", "rare", "epic", "shiny"]);
const HEAD_GEAR_IDS = new Set(["band_1", "crown_band", "horn_1", "horn_2", "halo_crown", "none"]);
const TAIL_BACK_IDS = new Set(["tail_1", "tail_2", "tail_3", "ribbon_1", "ribbon_2", "ribbon_3", "none"]);
const AURA_WING_IDS = new Set(["wing_1", "wing_2", "wing_3", "none"]);
const EYE_TRAIT_IDS = new Set(["default", "sharp", "bright", "mystic", "radiant"]);
const EFFECT_TRAIT_IDS = new Set(["none", "ember", "spark", "starlight", "aurora", "constellation"]);

/** Maps `contracts.ts` `VillagePetInput.genome` traits (`string[]` or object) into engine `PetTraits`. */
export function parseTraitsFromInput(
  raw: string[] | Partial<PetTraits> | null | undefined
): PetTraits {
  const traits: PetTraits = {
    headGear: "none",
    tailBack: "tail_1",
    auraWing: "none",
    eyes: "default",
    effect: "none",
  };
  if (!raw) return traits;
  if (!Array.isArray(raw)) {
    return {
      headGear: typeof raw.headGear === "string" ? raw.headGear : traits.headGear,
      tailBack: typeof raw.tailBack === "string" ? raw.tailBack : traits.tailBack,
      auraWing: typeof raw.auraWing === "string" ? raw.auraWing : traits.auraWing,
      eyes: typeof raw.eyes === "string" ? raw.eyes : traits.eyes,
      effect: typeof raw.effect === "string" ? raw.effect : traits.effect,
    };
  }
  for (const entry of raw) {
    if (typeof entry !== "string" || !entry) continue;
    const colon = entry.indexOf(":");
    if (colon > 0) {
      const slot = entry.slice(0, colon);
      const val = entry.slice(colon + 1);
      if (slot === "headGear" && HEAD_GEAR_IDS.has(val)) traits.headGear = val;
      else if (slot === "tailBack" && TAIL_BACK_IDS.has(val)) traits.tailBack = val;
      else if (slot === "auraWing" && AURA_WING_IDS.has(val)) traits.auraWing = val;
      else if (slot === "eyes" && EYE_TRAIT_IDS.has(val)) traits.eyes = val;
      else if (slot === "effect" && EFFECT_TRAIT_IDS.has(val)) traits.effect = val;
      continue;
    }
    if (HEAD_GEAR_IDS.has(entry) && entry !== "none") traits.headGear = entry;
    else if (TAIL_BACK_IDS.has(entry) && entry !== "none") traits.tailBack = entry;
    else if (AURA_WING_IDS.has(entry) && entry !== "none") traits.auraWing = entry;
    else if (EYE_TRAIT_IDS.has(entry)) traits.eyes = entry;
    else if (EFFECT_TRAIT_IDS.has(entry)) traits.effect = entry;
  }
  return traits;
}

/** Species id is passed through untouched; only if the engine cannot draw it do we fall back. */
export function genomeFor(species: string, formStage: number, category: string): PetGenome {
  const stage = (Math.max(1, Math.min(3, Math.round(formStage))) as FormStage) ?? 1;
  const g: PetGenome = {
    species: species as SpeciesId,
    formStage: stage,
    paletteId: "default",
    rarity: "common",
    traits: { headGear: "none", tailBack: "tail_1", auraWing: "none", eyes: "default", effect: "none" },
    archetype: "default",
  };
  try {
    const f = composePetFrame(g, { head: null, face: null, back: null }, "idle", 0, "front");
    let opaque = 0;
    for (let i = 3; i < f.length; i += 4) if (f[i]) opaque++;
    if (opaque > 40) return g;
  } catch {
    /* fall through */
  }
  return { ...g, species: FALLBACK_SPECIES[category] ?? ("fox" as SpeciesId) };
}

/** Resolves full `PetGenome` parity from `VillagePetInput` (species, stage, paletteId, rarity, traits). */
export function genomeFromInput(input: Pick<VillagePetInput, "species" | "formStage" | "category" | "genome">): PetGenome {
  const base = genomeFor(input.species, input.formStage, input.category);
  const g = input.genome;
  if (!g) return base;
  const rarity: Rarity = VALID_RARITIES.has(g.rarity as Rarity) ? (g.rarity as Rarity) : "common";
  const paletteId = typeof g.paletteId === "string" && g.paletteId.length > 0 ? g.paletteId : "default";
  const traits = parseTraitsFromInput(g.traits as string[] | Partial<PetTraits> | null | undefined);
  return {
    ...base,
    paletteId,
    rarity,
    traits,
  };
}

/** Resolves equipped wearables from `VillagePetInput`. */
export function wearablesFromInput(input: Pick<VillagePetInput, "wearables">): PetWearables {
  const w = input.wearables;
  return {
    head: w?.head ?? null,
    face: w?.face ?? null,
    back: w?.back ?? null,
  };
}

const SLOT_OFFSET_RING: readonly { x: number; z: number }[] = [
  { x: 0, z: 0.15 },
  { x: 1.0, z: 0.3 },
  { x: -1.0, z: 0.3 },
  { x: 0.55, z: -0.6 },
  { x: -0.55, z: -0.6 },
];

/**
 * Picks a guaranteed walkable world position for a pet at `tile` + `slotIndex`.
 * Prevents slot offsets from dropping pets into the plaza fountain, water, or solid props.
 */
export function findWalkableSlotPos(
  layout: VillageLayout,
  tile: TilePoint,
  slotIndex: number
): { x: number; z: number } {
  const base = tileToWorld(tile.x, tile.z);
  const isOk = (wx: number, wz: number) => {
    const t = worldToTile(wx, wz);
    return isWalkable(layout, t.x, t.z);
  };

  for (let i = 0; i < SLOT_OFFSET_RING.length; i++) {
    const off = SLOT_OFFSET_RING[(slotIndex + i) % SLOT_OFFSET_RING.length];
    const wx = base.x + off.x;
    const wz = base.z + off.z;
    if (isOk(wx, wz)) return { x: wx, z: wz };
  }

  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dz === 0) continue;
      if (isWalkable(layout, tile.x + dx, tile.z + dz)) {
        return tileToWorld(tile.x + dx, tile.z + dz);
      }
    }
  }
  return base;
}

export const VILLAGE_BOUNDS: WanderBounds = {
  mode: "room",
  minX: -12,
  maxX: 12,
  minZ: -12,
  maxZ: 12,
  blockedTiles: new Set<string>(),
};

/** Village pets are the heroes: 2.4-unit sprites (≈1.8× the first pass) so they read as characters next to houses. */
/**
 * Pixel-perfect pets: the 64-px sprite spans 4 world units, so at the village density of
 * 16 RT px per unit one sprite pixel is exactly one render-target pixel (same as a tile texel).
 */
export const PET_SCALE = 4 / 1.66;
/** Group scale that makes the 64-px sprite exactly 64 RT px at a render density (px per tile). */
/** Village pets draw a quarter larger than 1 sprite px = 1 RT px so they read clearly on the island (2026-12-10). */
export const PET_SIZE_BOOST = 1.25;
export function petScaleFor(density: number): number {
  return (64 / density / 1.66) * PET_SIZE_BOOST;
}
/** world units per icon pixel for 16-px UI sprites (badge, zzz): 1 icon px = 1 RT px */
const ICON_UNIT = 1 / 16;
const WALK_SPEED = 1.7;
const TAG_SHOW_SEC = 2.6;

export const NAME_TAG_FONT_PX = BUBBLE_FONT_PX;
export const NAME_TAG_LINE_HEIGHT = BUBBLE_LINE_HEIGHT;
export const NAME_TAG_GLYPH_ASCENT = BUBBLE_GLYPH_ASCENT;
export const NAME_TAG_PAD_X = BUBBLE_PAD_X;
export const NAME_TAG_PAD_TOP = 5;
export const NAME_TAG_PAD_BOTTOM = 6;
export const NAME_TAG_MAX_LINE_PX = 168;

/**
 * Paints a crisp even-dimension pet name tag aligned to Galmuri11 integer baselines,
 * matching the bubble text pipeline so tall/compound Hangul glyphs never clip or smear.
 */
export function paintNameTag(name: string): HTMLCanvasElement {
  void ensurePixelFontLoaded();
  if (typeof document === "undefined") {
    return { width: 28, height: 22 } as unknown as HTMLCanvasElement;
  }
  const cv = document.createElement("canvas");
  const ctx = cv.getContext("2d")!;
  const font = buildBubbleFont(NAME_TAG_FONT_PX);
  ctx.font = font;
  const measureWidth = (s: string): number => {
    if (typeof ctx.measureText === "function") {
      const m = ctx.measureText(s)?.width;
      if (typeof m === "number" && Number.isFinite(m)) return m;
    }
    return [...s].length * NAME_TAG_FONT_PX;
  };
  const label = name.trim() || "펫";
  const lines = wrapBubbleLines(label, measureWidth, NAME_TAG_MAX_LINE_PX, 2);
  const lineWidths = lines.map((line) => Math.max(1, Math.ceil(measureWidth(line))));
  const maxLineW = Math.max(20, ...lineWidths);
  const rawW = maxLineW + NAME_TAG_PAD_X * 2 + 2;
  const w = rawW % 2 === 0 ? rawW : rawW + 1;
  const rawH =
    NAME_TAG_PAD_TOP +
    NAME_TAG_GLYPH_ASCENT +
    (lines.length - 1) * NAME_TAG_LINE_HEIGHT +
    NAME_TAG_PAD_BOTTOM;
  const h = rawH % 2 === 0 ? rawH : rawH + 1;

  cv.width = w;
  cv.height = h;
  ctx.imageSmoothingEnabled = false;

  // Airtight 1px dark outline + warm cream pill + subtle lower bevel strictly below descenders
  ctx.fillStyle = "#2a2230";
  ctx.fillRect(2, 0, w - 4, h);
  ctx.fillRect(1, 1, w - 2, h - 2);
  ctx.fillRect(0, 2, w, h - 4);
  ctx.fillStyle = "#fffaf0";
  ctx.fillRect(2, 1, w - 4, h - 2);
  ctx.fillRect(1, 2, w - 2, h - 4);
  ctx.fillStyle = "#f2e7d2";
  ctx.fillRect(2, h - 3, w - 4, 2);

  const baseline0 = NAME_TAG_PAD_TOP + NAME_TAG_GLYPH_ASCENT;
  const textCv = document.createElement("canvas");
  textCv.width = w;
  textCv.height = h;
  const tctx = textCv.getContext("2d");
  if (!tctx || typeof tctx.getImageData !== "function" || typeof ctx.getImageData !== "function") {
    ctx.font = font;
    ctx.fillStyle = "#2a2230";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    for (let i = 0; i < lines.length; i++) {
      const lx = Math.max(NAME_TAG_PAD_X, Math.floor((w - lineWidths[i]) / 2));
      const ly = baseline0 + i * NAME_TAG_LINE_HEIGHT;
      ctx.fillText(lines[i], lx, ly);
    }
    return cv;
  }

  tctx.imageSmoothingEnabled = false;
  tctx.font = font;
  tctx.fillStyle = "#2a2230";
  tctx.textAlign = "left";
  tctx.textBaseline = "alphabetic";
  for (let i = 0; i < lines.length; i++) {
    const lx = Math.max(NAME_TAG_PAD_X, Math.floor((w - lineWidths[i]) / 2));
    const ly = baseline0 + i * NAME_TAG_LINE_HEIGHT;
    tctx.fillText(lines[i], lx, ly);
  }
  const src = tctx.getImageData(0, 0, w, h).data;
  const dstImg = ctx.getImageData(0, 0, w, h);
  const dst = dstImg.data;
  for (let i = 0; i < dst.length; i += 4) {
    if (src[i + 3] >= 96) {
      dst[i] = 0x2a;
      dst[i + 1] = 0x22;
      dst[i + 2] = 0x30;
      dst[i + 3] = 0xff;
    }
  }
  ctx.putImageData(dstImg, 0, 0);
  return cv;
}

interface VillagePet {
  input: VillagePetInput;
  actor: PetActor;
  badge: THREE.Sprite;
  zzz: THREE.Sprite;
  tag: THREE.Sprite;
  tagName: string;
  tagFontVer: number;
  /** seconds the name tag stays visible (focus/tap); hover keeps it alive */
  tagTimer: number;
  tagAlpha: number;
  targetKey: string;
  slotIndex: number;
  /** `${kind}|${spot}|${withPetId}` of the activity being played ("" = none) */
  activityKey: string;
  player: ActivityPlayer | null;
  bubble: EmoteBubble;
  /** true while a room:* activity keeps the pet inside its house */
  inside: boolean;
  prevY: number;
  descendAccum: number;
  glow: THREE.Sprite;
  umbrella: THREE.Sprite | null;
}

export interface PetHomeResolver {
  /** door tile of this pet's own house, if it has one */
  doorOf(petId: number): TilePoint | null;
  kindOf(petId: number): string | null;
  /** world point just above the roof of this pet's house (for "inside" emotes) */
  roofOf?(petId: number): THREE.Vector3 | null;
  /** world point in front of the house windows (for the lit-window glow) */
  frontOf?(petId: number): THREE.Vector3 | null;
}

/** room:* activities happen inside: in the village the pet is hidden in its house. */
export function isInsideActivity(activity: VillagePetInput["activity"], hasHouse: boolean): boolean {
  return !!activity && hasHouse && isRoomSpot(activity.spot);
}

function paintLargeUmbrella(tint: "red" | "yellow" | "teal"): HTMLCanvasElement {
  const W = 28;
  const H = 20;
  if (typeof document === "undefined") {
    return { width: 28, height: 20 } as unknown as HTMLCanvasElement;
  }
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext("2d");
  if (!ctx) return cv;
  const INK = "#1c1626";
  const pal =
    tint === "red"
      ? ["#f28068", "#db5d48", "#a83d2e"]
      : tint === "yellow"
        ? ["#ffe482", "#edb947", "#ba8324"]
        : ["#7fe0d4", "#4db3a8", "#2d7d76"];
  const put = (x: number, y: number, w: number, h: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, w, h);
  };
  // Handle shaft & hooked tip
  put(13, 0, 2, 2, "#8c6239");
  put(13, 9, 2, 10, "#9c6f44");
  put(11, 17, 4, 2, "#754c29");
  put(11, 15, 2, 3, "#754c29");
  // Canopy silhouette + faceted pixel dome
  const rows: [number, number, number][] = [
    [1, 10, 8],
    [2, 7, 14],
    [3, 4, 20],
    [4, 2, 24],
    [5, 1, 26],
    [6, 1, 26],
    [7, 1, 26],
    [8, 1, 26],
  ];
  // Outer ink outline
  for (const [y, x0, w] of rows) {
    put(x0 - 1, y, w + 2, 1, INK);
  }
  put(9, 0, 10, 1, INK);
  put(1, 9, 26, 1, INK);
  // Dome ribs (left bright, middle mid, right shaded)
  for (const [y, x0, w] of rows) {
    const x1 = x0 + w;
    for (let x = x0; x < x1; x++) {
      const band = x < 9 ? 0 : x < 19 ? 1 : 2;
      put(x, y, 1, 1, pal[band]);
    }
  }
  // Highlight spec on upper-left dome & scalloped bottom rim
  put(7, 3, 5, 1, "#fff6d8");
  put(5, 4, 3, 1, "#fff6d8");
  for (let x = 2; x < 26; x += 4) {
    put(x, 8, 2, 1, INK);
  }
  return cv;
}

export class VillagePets {
  readonly group = new THREE.Group();
  private pets = new Map<number, VillagePet>();
  private layout: VillageLayout | null = null;
  // 16-px icons drawn 1 world unit wide; at 32 px/tile they are Scale2x'd to stay 1:1
  private badgeTex = pixelTexture(paintIcon("bang"), false, { village: true });
  private zzzTex = pixelTexture(paintIcon("zzz"), false, { village: true });
  private petScale: number;
  private time = 0;
  private readonly bounds: WanderBounds;
  private readonly _outdoorActors: PetActor[] = [];
  private readonly _lampBestIdx = new Int32Array(4);
  private readonly _lampBestDist = new Float32Array(4);
  private readonly _tagAlign = new THREE.Vector3();

  constructor(
    private readonly textures: TextureRegistry,
    private readonly homes: PetHomeResolver,
    private readonly density = 32
  ) {
    this.petScale = petScaleFor(density);
    this.group.name = "village-pets";
    this.bounds = {
      ...VILLAGE_BOUNDS,
      canStand: (wx, wz) => this.isWorldWalkable(wx, wz),
    };
    void ensurePixelFontLoaded();
    if (process.env.NODE_ENV === "development" && typeof window !== "undefined") {
      (window as unknown as Record<string, unknown>).__fe2aVillagePets = this;
      void import("./itemThumbnailer");
    }
  }

  private isWorldWalkable(wx: number, wz: number): boolean {
    if (!this.layout) return true;
    const t = worldToTile(wx, wz);
    return isWalkable(this.layout, t.x, t.z);
  }

  /** Only outdoor pets participate in village separation & tap/render actor lists. */
  get actors(): PetActor[] {
    const out: PetActor[] = [];
    for (const p of this.pets.values()) {
      if (!p.inside) out.push(p.actor);
    }
    return out;
  }

  get(petId: number): PetActor | null {
    return this.pets.get(petId)?.actor ?? null;
  }

  input(petId: number): VillagePetInput | null {
    return this.pets.get(petId)?.input ?? null;
  }

  setLayout(layout: VillageLayout): void {
    this.layout = layout;
  }

  private bursts: Bursts | null = null;
  private reducedMotion = false;
  private reducedMotionOverride: boolean | null = null;

  /** Particle pool for activities (owned by the engine). */
  setBursts(b: Bursts): void {
    this.bursts = b;
  }

  /** App-level accessibility toggle for prefers-reduced-motion. */
  setReducedMotion(on: boolean): void {
    this.reducedMotionOverride = on;
    this.reducedMotion = on;
    for (const pet of this.pets.values()) {
      pet.actor.setReducedMotion(on);
    }
  }

  /** Plays curious head tilt + happy hop + name tag on pet tap. */
  tapPet(petId: number, durationSec = 1.0): void {
    const pet = this.pets.get(petId);
    if (!pet) return;
    pet.actor.triggerTap();
    pet.actor.triggerHappy(durationSec);
    this.showTag(petId);
  }

  private activitySpot(pet: VillagePetInput) {
    const a = pet.activity;
    if (!a || !this.layout) return null;
    return resolveVillageSpot(this.layout, a.spot, {
      ownDoor: this.homes.doorOf(pet.id),
      friendDoor: a.withPetId != null ? this.homes.doorOf(a.withPetId) : null,
    });
  }

  /** Target tile: the activity spot while an activity runs, else the routine location. */
  private targetTile(pet: VillagePetInput): TilePoint {
    const act = this.activitySpot(pet);
    if (act) return act.stand;
    const L = this.layout!;
    const door = this.homes.doorOf(pet.id);
    const loc: VillageLocation = pet.location;
    // stand one tile in front of the doorstep (when walkable) so the pet doesn't hide its house
    // stand in front of the doorstep (two tiles out for tall pets at low density)
    const out = this.density < 24 ? 2 : 1;
    const yard = !door
      ? null
      : out === 2 && isWalkable(L, door.x, door.z + 2) && isWalkable(L, door.x, door.z + 1)
        ? { x: door.x, z: door.z + 2 }
        : isWalkable(L, door.x, door.z + 1)
          ? { x: door.x, z: door.z + 1 }
          : door;
    if (loc === "home") return yard ?? L.spots.home;
    if (loc === "kitchen" && yard && this.homes.kindOf(pet.id) === "kitchen") return yard;
    return L.spots[loc] ?? L.spots.plaza;
  }

  setPets(list: VillagePetInput[], animate: boolean): void {
    if (!this.layout) return;
    const seen = new Set<number>();
    const sorted = [...list].sort((a, b) => a.id - b.id);
    // slot index per target tile
    const slotCount = new Map<string, number>();
    for (const input of sorted) {
      seen.add(input.id);
      const tile = this.targetTile(input);
      const key = `${tile.x},${tile.z}`;
      const slotIndex = slotCount.get(key) ?? 0;
      slotCount.set(key, slotIndex + 1);
      let pet = this.pets.get(input.id);
      const genome = genomeFromInput(input);
      const wearables = wearablesFromInput(input);
      const scenePet = {
        id: input.id,
        name: input.name,
        genome,
        wearables,
        bondLevel: input.bondLevel ?? 1,
        animState: input.routineSlot === "sleep" ? ("rest" as const) : undefined,
      };
      if (!pet) {
        const actor = new PetActor(scenePet, this.textures, 0, 1, this.bounds);
        actor.wander = false;
        actor.group.scale.setScalar(this.petScale);
        actor.hitMesh.userData.petId = input.id;
        const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.badgeTex, alphaTest: 0.5 }));
        badge.scale.set(16 * ICON_UNIT, 16 * ICON_UNIT, 1);
        badge.userData.petId = input.id;
        const zzz = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.zzzTex, alphaTest: 0.5, transparent: true }));
        zzz.scale.set(16 * ICON_UNIT * 1.25, 16 * ICON_UNIT * 1.25, 1);
        const tag = this.makeTag(input.name);
        this.group.add(actor.group, badge, zzz, tag);
        pet = {
          input,
          actor,
          badge,
          zzz,
          tag,
          tagName: input.name,
          tagFontVer: getPixelFontVersion(),
          tagTimer: 0,
          tagAlpha: 0,
          targetKey: "",
          slotIndex,
          activityKey: "",
          player: null,
          bubble: new EmoteBubble(this.group, 1 / this.density),
          inside: false,
          prevY: 0,
          descendAccum: 0,
          glow: this.makeGlow(),
          umbrella: null,
        };
        if (this.reducedMotionOverride !== null) {
          actor.setReducedMotion(this.reducedMotionOverride);
        }
        this.group.add(pet.glow);
        this.pets.set(input.id, pet);
        this.placeAt(pet, tile, slotIndex);
      } else {
        pet.actor.updateData(scenePet);
      }
      pet.input = input;
      if (pet.tagName !== input.name || pet.tagFontVer !== getPixelFontVersion()) {
        this.repaintTag(pet, input.name);
      }
      const a = input.activity;
      const actKey = a ? `${a.kind}|${a.spot}|${a.withPetId ?? ""}` : "";
      const activityChanged = actKey !== pet.activityKey;
      if (activityChanged) {
        pet.player?.dispose();
        pet.player = null;
        pet.activityKey = actKey;
      }
      pet.bubble.set(a ? toEmoteId(a.emote) ?? DEFAULT_EMOTE[a.kind] : null, a?.thought ?? null);
      const tkey = `${key}#${slotIndex}`;
      if (pet.targetKey !== tkey) {
        pet.player?.dispose();
        pet.player = null;
        if (pet.targetKey && animate) this.walkTo(pet, tile, slotIndex);
        else this.placeAt(pet, tile, slotIndex);
        pet.targetKey = tkey;
        pet.slotIndex = slotIndex;
      } else if (activityChanged && !pet.actor.isScripted) {
        this.startActivity(pet);
      }
      pet.badge.visible = input.hasUnread;
      pet.inside = isInsideActivity(input.activity, this.homes.doorOf(input.id) !== null);
      pet.actor.group.visible = !pet.inside;
      if (pet.inside) {
        pet.player?.dispose();
        pet.player = null;
        pet.badge.visible = false; // the "!" moves to the roof via the bubble offset below
      }
      pet.zzz.visible = input.routineSlot === "sleep" && !input.activity && !pet.inside;
    }
    for (const [id, pet] of this.pets) {
      if (seen.has(id)) continue;
      this.removePet(pet);
      this.pets.delete(id);
    }
  }

  private makeTag(name: string): THREE.Sprite {
    const tex = pixelTexture(paintNameTag(name));
    const cv = tex.image as HTMLCanvasElement;
    const m = new THREE.SpriteMaterial({
      map: tex,
      alphaTest: 0.05,
      depthTest: true,
      depthFunc: THREE.AlwaysDepth,
      depthWrite: true,
      transparent: true,
      fog: false,
      opacity: 0,
    });
    const s = new THREE.Sprite(m);
    // Text stays unscaled on the RT pixel grid: 1 canvas px = 1 RT px
    s.scale.set(cv.width / this.density, cv.height / this.density, 1);
    s.center.set(0.5, 0);
    s.renderOrder = 20;
    s.visible = false;
    return s;
  }

  private repaintTag(pet: VillagePet, name: string): void {
    const prevPos = pet.tag.position.clone();
    const wasVisible = pet.tag.visible;
    const prevOpacity = (pet.tag.material as THREE.SpriteMaterial).opacity;
    this.group.remove(pet.tag);
    this.disposeTag(pet.tag);
    const next = this.makeTag(name);
    next.position.copy(prevPos);
    next.visible = wasVisible;
    const mat = next.material as THREE.SpriteMaterial;
    mat.opacity = prevOpacity;
    mat.depthWrite = pet.tagAlpha > 0.5;
    pet.tag = next;
    pet.tagName = name;
    pet.tagFontVer = getPixelFontVersion();
    this.group.add(next);
  }

  private disposeTag(tag: THREE.Sprite): void {
    tag.material.map?.dispose();
    tag.material.dispose();
  }

  /** Show the name tag for a while (tap / focus). */
  showTag(petId: number, sec = TAG_SHOW_SEC): void {
    const p = this.pets.get(petId);
    if (p) p.tagTimer = Math.max(p.tagTimer, sec);
  }

  /** Focused pet: the app draws its own label, so the engine hides this pet's tag. */
  private focused: number | null = null;
  setFocus(petId: number | null): void {
    this.focused = petId;
  }

  /** Hover: keep exactly this pet's tag alive (null = none). */
  hoverTag(petId: number | null): void {
    this.hovered = petId;
  }
  private hovered: number | null = null;

  /** World positions for screen-space hit testing: feet and visual centre. */
  hitPoints(): { id: number; feet: THREE.Vector3; head: THREE.Vector3 }[] {
    const out: { id: number; feet: THREE.Vector3; head: THREE.Vector3 }[] = [];
    for (const p of this.pets.values()) {
      if (p.inside) continue;
      const feet = p.actor.group.position.clone();
      const top = p.actor.getTopWorldPosition();
      const head = new THREE.Vector3(feet.x, feet.y + (top.y - feet.y) * this.petScale * this.stretch, feet.z);
      out.push({ id: p.input.id, feet, head });
    }
    return out;
  }

  /** Re-snap everyone (after a layout rebuild moved houses). */
  relayout(): void {
    for (const pet of this.pets.values()) {
      const tile = this.targetTile(pet.input);
      this.placeAt(pet, tile, pet.slotIndex);
    }
  }

  private placeAt(pet: VillagePet, tile: TilePoint, slot: number): void {
    const pos = findWalkableSlotPos(this.layout!, tile, slot);
    const y = surfaceY(this.layout!, pos.x, pos.z);
    pet.actor.group.position.set(pos.x, y, pos.z);
    pet.prevY = y;
    pet.descendAccum = 0;
    pet.actor.cancelScript();
    this.startActivity(pet);
  }

  private makeGlow(): THREE.Sprite {
    const m = new THREE.SpriteMaterial({ map: getBuildTexture("lanternGlow"), color: "#ffcf7a", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 });
    const s = new THREE.Sprite(m);
    s.scale.set(2.2, 1.6, 1);
    s.visible = false;
    return s;
  }

  /** Is this pet currently inside its house (hidden in the village)? */
  isInside(petId: number): boolean {
    return this.pets.get(petId)?.inside ?? false;
  }

  /** Begin (or clear) the pet's activity where it stands. */
  private startActivity(pet: VillagePet): void {
    pet.player?.dispose();
    pet.player = null;
    const a = pet.input.activity;
    if (!a || !this.bursts || pet.inside) {
      pet.actor.setPose(null);
      return;
    }
    const spot = this.activitySpot(pet.input);
    const fw = spot ? tileToWorld(0, 0) : null;
    const face = spot && fw ? new THREE.Vector3(spot.face.x - 0.5 + fw.x, 0, spot.face.z - 0.5 + fw.z) : pet.actor.group.position.clone().add(new THREE.Vector3(0, 0, 2));
    const partnerId = a.withPetId ?? null;
    pet.player = new ActivityPlayer(
      { kind: a.kind, emote: a.emote, thought: a.thought },
      {
        actor: pet.actor,
        parent: this.group,
        face,
        unit: 1 / this.density,
        reducedMotion: this.reducedMotion,
        bursts: this.bursts,
        waterY: WATER_Y,
        partner: () => (partnerId != null ? this.pets.get(partnerId)?.actor.group.position ?? null : null),
      }
    );
  }

  private walkTo(pet: VillagePet, tile: TilePoint, slot: number): void {
    const L = this.layout!;
    const pos = pet.actor.group.position;
    let from = worldToTile(pos.x, pos.z);
    // if standing on a blocked tile (e.g. after relayout), start from the nearest open tile
    if (!findPath(L, from, from).length) from = tile;
    const path = findPath(L, from, tile);
    if (!path.length) {
      this.placeAt(pet, tile, slot);
      return;
    }
    const end = findWalkableSlotPos(L, tile, slot);
    const waypoints = path.slice(1).map((p) => {
      const w = tileToWorld(p.x, p.z);
      return new THREE.Vector3(w.x, 0, w.z);
    });
    waypoints.push(new THREE.Vector3(end.x, 0, end.z));
    pet.actor.setPose(null);
    pet.actor.runScript({
      kind: "walk",
      waypoints,
      faceTo: new THREE.Vector3(end.x, 0, end.z + 3),
      actSec: 0,
      speed: WALK_SPEED,
      onDone: () => {
        if (this.pets.get(pet.input.id) === pet) this.startActivity(pet);
      },
    });
  }

  /** 1/cos(pitch − lean) from the engine (keeps sprite texels square) */
  stretch = 1;
  /** 1/cos(pitch): vertical offsets in whole screen pixels */
  lift = 1;
  /** billboard back-lean (radians) */
  lean = 0;
  /** whole-pixel motion volume on/off */
  motion = true;
  /** lit sprites on/off */
  lit = true;
  /** rain/snow amount 0..1: outdoor pets carry a little umbrella above 0.25 */
  rain = 0;
  private umbrellaTex = (["red", "yellow", "teal"] as const).map((c) => nearestTexture(paintLargeUmbrella(c)));
  /** world direction toward the key light (sun/moon) */
  lightDir = new THREE.Vector3(-0.35, 0.8, 0.5).normalize();
  /** warm light sources and how strongly they count now (0 by day) */
  lamps: THREE.Vector3[] = [];
  lampLevel = 0;
  /** pixel-grid aligner from the render pipeline */
  aligner: ((p: THREE.Vector3, out: THREE.Vector3) => THREE.Vector3) | null = null;
  facings8 = true;

  update(dt: number, cameraYaw: number, period: TimePeriod, reducedMotion: boolean): void {
    if (!this.layout) return;
    this.time += dt;
    const rm = this.reducedMotionOverride ?? reducedMotion;
    this.reducedMotion = rm;

    this._outdoorActors.length = 0;
    for (const pet of this.pets.values()) {
      if (!pet.inside) this._outdoorActors.push(pet.actor);
    }

    for (const pet of this.pets.values()) {
      const actor = pet.actor;
      actor.stretchY = this.stretch;
      actor.liftStretch = this.lift;
      actor.lean = this.lean;
      actor.motionVolume = this.motion;
      actor.rain = this.rain;
      actor.setLit(this.lit);
      actor.lightWorld.copy(this.lightDir);

      // Up to 4 nearest lanterns within 4.8 tiles illuminate the pet warmly at dusk/night
      actor.lampCount = 0;
      if (this.lampLevel > 0 && this.lamps.length > 0) {
        const px = actor.group.position.x;
        const pz = actor.group.position.z;
        const maxD = 4.8;
        const bIdx = this._lampBestIdx;
        const bDist = this._lampBestDist;
        bIdx[0] = bIdx[1] = bIdx[2] = bIdx[3] = -1;
        bDist[0] = bDist[1] = bDist[2] = bDist[3] = maxD;
        for (let li = 0; li < this.lamps.length; li++) {
          const l = this.lamps[li];
          const d = Math.hypot(l.x - px, l.z - pz);
          if (d >= bDist[3]) continue;
          let slot = 3;
          while (slot > 0 && d < bDist[slot - 1]) {
            bDist[slot] = bDist[slot - 1];
            bIdx[slot] = bIdx[slot - 1];
            slot--;
          }
          bDist[slot] = d;
          bIdx[slot] = li;
        }
        let count = 0;
        for (let k = 0; k < 4; k++) {
          const idx = bIdx[k];
          if (idx < 0) break;
          const inp = actor.lampInputs[count];
          inp.pos.copy(this.lamps[idx]);
          inp.strength = Math.min(1.4, this.lampLevel * (1 - bDist[k] / maxD) * 1.65);
          inp.color.set("#ffd29a");
          count++;
        }
        actor.lampCount = count;
      }

      if (!this.aligner) actor.renderOffset.set(0, 0, 0);
      else this.aligner(actor.group.position, actor.renderOffset);
      actor.facings8 = this.facings8;
      actor.setReducedMotion(rm);
      actor.rim = period === "night" ? 0.7 : period === "sunset" ? 0.3 : 0;

      // the pet whose action ring is open holds still, so the ring and the tap stay on it (audit P2)
      const held = this.focused === pet.input.id;
      if (!pet.inside) {
        actor.update(held ? 0 : dt, cameraYaw, this.bounds, period, this._outdoorActors);
      }

      const p = actor.group.position;
      p.y = surfaceY(this.layout, p.x, p.z);
      if (!pet.inside) {
        const dy = p.y - pet.prevY;
        if (dy < -0.005) {
          pet.descendAccum += -dy;
        } else if (Math.abs(dy) <= 0.005 && pet.descendAccum >= 0.35) {
          actor.triggerLandingBounce();
          pet.descendAccum = 0;
        } else if (dy > 0.005) {
          pet.descendAccum = 0;
        }
      } else {
        pet.descendAccum = 0;
      }
      pet.prevY = p.y;

      const top = actor.getTopWorldPosition();
      const headY = p.y + (top.y - p.y) * this.petScale * this.stretch;
      const bob = rm ? 0 : Math.sin(this.time * 4 + pet.input.id) * 0.06;
      pet.badge.position.set(p.x, headY + 0.6 + bob, p.z);
      // name tag: repaint if Galmuri11 finished loading, then align to the RT pixel grid
      if (pet.tagFontVer !== getPixelFontVersion()) {
        this.repaintTag(pet, pet.tagName);
      }
      if (pet.tagTimer > 0) pet.tagTimer = Math.max(0, pet.tagTimer - dt);
      const want = this.focused !== pet.input.id && (pet.tagTimer > 0 || this.hovered === pet.input.id) ? 1 : 0;
      pet.tagAlpha += (want - pet.tagAlpha) * Math.min(1, rm ? 1 : dt * 10);
      pet.tag.visible = pet.tagAlpha > 0.02;
      const tagMat = pet.tag.material as THREE.SpriteMaterial;
      tagMat.opacity = pet.tagAlpha;
      tagMat.depthWrite = pet.tagAlpha > 0.5;
      pet.tag.position.set(p.x, headY + (pet.badge.visible ? 1.25 : 0.35), p.z);
      if (this.aligner) {
        this.aligner(pet.tag.position, this._tagAlign);
        pet.tag.position.add(this._tagAlign);
      }

      const prevX = p.x;
      const prevZ = p.z;
      if (!held) pet.player?.update(dt);
      if (pet.input.activity?.kind === "stroll" && !this.isWorldWalkable(p.x, p.z)) {
        p.x = prevX;
        p.z = prevZ;
      }

      // rain: a sturdy pixel umbrella held clearly above ears for outdoor pets
      const wantUmbrella = this.rain > 0.25 && !pet.inside;
      if (wantUmbrella && !pet.umbrella) {
        const tex = this.umbrellaTex[pet.input.id % this.umbrellaTex.length];
        const img = tex.image as HTMLCanvasElement;
        pet.umbrella = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, alphaTest: 0.5 }));
        pet.umbrella.scale.set(img.width / this.density, img.height / this.density, 1);
        pet.umbrella.center.set(0.5, 0);
        this.group.add(pet.umbrella);
      }
      if (pet.umbrella) {
        pet.umbrella.visible = wantUmbrella;
        if (wantUmbrella) {
          const bodyTop = actor.getBodyWorld().top;
          pet.umbrella.position.set(bodyTop.x + 2 / this.density, bodyTop.y - 1 / this.density, bodyTop.z + 0.08);
        }
      }
      const roof = pet.inside ? this.homes.roofOf?.(pet.input.id) ?? null : null;
      // with an unread "!" on top of the head, the emote floats beside it instead of over it
      pet.bubble.update(dt, roof ?? actor.getBodyWorld().top, rm, 0, pet.badge.visible ? 22 : 0);
      // ...and its thought bubble steps aside for the ring's buttons
      if (held) pet.bubble.setSuppressed(true);
      // lit window while the pet is home (stronger at night)
      const front = pet.inside ? this.homes.frontOf?.(pet.input.id) ?? null : null;
      pet.glow.visible = !!front;
      if (front) {
        pet.glow.position.copy(front);
        const flick = rm ? 1 : 0.92 + Math.sin(this.time * 3 + pet.input.id) * 0.08;
        pet.glow.material.opacity = (period === "night" ? 0.75 : period === "sunset" ? 0.5 : 0.28) * flick;
      }
      pet.zzz.visible = pet.input.routineSlot === "sleep" && !pet.input.activity && !pet.inside;
      pet.zzz.position.set(p.x + 0.8, headY + 0.2 + (rm ? 0 : (this.time * 0.4 + pet.input.id) % 1) * 0.5, p.z);
      (pet.zzz.material as THREE.SpriteMaterial).opacity = rm ? 1 : 1 - ((this.time * 0.4 + pet.input.id) % 1);
    }
  }

  removePet(pet: VillagePet): void {
    pet.player?.dispose();
    pet.bubble.dispose();
    pet.glow.material.dispose();
    if (pet.umbrella) {
      this.group.remove(pet.umbrella);
      pet.umbrella.material.dispose();
    }
    this.group.remove(pet.actor.group, pet.badge, pet.zzz, pet.tag, pet.glow);
    this.disposeTag(pet.tag);
    pet.actor.dispose();
    pet.badge.material.dispose();
    pet.zzz.material.dispose();
  }

  dispose(): void {
    for (const pet of this.pets.values()) this.removePet(pet);
    this.pets.clear();
    this.badgeTex.dispose();
    this.zzzTex.dispose();
    for (const t of this.umbrellaTex) t.dispose();
  }
}
