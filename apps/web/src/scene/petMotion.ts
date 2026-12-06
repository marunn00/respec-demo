/**
 * Pure helpers for pet sprite motion: 8-way facing with hysteresis, the turn "squash"
 * transition, and pixel-quantised bobbing. No three.js / DOM so they are unit-testable.
 */
import type { Facing8 } from "@respec/pixel-engine";

/** Index 0..7 clockwise from front (toward the camera), 45° apart, positive = screen-right. */
export const FACING8_ORDER: readonly Facing8[] = [
  "front",
  "front_right",
  "right",
  "back_right",
  "back",
  "back_left",
  "left",
  "front_left",
];

const STEP = Math.PI / 4;
const HYSTERESIS = (10 * Math.PI) / 180;

/** Camera-relative heading in (−π, π]: 0 = facing the camera, +π/2 = facing screen-right. */
export function relativeYaw(petYaw: number, cameraYaw: number): number {
  const dotFront = Math.sin(petYaw) * Math.sin(cameraYaw) + Math.cos(petYaw) * Math.cos(cameraYaw);
  const dotRight = Math.sin(petYaw) * Math.cos(cameraYaw) - Math.cos(petYaw) * Math.sin(cameraYaw);
  return Math.atan2(dotRight, dotFront);
}

function wrap(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * 8-way facing: index = round(rel / 45°) mod 8, but the current facing is kept until the
 * heading leaves its sector by more than 10° (no flicker on diagonals).
 */
export function resolveFacing8(rel: number, current: Facing8 | null = null): Facing8 {
  if (current) {
    const ci = FACING8_ORDER.indexOf(current);
    if (ci >= 0 && Math.abs(wrap(rel - ci * STEP)) <= STEP / 2 + HYSTERESIS) return current;
  }
  const idx = ((Math.round(rel / STEP) % 8) + 8) % 8;
  return FACING8_ORDER[idx];
}

/** Collapse an 8-way facing to the classic 4 (for species without 3/4 art). */
export function toFacing4(f: Facing8): "front" | "back" | "left" | "right" {
  if (f === "front_left" || f === "front_right") return f === "front_left" ? "left" : "right";
  if (f === "back_left" || f === "back_right") return f === "back_left" ? "left" : "right";
  return f;
}

/** Turn transition: squash to 0.6 width over 80 ms, swap the frame, expand over 80 ms. */
export const TURN_HALF_SEC = 0.08;
export const TURN_MIN_SCALE = 0.6;

export function turnScaleAt(t: number): { scaleX: number; swapped: boolean; done: boolean } {
  if (t <= 0) return { scaleX: 1, swapped: false, done: false };
  if (t < TURN_HALF_SEC) return { scaleX: 1 - (1 - TURN_MIN_SCALE) * (t / TURN_HALF_SEC), swapped: false, done: false };
  if (t < 2 * TURN_HALF_SEC) return { scaleX: TURN_MIN_SCALE + (1 - TURN_MIN_SCALE) * ((t - TURN_HALF_SEC) / TURN_HALF_SEC), swapped: true, done: false };
  return { scaleX: 1, swapped: true, done: true };
}

/** Quantise a vertical offset to whole sprite pixels. */
export function snapToPixels(v: number, pixel: number): number {
  return Math.round(v / pixel) * pixel;
}

/** Idle breathing: 1 sprite pixel up for 1.2 s, down for 1.2 s. */
export function breathOffset(t: number, period = 2.4): 0 | 1 {
  const m = ((t % period) + period) % period;
  return m < period / 2 ? 0 : 1;
}

/** Whole-pixel torso squash/stretch cycle for idle breathing (0 at t=0 for crisp rest alignment). */
export function idleBreathSquash(t: number, period = 2.4): -1 | 0 | 1 {
  const m = ((t % period) + period) % period;
  if (m >= 0.2 && m < 0.65) return -1;
  if (m >= 1.2 && m < 1.75) return 1;
  return 0;
}

/** Slow chest rise during sleep: 0..1.6 s flat, 1.6..2.7 s chest inhale (+1), 2.7..3.1 s head settle (+1). */
export function sleepChestRise(t: number, period = 3.6): { squash: 0 | 1; wobY: 0 | 1 } {
  const m = ((t % period) + period) % period;
  if (m < 1.6) return { squash: 0, wobY: 0 };
  if (m < 2.7) return { squash: 1, wobY: 0 };
  if (m < 3.1) return { squash: 0, wobY: 1 };
  return { squash: 0, wobY: 0 };
}

/** 280 ms whole-pixel rebound after walking down stairs or hopping off furniture. */
export function landingBounceAt(elapsed: number): {
  liftPx: number;
  squash: -1 | 0 | 1;
  wobY: -1 | 0 | 1;
  done: boolean;
} {
  if (elapsed < 0) return { liftPx: 0, squash: 0, wobY: 0, done: false };
  if (elapsed < 0.09) return { liftPx: 0, squash: -1, wobY: -1, done: false };
  if (elapsed < 0.15) return { liftPx: 2, squash: 1, wobY: 0, done: false };
  if (elapsed < 0.21) return { liftPx: 1, squash: 0, wobY: 1, done: false };
  if (elapsed < 0.28) return { liftPx: 0, squash: -1, wobY: 0, done: false };
  return { liftPx: 0, squash: 0, wobY: 0, done: true };
}

/** Subtle rim aura intensity for high-bond pets (bond 7–10), static under reduced motion. */
export function computeBondGlow(
  bondLevel: number,
  t: number,
  happy: boolean,
  reducedMotion: boolean
): number {
  if (bondLevel < 7) return 0;
  const tier = Math.min(1, (bondLevel - 6) / 4);
  const base = 0.1 + 0.1 * tier;
  if (reducedMotion) return base;
  return Math.max(0.06, Math.min(0.38, base + 0.04 * Math.sin(t * 1.8) + (happy ? 0.14 : 0)));
}

/* ───────────────────────── motion volume (pixel deformations) ───────────────────────── */

/**
 * Whole-pixel sprite deformations, applied in the sprite shader as row/column remaps so the
 * art stays on its pixel grid:
 *  shear  – px the top row shifts sideways (walk lean into the direction of travel)
 *  squash – +1 stretch / −1 squash of the body height (steps, hop anticipation/landing)
 *  wobX/wobY – px offset of the top rows (ears, crest, halo) lagging half a beat behind the body
 */
export interface MotionDeform {
  shear: number;
  squash: -1 | 0 | 1;
  wobX: number;
  wobY: number;
}

export const NO_DEFORM: MotionDeform = { shear: 0, squash: 0, wobX: 0, wobY: 0 };

export interface MotionDeformInput {
  state: "idle" | "walk" | "talk" | "happy" | "rest";
  frameIndex: number;
  /** happy-hop phase (radians, |sin| = hop height) */
  hopPhase: number;
  /** camera-relative heading (relativeYaw): + = moving toward screen-right */
  rel: number;
  /** seconds, for idle breathing lag */
  t: number;
  reducedMotion: boolean;
  /** eating/drinking nod amount (0..1); dips head & gently squashes in whole pixels */
  nod?: number;
  /** external squash override (-1..1), e.g. gentle bounce compression */
  squash?: -1 | 0 | 1;
  /** tap reaction curious head tilt direction (-1 | 0 | 1) */
  tilt?: -1 | 0 | 1;
  /** stair/furniture landing bounce squash & lag */
  landSquash?: -1 | 0 | 1;
  landWobY?: -1 | 0 | 1;
  /** true when perched on a chair/bed/rug */
  seated?: boolean;
}

/** Mutates `out` with whole-pixel sprite deformations without allocating. */
export function writeMotionDeform(o: MotionDeformInput, out: MotionDeform): MotionDeform {
  out.shear = 0;
  out.squash = 0;
  out.wobX = 0;
  out.wobY = 0;
  if (o.reducedMotion) return out;
  if (o.state === "walk") {
    const side = Math.sin(o.rel);
    const lean = side > 0.35 ? 1 : side < -0.35 ? -1 : 0;
    // contact frames (0, 2) squash a pixel; passing frames (1, 3) are already bobbed up
    const contact = o.frameIndex % 2 === 0;
    // ears/top trail the body: one pixel behind the lean on contact frames
    out.shear = lean;
    out.squash = contact ? -1 : 0;
    out.wobX = contact ? -lean : 0;
    out.wobY = 0;
  } else if (o.state === "happy") {
    const h = Math.abs(Math.sin(o.hopPhase));
    // anticipation & landing: squash near the ground; stretch through the apex
    const squash: -1 | 0 | 1 = h < 0.3 ? -1 : h > 0.75 ? 1 : 0;
    // top rows lag: still down while the body rises, still up while it falls
    const rising = Math.cos(o.hopPhase) * Math.sin(o.hopPhase) > 0;
    out.squash = squash;
    out.wobY = h > 0.3 && h < 0.75 ? (rising ? -1 : 1) : 0;
  } else if (o.state === "idle") {
    if (o.seated) {
      out.squash = (((o.t % 2.4) + 2.4) % 2.4) > 1.2 ? 0 : -1;
      out.wobY = 0;
    } else {
      // breathing compresses/expands torso subtly while crown follows half a beat (0.6 s) later
      out.squash = idleBreathSquash(o.t);
      const lag = breathOffset(o.t) - breathOffset(o.t - 0.6);
      out.wobY = -lag;
    }
  } else if (o.state === "rest") {
    const chest = sleepChestRise(o.t);
    out.squash = chest.squash;
    out.wobY = chest.wobY;
  }

  if (o.nod && o.nod > 0.25) {
    // nod pulls top rows down 1–2 px and lightly compresses torso by 1 px
    const dip = o.nod > 0.65 ? -2 : -1;
    out.wobY += dip;
    out.squash = -1;
  } else if (o.squash !== undefined && o.state !== "happy" && o.state !== "walk") {
    out.squash = o.squash;
  }

  if (o.tilt) {
    out.shear = o.tilt;
    out.wobX = o.tilt;
    out.wobY = Math.max(-2, out.wobY - 1);
  }
  if (o.landSquash) out.squash = o.landSquash;
  if (o.landWobY) out.wobY = o.landWobY;

  return out;
}

export function motionDeform(o: MotionDeformInput): MotionDeform {
  if (o.reducedMotion) return NO_DEFORM;
  const out: MotionDeform = { shear: 0, squash: 0, wobX: 0, wobY: 0 };
  return writeMotionDeform(o, out);
}

/**
 * Sub-pixel offset (in world units, along a screen axis) that puts a sprite edge exactly on
 * an RT pixel boundary, so 1 sprite px = 1 RT px samples cleanly (no half-pixel shimmer).
 * `coord` = position projected on the axis, `texel` = world size of an RT px, `odd` = the RT
 * has an odd pixel count on that axis (boundaries then sit at half texels from the camera axis).
 */
export function pixelAlignOffset(coord: number, texel: number, odd: boolean): number {
  const phase = odd ? texel / 2 : 0;
  const snapped = Math.round((coord - phase) / texel) * texel + phase;
  return snapped - coord;
}
