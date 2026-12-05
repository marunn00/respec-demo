import type { PetLifeState } from "@prisma/client";
import { prisma } from "../db";
import { ApiError } from "../users";
import { kstDateKey, shiftKstDate } from "./clock";

export const MOOD_FLOOR = 10;
export const MOOD_BOOST = 8;
export const MOOD_DECAY = 2;
export const MOOD_DECAY_WINDOW_MS = 6 * 3600_000;

export const PET_DAILY_CAP = 4;
export const USER_DAILY_CAP = 6;

export interface LastAction {
  tool: string;
  reason: string;
  at: string;
  source: "agent" | "rules";
}

/** Pure mood step: +8 per record, −2 per full 6 h idle window, clamped to [10, 100]. Never sick or dead. */
export function nextMood(mood: number, boosts: number, idleWindows: number): number {
  const raw = mood + MOOD_BOOST * Math.max(0, boosts) - MOOD_DECAY * Math.max(0, idleWindows);
  return Math.max(MOOD_FLOOR, Math.min(100, Math.round(raw)));
}

/** Number of full idle windows between ref and at (0 when the clock went backwards). */
export function idleWindowsBetween(ref: Date, at: Date): number {
  const diff = at.getTime() - ref.getTime();
  if (diff <= 0) return 0;
  return Math.floor(diff / MOOD_DECAY_WINDOW_MS);
}

export async function ensureLifeState(petId: number): Promise<PetLifeState> {
  const existing = await prisma.petLifeState.findUnique({ where: { petId } });
  if (existing) return existing;
  return prisma.petLifeState.upsert({
    where: { petId },
    create: { petId },
    update: {},
  });
}

/** Today's contacts for this state, honouring the KST date reset (a stale date counts as 0). */
export function contactsTodayOf(state: { contactsDate: string; contactsToday: number }, at: Date): number {
  return state.contactsDate === kstDateKey(at) ? state.contactsToday : 0;
}

export function parseFired(raw: string | null | undefined): Record<string, string> {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** Drops fired keys whose trailing KST date is older than 7 days, keeping the JSON small. */
export function pruneFired(fired: Record<string, string>, at: Date): Record<string, string> {
  const cutoff = shiftKstDate(kstDateKey(at), -7);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(fired)) {
    const m = k.match(/(\d{4}-\d{2}-\d{2})$/);
    if (!m || m[1] >= cutoff) out[k] = v;
  }
  return out;
}

export function parseLastAction(raw: string | null | undefined): LastAction | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as LastAction;
    return v && typeof v.tool === "string" ? v : null;
  } catch {
    return null;
  }
}

const QUIET_DAYS = [1, 3, 7] as const;

/**
 * "이런 연락 줄이기": mutes an intent (rule id, "agenda", "followup" or "all") for 1/3/7 days.
 * The policy layer rejects matching contacts until then; safety copy is never muted.
 */
export async function setQuietIntent(
  userId: number,
  petId: number,
  rawIntent: unknown,
  rawDays: unknown,
  at: Date
): Promise<{ intent: string; until: string }> {
  const pet = await prisma.pet.findFirst({ where: { id: petId, userId }, select: { id: true } });
  if (!pet) throw new ApiError(404, "pet_not_found");
  const intent = typeof rawIntent === "string" ? rawIntent.trim() : "";
  if (!/^[a-z_]{2,40}$/.test(intent) || intent === "safety_checkin") throw new ApiError(400, "invalid_intent");
  if (typeof rawDays !== "number" || !(QUIET_DAYS as readonly number[]).includes(rawDays)) {
    throw new ApiError(400, "invalid_days");
  }
  const state = await ensureLifeState(petId);
  const quiet = parseFired(state.quietJson);
  const until = new Date(at.getTime() + rawDays * 86400_000).toISOString();
  quiet[intent] = until;
  for (const [k, v] of Object.entries(quiet)) if (Date.parse(v) <= at.getTime()) delete quiet[k];
  await prisma.petLifeState.update({ where: { petId }, data: { quietJson: JSON.stringify(quiet) } });
  return { intent, until };
}

/** Sum of today's contacts across all of a user's pets. */
export async function userContactsToday(userId: number, at: Date): Promise<number> {
  const rows = await prisma.petLifeState.findMany({
    where: { pet: { userId }, contactsDate: kstDateKey(at) },
    select: { contactsToday: true },
  });
  return rows.reduce((a, r) => a + r.contactsToday, 0);
}
