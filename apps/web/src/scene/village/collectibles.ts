/**
 * World pickups:
 *  - Doorstep gifts brought home by pets (`setGifts` / `onGiftTap`)
 *  - Daily sparkling collectibles spawned on the island (`setCollectibles` / `onCollectibleTap`)
 *
 * Crisp original 16×16 pixel icons + 1–2 RT px sparkle glints.
 */
import * as THREE from "three";
import type { Season } from "../../lib/contracts";
import { hash2, isWalkable, type VillageLayout } from "./layout";
import { Painter, pixelTexture } from "./pixelArt";
import { PixelQuadParticles } from "./effects";
import { surfaceY, tileToWorld } from "./terrain";

const INK = "#2a2230";

export interface PickupGiftInput {
  id: number;
  petId: number;
  itemKey: string;
}

export interface PickupCollectibleInput {
  id: number;
  itemKey: string;
  tileX: number;
  tileZ: number;
}

/** Deterministic doorstep placement clear of the door center and mailbox (+x side). */
export function giftDoorWorldPos(door: THREE.Vector3, stackIdx = 0): THREE.Vector3 {
  return new THREE.Vector3(door.x - 0.56 - stackIdx * 0.36, door.y, door.z + 0.16);
}

/** Nearest screen-space target within `maxRadiusPx`, or null. */
export function pickNearestScreenTarget<T extends number | string>(
  px: number,
  py: number,
  candidates: readonly { id: T; x: number; y: number }[],
  maxRadiusPx: number
): T | null {
  let best: T | null = null;
  let bestD = Infinity;
  for (const c of candidates) {
    const d = Math.hypot(px - c.x, py - c.y);
    if (d <= maxRadiusPx && d < bestD) {
      bestD = d;
      best = c.id;
    }
  }
  return best;
}

const SEASONAL_KEYS: Record<Season, readonly string[]> = {
  spring: ["season_plum", "pressed_clover", "star_chunbun", "shell_chime"],
  summer: ["sweet_tomato", "season_lotus", "star_vega", "shell_chime"],
  autumn: ["season_maple", "persimmon_dry", "season_lantern", "starwood_pinecone"],
  winter: ["season_patjuk", "citrus_yuja", "star_orion", "snow_finch"],
};

/** Offline/dev deterministic fallback generator using walkable layout tiles and BE-2 item keys. */
export function generateDailyCollectibles(
  layout: VillageLayout,
  date: Date,
  season: Season
): PickupCollectibleInput[] {
  const k = new Date(date.getTime() + 9 * 3_600_000);
  const dateSeed = k.getUTCFullYear() * 10000 + (k.getUTCMonth() + 1) * 100 + k.getUTCDate();
  const candidates: { x: number; z: number }[] = [];
  for (let z = 2; z < layout.size - 1; z++) {
    for (let x = 2; x < layout.size - 2; x++) {
      const tile = layout.tiles[z][x];
      if ((tile === "sand" || tile === "flower" || tile === "grass") && isWalkable(layout, x, z)) {
        candidates.push({ x, z });
      }
    }
  }
  if (!candidates.length) return [];
  const pool = [...SEASONAL_KEYS[season], "weather_prism", "element_wood", "crucian_carp"];
  const used = new Set<number>();
  const out: PickupCollectibleInput[] = [];
  for (let i = 0; i < 3; i++) {
    let idx = Math.floor(hash2(dateSeed % 997, i + 17, 421) * candidates.length);
    while (used.has(idx) && used.size < candidates.length) idx = (idx + 1) % candidates.length;
    used.add(idx);
    const tile = candidates[idx];
    const keyIdx = Math.floor(hash2(dateSeed % 733, i + 31, 809) * pool.length);
    out.push({
      id: (dateSeed % 10000) * 10 + i + 1,
      itemKey: pool[keyIdx],
      tileX: tile.x,
      tileZ: tile.z,
    });
  }
  return out;
}

/* ───────────────────────── 16×16 original pixel art icons ───────────────────────── */

function paintGiftBox(p: Painter): void {
  // Cozy cream box with coral ribbon
  p.rect(3, 6, 10, 8, "#f5e3c6");
  p.rect(3, 6, 10, 2, "#d8c09a");
  p.rect(2, 4, 12, 3, "#fff6e6");
  p.rect(7, 4, 2, 10, "#e2674f");
  p.rect(2, 9, 12, 2, "#e2674f");
  // Bow loops
  p.rect(4, 2, 3, 2, "#f59a7f");
  p.rect(9, 2, 3, 2, "#f59a7f");
  p.px(7, 3, "#b9473a");
  p.px(8, 3, "#b9473a");
  p.outline(INK);
}

function paintClover(p: Painter): void {
  // Four-leaf clover
  p.rect(7, 8, 2, 6, "#3f7a42");
  p.disc(5, 5, 2.3, "#71b45a");
  p.disc(10, 5, 2.3, "#56984d");
  p.disc(5, 9, 2.3, "#56984d");
  p.disc(10, 9, 2.3, "#3f7a42");
  p.px(4, 4, "#a7d873");
  p.px(9, 4, "#93cd6f");
  p.px(7, 7, "#2f5f37");
  p.outline(INK);
}

function paintShell(p: Painter): void {
  p.rect(4, 3, 8, 8, "#f2c6b5");
  p.rect(3, 5, 10, 5, "#f2c6b5");
  p.rect(5, 3, 6, 2, "#fbe6dc");
  p.rect(5, 11, 6, 2, "#d88a78");
  p.rect(6, 5, 1, 5, "#d88a78");
  p.rect(9, 5, 1, 5, "#d88a78");
  p.px(4, 6, "#e59f8b");
  p.outline(INK);
}

function paintStarShard(p: Painter, hi = "#fff6d0", mid = "#ffd85a", sh = "#d89c28"): void {
  p.rect(7, 1, 2, 14, mid);
  p.rect(1, 7, 14, 2, mid);
  p.rect(5, 4, 6, 8, mid);
  p.rect(4, 5, 8, 6, mid);
  p.rect(6, 4, 2, 3, hi);
  p.px(5, 5, "#ffffff");
  p.rect(8, 9, 3, 2, sh);
  p.outline(INK);
}

function paintTalisman(p: Painter, bg: string, border: string, glyph: string): void {
  p.rect(4, 2, 8, 12, bg);
  p.rect(5, 2, 6, 1, border);
  p.rect(5, 13, 6, 1, border);
  p.rect(4, 3, 1, 10, border);
  p.rect(11, 3, 1, 10, border);
  p.px(7, 1, "#d1a645");
  p.px(8, 1, "#d1a645");
  // Element emblem center
  p.rect(6, 5, 4, 4, glyph);
  p.rect(7, 4, 2, 6, glyph);
  p.px(7, 6, "#ffffff");
  p.outline(INK);
}

function paintFishItem(p: Painter, warm: boolean): void {
  const base = warm ? "#f08a3c" : "#89aacf";
  const hi = warm ? "#ffd194" : "#cfe6ff";
  const sh = warm ? "#b9473a" : "#56749a";
  p.rect(5, 5, 7, 5, base);
  p.rect(6, 4, 5, 2, hi);
  p.rect(6, 9, 5, 2, sh);
  p.rect(2, 6, 3, 3, sh);
  p.px(1, 5, sh);
  p.px(1, 9, sh);
  p.px(10, 6, INK);
  p.outline(INK);
}

function paintCrabItem(p: Painter): void {
  p.rect(4, 6, 8, 5, "#e2674f");
  p.rect(5, 5, 6, 2, "#f59a7f");
  p.rect(2, 4, 2, 3, "#f59a7f");
  p.rect(12, 4, 2, 3, "#f59a7f");
  p.px(6, 4, INK);
  p.px(9, 4, INK);
  p.px(4, 11, INK);
  p.px(7, 11, INK);
  p.px(9, 11, INK);
  p.px(11, 11, INK);
  p.outline(INK);
}

function paintLeaf(p: Painter, body: string, hi: string, vein: string): void {
  p.rect(5, 3, 6, 8, body);
  p.rect(4, 5, 8, 5, body);
  p.px(7, 2, hi);
  p.rect(5, 4, 2, 3, hi);
  p.rect(7, 4, 1, 9, vein);
  p.px(8, 12, vein);
  p.outline(INK);
}

function paintFruit(p: Painter, body: string, hi: string, sh: string, stem = "#3f7a42"): void {
  p.disc(8, 9, 4.3, body);
  p.rect(6, 6, 2, 2, hi);
  p.rect(9, 10, 3, 2, sh);
  p.rect(7, 3, 2, 2, stem);
  p.px(9, 3, "#71b45a");
  p.outline(INK);
}

function paintLantern(p: Painter): void {
  p.rect(7, 1, 2, 2, "#7a5236");
  p.rect(5, 3, 6, 2, "#4a3a32");
  p.rect(4, 5, 8, 6, "#ff9a52");
  p.rect(6, 6, 4, 4, "#ffe08a");
  p.rect(5, 11, 6, 2, "#4a3a32");
  p.px(7, 13, "#f2b632");
  p.outline(INK);
}

function paintPatjuk(p: Painter): void {
  p.rect(3, 7, 10, 4, "#8c5634");
  p.rect(4, 11, 8, 2, "#5a3a24");
  p.rect(4, 5, 8, 3, "#7a2626");
  p.px(6, 6, "#fbf6ec");
  p.px(9, 6, "#fbf6ec");
  p.px(6, 3, "#e8eef5");
  p.px(9, 2, "#e8eef5");
  p.outline(INK);
}

function paintPinecone(p: Painter): void {
  p.rect(7, 2, 2, 2, "#5a3a24");
  p.rect(5, 4, 6, 8, "#8c5634");
  p.rect(4, 6, 8, 4, "#a8723f");
  p.px(6, 5, "#d8a85a");
  p.px(9, 6, "#d8a85a");
  p.px(6, 8, "#d8a85a");
  p.px(8, 10, "#5a3a24");
  p.outline(INK);
}

function paintPrism(p: Painter): void {
  p.rect(7, 2, 2, 11, "#dff6ff");
  p.rect(5, 5, 6, 8, "#9fd6ff");
  p.rect(4, 9, 8, 4, "#cfe8ff");
  p.px(6, 7, "#ffb3d1");
  p.px(8, 9, "#ffe08a");
  p.px(9, 10, "#a8f0b8");
  p.px(7, 4, "#ffffff");
  p.outline(INK);
}

function paintPlum(p: Painter): void {
  p.rect(3, 10, 9, 2, "#7a5236");
  p.rect(8, 7, 2, 4, "#7a5236");
  p.disc(5, 6, 2.2, "#ffb3c8");
  p.px(5, 6, "#ffd96b");
  p.disc(10, 5, 2.2, "#ffd1df");
  p.px(10, 5, "#ffd96b");
  p.outline(INK);
}

function paintSnowFinch(p: Painter): void {
  p.rect(5, 5, 6, 6, "#fbfdff");
  p.rect(6, 3, 4, 3, "#e6f2fa");
  p.rect(3, 7, 3, 3, "#8aa6c4");
  p.px(9, 4, INK);
  p.px(11, 5, "#f2b632");
  p.outline(INK);
}

/** Paint any gift / collectible itemKey onto a crisp 16×16 Painter. */
export function paintPickupIconPainter(itemKey: string): Painter {
  const p = new Painter(16, 16);
  switch (itemKey) {
    case "crucian_carp":
      paintFishItem(p, false);
      break;
    case "golden_koi":
      paintFishItem(p, true);
      break;
    case "star_crab":
      paintCrabItem(p);
      break;
    case "firefly_lantern":
    case "season_lantern":
      paintLantern(p);
      break;
    case "snow_finch":
      paintSnowFinch(p);
      break;
    case "star_dipper":
    case "star_chunbun":
    case "star_vega":
    case "star_orion":
    case "star_aurora":
    case "star_shard":
    case "star_fragment":
      paintStarShard(
        p,
        itemKey === "star_aurora" ? "#d6fff2" : "#fff6d0",
        itemKey === "star_aurora" ? "#88f0e8" : itemKey === "star_vega" ? "#a6c8ff" : "#ffd85a",
        itemKey === "star_aurora" ? "#5498b8" : "#d89c28"
      );
      break;
    case "season_plum":
    case "cherry_petal":
      paintPlum(p);
      break;
    case "season_lotus":
    case "herb_basil":
      paintLeaf(p, "#56984d", "#8cc862", "#2f5f37");
      break;
    case "season_maple":
    case "maple_leaf":
      paintLeaf(p, "#d8553f", "#f59a7f", "#8c2b22");
      break;
    case "season_patjuk":
      paintPatjuk(p);
      break;
    case "sweet_tomato":
      paintFruit(p, "#e1483a", "#ff9a8a", "#9c261c");
      break;
    case "persimmon_dry":
      paintFruit(p, "#f08a3c", "#ffd194", "#b9473a");
      break;
    case "citrus_yuja":
      paintFruit(p, "#f2c94c", "#fff3b0", "#c99a2a");
      break;
    case "shell_chime":
    case "star_shell":
      paintShell(p);
      break;
    case "pressed_clover":
    case "four_leaf_clover":
      paintClover(p);
      break;
    case "weather_prism":
    case "frost_crystal":
    case "hydrangea_bloom":
      paintPrism(p);
      break;
    case "starwood_pinecone":
    case "pinecone":
      paintPinecone(p);
      break;
    case "element_wood":
      paintTalisman(p, "#dff4d8", "#4f8a3f", "#3f7a42");
      break;
    case "element_fire":
      paintTalisman(p, "#ffe4db", "#e2674f", "#d84c3a");
      break;
    case "element_earth":
      paintTalisman(p, "#f8ecc8", "#c99a2a", "#a07024");
      break;
    case "element_metal":
      paintTalisman(p, "#eef3f8", "#8f93a0", "#5d5f6b");
      break;
    case "element_water":
      paintTalisman(p, "#dff1ff", "#3d86c6", "#2b6aa0");
      break;
    default:
      paintGiftBox(p);
      break;
  }
  return p;
}

/* ───────────────────────── WorldPickups scene manager ───────────────────────── */

interface ActivePickup {
  kind: "gift" | "collectible";
  id: number;
  base: THREE.Vector3;
  sprite: THREE.Sprite;
  phase: number;
}

export class WorldPickups {
  readonly group = new THREE.Group();
  private layout: VillageLayout | null = null;
  private doors = new Map<number, THREE.Vector3>();
  private gifts: PickupGiftInput[] = [];
  private collectibles: PickupCollectibleInput[] = [];
  private active: ActivePickup[] = [];
  private texCache = new Map<string, THREE.CanvasTexture>();
  private sparkles = new PixelQuadParticles(28, { blending: THREE.AdditiveBlending, renderOrder: 8 });

  constructor() {
    this.group.name = "world-pickups";
    this.group.add(this.sparkles.mesh);
  }

  private getTex(itemKey: string): THREE.CanvasTexture {
    let t = this.texCache.get(itemKey);
    if (!t) {
      t = pixelTexture(paintPickupIconPainter(itemKey), false, { village: true });
      this.texCache.set(itemKey, t);
    }
    return t;
  }

  setLayout(layout: VillageLayout, houseDoorsByPetId: Map<number, THREE.Vector3>): void {
    this.layout = layout;
    this.doors = new Map(houseDoorsByPetId);
    this.rebuild();
  }

  setGifts(gifts: PickupGiftInput[]): void {
    this.gifts = gifts.map((g) => ({ ...g }));
    this.rebuild();
  }

  setCollectibles(items: PickupCollectibleInput[]): void {
    this.collectibles = items.map((c) => ({ ...c }));
    this.rebuild();
  }

  private rebuild(): void {
    for (const a of this.active) {
      a.sprite.removeFromParent();
      a.sprite.material.dispose();
    }
    this.active = [];
    if (!this.layout) return;

    const unit = 1 / 32;
    const size = 22 * unit;

    // 1. Doorstep gifts grouped per pet
    const byPet = new Map<number, number>();
    for (const g of this.gifts) {
      const door = this.doors.get(g.petId);
      if (!door) continue;
      const stackIdx = byPet.get(g.petId) ?? 0;
      byPet.set(g.petId, stackIdx + 1);
      const pos = giftDoorWorldPos(door, stackIdx);
      pos.y = surfaceY(this.layout, pos.x, pos.z);
      const mat = new THREE.SpriteMaterial({ map: this.getTex(g.itemKey), alphaTest: 0.5 });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(size, size, 1);
      sprite.center.set(0.5, 0);
      sprite.position.copy(pos);
      sprite.renderOrder = 6;
      this.group.add(sprite);
      this.active.push({ kind: "gift", id: g.id, base: pos, sprite, phase: g.id * 1.3 });
    }

    // 2. Daily island collectibles
    for (const c of this.collectibles) {
      const w = tileToWorld(c.tileX, c.tileZ);
      const pos = new THREE.Vector3(w.x, surfaceY(this.layout, w.x, w.z), w.z);
      const mat = new THREE.SpriteMaterial({ map: this.getTex(c.itemKey), alphaTest: 0.5 });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(size, size, 1);
      sprite.center.set(0.5, 0);
      sprite.position.copy(pos);
      sprite.renderOrder = 6;
      this.group.add(sprite);
      this.active.push({ kind: "collectible", id: c.id, base: pos, sprite, phase: c.id * 1.7 });
    }
  }

  update(t: number, reducedMotion: boolean, px: number): void {
    let spIdx = 0;
    for (const a of this.active) {
      const bob = reducedMotion ? 0 : Math.sin(t * 2.6 + a.phase) * 0.05;
      a.sprite.position.set(a.base.x, a.base.y + bob, a.base.z);
      if (spIdx + 2 <= this.sparkles.maxCount) {
        const ang = reducedMotion ? a.phase : t * 2.2 + a.phase;
        const pulse = Math.max(0, Math.sin(t * 4.5 + a.phase * 2));
        const alpha = reducedMotion ? 0.5 : 0.25 + pulse * 0.75;
        this.sparkles.setParticle(
          spIdx++,
          a.base.x + Math.cos(ang) * 0.28,
          a.base.y + 0.36 + Math.sin(ang * 1.5) * 0.14,
          a.base.z + 0.15,
          1.0,
          0.95,
          0.55,
          alpha,
          pulse > 0.7 ? 2.0 : 1.0
        );
        this.sparkles.setParticle(
          spIdx++,
          a.base.x - Math.cos(ang) * 0.24,
          a.base.y + 0.18 + Math.cos(ang * 1.3) * 0.1,
          a.base.z + 0.15,
          0.85,
          0.96,
          1.0,
          alpha * 0.8,
          1.0
        );
      }
    }
    this.sparkles.mesh.visible = spIdx > 0;
    if (spIdx > 0) this.sparkles.commit(px, spIdx);
  }

  getHitPoints(): { kind: "gift" | "collectible"; id: number; world: THREE.Vector3 }[] {
    return this.active.map((a) => ({
      kind: a.kind,
      id: a.id,
      world: new THREE.Vector3(a.base.x, a.base.y + 0.28, a.base.z),
    }));
  }

  dispose(): void {
    for (const a of this.active) {
      a.sprite.removeFromParent();
      a.sprite.material.dispose();
    }
    this.active = [];
    this.texCache.forEach((t) => t.dispose());
    this.texCache.clear();
    this.sparkles.dispose();
  }
}
