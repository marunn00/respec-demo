/**
 * Layout helpers for the small chat popover window opened by clicking a pet.
 */
const OVERLAP_PX = 40;
const TOGGLE_WINDOW_MS = 400;

function clamp(v, lo, hi) {
  if (hi < lo) return lo;
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Places the popover beside the pet window: left side by default (pets live
 * near the right edge), flipping right when it would leave the work area.
 * Bottom edges align so the popover "grows" from the pet.
 */
function computePopoverBounds(petBounds, workArea, size) {
  const width = size.width;
  const height = size.height;
  let x = petBounds.x - width + OVERLAP_PX;
  if (x < workArea.x) {
    x = petBounds.x + petBounds.width - OVERLAP_PX;
  }
  x = clamp(x, workArea.x, workArea.x + workArea.width - width);
  const y = clamp(
    petBounds.y + petBounds.height - height,
    workArea.y,
    workArea.y + workArea.height - height
  );
  return { x: Math.round(x), y: Math.round(y), width, height };
}

/**
 * Clicking a pet focuses its window, which blurs (and hides) the popover just
 * before the click handler runs. Treat that sequence as "toggle closed".
 */
function shouldTogglePopoverClosed(last, petId, now) {
  if (!last || last.lastPetId == null || !last.hiddenAt) return false;
  return Number(last.lastPetId) === Number(petId) && now - last.hiddenAt < TOGGLE_WINDOW_MS;
}

module.exports = { computePopoverBounds, shouldTogglePopoverClosed };
