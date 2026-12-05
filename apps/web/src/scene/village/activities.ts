/**
 * Life-sim activity animation, independent of how the pet is drawn (sprite billboard today,
 * voxel actor later). An activity only drives whole-body things through `ActivityActor`
 * (pose, facing, small body offset) plus its own props, particles and the emote/thought bubble.
 */
import * as THREE from "three";
import type { PetActivityKind } from "../../lib/contracts";
import { nearestTexture, paintEmoteBubble, paintProp, paintThought, toEmoteId, type EmoteId, type PropId } from "./activityArt";
import type { Bursts } from "./effects";

export type ActivityPose = "idle" | "walk" | "talk" | "happy" | "rest";

/** What an activity needs from a pet actor (implemented by PetActor; the voxel actor will too). */
export interface ActivityActor {
  readonly group: THREE.Object3D;
  getBodyWorld(): { top: THREE.Vector3; center: THREE.Vector3; bottom: THREE.Vector3 };
  /** null = let the actor's own behaviour pick */
  setPose(pose: ActivityPose | null): void;
  faceToward(x: number, z: number): void;
}

export interface ActivityInput {
  kind: PetActivityKind;
  emote?: string | null;
  thought?: string | null;
}

export interface ActivityContext {
  actor: ActivityActor;
  /** where props/particles/bubbles are added (scene root of the village or room) */
  parent: THREE.Object3D;
  /** world point the activity faces (stove, sea, telescope…) */
  face: THREE.Vector3;
  /** world size of one RT pixel (1/32): props are drawn 1 px = 1 RT px */
  unit: number;
  reducedMotion: boolean;
  bursts: Bursts;
  /** partner's world position for chat_friend / visit_friend */
  partner?: () => THREE.Vector3 | null;
  /** water surface height for fishing */
  waterY?: number;
}

/** Default emote per activity when the server does not send one. */
export const DEFAULT_EMOTE: Record<PetActivityKind, EmoteId> = {
  sleep: "zzz",
  nap: "zzz",
  cook: "food",
  eat: "food",
  tidy_home: "sparkle",
  decorate: "sparkle",
  garden: "leaf",
  water_plants: "leaf",
  fish: "fish",
  read: "book",
  stargaze: "star",
  stroll: "music",
  chat_friend: "dots",
  visit_friend: "heart",
  exercise: "sweat",
  daydream: "dots",
};

/** Pose each activity settles into (some alternate over time, see ActivityPlayer.update). */
export const BASE_POSE: Record<PetActivityKind, ActivityPose> = {
  sleep: "rest",
  nap: "rest",
  cook: "talk",
  eat: "talk",
  tidy_home: "idle",
  decorate: "idle",
  garden: "talk",
  water_plants: "idle",
  fish: "idle",
  read: "idle",
  stargaze: "idle",
  stroll: "walk",
  chat_friend: "talk",
  visit_friend: "happy",
  exercise: "happy",
  daydream: "idle",
};

/** Props an activity shows (exported for tests/docs). */
export const ACTIVITY_PROPS: Partial<Record<PetActivityKind, PropId[]>> = {
  cook: ["pan"],
  eat: ["bowl"],
  tidy_home: ["broom"],
  decorate: ["broom"],
  garden: ["can"],
  water_plants: ["can"],
  fish: ["rod", "bobber"],
  read: ["book"],
  exercise: ["dumbbell"],
};

const texCache = new Map<string, THREE.CanvasTexture>();
function tex(key: string, make: () => HTMLCanvasElement): THREE.CanvasTexture {
  let t = texCache.get(key);
  if (!t) {
    t = nearestTexture(make());
    texCache.set(key, t);
  }
  return t;
}

function pixelSprite(t: THREE.Texture, unit: number, opts: { anchorBottom?: boolean; overlay?: boolean } = {}): THREE.Sprite {
  const img = t.image as HTMLCanvasElement;
  const m = new THREE.SpriteMaterial({ map: t, alphaTest: 0.5, depthTest: !opts.overlay, transparent: !!opts.overlay });
  const s = new THREE.Sprite(m);
  s.scale.set(img.width * unit, img.height * unit, 1);
  if (opts.anchorBottom) s.center.set(0.5, 0);
  s.renderOrder = opts.overlay ? 30 : 6;
  return s;
}

/** Emote bubble + optional thought line floating over a pet. */
export class EmoteBubble {
  private emote: THREE.Sprite | null = null;
  private thought: THREE.Sprite | null = null;
  private emoteId: string | null = null;
  private thoughtText: string | null = null;
  private t = Math.random() * 4;

  constructor(private readonly parent: THREE.Object3D, private readonly unit: number) {}

  set(emote: EmoteId | null, thought: string | null): void {
    if (emote !== this.emoteId) {
      this.emote?.removeFromParent();
      this.emote?.material.dispose();
      this.emote = emote ? pixelSprite(tex(`emote:${emote}`, () => paintEmoteBubble(emote)), this.unit, { anchorBottom: true, overlay: true }) : null;
      if (this.emote) this.parent.add(this.emote);
      this.emoteId = emote;
    }
    const text = thought && thought.trim() ? thought.trim().slice(0, 24) : null;
    if (text !== this.thoughtText) {
      if (this.thought) {
        this.thought.removeFromParent();
        this.thought.material.map?.dispose();
        this.thought.material.dispose();
      }
      this.thought = text ? pixelSprite(nearestTexture(paintThought(text)), this.unit, { anchorBottom: true, overlay: true }) : null;
      if (this.thought) {
        this.thought.center.set(0.1, 0);
        this.parent.add(this.thought);
      }
      this.thoughtText = text;
    }
  }

  /** `top` = top of the pet's body; `offsetPx` lifts it above other badges ("!"). */
  /** `sidePx` moves the bubble beside the head (e.g. when the "!" badge already sits on top). */
  update(dt: number, top: THREE.Vector3, reducedMotion: boolean, offsetPx = 0, sidePx = 0): void {
    this.t += dt;
    const bob = reducedMotion ? 0 : Math.round(Math.sin(this.t * 2.6)) * this.unit;
    const y = top.y + (4 + offsetPx) * this.unit;
    if (this.emote) this.emote.position.set(top.x + sidePx * this.unit, y + bob, top.z);
    if (this.thought) this.thought.position.set(top.x + (8 + sidePx) * this.unit, y + (this.emote ? 17 : 0) * this.unit, top.z);
  }

  get height(): number {
    return (this.emote ? 17 : 0) + (this.thought ? 25 : 0);
  }

  dispose(): void {
    this.set(null, null);
  }
}

/** Plays one activity: pose, facing, props and particles. Dispose when the activity ends. */
export class ActivityPlayer {
  readonly kind: PetActivityKind;
  private props: THREE.Sprite[] = [];
  private prop = new Map<PropId, THREE.Sprite>();
  private t = 0;
  private nextBeat = 1;
  private base = new THREE.Vector3();
  private catchTimer = -1;
  private catchSprite: THREE.Sprite | null = null;
  private stars: THREE.Sprite[] = [];
  private strollPts: THREE.Vector3[] = [];
  private strollIdx = 0;

  constructor(input: ActivityInput, private readonly ctx: ActivityContext) {
    this.kind = input.kind;
    this.base.copy(ctx.actor.group.position);
    for (const id of ACTIVITY_PROPS[this.kind] ?? []) {
      const s = pixelSprite(tex(`prop:${id}`, () => paintProp(id)), ctx.unit, { anchorBottom: true });
      ctx.parent.add(s);
      this.props.push(s);
      this.prop.set(id, s);
    }
    if (this.kind === "stargaze") {
      for (let i = 0; i < 5; i++) {
        const s = pixelSprite(tex("prop:star", () => paintProp("star")), ctx.unit);
        ctx.parent.add(s);
        this.stars.push(s);
      }
    }
    if (this.kind === "stroll") {
      const r = 0.8;
      this.strollPts = [
        this.base.clone().add(new THREE.Vector3(r, 0, 0)),
        this.base.clone().add(new THREE.Vector3(0, 0, r * 0.7)),
        this.base.clone().add(new THREE.Vector3(-r, 0, 0)),
        this.base.clone(),
      ];
    }
    ctx.actor.setPose(BASE_POSE[this.kind]);
    this.faceDefault();
  }

  private faceDefault(): void {
    const p = this.kind === "chat_friend" || this.kind === "visit_friend" ? this.ctx.partner?.() ?? this.ctx.face : this.ctx.face;
    this.ctx.actor.faceToward(p.x, p.z);
  }

  /** Is the pet's body meant to sway/hop right now (for tests and debugging). */
  get elapsed(): number {
    return this.t;
  }

  update(dt: number): void {
    const { actor, unit, reducedMotion: rm, bursts } = this.ctx;
    this.t += dt;
    const body = actor.getBodyWorld();
    const pos = actor.group.position;
    const toFace = new THREE.Vector3(this.ctx.face.x - pos.x, 0, this.ctx.face.z - pos.z);
    if (toFace.lengthSq() > 1e-6) toFace.normalize();
    const side = new THREE.Vector3(-toFace.z, 0, toFace.x); // to the pet's right of the facing direction

    const beat = () => {
      if (this.t < this.nextBeat) return false;
      this.nextBeat = this.t + 0.9 + Math.random() * 0.8;
      return true;
    };

    switch (this.kind) {
      case "cook": {
        const pan = this.prop.get("pan")!;
        // on the fire at the front of the hearth, where the pot can't hide it
        pan.position.set(this.ctx.face.x, pos.y + 0.26, this.ctx.face.z + 0.32);
        if (!rm && beat()) bursts.spawn(pan.position.clone().add(new THREE.Vector3(0, 0.2, 0)), "dust", false);
        break;
      }
      case "eat": {
        const bowl = this.prop.get("bowl")!;
        bowl.position.set(pos.x + toFace.x * 0.35, pos.y, pos.z + toFace.z * 0.35 + 0.15);
        if (!rm && beat()) bursts.spawn(body.center.clone(), "food", false);
        break;
      }
      case "tidy_home":
      case "decorate": {
        const broom = this.prop.get("broom")!;
        const sway = rm ? 0 : Math.round(Math.sin(this.t * 5) * 2) * unit;
        broom.position.set(pos.x + side.x * 0.55 + sway, pos.y, pos.z + side.z * 0.55 + 0.1);
        // shuffle side to side in whole pixels
        const off = rm ? 0 : Math.round(Math.sin(this.t * 2.2) * 3) * unit;
        actor.group.position.set(this.base.x + side.x * off, this.base.y, this.base.z + side.z * off);
        actor.setPose(Math.sin(this.t * 2.2) > 0.7 ? "walk" : "idle");
        if (!rm && beat()) bursts.spawn(new THREE.Vector3(pos.x + side.x * 0.45, pos.y + 0.1, pos.z + 0.1), "dust", false);
        break;
      }
      case "garden":
      case "water_plants": {
        const can = this.prop.get("can")!;
        const tilt = rm ? 0 : Math.max(0, Math.sin(this.t * 1.6)) * 0.5;
        can.position.set(pos.x + side.x * 0.55, body.center.y - 0.2, pos.z + side.z * 0.55 + 0.12);
        can.material.rotation = -tilt;
        if (!rm && tilt > 0.3 && beat()) {
          bursts.spawn(new THREE.Vector3(this.ctx.face.x, pos.y + 0.35, this.ctx.face.z), "drop", false);
          if (this.kind === "water_plants") bursts.spawn(new THREE.Vector3(this.ctx.face.x, pos.y + 0.2, this.ctx.face.z), "food", false);
        }
        actor.setPose(this.kind === "garden" && Math.sin(this.t * 0.8) > 0 ? "talk" : "idle");
        break;
      }
      case "fish": {
        const rod = this.prop.get("rod")!;
        const bob = this.prop.get("bobber")!;
        rod.position.set(pos.x + side.x * 0.5, body.bottom.y + 0.05, pos.z + side.z * 0.5 + 0.12);
        const wy = this.ctx.waterY ?? -0.3;
        const dip = this.catchTimer > 0 && this.catchTimer < 0.5;
        const bobY = rm ? 0 : Math.round(Math.sin(this.t * 3) * 1) * unit;
        bob.position.set(this.ctx.face.x + side.x * 0.3, wy - 0.06 + bobY - (dip ? 3 * unit : 0), this.ctx.face.z - 0.6);
        // a catch every ~7 s: bobber dips, a fish pops up, the pet hops
        if (this.catchTimer < 0 && this.t > 3 && Math.floor(this.t / 7) !== Math.floor((this.t - dt) / 7)) this.catchTimer = 0;
        if (this.catchTimer >= 0) {
          this.catchTimer += dt;
          if (this.catchTimer > 0.5 && !this.catchSprite) {
            this.catchSprite = pixelSprite(tex("prop:fishCatch", () => paintProp("fishCatch")), unit, { anchorBottom: true });
            this.ctx.parent.add(this.catchSprite);
            bursts.spawn(bob.position.clone(), "drop", rm);
            actor.setPose("happy");
          }
          if (this.catchSprite) {
            const k = Math.min(1, (this.catchTimer - 0.5) / 0.6);
            this.catchSprite.position.set(bob.position.x, wy + k * 0.9, bob.position.z);
          }
          if (this.catchTimer > 2.2) {
            this.catchSprite?.removeFromParent();
            this.catchSprite?.material.dispose();
            this.catchSprite = null;
            this.catchTimer = -1;
            actor.setPose("idle");
          }
        }
        break;
      }
      case "read": {
        const book = this.prop.get("book")!;
        book.position.set(pos.x, body.center.y - 0.18, pos.z + 0.25);
        break;
      }
      case "stargaze": {
        this.stars.forEach((s, i) => {
          const a = i * 1.7;
          s.position.set(pos.x + Math.cos(a) * 0.9, body.top.y + 0.7 + (i % 3) * 0.25, pos.z - 0.5 + Math.sin(a) * 0.3);
          s.visible = rm ? true : Math.sin(this.t * 2 + i * 1.3) > -0.2;
        });
        break;
      }
      case "stroll": {
        if (rm) break;
        const target = this.strollPts[this.strollIdx];
        const d = new THREE.Vector3(target.x - pos.x, 0, target.z - pos.z);
        const len = d.length();
        if (len < 0.05) this.strollIdx = (this.strollIdx + 1) % this.strollPts.length;
        else {
          d.multiplyScalar(Math.min(1, (dt * 0.9) / len));
          actor.group.position.add(d);
          actor.faceToward(target.x, target.z);
        }
        break;
      }
      case "chat_friend":
      case "visit_friend": {
        const p = this.ctx.partner?.();
        if (p) actor.faceToward(p.x, p.z);
        if (this.kind === "chat_friend") actor.setPose(Math.floor(this.t / 1.6) % 2 ? "talk" : "idle");
        else actor.setPose(Math.floor(this.t / 2.4) % 3 === 0 ? "happy" : "idle");
        if (!rm && this.kind === "chat_friend" && beat() && Math.random() < 0.3) bursts.spawn(body.top.clone(), "heart", false);
        break;
      }
      case "exercise": {
        const db = this.prop.get("dumbbell")!;
        db.position.set(pos.x + side.x * 0.55, pos.y, pos.z + side.z * 0.55 + 0.12);
        actor.setPose(Math.floor(this.t / 1.2) % 2 ? "happy" : "idle");
        break;
      }
      default:
        break;
    }
  }

  dispose(): void {
    for (const s of [...this.props, ...this.stars]) {
      s.removeFromParent();
      s.material.dispose();
    }
    this.catchSprite?.removeFromParent();
    this.catchSprite?.material.dispose();
    this.props = [];
    this.stars = [];
    this.ctx.actor.group.position.copy(this.kind === "stroll" ? this.ctx.actor.group.position : this.base);
    this.ctx.actor.setPose(null);
  }
}

export { toEmoteId };
