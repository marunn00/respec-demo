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
  return t % period < period / 2 ? 0 : 1;
}
