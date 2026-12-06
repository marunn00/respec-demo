/**
 * Life-sim activity animation, independent of how the pet is drawn (sprite billboard today,
 * voxel actor later). An activity only drives whole-body things through `ActivityActor`
 * (pose, facing, small body offset) plus its own props, particles and the emote/thought bubble.
 */
import * as THREE from "three";
import type { PetActivityKind, VillagePetInput } from "../../lib/contracts";
import {
  BUBBLE_MAX_LINE_PX,
  BUBBLE_PAD_X,
  getPixelFontVersion,
  nearestTexture,
  paintDialogueBubble,
  paintEmoteBubble,
  paintProp,
  paintThought,
  toEmoteId,
  type EmoteId,
  type PropId,
} from "./activityArt";
import type { Bursts } from "./effects";
import { findPath, isRoomSpot, isWalkable, type VillageLayout } from "./layout";
import { surfaceY, worldToTile } from "./terrain";
import type { PixelPipeline } from "./pixelPipeline";

/* ───────────────────────── layout & pure dialogue/clamp helpers ───────────────────────── */

let activityLayout: VillageLayout | null = null;
export function setActivityLayout(layout: VillageLayout | null): void {
  activityLayout = layout;
}

export interface ChatPair {
  key: string;
  a: VillagePetInput;
  b: VillagePetInput;
}

const FALLBACK_CHAT_A = ["오늘 기분 어때?", "산책하니까 좋다", "여기 바람 시원해", "밥은 맛있게 먹었어?"];
const FALLBACK_CHAT_B = ["덕분에 엄청 좋아!", "그러게 딱 좋네", "기운이 펄펄 나!", "응 배부르고 든든해"];

/** Strip emojis/pictographs and enforce ≤20-char 반말 limit for speech bubbles. */
export function sanitizePetLine(raw: string | null | undefined, fallback: string): string {
  const cleaned = (raw ?? "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0E}\u{FE0F}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  const text = cleaned || fallback;
  return text.slice(0, 20);
}

/** Pair outdoor pets currently sharing chat_friend / visit_friend activities. */
export function resolveChatPairs(pets: readonly VillagePetInput[]): ChatPair[] {
  const candidates = pets
    .filter(
      (p) =>
        p.activity &&
        !isRoomSpot(p.activity.spot) &&
        (p.activity.kind === "chat_friend" || p.activity.kind === "visit_friend")
    )
    .sort((a, b) => a.id - b.id);

  const used = new Set<number>();
  const pairs: ChatPair[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const p1 = candidates[i];
    if (used.has(p1.id)) continue;
    let partner = candidates.find(
      (p2) =>
        p2.id !== p1.id &&
        !used.has(p2.id) &&
        (p1.activity?.withPetId === p2.id || p2.activity?.withPetId === p1.id)
    );
    if (!partner) {
      partner = candidates.find(
        (p2) => p2.id !== p1.id && !used.has(p2.id) && p1.activity?.spot === p2.activity?.spot
      );
    }
    if (!partner) continue;
    used.add(p1.id);
    used.add(partner.id);
    const [a, b] = p1.id < partner.id ? [p1, partner] : [partner, p1];
    pairs.push({ key: `${a.id}-${b.id}`, a, b });
  }
  return pairs;
}

const DIALOGUE_TURN_SEC = 3.2;
const DIALOGUE_PAUSE_SEC = 0.6;
const DIALOGUE_CYCLE_SEC = (DIALOGUE_TURN_SEC + DIALOGUE_PAUSE_SEC) * 2;

/** CSS px per canvas texel of a Galmuri11 bubble sprite (exact integer device px -> consistent ~12 CSS px text). */
export function computeBubblePixelScale(dpr: number): number {
  const safe = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  return Math.max(1, Math.round(safe)) / safe;
}

/** Max wrapped line width (in canvas px) fitting inside `availWidthCss` at `bubbleScale`. */
export function computeBubbleMaxLinePx(availWidthCss: number, bubbleScale: number): number {
  const maxPx = Math.floor(availWidthCss / Math.max(1e-5, bubbleScale)) - BUBBLE_PAD_X * 2 - 4;
  const clamped = Math.max(72, Math.min(BUBBLE_MAX_LINE_PX, maxPx));
  return Math.max(72, Math.floor(clamped / 4) * 4);
}

/** Alternating ping-pong turn scheduler: A -> pause -> B -> pause (never both). */
export function selectActiveSpeaker(pair: ChatPair, elapsedSec: number): VillagePetInput | null {
  const phase = ((elapsedSec % DIALOGUE_CYCLE_SEC) + DIALOGUE_CYCLE_SEC) % DIALOGUE_CYCLE_SEC;
  if (phase < DIALOGUE_TURN_SEC) return pair.a;
  if (phase < DIALOGUE_TURN_SEC + DIALOGUE_PAUSE_SEC) return null;
  if (phase < DIALOGUE_TURN_SEC * 2 + DIALOGUE_PAUSE_SEC) return pair.b;
  return null;
}

export function computeBubbleClampShift(
  box: { left: number; right: number; top: number; bottom: number },
  viewport: { width: number; height: number },
  insets: { top: number; right: number; bottom: number; left: number },
  margin = 8
): { dx: number; dy: number } {
  const minX = insets.left + margin;
  const maxX = Math.max(minX, viewport.width - insets.right - margin);
  const minY = insets.top + margin;
  const maxY = Math.max(minY, viewport.height - insets.bottom - margin);
  const w = box.right - box.left;
  const h = box.bottom - box.top;
  let dx = 0;
  if (w > maxX - minX) dx = (minX + maxX) / 2 - (box.left + box.right) / 2;
  else if (box.left < minX) dx = minX - box.left;
  else if (box.right > maxX) dx = maxX - box.right;

  let dy = 0;
  if (h > maxY - minY) dy = (minY + maxY) / 2 - (box.top + box.bottom) / 2;
  else if (box.top < minY) dy = minY - box.top;
  else if (box.bottom > maxY) dy = maxY - box.bottom;

  return { dx, dy };
}

export interface BubbleLayoutBox {
  id: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** Higher priority stays closer to its pet anchor (e.g. active dialogue over solo thought). */
  priority?: number;
}

/**
 * Clamp and stack/offset overlapping screen-space bubble boxes inside the visible viewport + HUD insets.
 * Active dialogue bubbles keep priority; foreground (lower) bubbles stay anchored while overlapping
 * neighbors stack cleanly upward (or offset sideways/downward when near the top HUD ceiling).
 */
export function resolveBubbleOverlaps(
  boxes: readonly BubbleLayoutBox[],
  viewport: { width: number; height: number },
  insets: { top: number; right: number; bottom: number; left: number },
  opts: { margin?: number; gap?: number } = {}
): { dx: number; dy: number }[] {
  if (boxes.length === 0) return [];
  const margin = opts.margin ?? 8;
  const gap = opts.gap ?? 6;
  const minX = insets.left + margin;
  const maxX = Math.max(minX, viewport.width - insets.right - margin);
  const minY = insets.top + margin;
  const maxY = Math.max(minY, viewport.height - insets.bottom - margin);

  type Rect = { left: number; right: number; top: number; bottom: number };
  const clamped: Rect[] = boxes.map((b) => {
    const s = computeBubbleClampShift(b, viewport, insets, margin);
    return {
      left: b.left + s.dx,
      right: b.right + s.dx,
      top: b.top + s.dy,
      bottom: b.bottom + s.dy,
    };
  });

  // Deterministic order: higher priority first, then foreground (larger bottom), left-to-right, then id.
  // Coarse 8px buckets prevent +/-1px bobbing from swapping stacking order between frames.
  const order = boxes.map((_, i) => i);
  order.sort((ia, ib) => {
    const a = boxes[ia];
    const b = boxes[ib];
    const priDiff = (b.priority ?? 0) - (a.priority ?? 0);
    if (priDiff !== 0) return priDiff;
    const botDiff = Math.round(b.bottom / 8) - Math.round(a.bottom / 8);
    if (botDiff !== 0) return botDiff;
    const leftDiff = Math.round(a.left / 8) - Math.round(b.left / 8);
    if (leftDiff !== 0) return leftDiff;
    return a.id - b.id;
  });

  const overlapsWithGap = (a: Rect, b: Rect): boolean =>
    a.left < b.right + gap && a.right + gap > b.left && a.top < b.bottom + gap && a.bottom + gap > b.top;

  const isFree = (r: Rect, placed: readonly Rect[]): boolean => !placed.some((p) => overlapsWithGap(r, p));

  const overlapArea = (r: Rect, placed: readonly Rect[]): number => {
    let area = 0;
    for (const p of placed) {
      const ox = Math.min(r.right + gap, p.right) - Math.max(r.left, p.left - gap);
      const oy = Math.min(r.bottom + gap, p.bottom) - Math.max(r.top, p.top - gap);
      if (ox > 0 && oy > 0) area += ox * oy;
    }
    return area;
  };

  const placed: Rect[] = [];
  const shifts: { dx: number; dy: number }[] = boxes.map(() => ({ dx: 0, dy: 0 }));

  for (const idx of order) {
    const base = clamped[idx];
    const orig = boxes[idx];
    const w = base.right - base.left;
    const h = base.bottom - base.top;
    const clampX = (x: number) =>
      w > maxX - minX ? (minX + maxX - w) / 2 : Math.max(minX, Math.min(maxX - w, x));
    const clampY = (y: number) =>
      h > maxY - minY ? (minY + maxY - h) / 2 : Math.max(minY, Math.min(maxY - h, y));

    let chosen: Rect = base;
    if (!isFree(base, placed)) {
      let found: Rect | null = null;

      // 1. Prefer stacking upward along the bubble's own x column (above obstructing boxes)
      const upYs = placed
        .map((p) => p.top - gap - h)
        .filter((y) => y >= minY && y + h <= maxY)
        .sort((a, b) => b - a);
      for (const y of upYs) {
        const cand: Rect = { left: base.left, right: base.left + w, top: y, bottom: y + h };
        if (cand.left >= minX && cand.right <= maxX && isFree(cand, placed)) {
          found = cand;
          break;
        }
      }

      // 2. If blocked by the top HUD ceiling, try offsetting horizontally at base.top
      if (!found && base.top >= minY && base.bottom <= maxY) {
        const horizXs = placed
          .flatMap((p) => [p.right + gap, p.left - gap - w])
          .filter((x) => x >= minX && x + w <= maxX)
          .sort((a, b) => Math.abs(a - base.left) - Math.abs(b - base.left));
        for (const x of horizXs) {
          const cand: Rect = { left: x, right: x + w, top: base.top, bottom: base.bottom };
          if (isFree(cand, placed)) {
            found = cand;
            break;
          }
        }
      }

      // 3. If both above and horizontal fail, try stacking downward along the same x column
      if (!found) {
        const downYs = placed
          .map((p) => p.bottom + gap)
          .filter((y) => y >= minY && y + h <= maxY)
          .sort((a, b) => a - b);
        for (const y of downYs) {
          const cand: Rect = { left: base.left, right: base.left + w, top: y, bottom: y + h };
          if (cand.left >= minX && cand.right <= maxX && isFree(cand, placed)) {
            found = cand;
            break;
          }
        }
      }

      // 4. Full candidate grid (handles cramped mobile / 3+ tall bubbles)
      if (!found) {
        const xs = new Set<number>([clampX(base.left), minX, Math.max(minX, maxX - w)]);
        const ys = new Set<number>([clampY(base.top), minY, Math.max(minY, maxY - h)]);
        for (const p of placed) {
          xs.add(clampX(p.left - gap - w));
          xs.add(clampX(p.right + gap));
          ys.add(clampY(p.top - gap - h));
          ys.add(clampY(p.bottom + gap));
        }
        let bestScore = Infinity;
        for (const y of ys) {
          for (const x of xs) {
            const cand: Rect = { left: x, right: x + w, top: y, bottom: y + h };
            const area = overlapArea(cand, placed);
            const move = Math.abs(x - base.left) * 1.35 + (y <= base.top ? base.top - y : (y - base.top) * 1.25);
            const score = area * 100_000 + move;
            if (score < bestScore) {
              bestScore = score;
              found = cand;
            }
          }
        }
      }

      if (found) chosen = found;
    }

    placed.push(chosen);
    shifts[idx] = { dx: chosen.left - orig.left, dy: chosen.top - orig.top };
  }

  return shifts;
}

/** Roof anchor for indoor bubbles that keeps clear of chimneys & weather vanes. */
export function safeRoofAnchor(center: { x: number; y: number; z: number }, houseKind: string | null): THREE.Vector3 {
  if (houseKind === "kitchen") {
    return new THREE.Vector3(center.x - 0.95, center.y + 2.15, center.z + 0.65);
  }
  if (houseKind === "observatory") {
    return new THREE.Vector3(center.x - 0.72, center.y + 2.65, center.z + 0.65);
  }
  if (houseKind === "weather") {
    return new THREE.Vector3(center.x, center.y + 2.75, center.z + 0.55);
  }
  return new THREE.Vector3(center.x, center.y + 2.65, center.z + 0.55);
}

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
  const m = new THREE.SpriteMaterial({
    map: t,
    alphaTest: 0.5,
    depthTest: true,
    depthFunc: opts.overlay ? THREE.AlwaysDepth : THREE.LessEqualDepth,
    depthWrite: opts.overlay ? true : undefined,
    transparent: !!opts.overlay,
  });
  const s = new THREE.Sprite(m);
  s.scale.set(img.width * unit, img.height * unit, 1);
  if (opts.anchorBottom) s.center.set(0.5, 0);
  s.renderOrder = opts.overlay ? 30 : 7;
  return s;
}

let nextBubbleGroupId = 1;
const activeClampBubbles = new Set<EmoteBubble>();

interface DialogueOverlayMeta {
  id: number;
  ownerParent: THREE.Object3D;
  anchorWorld: THREE.Vector3;
  liftRtPx: number;
  bobPx: number;
  active: boolean;
  setMaxLinePx: (px: number) => void;
}
const activeDialogueBubbles = new Map<THREE.Sprite, DialogueOverlayMeta>();

const bubbleOverlayScene = new THREE.Scene();
const bubbleOverlayCam = new THREE.OrthographicCamera(0, 1, 1, 0, -100, 100);

function sceneRootOf(obj: THREE.Object3D): THREE.Object3D {
  let cur: THREE.Object3D = obj;
  while (cur.parent) cur = cur.parent;
  return cur;
}

function overlayBubbleSprite(t: THREE.Texture, renderOrder: number): THREE.Sprite {
  const m = new THREE.SpriteMaterial({
    map: t,
    alphaTest: 0.5,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const s = new THREE.Sprite(m);
  s.center.set(0.5, 0);
  s.renderOrder = renderOrder;
  s.visible = false;
  return s;
}

/** Draw all visible speech, thought, and emote bubbles at full canvas resolution after PixelPipeline blit. */
export function renderBubbleOverlay(renderer: THREE.WebGLRenderer, width: number, height: number): void {
  if (!bubbleOverlayScene.children.some((c) => c.visible)) return;
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  if (bubbleOverlayCam.right !== w || bubbleOverlayCam.top !== h) {
    bubbleOverlayCam.left = 0;
    bubbleOverlayCam.right = w;
    bubbleOverlayCam.top = h;
    bubbleOverlayCam.bottom = 0;
    bubbleOverlayCam.updateProjectionMatrix();
  }
  renderer.clearDepth();
  renderer.render(bubbleOverlayScene, bubbleOverlayCam);
}

/** Emote bubble + optional thought line floating over a pet. */
export class EmoteBubble {
  readonly id = nextBubbleGroupId++;
  readonly ownerParent: THREE.Object3D;
  private emote: THREE.Sprite | null = null;
  private thought: THREE.Sprite | null = null;
  private emoteId: string | null = null;
  private thoughtText: string | null = null;
  private thoughtFontVer = -1;
  private maxLinePx = BUBBLE_MAX_LINE_PX;
  private suppressed = false;
  readonly lastAnchor = new THREE.Vector3();
  private offsetRtPx = 0;
  private sideRtPx = 0;
  private bobPx = 0;
  private hasAnchor = false;
  private t = Math.random() * 4;

  constructor(private readonly parent: THREE.Object3D, private readonly unit: number) {
    this.ownerParent = parent;
    void this.parent;
    void this.unit;
    activeClampBubbles.add(this);
  }

  setSuppressed(on: boolean): void {
    this.suppressed = on;
    if (on) {
      if (this.thought) this.thought.visible = false;
      if (this.emote) this.emote.visible = false;
    }
  }

  setMaxLinePx(px: number): void {
    if (px === this.maxLinePx) return;
    this.maxLinePx = px;
    if (this.thoughtText) this.paintThoughtSprite(this.thoughtText);
  }

  private paintThoughtSprite(text: string): void {
    if (this.thought) {
      this.thought.removeFromParent();
      this.thought.material.map?.dispose();
      this.thought.material.dispose();
    }
    this.thought = overlayBubbleSprite(nearestTexture(paintThought(text, this.maxLinePx)), 31);
    bubbleOverlayScene.add(this.thought);
    this.thoughtFontVer = getPixelFontVersion();
  }

  set(emote: EmoteId | null, thought: string | null): void {
    if (emote !== this.emoteId) {
      this.emote?.removeFromParent();
      this.emote?.material.dispose();
      this.emote = emote ? overlayBubbleSprite(tex(`emote:${emote}`, () => paintEmoteBubble(emote)), 30) : null;
      if (this.emote) bubbleOverlayScene.add(this.emote);
      this.emoteId = emote;
    }
    const text = thought && thought.trim() ? thought.trim().slice(0, 36) : null;
    if (text !== this.thoughtText) {
      if (text) {
        this.paintThoughtSprite(text);
      } else {
        if (this.thought) {
          this.thought.removeFromParent();
          this.thought.material.map?.dispose();
          this.thought.material.dispose();
        }
        this.thought = null;
        this.thoughtFontVer = -1;
      }
      this.thoughtText = text;
    }
  }

  /** `top` = top of the pet's body; `offsetPx` lifts it above other badges ("!"). */
  /** `sidePx` moves the bubble beside the head (e.g. when the "!" badge already sits on top). */
  update(dt: number, top: THREE.Vector3, reducedMotion: boolean, offsetPx = 0, sidePx = 0): void {
    this.t += dt;
    this.lastAnchor.copy(top);
    this.offsetRtPx = offsetPx;
    this.sideRtPx = sidePx;
    this.bobPx = reducedMotion ? 0 : Math.round(Math.sin(this.t * 2.6));
    this.hasAnchor = true;
    if (this.thoughtText && this.thoughtFontVer !== getPixelFontVersion()) {
      this.paintThoughtSprite(this.thoughtText);
    }
  }

  getOverlaySpec(): {
    ownerParent: THREE.Object3D;
    anchor: THREE.Vector3;
    offsetRtPx: number;
    sideRtPx: number;
    bobPx: number;
    emote: THREE.Sprite | null;
    thought: THREE.Sprite | null;
  } | null {
    if (this.suppressed || !this.hasAnchor || (!this.emote && !this.thought)) return null;
    return {
      ownerParent: this.ownerParent,
      anchor: this.lastAnchor,
      offsetRtPx: this.offsetRtPx,
      sideRtPx: this.sideRtPx,
      bobPx: this.bobPx,
      emote: this.emote,
      thought: this.thought,
    };
  }

  getClampSprites(): THREE.Sprite[] {
    const list: THREE.Sprite[] = [];
    if (this.emote && this.emote.visible) list.push(this.emote);
    if (this.thought && this.thought.visible) list.push(this.thought);
    return list;
  }

  get height(): number {
    const thoughtImg = this.thought?.material.map?.image as HTMLCanvasElement | undefined;
    return (this.emote ? 24 : 0) + (this.thought ? thoughtImg?.height ?? 28 : 0);
  }

  dispose(): void {
    activeClampBubbles.delete(this);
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
      const r = 0.85;
      const rawPts = [
        this.base.clone().add(new THREE.Vector3(r, 0, 0)),
        this.base.clone().add(new THREE.Vector3(0, 0, r * 0.75)),
        this.base.clone().add(new THREE.Vector3(-r, 0, 0)),
        this.base.clone(),
      ];
      if (activityLayout) {
        const L = activityLayout;
        const baseTile = worldToTile(this.base.x, this.base.z);
        const valid = rawPts.filter((pt) => {
          const t = worldToTile(pt.x, pt.z);
          if (!isWalkable(L, t.x, t.z)) return false;
          return findPath(L, baseTile, t).length > 0;
        });
        for (const pt of valid) pt.y = surfaceY(L, pt.x, pt.z);
        this.strollPts = valid.length >= 2 ? valid : [this.base.clone()];
      } else {
        this.strollPts = rawPts;
      }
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
        if (rm || this.strollPts.length < 2) break;
        const target = this.strollPts[this.strollIdx];
        const d = new THREE.Vector3(target.x - pos.x, 0, target.z - pos.z);
        const len = d.length();
        if (len < 0.05) this.strollIdx = (this.strollIdx + 1) % this.strollPts.length;
        else {
          d.multiplyScalar(Math.min(1, (dt * 0.9) / len));
          actor.group.position.add(d);
          if (activityLayout) actor.group.position.y = surfaceY(activityLayout, actor.group.position.x, actor.group.position.z);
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

/* ───────────────────────── ping-pong dialogue & screen clamping ───────────────────────── */

interface DialogueSlot {
  sprite: THREE.Sprite | null;
  text: string | null;
  fontVer: number;
  maxLinePx: number;
  lastSpeakerId: number | null;
  elapsed: number;
}

/**
 * Coordinates pet-to-pet alternating `dialogueLine` speech bubbles so paired pets
 * never speak simultaneously or overlap bubbles.
 */
export class DialogueCoordinator {
  private pets: readonly VillagePetInput[] = [];
  private slots = new Map<string, DialogueSlot>();

  constructor(
    private readonly parent: THREE.Object3D,
    private readonly unit: number,
    private readonly onSpeak?: (petId: number, species: string) => void
  ) {
    void this.unit;
  }

  setPets(pets: readonly VillagePetInput[]): void {
    this.pets = pets;
  }

  update(
    dt: number,
    getActor: (petId: number) => ActivityActor | null,
    isInside: (petId: number) => boolean,
    reducedMotion: boolean
  ): void {
    activeClampBubbles.forEach((b) => b.setSuppressed(false));
    const pairs = resolveChatPairs(this.pets);
    const activeKeys = new Set<string>();

    for (let pi = 0; pi < pairs.length; pi++) {
      const pair = pairs[pi];
      if (isInside(pair.a.id) || isInside(pair.b.id)) continue;
      const actorA = getActor(pair.a.id);
      const actorB = getActor(pair.b.id);
      if (!actorA || !actorB) continue;
      // Wait until friends have walked within conversation distance
      if (actorA.group.position.distanceTo(actorB.group.position) > 3.6) continue;

      activeKeys.add(pair.key);
      let slot = this.slots.get(pair.key);
      if (!slot) {
        slot = { sprite: null, text: null, fontVer: -1, maxLinePx: BUBBLE_MAX_LINE_PX, lastSpeakerId: null, elapsed: 0 };
        this.slots.set(pair.key, slot);
      }
      slot.elapsed += dt;

      // Suppress overlapping static emote/thought bubbles for both conversing friends
      const topA = actorA.getBodyWorld().top;
      const topB = actorB.getBodyWorld().top;
      const matchesAnchor = (a: THREE.Vector3, b: THREE.Vector3) => {
        const dx = a.x - b.x;
        const dz = a.z - b.z;
        return dx * dx + dz * dz < 0.09 && Math.abs(a.y - b.y) < 0.45;
      };
      activeClampBubbles.forEach((b) => {
        if (matchesAnchor(b.lastAnchor, topA) || matchesAnchor(b.lastAnchor, topB)) {
          b.setSuppressed(true);
        }
      });

      const speaker = selectActiveSpeaker(pair, slot.elapsed);
      if (!speaker) {
        if (slot.sprite) {
          slot.sprite.visible = false;
          const meta = activeDialogueBubbles.get(slot.sprite);
          if (meta) meta.active = false;
        }
        slot.lastSpeakerId = null;
        actorA.setPose("idle");
        actorB.setPose("idle");
        continue;
      }

      const listener = speaker.id === pair.a.id ? pair.b : pair.a;
      const speakerActor = speaker.id === pair.a.id ? actorA : actorB;
      const listenerActor = speaker.id === pair.a.id ? actorB : actorA;

      const fallbackPool = speaker.id === pair.a.id ? FALLBACK_CHAT_A : FALLBACK_CHAT_B;
      const line = sanitizePetLine(
        speaker.activity?.dialogueLine ?? speaker.activity?.thought,
        fallbackPool[(Math.floor(slot.elapsed / DIALOGUE_CYCLE_SEC) + pi) % fallbackPool.length]
      );

      const fontVer = getPixelFontVersion();
      if (line !== slot.text || slot.fontVer !== fontVer || !slot.sprite) {
        if (slot.sprite) {
          activeDialogueBubbles.delete(slot.sprite);
          slot.sprite.removeFromParent();
          slot.sprite.material.map?.dispose();
          slot.sprite.material.dispose();
        }
        const curSlot = slot;
        const lineForSlot = line;
        const sprite = overlayBubbleSprite(nearestTexture(paintDialogueBubble(line, curSlot.maxLinePx)), 32);
        bubbleOverlayScene.add(sprite);
        activeDialogueBubbles.set(sprite, {
          id: nextBubbleGroupId++,
          ownerParent: this.parent,
          anchorWorld: new THREE.Vector3(),
          liftRtPx: 6,
          bobPx: 0,
          active: true,
          setMaxLinePx(px: number) {
            if (px === curSlot.maxLinePx || !curSlot.sprite) return;
            curSlot.maxLinePx = px;
            curSlot.sprite.material.map?.dispose();
            curSlot.sprite.material.map = nearestTexture(paintDialogueBubble(lineForSlot, px));
            curSlot.sprite.material.needsUpdate = true;
          },
        });
        slot.sprite = sprite;
        slot.text = line;
        slot.fontVer = fontVer;
      }

      if (slot.lastSpeakerId !== speaker.id) {
        slot.lastSpeakerId = speaker.id;
        this.onSpeak?.(speaker.id, speaker.species);
      }

      speakerActor.setPose("talk");
      listenerActor.setPose("idle");
      speakerActor.faceToward(listenerActor.group.position.x, listenerActor.group.position.z);
      listenerActor.faceToward(speakerActor.group.position.x, speakerActor.group.position.z);

      const top = speakerActor.getBodyWorld().top;
      const bobPx = reducedMotion ? 0 : Math.round(Math.sin(slot.elapsed * 3.0));
      const meta = activeDialogueBubbles.get(slot.sprite);
      if (meta) {
        meta.active = true;
        meta.anchorWorld.copy(top);
        meta.liftRtPx = speaker.hasUnread ? 26 : 8;
        meta.bobPx = bobPx;
      }
    }

    // Dispose stale dialogue slots
    for (const [key, slot] of this.slots) {
      if (!activeKeys.has(key)) {
        if (slot.sprite) {
          activeDialogueBubbles.delete(slot.sprite);
          slot.sprite.removeFromParent();
          slot.sprite.material.map?.dispose();
          slot.sprite.material.dispose();
        }
        this.slots.delete(key);
      }
    }
  }

  dispose(): void {
    for (const slot of this.slots.values()) {
      if (slot.sprite) {
        activeDialogueBubbles.delete(slot.sprite);
        slot.sprite.removeFromParent();
        slot.sprite.material.map?.dispose();
        slot.sprite.material.dispose();
      }
    }
    this.slots.clear();
  }
}

const tmpProj = new THREE.Vector3();

interface OverlayPlacement {
  sp: THREE.Sprite;
  cx: number;
  by: number;
  w: number;
  h: number;
  z: number;
}

/** Project, wrap, clamp, and de-overlap active speech/thought/emote bubbles in full-resolution screen CSS space. */
export function clampBubblesToViewport(
  camera: THREE.Camera,
  pipe: PixelPipeline,
  width: number,
  height: number,
  insets: { top: number; right: number; bottom: number; left: number },
  dpr: number,
  chimneys: readonly THREE.Vector3[],
  activeScene?: THREE.Scene
): void {
  for (const child of bubbleOverlayScene.children) child.visible = false;

  const bubbleScale = computeBubblePixelScale(dpr);
  const cssPerRtPx = pipe.k / Math.max(1e-5, dpr);
  const clampInsets = insets.right > 0 ? { ...insets, right: insets.right + 14 } : insets;
  const availWidthCss = Math.max(120, width - clampInsets.left - clampInsets.right - 20);
  const targetMaxLinePx = computeBubbleMaxLinePx(availWidthCss, bubbleScale);

  const chimneyCss: { x: number; y: number }[] = [];
  for (const ch of chimneys) {
    tmpProj.set(ch.x + 0.15, ch.y + 0.55, ch.z).project(camera);
    if (tmpProj.z <= 1) chimneyCss.push(pipe.ndcToCss(tmpProj.x, tmpProj.y, dpr));
  }

  const pushChimney = (box: BubbleLayoutBox, items: OverlayPlacement[]) => {
    const cxMid = (box.left + box.right) / 2;
    for (const c of chimneyCss) {
      const overlapX = box.right > c.x - 20 && box.left < c.x + 28;
      const overlapY = box.bottom > c.y - 42 && box.top < c.y + 10;
      if (overlapX && overlapY) {
        const pushDx = cxMid < c.x ? c.x - 22 - box.right : c.x + 30 - box.left;
        box.left += pushDx;
        box.right += pushDx;
        for (const it of items) it.cx += pushDx;
      }
    }
  };

  const projected: { items: OverlayPlacement[]; box: BubbleLayoutBox }[] = [];

  activeClampBubbles.forEach((b) => {
    const spec = b.getOverlaySpec();
    if (!spec) return;
    if (activeScene && sceneRootOf(spec.ownerParent) !== activeScene) return;
    b.setMaxLinePx(targetMaxLinePx);
    const live = b.getOverlaySpec();
    if (!live) return;

    tmpProj.copy(live.anchor).project(camera);
    if (tmpProj.z > 1) return;
    const anchorCss = pipe.ndcToCss(tmpProj.x, tmpProj.y, dpr);
    if (anchorCss.x < -80 || anchorCss.x > width + 80 || anchorCss.y < -60 || anchorCss.y > height + 100) return;

    const sideCss = live.sideRtPx * cssPerRtPx;
    const baseCssY = anchorCss.y - (4 + live.offsetRtPx) * cssPerRtPx;
    const items: OverlayPlacement[] = [];
    let emoteH = 0;

    if (live.emote) {
      const img = live.emote.material.map?.image as { width?: number; height?: number } | undefined;
      if (img?.width && img?.height) {
        const w = img.width * bubbleScale;
        const h = img.height * bubbleScale;
        emoteH = h;
        items.push({
          sp: live.emote,
          cx: anchorCss.x + sideCss,
          by: baseCssY - live.bobPx * bubbleScale,
          w,
          h,
          z: 0,
        });
      }
    }
    if (live.thought) {
      const img = live.thought.material.map?.image as { width?: number; height?: number } | undefined;
      if (img?.width && img?.height) {
        const w = img.width * bubbleScale;
        const h = img.height * bubbleScale;
        const stackedBy = baseCssY - (emoteH > 0 ? emoteH + 4 * bubbleScale : 0);
        const by = live.sideRtPx > 0 ? Math.min(anchorCss.y - 22 * cssPerRtPx, stackedBy) : stackedBy;
        items.push({
          sp: live.thought,
          cx: anchorCss.x + sideCss,
          by,
          w,
          h,
          z: 1,
        });
      }
    }
    if (!items.length) return;

    let minL = Infinity;
    let maxR = -Infinity;
    let minT = Infinity;
    let maxB = -Infinity;
    for (const it of items) {
      minL = Math.min(minL, it.cx - it.w / 2);
      maxR = Math.max(maxR, it.cx + it.w / 2);
      minT = Math.min(minT, it.by - it.h);
      maxB = Math.max(maxB, it.by);
    }
    const box: BubbleLayoutBox = { id: b.id, priority: 1, left: minL, right: maxR, top: minT, bottom: maxB };
    pushChimney(box, items);
    projected.push({ items, box });
  });

  activeDialogueBubbles.forEach((meta, sp) => {
    if (!meta.active) return;
    if (activeScene && sceneRootOf(meta.ownerParent) !== activeScene) return;
    meta.setMaxLinePx(targetMaxLinePx);

    tmpProj.copy(meta.anchorWorld).project(camera);
    if (tmpProj.z > 1) return;
    const anchorCss = pipe.ndcToCss(tmpProj.x, tmpProj.y, dpr);
    if (anchorCss.x < -80 || anchorCss.x > width + 80 || anchorCss.y < -60 || anchorCss.y > height + 100) return;

    const img = sp.material.map?.image as { width?: number; height?: number } | undefined;
    if (!img?.width || !img?.height) return;
    const w = img.width * bubbleScale;
    const h = img.height * bubbleScale;
    const cx = anchorCss.x;
    const by = anchorCss.y - meta.liftRtPx * cssPerRtPx - meta.bobPx * bubbleScale;
    const items: OverlayPlacement[] = [{ sp, cx, by, w, h, z: 2 }];
    const box: BubbleLayoutBox = {
      id: meta.id,
      priority: 2,
      left: cx - w / 2,
      right: cx + w / 2,
      top: by - h,
      bottom: by,
    };
    pushChimney(box, items);
    projected.push({ items, box });
  });

  if (!projected.length) return;

  const shifts = resolveBubbleOverlaps(
    projected.map((p) => p.box),
    { width, height },
    clampInsets,
    { margin: 10, gap: 6 }
  );
  for (let i = 0; i < projected.length; i++) {
    const { items } = projected[i];
    const { dx, dy } = shifts[i];
    for (const it of items) {
      const snapCx = Math.round((it.cx + dx) * dpr) / dpr;
      const snapBy = Math.round((it.by + dy) * dpr) / dpr;
      it.sp.scale.set(it.w, it.h, 1);
      it.sp.position.set(snapCx, height - snapBy, it.z);
      it.sp.visible = true;
    }
  }
}
