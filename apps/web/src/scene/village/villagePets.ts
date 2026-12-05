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
import { findPath, type TilePoint, type VillageLayout } from "./layout";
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

const PET_SCALE = 0.8;
const WALK_SPEED = 1.5;

interface VillagePet {
  input: VillagePetInput;
  actor: PetActor;
  badge: THREE.Sprite;
  zzz: THREE.Sprite;
  targetKey: string;
  slotIndex: number;
}

export interface PetHomeResolver {
  /** door tile of this pet's own house, if it has one */
  doorOf(petId: number): TilePoint | null;
  kindOf(petId: number): string | null;
}

export class VillagePets {
  readonly group = new THREE.Group();
  private pets = new Map<number, VillagePet>();
  private layout: VillageLayout | null = null;
  private badgeTex = pixelTexture(paintIcon("bang"));
  private zzzTex = pixelTexture(paintIcon("zzz"));
  private time = 0;

  constructor(private readonly textures: TextureRegistry, private readonly homes: PetHomeResolver) {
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

  /** Target tile for a pet's current location. */
  private targetTile(pet: VillagePetInput): TilePoint {
    const L = this.layout!;
    const door = this.homes.doorOf(pet.id);
    const loc: VillageLocation = pet.location;
    if (loc === "home") return door ?? L.spots.home;
    if (loc === "kitchen" && door && this.homes.kindOf(pet.id) === "kitchen") return door;
    return L.spots[loc] ?? L.spots.plaza;
  }

  /** Small offsets so pets sharing a spot stand 0.6+ tiles apart. */
  private slotOffset(index: number): { x: number; z: number } {
    const ring = [
      { x: 0, z: 0.15 },
      { x: 0.65, z: 0.25 },
      { x: -0.65, z: 0.25 },
      { x: 0.35, z: -0.4 },
      { x: -0.35, z: -0.4 },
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
        actor.group.scale.setScalar(PET_SCALE);
        actor.hitMesh.userData.petId = input.id;
        const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.badgeTex, alphaTest: 0.5 }));
        badge.scale.set(0.42, 0.42, 1);
        badge.userData.petId = input.id;
        const zzz = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.zzzTex, alphaTest: 0.5, transparent: true }));
        zzz.scale.set(0.42, 0.42, 1);
        this.group.add(actor.group, badge, zzz);
        pet = { input, actor, badge, zzz, targetKey: "", slotIndex };
        this.pets.set(input.id, pet);
        this.placeAt(pet, tile, slotIndex);
      } else {
        pet.actor.updateData(scenePet);
      }
      pet.input = input;
      const tkey = `${key}#${slotIndex}`;
      if (pet.targetKey !== tkey) {
        if (pet.targetKey && animate) this.walkTo(pet, tile, slotIndex);
        else this.placeAt(pet, tile, slotIndex);
        pet.targetKey = tkey;
        pet.slotIndex = slotIndex;
      }
      pet.badge.visible = input.hasUnread;
      pet.zzz.visible = input.routineSlot === "sleep";
    }
    for (const [id, pet] of this.pets) {
      if (seen.has(id)) continue;
      this.removePet(pet);
      this.pets.delete(id);
    }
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
    pet.actor.runScript({ kind: "walk", waypoints: [], faceTo: new THREE.Vector3(), actSec: 0 });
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
    pet.actor.runScript({ kind: "walk", waypoints, faceTo: new THREE.Vector3(end.x, 0, end.z + 3), actSec: 0, speed: WALK_SPEED });
  }

  update(dt: number, cameraYaw: number, period: TimePeriod, reducedMotion: boolean): void {
    if (!this.layout) return;
    this.time += dt;
    const actors = this.actors;
    for (const pet of this.pets.values()) {
      pet.actor.update(dt, cameraYaw, VILLAGE_BOUNDS, period, actors);
      const p = pet.actor.group.position;
      p.y = surfaceY(this.layout, p.x, p.z);
      const top = pet.actor.getTopWorldPosition();
      const headY = p.y + (top.y - p.y) * PET_SCALE;
      const bob = reducedMotion ? 0 : Math.sin(this.time * 4 + pet.input.id) * 0.06;
      pet.badge.position.set(p.x, headY + 0.32 + bob, p.z);
      pet.zzz.position.set(p.x + 0.35, headY + 0.1 + (reducedMotion ? 0 : (this.time * 0.4 + pet.input.id) % 1) * 0.3, p.z);
      (pet.zzz.material as THREE.SpriteMaterial).opacity = reducedMotion ? 1 : 1 - ((this.time * 0.4 + pet.input.id) % 1);
    }
  }

  removePet(pet: VillagePet): void {
    this.group.remove(pet.actor.group, pet.badge, pet.zzz);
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
