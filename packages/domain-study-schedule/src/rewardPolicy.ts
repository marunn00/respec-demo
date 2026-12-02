import type { DomainEvent, RewardGrant } from "@respec/feature-contract";
import { seoulDate } from "./dates";

export const BLOCK_COMPLETED = "study.block_completed";
export const MIN_SESSION_MIN = 5;
export const START_REWARD_MIN = 15;
export const START_REWARD_POINTS = 5;
export const DAILY_BLOCK_CAP = 5;
export const BRIDGE_POINTS = 15;

/** Progressive curve: longer blocks earn more, with diminishing steps. */
export function basePoints(durationMin: number): number {
  if (durationMin < 15) return 5;
  if (durationMin < 30) return 10;
  if (durationMin < 60) return 18;
  if (durationMin < 90) return 26;
  return 30;
}

/** Based on cumulative study days, so a missed day never lowers it. */
export function streakMultiplier(cumulativeDays: number): number {
  if (cumulativeDays >= 7) return 1.5;
  if (cumulativeDays >= 3) return 1.2;
  return 1;
}

interface BlockPayload {
  blockId?: string;
  durationMin: number;
  proof?: boolean;
  warmup?: boolean;
  favoriteSubject?: boolean;
}

const isBlock = (e: DomainEvent) =>
  e.type === BLOCK_COMPLETED && Number((e.payload as unknown as BlockPayload).durationMin) >= MIN_SESSION_MIN;

export function evaluateReward(event: DomainEvent, history: DomainEvent[]): RewardGrant | null {
  if (event.type !== BLOCK_COMPLETED) return null;
  const p = event.payload as unknown as BlockPayload;
  if (!(p.durationMin >= MIN_SESSION_MIN)) return null;

  const blocks = history.filter((e) => e.userId === event.userId && isBlock(e));
  const blockId = p.blockId ?? String(event.at.getTime());
  if (blocks.some((e) => ((e.payload as unknown as BlockPayload).blockId ?? String(e.at.getTime())) === blockId)) {
    return null;
  }

  const day = seoulDate(event.at);
  const today = blocks
    .filter((e) => seoulDate(e.at) === day && e.at.getTime() <= event.at.getTime())
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  if (today.length >= DAILY_BLOCK_CAP) return null;

  const cumulativeDays = new Set([...blocks.map((e) => seoulDate(e.at)), day]).size;

  let sub = basePoints(p.durationMin);
  if (p.durationMin >= START_REWARD_MIN) sub += START_REWARD_POINTS;
  let points = sub * streakMultiplier(cumulativeDays) * (p.proof ? 1.5 : 1);

  let seenWarmup = false;
  let bridged = false;
  for (const e of today) {
    const ep = e.payload as unknown as BlockPayload;
    if (ep.warmup) seenWarmup = true;
    else if (ep.favoriteSubject && seenWarmup) bridged = true;
  }
  if (p.favoriteSubject && !p.warmup && seenWarmup && !bridged) points += BRIDGE_POINTS;

  const total = Math.round(points);
  return {
    points: total,
    xp: total,
    reason: "Study block completed",
    dedupeKey: `study-block:${event.userId}:${blockId}`,
  };
}
