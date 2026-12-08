/**
 * Utility-AI activity selector: deterministic (seeded), cheap, no LLM.
 * score = personality×10 + need urgency + agenda intent boost − variety penalty + small seeded jitter.
 */
import type { ActivitySpot, PetActivityKind } from "../../contracts";
import type { WeatherCondition } from "../../contracts";
import { ACTIVITIES, ALL_KINDS, familyOf, inWindows, INTENT_KEYWORDS, isIndoorSpot, MEAL_WINDOWS, weightFor, type Needs } from "./catalog";
import { INDOOR_CONDITIONS } from "../../weather/mapping";

export interface SelectorInput {
  petId: number;
  category: string;
  at: Date;
  needs: Needs;
  /** Most recent first. */
  recentKinds: PetActivityKind[];
  /** Today's not-done agenda intents (Korean text). */
  agendaIntents: string[];
  /** Another pet of the same user is free to hang out. */
  friendAvailable: boolean;
  /** decorate allowed today (≤1/day). */
  canDecorate: boolean;
  /** Real weather now at the owner's location (rain/snow/thunder keep pets indoors). */
  weather?: WeatherCondition | null;
}

const RAIN_THOUGHTS = ["빗소리 좋다", "창밖에 비 온다", "오늘은 집콕이야"];
const SNOW_THOUGHTS = ["눈 온다!", "창밖이 하얘", "눈사람 만들고 싶다"];

export interface Selection {
  kind: PetActivityKind;
  spot: ActivitySpot;
  durationMs: number;
  thought: string;
  scores: Partial<Record<PetActivityKind, number>>;
}

/** mulberry32 */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedFor(petId: number, at: Date): number {
  return (petId * 2654435761 + Math.floor(at.getTime() / 60_000)) >>> 0;
}

export function kstHourFloat(d: Date): number {
  const k = new Date(d.getTime() + 9 * 3600_000);
  return k.getUTCHours() + k.getUTCMinutes() / 60;
}

export function isNight(hour: number): boolean {
  return hour >= 23 || hour < 7;
}

/** ms until 07:00 KST from `at` (used for the night's sleep). */
function msUntilMorning(at: Date): number {
  const hour = kstHourFloat(at);
  const hoursLeft = hour >= 23 ? 24 - hour + 7 : 7 - hour;
  return Math.round(hoursLeft * 3600_000);
}

function urgency(kind: PetActivityKind, n: Needs, hour: number): number {
  let u = 0;
  const inMeal = inWindows(hour, MEAL_WINDOWS);
  if (kind === "eat") {
    if (n.hunger < 40) u += 45 * (1 - n.hunger / 40) + 25;
    else if (inMeal && n.hunger < 70) u += 12;
  }
  if (kind === "cook" && n.hunger < 55 && inMeal) u += 12;
  if (kind === "nap" && n.energy < 30) u += 35 * (1 - n.energy / 30) + 10;
  if (["read", "stargaze", "daydream", "fish", "stroll", "garden"].includes(kind) && n.fun < 35) {
    u += 18 * (1 - n.fun / 35);
  }
  if (ACTIVITIES[kind].social && n.social < 40) u += 22 * (1 - n.social / 40) + 6;
  if (kind === "exercise" && n.energy < 30) u -= 20;
  return u;
}

export function intentBoost(kind: PetActivityKind, intents: string[]): number {
  let b = 0;
  for (const text of intents) {
    for (const [re, kinds] of INTENT_KEYWORDS) {
      if (re.test(text) && kinds.includes(kind)) b = Math.max(b, 14);
    }
  }
  return b;
}

/** Candidate kinds that are possible right now (time windows, friend, decorate cap). */
export function candidates(input: SelectorInput): PetActivityKind[] {
  const hour = kstHourFloat(input.at);
  if (isNight(hour)) return ["sleep"];
  return ALL_KINDS.filter((k) => {
    if (k === "sleep") return false;
    const def = ACTIVITIES[k];
    if (def.social && !input.friendAvailable) return false;
    if (k === "decorate" && !input.canDecorate) return false;
    if (k === "eat") return inWindows(hour, def.windows) || input.needs.hunger < 25;
    return inWindows(hour, def.windows);
  });
}

export function selectActivity(input: SelectorInput): Selection {
  const rand = seededRandom(seedFor(input.petId, input.at));
  const hour = kstHourFloat(input.at);
  const fam = familyOf(input.category);
  const stayIn = !!input.weather && INDOOR_CONDITIONS.has(input.weather);
  let options = candidates(input);
  if (options.length === 0) options = ["daydream"];

  const scores: Partial<Record<PetActivityKind, number>> = {};
  let best: PetActivityKind = options[0];
  let bestScore = -Infinity;
  for (const k of options) {
    const def = ACTIVITIES[k];
    let s = weightFor(def, fam) * 10 + urgency(k, input.needs, hour) + intentBoost(k, input.agendaIntents);
    // Wet weather: anything that can't happen indoors is strongly down-weighted.
    // (daydreaming moves to the window at home, so it stays possible.)
    if (stayIn && k !== "daydream" && !def.spots.some(isIndoorSpot)) s -= 60;
    // A weather pet watches the sky from the window when it rains or snows.
    if (stayIn && fam === "weather" && k === "daydream") s += 20;
    // Friends nearby and no hangout lately: pets like to meet up.
    if (def.social && !input.recentKinds.slice(0, 5).some((r) => ACTIVITIES[r]?.social)) s += 8;
    // Home-keeping once a day (the cap itself is enforced by canDecorate).
    if (k === "decorate") s += 16;
    // Variety: never the same thing twice in a row unless it's the only option.
    if (options.length > 1 && input.recentKinds[0] === k) s -= 1000;
    else if (input.recentKinds.slice(1, 4).includes(k)) s -= 8;
    s += rand() * 6;
    scores[k] = Math.round(s * 10) / 10;
    if (s > bestScore) {
      bestScore = s;
      best = k;
    }
  }

  const def = ACTIVITIES[best];
  const spotChoices = stayIn && def.spots.some(isIndoorSpot) ? def.spots.filter(isIndoorSpot) : def.spots;
  let spot = spotChoices[Math.floor(rand() * spotChoices.length)] ?? def.spots[0];
  // Watching rain/snow happens at home, by the window.
  if (stayIn && best === "daydream") spot = "room:center";
  let durationMs: number;
  if (best === "sleep") {
    durationMs = Math.max(def.minMinutes * 60_000, msUntilMorning(input.at));
  } else {
    const minutes = def.minMinutes + Math.floor(rand() * (def.maxMinutes - def.minMinutes + 1));
    durationMs = minutes * 60_000;
  }
  const pool =
    stayIn && (best === "daydream" || best === "read" || best === "nap")
      ? input.weather === "snow" ? SNOW_THOUGHTS : RAIN_THOUGHTS
      : def.thoughts;
  const thought = pool[Math.floor(rand() * pool.length)] ?? "";
  return { kind: best, spot, durationMs, thought, scores };
}
