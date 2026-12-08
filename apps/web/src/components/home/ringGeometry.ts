/**
 * Action-ring geometry (UX spec §6.5). Pure so it can be tested.
 * 1. Full ring around the pet's body centre, radius = sprite radius + 28 (min 72).
 * 2. If that does not fit the safe area, the whole ring shifts inward and widens so no button covers the sprite.
 * 3. If it still does not fit (pet at the very edge), the buttons fan out on a half ring facing into the screen
 *    (spec: "팬 불가면 링을 반원으로"). Button order stays clockwise: 대화 → 주 기록 → 더보기 → 방.
 */

export const RING_BUTTON = 52;
export const RING_GAP = 28;
export const RING_MIN_RADIUS = 72;
export const DEFAULT_PET_RADIUS = 40;
const HALF = RING_BUTTON / 2;
const LABEL_ABOVE = 24; // the top button's label sits above it
const TAG_H = 60; // the name tag under the bottom button

export interface RingAnchor {
  x: number;
  y: number;
  radius?: number;
}

export interface RingBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface RingLayout {
  cx: number;
  cy: number;
  r: number;
  petRadius: number;
  buttons: { x: number; y: number }[];
  tag: { x: number; y: number };
  mode: "ring" | "shifted" | "arc";
  shifted: boolean;
}

type Pt = { x: number; y: number };

function polar(cx: number, cy: number, r: number, deg: number): Pt {
  const rad = (deg * Math.PI) / 180;
  return { x: cx + Math.sin(rad) * r, y: cy - Math.cos(rad) * r };
}

/** Does a button (circle) overlap the pet's sprite box (square of half-size petRadius around the anchor)? */
export function buttonHitsSprite(button: Pt, anchor: RingAnchor, petRadius: number): boolean {
  const dx = Math.max(Math.abs(button.x - anchor.x) - petRadius, 0);
  const dy = Math.max(Math.abs(button.y - anchor.y) - petRadius, 0);
  return dx * dx + dy * dy < HALF * HALF;
}

function buttonInside(b: Pt, bounds: RingBounds): boolean {
  return b.x - HALF >= bounds.left && b.x + HALF <= bounds.right && b.y - HALF >= bounds.top && b.y + HALF <= bounds.bottom;
}

function clamp(v: number, lo: number, hi: number) {
  if (lo > hi) return (lo + hi) / 2;
  return Math.max(lo, Math.min(hi, v));
}

function fits(buttons: Pt[], anchor: RingAnchor, petRadius: number, bounds: RingBounds) {
  return buttons.every((b) => buttonInside(b, bounds) && !buttonHitsSprite(b, anchor, petRadius));
}

export function layoutRing(anchor: RingAnchor, bounds: RingBounds): RingLayout {
  const petRadius = anchor.radius && anchor.radius > 0 ? anchor.radius : DEFAULT_PET_RADIUS;
  const base = Math.max(RING_MIN_RADIUS, petRadius + RING_GAP);
  const full = (r: number, cx: number, cy: number) => [0, 90, 180, 270].map((d) => polar(cx, cy, r, d));
  const finish = (cx: number, cy: number, r: number, buttons: Pt[], mode: RingLayout["mode"]): RingLayout => {
    const lowest = Math.max(...buttons.map((b) => b.y));
    return {
      cx,
      cy,
      r,
      petRadius,
      buttons,
      tag: { x: clamp(anchor.x, bounds.left + 70, bounds.right - 70), y: Math.min(lowest + HALF + 26, bounds.bottom + TAG_H - 30) },
      mode,
      shifted: mode !== "ring",
    };
  };

  // 1) centred full ring
  const centred = full(base, anchor.x, anchor.y);
  const topRoom = anchor.y - base - HALF - LABEL_ABOVE >= bounds.top;
  const bottomRoom = anchor.y + base + HALF + TAG_H <= bounds.bottom;
  if (fits(centred, anchor, petRadius, bounds) && topRoom && bottomRoom) {
    return finish(anchor.x, anchor.y, base, centred, "ring");
  }

  // 2) shifted + widened full ring
  for (let r = base; r <= base + 48; r += 4) {
    const cx = clamp(anchor.x, bounds.left + r + HALF, bounds.right - r - HALF);
    const cy = clamp(anchor.y, bounds.top + r + HALF + LABEL_ABOVE, bounds.bottom - r - HALF - TAG_H);
    const b = full(r, cx, cy);
    if (fits(b, anchor, petRadius, bounds)) return finish(cx, cy, r, b, "shifted");
  }

  // 3) half ring around the pet, opening toward the middle of the safe area
  const midX = (bounds.left + bounds.right) / 2;
  const midY = (bounds.top + bounds.bottom) / 2;
  const facing = (Math.atan2(midX - anchor.x, -(midY - anchor.y)) * 180) / Math.PI;
  for (let r = base; r <= base + 60; r += 4) {
    for (const turn of [0, -30, 30, -60, 60]) {
      const f = facing + turn;
      const b = [-90, -30, 30, 90].map((o) => polar(anchor.x, anchor.y, r, f + o));
      if (fits(b, anchor, petRadius, bounds)) return finish(anchor.x, anchor.y, r, b, "arc");
    }
  }

  // nothing fits (tiny viewport): clamp a full ring, accept the overlap
  const cx = clamp(anchor.x, bounds.left + base + HALF, bounds.right - base - HALF);
  const cy = clamp(anchor.y, bounds.top + base + HALF, bounds.bottom - base - HALF);
  return finish(cx, cy, base, full(base, cx, cy), "shifted");
}
