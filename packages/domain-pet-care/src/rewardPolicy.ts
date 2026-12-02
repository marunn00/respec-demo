import type { DomainEvent, RewardGrant } from "@respec/feature-contract";
import { preSafetyCheck } from "./healthTriage";

export const EVENT_TYPES = {
  healthQuestion: "health_question",
  curiosityQuestion: "curiosity_question",
  diary: "diary",
  dailyCare: "daily_care",
} as const;

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const CURIOSITY_MIN_CHARS = 15;
const CAPS = { health: 2, curiosity: 2, care: 3 } as const;

type Category = keyof typeof CAPS;

function categoryOf(type: string): Category | null {
  if (type === EVENT_TYPES.healthQuestion) return "health";
  if (type === EVENT_TYPES.curiosityQuestion) return "curiosity";
  if (type === EVENT_TYPES.diary || type === EVENT_TYPES.dailyCare) return "care";
  return null;
}

function dayKey(d: Date): string {
  return new Date(d.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

export function normalizeText(text: string): string {
  return text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

const GREETING = /안녕(하세요|하십니까)?|하이|헬로|hello|hi|hey|ㅎㅇ|반가워(요)?|좋은아침|굿모닝|굿밤|잘자(요)?|잘지냈(어|어요)?/g;

function isGreeting(text: string): boolean {
  const n = normalizeText(text);
  const rest = n.replace(GREETING, "");
  return rest.length < n.length && rest.length < CURIOSITY_MIN_CHARS;
}

function textOf(e: DomainEvent): string {
  return typeof e.payload.text === "string" ? e.payload.text : "";
}

function isBlocked(e: DomainEvent): boolean {
  return e.payload.emergencyBlocked === true || preSafetyCheck(textOf(e)) !== null;
}

function dedupeKeyOf(e: DomainEvent): string | undefined {
  const k = e.payload.dedupeKey;
  return typeof k === "string" && k.length > 0 ? k : undefined;
}

function sameDay(a: DomainEvent, b: DomainEvent): boolean {
  return a.userId === b.userId && dayKey(a.at) === dayKey(b.at);
}

function grantFor(event: DomainEvent, prior: DomainEvent[], granted: DomainEvent[]): RewardGrant | null {
  const category = categoryOf(event.type);
  if (!category || isBlocked(event)) return null;

  const key = dedupeKeyOf(event);
  if (key && granted.some((g) => g.userId === event.userId && dedupeKeyOf(g) === key)) return null;

  const todayGranted = granted.filter((g) => categoryOf(g.type) === category && sameDay(g, event));
  if (todayGranted.length >= CAPS[category]) return null;

  const dedupeKey = key ?? `${event.type}:${event.userId}:${dayKey(event.at)}:${todayGranted.length + 1}`;

  if (category === "health") {
    return { points: 10, xp: 20, reason: "건강 관찰 질문", dedupeKey };
  }

  if (category === "curiosity") {
    const text = textOf(event).trim();
    if (text.length < CURIOSITY_MIN_CHARS || isGreeting(text)) return null;
    const n = normalizeText(text);
    const dup = prior.some(
      (p) => p.type === event.type && sameDay(p, event) && normalizeText(textOf(p)) === n,
    );
    if (dup) return null;
    return { points: 10, xp: 0, reason: "궁금증 질문", dedupeKey };
  }

  const reflection = typeof event.payload.reflection === "string" ? event.payload.reflection.trim() : "";
  const bonus = event.payload.hasPhoto === true || reflection.length >= 20;
  return {
    points: bonus ? Math.floor(15 * 1.5) : 15,
    xp: 0,
    reason: bonus ? "일기/케어 기록 (보너스)" : "일기/케어 기록",
    dedupeKey,
  };
}

export function evaluateReward(event: DomainEvent, history: DomainEvent[]): RewardGrant | null {
  const earlier = history.filter((h) => h.userId === event.userId);
  const granted: DomainEvent[] = [];
  const seen: DomainEvent[] = [];
  for (const h of earlier) {
    if (grantFor(h, seen, granted)) granted.push(h);
    seen.push(h);
  }
  return grantFor(event, seen, granted);
}
