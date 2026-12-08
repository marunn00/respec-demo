/**
 * Pure bookkeeping for which pets are summoned onto the desktop.
 * Mirrors MAX_DESKTOP_PETS in apps/web/src/lib/contracts.ts (spec §10.2).
 * `pets` is ordered oldest-first so eviction always drops the earliest summon.
 */
const MAX_DESKTOP_PETS = 2;

function toPetId(raw) {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function createDesktopPetSet(initialIds = []) {
  const pets = [];
  for (const raw of Array.isArray(initialIds) ? initialIds : []) {
    const id = toPetId(raw);
    if (id !== null && !pets.includes(id)) pets.push(id);
  }
  return { pets };
}

/**
 * Accepts either `{ petId, isOnDesktop }` or a raw SSE `desktop_toggled`
 * event (`{ petId, payload: { isOnDesktop } }`). Returns null when invalid.
 */
function normalizeSummonEvent(event) {
  if (!event || typeof event !== "object") return null;
  const petId = toPetId(event.petId);
  if (petId === null) return null;
  let isOnDesktop = event.isOnDesktop;
  if (typeof isOnDesktop !== "boolean" && event.payload && typeof event.payload === "object") {
    isOnDesktop = event.payload.isOnDesktop;
  }
  if (typeof isOnDesktop !== "boolean") return null;
  return { petId, isOnDesktop };
}

/**
 * Applies one summon/dismiss event. Returns a new `{ pets, evicted }` without
 * mutating `state`; `evicted` lists pets dropped because the cap was exceeded.
 */
function applySummon(state, event, max = MAX_DESKTOP_PETS) {
  const current = createDesktopPetSet(state && state.pets).pets;
  const cap = Number.isInteger(max) && max > 0 ? max : MAX_DESKTOP_PETS;
  const ev = normalizeSummonEvent(event);
  if (!ev) return { pets: current, evicted: [] };

  if (!ev.isOnDesktop) {
    return { pets: current.filter((id) => id !== ev.petId), evicted: [] };
  }

  if (current.includes(ev.petId)) {
    return { pets: current, evicted: [] };
  }

  const next = [...current, ev.petId];
  const overflow = Math.max(0, next.length - cap);
  return { pets: next.slice(overflow), evicted: next.slice(0, overflow) };
}

/**
 * Builds tray submenu rows for "펫 부르기 ▸ (my pets)".
 */
function buildSummonMenuItems(pets, summonedIds) {
  if (!Array.isArray(pets)) return [];
  const on = new Set((summonedIds || []).map(Number));
  return pets
    .filter((p) => p && toPetId(p.id) !== null)
    .map((p) => {
      const id = toPetId(p.id);
      const name = typeof p.name === "string" && p.name.trim() ? p.name.trim() : `펫 #${id}`;
      return {
        petId: id,
        label: `${name} (Lv.${Number(p.level) || 1})`,
        checked: on.has(id),
      };
    });
}

module.exports = {
  MAX_DESKTOP_PETS,
  createDesktopPetSet,
  normalizeSummonEvent,
  applySummon,
  buildSummonMenuItems,
};
