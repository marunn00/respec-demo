/**
 * Village pet actors: designer sprite billboards that walk tile paths between routine
 * spots, keep a little distance from each other, and show a bobbing "!" when unread.
 */
import * as THREE from "three";
import type { FormStage, PetGenome, SpeciesId, TimePeriod } from "../../lib/types";
import type { VillageLocation, VillagePetInput } from "../../lib/contracts";
import { composePetFrame } from "@respec/pixel-engine";
import { PetActor, type WanderBounds } from "../petBillboard";
import type { TextureRegistry } from "../textures";
import { findPath, isRoomSpot, isWalkable, resolveVillageSpot, type TilePoint, type VillageLayout } from "./layout";
import { getBuildTexture } from "./pixelArt";
import { nearestTexture, paintUmbrella } from "./activityArt";
import { ActivityPlayer, DEFAULT_EMOTE, EmoteBubble, toEmoteId } from "./activities";
import type { Bursts } from "./effects";
import { WATER_Y } from "./terrain";
import { surfaceY, tileToWorld, worldToTile } from "./terrain";
import { paintIcon, pixelTexture } from "./pixelArt";

const FALLBACK_SPECIES: Record<string, SpeciesId> = { saju: "spirit", meal: "shiba" };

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
export function petScaleFor(density: number): number {
  return 64 / density / 1.66;
}
/** world units per icon pixel for 16-px UI sprites (badge, zzz): 1 icon px = 1 RT px */
const ICON_UNIT = 1 / 16;
const WALK_SPEED = 1.7;
const TAG_SHOW_SEC = 2.6;

function paintNameTag(name: string): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  const ctx = cv.getContext("2d")!;
  const font = "bold 12px 'Galmuri11', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
  ctx.font = font;
  const w = Math.min(120, Math.ceil(ctx.measureText(name).width) + 14);
  cv.width = w;
  cv.height = 20;
  ctx.imageSmoothingEnabled = false;
  // soft cream pill with a dark pixel outline
  ctx.fillStyle = "#2a2230";
  ctx.fillRect(2, 0, w - 4, 20);
  ctx.fillRect(0, 2, w, 16);
  ctx.fillStyle = "#fffaf0";
  ctx.fillRect(3, 1, w - 6, 18);
  ctx.fillRect(1, 3, w - 2, 14);
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#2a2230";
  ctx.fillText(name, w / 2, 10.5);
  // binarise glyph edges for a crisp pixel look
  const img = ctx.getImageData(0, 0, w, 20);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i] > 0x2a && d[i] < 0xf0) {
      const ink = d[i] < 0x96;
      d[i] = ink ? 0x2a : 0xff;
      d[i + 1] = ink ? 0x22 : 0xfa;
      d[i + 2] = ink ? 0x30 : 0xf0;
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

interface VillagePet {
  input: VillagePetInput;
  actor: PetActor;
  badge: THREE.Sprite;
  zzz: THREE.Sprite;
  tag: THREE.Sprite;
  tagName: string;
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

export class VillagePets {
  readonly group = new THREE.Group();
  private pets = new Map<number, VillagePet>();
  private layout: VillageLayout | null = null;
  // 16-px icons drawn 1 world unit wide; at 32 px/tile they are Scale2x'd to stay 1:1
  private badgeTex = pixelTexture(paintIcon("bang"), false, { village: true });
  private zzzTex = pixelTexture(paintIcon("zzz"), false, { village: true });
  private petScale: number;
  private time = 0;

  constructor(
    private readonly textures: TextureRegistry,
    private readonly homes: PetHomeResolver,
    private readonly density = 32
  ) {
    this.petScale = petScaleFor(density);
    this.group.name = "village-pets";
  }

  get actors(): PetActor[] {
    return [...this.pets.values()].map((p) => p.actor);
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

  /** Particle pool for activities (owned by the engine). */
  setBursts(b: Bursts): void {
    this.bursts = b;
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

  /** Small offsets so pets sharing a spot stand 0.6+ tiles apart. */
  private slotOffset(index: number): { x: number; z: number } {
    const ring = [
      { x: 0, z: 0.15 },
      { x: 1.0, z: 0.3 },
      { x: -1.0, z: 0.3 },
      { x: 0.55, z: -0.6 },
      { x: -0.55, z: -0.6 },
    ];
    return ring[index % ring.length];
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
      const genome = genomeFor(input.species, input.formStage, input.category);
      const scenePet = {
        id: input.id,
        name: input.name,
        genome,
        wearables: { head: null, face: null, back: null },
        animState: input.routineSlot === "sleep" ? ("rest" as const) : undefined,
      };
      if (!pet) {
        const actor = new PetActor(scenePet, this.textures, 0, 1, VILLAGE_BOUNDS);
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
          tagTimer: 0,
          tagAlpha: 0,
          targetKey: "",
          slotIndex,
          activityKey: "",
          player: null,
          bubble: new EmoteBubble(this.group, 1 / this.density),
          inside: false,
          glow: this.makeGlow(),
          umbrella: null,
        };
        this.group.add(pet.glow);
        this.pets.set(input.id, pet);
        this.placeAt(pet, tile, slotIndex);
      } else {
        pet.actor.updateData(scenePet);
      }
      pet.input = input;
      if (pet.tagName !== input.name) {
        this.group.remove(pet.tag);
        this.disposeTag(pet.tag);
        pet.tag = this.makeTag(input.name);
        pet.tagName = input.name;
        this.group.add(pet.tag);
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
      if (input.activity) pet.zzz.visible = false;
      pet.inside = isInsideActivity(input.activity, this.homes.doorOf(input.id) !== null);
      pet.actor.group.visible = !pet.inside;
      if (pet.inside) {
        pet.player?.dispose();
        pet.player = null;
        pet.badge.visible = false; // the "!" moves to the roof via the bubble offset below
      }
      pet.zzz.visible = input.routineSlot === "sleep";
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
    const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, opacity: 0 });
    const s = new THREE.Sprite(m);
    // 20 px tall label ≈ 0.42 world units; keep the canvas aspect
    // text stays unscaled so it is crisp: 1 canvas px = 1 RT px
    s.scale.set(cv.width / this.density, 20 / this.density, 1);
    s.renderOrder = 20;
    s.visible = false;
    return s;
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
    const w = tileToWorld(tile.x, tile.z);
    const o = this.slotOffset(slot);
    pet.actor.group.position.set(w.x + o.x, surfaceY(this.layout!, w.x + o.x, w.z + o.z), w.z + o.z);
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
    const o = this.slotOffset(slot);
    const waypoints = path.slice(1).map((p) => {
      const w = tileToWorld(p.x, p.z);
      return new THREE.Vector3(w.x, 0, w.z);
    });
    const end = tileToWorld(tile.x, tile.z);
    waypoints.push(new THREE.Vector3(end.x + o.x, 0, end.z + o.z));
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
  private umbrellaTex = (["red", "yellow", "teal"] as const).map((c) => nearestTexture(paintUmbrella(c)));
  /** world direction toward the key light (sun/moon) */
  lightDir = new THREE.Vector3(-0.35, 0.8, 0.5).normalize();
  /** warm light sources and how strongly they count now (0 by day) */
  lamps: THREE.Vector3[] = [];
  lampLevel = 0;
  /** pixel-grid aligner from the render pipeline */
  aligner: ((p: THREE.Vector3, out: THREE.Vector3) => THREE.Vector3) | null = null;
  facings8 = false;

  update(dt: number, cameraYaw: number, period: TimePeriod, reducedMotion: boolean): void {
    if (!this.layout) return;
    this.time += dt;
    this.reducedMotion = reducedMotion;
    const actors = this.actors;
    for (const pet of this.pets.values()) {
      pet.actor.stretchY = this.stretch;
      pet.actor.liftStretch = this.lift;
      pet.actor.lean = this.lean;
      pet.actor.motionVolume = this.motion;
      pet.actor.setLit(this.lit);
      pet.actor.lightWorld.copy(this.lightDir);
      // nearest lantern within 3.5 tiles lights the pet's side warmly at dusk/night
      let best: THREE.Vector3 | null = null;
      let bd = 3.5;
      if (this.lampLevel > 0)
        for (const l of this.lamps) {
          const d = Math.hypot(l.x - pet.actor.group.position.x, l.z - pet.actor.group.position.z);
          if (d < bd) {
            bd = d;
            best = l;
          }
        }
      pet.actor.lampWorld = best;
      pet.actor.lampStrength = best ? this.lampLevel * (1 - bd / 3.5) * 1.6 : 0;
      if (!this.aligner) pet.actor.renderOffset.set(0, 0, 0);
      if (this.aligner) this.aligner(pet.actor.group.position, pet.actor.renderOffset);
      pet.actor.facings8 = this.facings8;
      pet.actor.reducedMotion = reducedMotion;
      pet.actor.rim = period === "night" ? 0.7 : period === "sunset" ? 0.3 : 0;
      pet.actor.update(dt, cameraYaw, VILLAGE_BOUNDS, period, actors);
      const p = pet.actor.group.position;
      p.y = surfaceY(this.layout, p.x, p.z);
      const top = pet.actor.getTopWorldPosition();
      const headY = p.y + (top.y - p.y) * this.petScale * this.stretch;
      const bob = reducedMotion ? 0 : Math.sin(this.time * 4 + pet.input.id) * 0.06;
      pet.badge.position.set(p.x, headY + 0.6 + bob, p.z);
      // name tag: fade in while focused/hovered
      if (pet.tagTimer > 0) pet.tagTimer = Math.max(0, pet.tagTimer - dt);
      const want = this.focused !== pet.input.id && (pet.tagTimer > 0 || this.hovered === pet.input.id) ? 1 : 0;
      pet.tagAlpha += (want - pet.tagAlpha) * Math.min(1, reducedMotion ? 1 : dt * 10);
      pet.tag.visible = pet.tagAlpha > 0.02;
      pet.tag.material.opacity = pet.tagAlpha;
      pet.tag.position.set(p.x, headY + (pet.badge.visible ? 1.5 : 0.6), p.z);
      pet.player?.update(dt);
      // rain: a tiny umbrella over pets that are outdoors (inside pets stay dry)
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
          const top = pet.actor.getBodyWorld().top;
          pet.umbrella.position.set(top.x + 3 / this.density, top.y - 4 / this.density, top.z + 0.05);
        }
      }
      const roof = pet.inside ? this.homes.roofOf?.(pet.input.id) ?? null : null;
      // with an unread "!" on top of the head, the emote floats beside it instead of over it
      pet.bubble.update(dt, roof ?? pet.actor.getBodyWorld().top, reducedMotion, 0, pet.badge.visible ? 22 : 0);
      // lit window while the pet is home (stronger at night)
      const front = pet.inside ? this.homes.frontOf?.(pet.input.id) ?? null : null;
      pet.glow.visible = !!front;
      if (front) {
        pet.glow.position.copy(front);
        const flick = reducedMotion ? 1 : 0.92 + Math.sin(this.time * 3 + pet.input.id) * 0.08;
        pet.glow.material.opacity = (period === "night" ? 0.75 : period === "sunset" ? 0.5 : 0.28) * flick;
      }
      pet.zzz.position.set(p.x + 0.8, headY + 0.2 + (reducedMotion ? 0 : (this.time * 0.4 + pet.input.id) % 1) * 0.5, p.z);
      (pet.zzz.material as THREE.SpriteMaterial).opacity = reducedMotion ? 1 : 1 - ((this.time * 0.4 + pet.input.id) % 1);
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
  }
}
