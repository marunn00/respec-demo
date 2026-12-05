import type { PetActivityKind } from "../../contracts";
import { ACTIVITIES, type Needs } from "./catalog";

/** Decay per real hour while awake. Sleeping restores energy instead (see SLEEP_ENERGY_PER_HOUR). */
export const DECAY_PER_HOUR: Needs = { hunger: 7, energy: 4, fun: 5, social: 5 };
export const SLEEP_ENERGY_PER_HOUR = 6;

export const DEFAULT_NEEDS: Needs = { hunger: 70, energy: 80, fun: 60, social: 60 };

const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));

export function clampNeeds(n: Needs): Needs {
  return { hunger: clamp(n.hunger), energy: clamp(n.energy), fun: clamp(n.fun), social: clamp(n.social) };
}

/** Time away counts as at most this much decay (no-guilt: pets never look neglected after a long absence). */
export const MAX_DECAY_MS = 6 * 3600_000;
/** Passive decay never pushes a need below this; only activities can go lower. */
export const DECAY_FLOOR = 20;

const decayTo = (v: number, next: number) => (v <= DECAY_FLOOR ? v : Math.max(DECAY_FLOOR, next));

/**
 * Needs after `ms` of time doing `kind`. Clock going backwards (ms ≤ 0) changes nothing.
 * Long gaps (including dev-clock leaps) count as at most MAX_DECAY_MS, and decay stops at DECAY_FLOOR.
 */
export function decayNeeds(n: Needs, ms: number, kind: PetActivityKind | null): Needs {
  if (ms <= 0) return { ...n };
  const h = Math.min(ms, MAX_DECAY_MS) / 3600_000;
  const sleeping = kind === "sleep" || kind === "nap";
  return clampNeeds({
    hunger: decayTo(n.hunger, n.hunger - DECAY_PER_HOUR.hunger * h * (sleeping ? 0.4 : 1)),
    energy: sleeping ? n.energy + SLEEP_ENERGY_PER_HOUR * h : decayTo(n.energy, n.energy - DECAY_PER_HOUR.energy * h),
    fun: decayTo(n.fun, n.fun - DECAY_PER_HOUR.fun * h * (sleeping ? 0.3 : 1)),
    social: decayTo(n.social, n.social - DECAY_PER_HOUR.social * h * (sleeping ? 0.3 : 1)),
  });
}

/** Applies a finished activity's effects, scaled by how much of it actually happened (0..1). */
export function applyActivityEffects(n: Needs, kind: PetActivityKind, fraction = 1): Needs {
  const f = Math.max(0, Math.min(1, fraction));
  const e = ACTIVITIES[kind].effects;
  return clampNeeds({
    hunger: n.hunger + (e.hunger ?? 0) * f,
    energy: n.energy + (e.energy ?? 0) * f,
    fun: n.fun + (e.fun ?? 0) * f,
    social: n.social + (e.social ?? 0) * f,
  });
}

export function addNeeds(n: Needs, d: Partial<Needs>): Needs {
  return clampNeeds({
    hunger: n.hunger + (d.hunger ?? 0),
    energy: n.energy + (d.energy ?? 0),
    fun: n.fun + (d.fun ?? 0),
    social: n.social + (d.social ?? 0),
  });
}
