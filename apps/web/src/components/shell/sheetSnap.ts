/** Pure snap + spring math for BottomSheet (spec §6.4/§6.5). Fractions are of the host height. */

export const DEFAULT_SNAPS = [0.35, 0.6, 0.92] as const;
export const SPRING_STIFFNESS = 400;
export const SPRING_DAMPING = 36;
/** px per ms. Faster than this counts as a flick. */
export const FLICK_VELOCITY = 0.5;

export interface SnapInput {
  /** Snap the sheet was resting at when the drag started. */
  current: number;
  /** Drag distance in px; positive = downward. */
  dragPx: number;
  /** Release velocity in px/ms; positive = downward. */
  velocity: number;
  viewportH: number;
  snaps?: readonly number[];
}

export function resolveSnapAfterDrag(input: SnapInput): number | "close" {
  const snaps = [...(input.snaps ?? DEFAULT_SNAPS)].sort((a, b) => a - b);
  const vh = Math.max(1, input.viewportH);
  const projected = input.current - input.dragPx / vh;
  const lowest = snaps[0];

  if (Math.abs(input.velocity) >= FLICK_VELOCITY) {
    const idx = nearestIndex(snaps, input.current);
    if (input.velocity > 0) {
      return idx === 0 ? "close" : snaps[idx - 1];
    }
    return snaps[Math.min(snaps.length - 1, idx + 1)];
  }

  if (projected < lowest * 0.55) return "close";
  return snaps[nearestIndex(snaps, projected)];
}

function nearestIndex(snaps: number[], value: number): number {
  let best = 0;
  for (let i = 1; i < snaps.length; i += 1) {
    if (Math.abs(snaps[i] - value) < Math.abs(snaps[best] - value)) best = i;
  }
  return best;
}

/** translateY for a sheet whose full height is maxSnap*viewportH, resting at `snap`. */
export function sheetOffsetPx(snap: number, maxSnap: number, viewportH: number): number {
  return Math.max(0, (maxSnap - snap) * viewportH);
}

export interface SpringState {
  x: number;
  v: number;
}

/** One semi-implicit Euler step of a unit-mass damped spring toward `target`. */
export function springStep(
  s: SpringState,
  target: number,
  dt: number,
  stiffness = SPRING_STIFFNESS,
  damping = SPRING_DAMPING
): SpringState {
  const a = -stiffness * (s.x - target) - damping * s.v;
  const v = s.v + a * dt;
  return { x: s.x + v * dt, v };
}

/** Width breakpoint (px) where overlay sheets switch from mobile bottom sheets to side panels (matches layout.css). */
export const SIDE_SHEET_MIN_WIDTH = 600;

export function isSideSheetViewport(width: number): boolean {
  return width >= SIDE_SHEET_MIN_WIDTH;
}

export function resolveInitialSnap(input: {
  viewportWidth: number;
  snaps?: readonly number[];
  initialSnap?: number;
}): number {
  const sorted = [...(input.snaps ?? DEFAULT_SNAPS)].sort((a, b) => a - b);
  if (isSideSheetViewport(input.viewportWidth)) {
    return sorted[sorted.length - 1];
  }
  return input.initialSnap ?? sorted[0];
}
