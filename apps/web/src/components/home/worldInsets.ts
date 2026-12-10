/**
 * How much of the full-bleed world each floating piece of chrome covers (CSS px from each edge).
 * Used to tell the engine where to frame the island (setViewportInsets) and to keep the action ring
 * inside the uncovered area.
 */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

const GAP = 8;

/**
 * Pure: given the viewport and the boxes of visible chrome, return the bands they cover.
 * A box hugging the left/right edge (narrower than half the screen) covers a side band; a box hugging
 * the top/bottom covers a horizontal band.
 */
export function insetsFromBoxes(w: number, h: number, boxes: Box[]): Insets {
  const out: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  for (const b of boxes) {
    if (b.width <= 0 || b.height <= 0) continue;
    // boxes hugging a side edge (rail, dock, panel) cover a side band: either portrait-shaped,
    // or tall enough to span most of the height (the inbox split view is wider than it is tall)
    const sideShaped = (b.height > b.width || b.height > h * 0.6) && b.width < w * 0.75;
    if (sideShaped && b.left < w * 0.15) {
      out.left = Math.max(out.left, b.right + GAP);
    } else if (sideShaped && b.right > w * 0.85) {
      out.right = Math.max(out.right, w - b.left + GAP);
    } else {
      const cy = b.top + b.height / 2;
      if (cy < h / 2) out.top = Math.max(out.top, b.bottom + GAP);
      else out.bottom = Math.max(out.bottom, h - b.top + GAP);
    }
  }
  // never leave the world less than ~28% of the width or 35% of the height
  out.left = Math.min(out.left, w * 0.3);
  out.right = Math.min(out.right, w * 0.72);
  out.top = Math.min(out.top, h * 0.3);
  out.bottom = Math.min(out.bottom, h * 0.35);
  return out;
}

function visibleBox(el: Element | null): Box | null {
  if (!el) return null;
  const cs = window.getComputedStyle(el);
  if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) < 0.5) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return null;
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}

let cache: { at: number; value: Insets } | null = null;

/** Reads the floating chrome currently on screen (cached 200 ms). Call outside render (effects / rAF). */
export function measureWorldInsets(fresh = false): Insets {
  const t = performance.now();
  if (!fresh && cache && t - cache.at < 200) return cache.value;
  const value = readInsets();
  cache = { at: t, value };
  return value;
}

/** True when a fixed overlay occupies a side slice rather than full viewport width. */
export function isPartialWidthBox(box: Box | null, viewportWidth: number): box is Box {
  return Boolean(box && box.width < viewportWidth * 0.9);
}

function readInsets(): Insets {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const desktopOrPanel = (el: Element | null) => {
    const b = visibleBox(el);
    // the column is chrome only when it floats as a panel (not full-screen on phones)
    return isPartialWidthBox(b, w) ? b : null;
  };
  const boxes = [
    visibleBox(document.querySelector(".rs-tabbar")),
    desktopOrPanel(document.querySelector(".rs-column")),
    desktopOrPanel(document.querySelector(".rs-overlay .rs-sheet")),
    visibleBox(document.querySelector(".rs-home__hud .rs-home-head")),
    visibleBox(document.querySelector(".rs-home__hud .rs-home__dock")),
    visibleBox(document.querySelector(".rs-radio")),
    visibleBox(document.querySelector(".rs-room__bar")),
    visibleBox(document.querySelector(".rs-room__bottom")),
  ].filter((b): b is Box => Boolean(b));
  return insetsFromBoxes(w, h, boxes);
}
