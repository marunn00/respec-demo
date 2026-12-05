/**
 * Deterministic contact rules (spec §5.2 table). In the agent design they play two roles:
 *  1. Triggers: situations worth a decision this tick (the agent sees them as a list).
 *  2. Fallback planner: when the LLM fails or its action is rejected, the top rule acts with template copy.
 * Everything here is pure over an Observation.
 */
import { fixedSafetyMessage } from "../safety";
import type { AgentMealSlot, AgentTool } from "./agent/tools";
import { makeAction, type AgentAction } from "./agent/tools";
import type { AgendaItem, Observation } from "./agent/observe";

export type RuleId =
  | "safety_checkin"
  | "memory_event_today"
  | "saju_morning_reading"
  | "meal_lunch_nudge"
  | "water_nudge"
  | "saju_evening_review"
  | "absence_hello";

/** Priority order for the fallback planner. */
export const RULE_PRIORITY: RuleId[] = [
  "safety_checkin",
  "memory_event_today",
  "saju_morning_reading",
  "meal_lunch_nudge",
  "water_nudge",
  "saju_evening_review",
  "absence_hello",
];

export interface Trigger {
  id: string;
  kind: "rule" | "agenda" | "followup" | "activity";
  dedupeKey: string;
  label: string;
  rule: RuleId | null;
  suggested: AgentTool;
  mealSlot?: AgentMealSlot;
  /** memory label / followup reason used by templates */
  detail?: string;
  agendaIndex?: number;
  followupId?: number;
}

export const CONSIDER_COOLDOWN_MS = 30 * 60_000;
export const GUILT_WORDS_RE = /(왜\s|왜$|왜\?|실망|벌\s|벌을|벌이|서운|섭섭|잊었|버렸|안\s*와서|탓)/;

export const SAFETY_CHECKIN_COPY = `오늘은 기록보다 네 마음이 먼저야. 힘들면 언제든 말해 줘. ${fixedSafetyMessage("eating_disorder")}`;

function isSajuCategory(c: string): boolean {
  return c === "saju" || c === "compat" || c === "love";
}

/** The mutable "intent" of a trigger: its rule id, else its kind ("agenda", "followup"). */
export function intentOf(trigger: Trigger): string {
  return trigger.rule ?? trigger.kind;
}

/** True when the user muted this intent (or "all") until a time after `atIso`. Safety is never muted. */
export function isMuted(muted: Record<string, string>, trigger: Trigger, atIso: string): boolean {
  if (trigger.rule === "safety_checkin") return false;
  const at = Date.parse(atIso);
  return [intentOf(trigger), "all"].some((k) => {
    const until = muted[k];
    return !!until && Date.parse(until) > at;
  });
}

export function consideredKey(dedupeKey: string): string {
  return `considered|${dedupeKey}`;
}

function blocked(obs: Observation, dedupeKey: string): boolean {
  if (obs.fired[dedupeKey]) return true;
  const c = obs.fired[consideredKey(dedupeKey)];
  if (c && new Date(obs.at).getTime() - new Date(c).getTime() < CONSIDER_COOLDOWN_MS && new Date(c) <= new Date(obs.at)) {
    return true;
  }
  return false;
}

function hhmmToMinutes(hhmm: string): number {
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return -1;
  return Number(m[1]) * 60 + Number(m[2]);
}

function absenceFiredWithin3Days(obs: Observation): boolean {
  const atMs = new Date(obs.at).getTime();
  return Object.entries(obs.fired).some(([k, v]) => {
    if (!k.startsWith("absence_hello:")) return false;
    const t = new Date(v).getTime();
    return t <= atMs && atMs - t < 3 * 86400_000;
  });
}

/** Text of a memory without its ISO date: "2026-12-11(금) 중간고사" → "중간고사". */
export function memoryLabel(content: string): string {
  return content.replace(/\d{4}-\d{2}-\d{2}(\([월화수목금토일]\))?/g, "").trim() || "중요한 일정";
}

/** Rule triggers currently true for the observation (fired/recently-considered ones removed). */
export function ruleTriggers(obs: Observation): Trigger[] {
  const out: Trigger[] = [];
  const m = obs.minutes;
  const d = obs.date;
  const add = (t: Trigger) => {
    if (!blocked(obs, t.dedupeKey) && !isMuted(obs.mutedIntents, t, obs.at)) out.push(t);
  };

  // Risk signal: the safety path is the only contact path for this pet today.
  if (obs.meal?.riskAlert) {
    add({
      id: "rule:safety_checkin",
      kind: "rule",
      rule: "safety_checkin",
      dedupeKey: `safety_checkin:${d}`,
      label: "오늘 안전 신호가 있었음 — 안전 안내만 가능",
      suggested: "send_message",
    });
    return out;
  }

  if (m >= 8 * 60 && m < 21 * 60) {
    for (const mem of obs.todayMemories) {
      add({
        id: `rule:memory_event_today:${mem.key}`,
        kind: "rule",
        rule: "memory_event_today",
        dedupeKey: `memory_event_today:${mem.key}:${d}`,
        label: `기억해 둔 일정이 오늘: ${memoryLabel(mem.content)}`,
        suggested: "send_message",
        detail: memoryLabel(mem.content),
      });
    }
  }

  if (isSajuCategory(obs.category)) {
    if (m >= 7 * 60 && m < 10 * 60 && !obs.saju?.readingToday) {
      add({
        id: "rule:saju_morning_reading",
        kind: "rule",
        rule: "saju_morning_reading",
        dedupeKey: `saju_morning_reading:${d}`,
        label: "아침 7~10시, 아직 오늘의 기운을 안 봤음",
        suggested: "send_saju_card",
      });
    }
    if (m >= 21 * 60) {
      add({
        id: "rule:saju_evening_review",
        kind: "rule",
        rule: "saju_evening_review",
        dedupeKey: `saju_evening_review:${d}`,
        label: "밤 21시 이후, 하루 돌아보기 질문 시간",
        suggested: "send_message",
      });
    }
  }

  if (obs.category === "meal" && obs.meal) {
    if (m >= 13 * 60 + 30 && m < 17 * 60 && !obs.meal.lunch) {
      add({
        id: "rule:meal_lunch_nudge",
        kind: "rule",
        rule: "meal_lunch_nudge",
        dedupeKey: `meal_lunch_nudge:${d}`,
        label: "13:30이 지났는데 점심 기록이 없음",
        suggested: "request_photo",
        mealSlot: "lunch",
      });
    }
    if (m >= 15 * 60 && m < 21 * 60 && obs.meal.waterPct < 30) {
      add({
        id: "rule:water_nudge",
        kind: "rule",
        rule: "water_nudge",
        dedupeKey: `water_nudge:${d}`,
        label: `15시가 지났는데 물이 목표의 ${obs.meal.waterPct}%`,
        suggested: "send_message",
      });
    }
  }

  if (obs.daysAway >= 3 && m >= 10 * 60 && m < 21 * 60 && !absenceFiredWithin3Days(obs)) {
    add({
      id: "rule:absence_hello",
      kind: "rule",
      rule: "absence_hello",
      dedupeKey: `absence_hello:${d}`,
      label: `${obs.daysAway}일째 못 봤음 (죄책감 주는 말 금지)`,
      suggested: "send_message",
    });
  }

  return out;
}

/** All triggers: rules + due agenda items + due follow-ups + a new user message. */
export function collectTriggers(obs: Observation): Trigger[] {
  const rules = ruleTriggers(obs);
  if (obs.meal?.riskAlert) return rules;

  const out = [...rules];
  (obs.agenda ?? []).forEach((item, idx) => {
    if (item.done) return;
    // Rule-linked items are covered by their rule trigger (which also closes the item when it fires).
    if (item.rule) return;
    const atMin = hhmmToMinutes(item.at);
    if (atMin < 0 || atMin > obs.minutes || obs.minutes - atMin > 180) return;
    const dedupeKey = `agenda:${idx}:${obs.date}`;
    if (blocked(obs, dedupeKey)) return;
    out.push({
      id: `agenda:${idx}`,
      kind: "agenda",
      rule: null,
      dedupeKey,
      label: `오늘 계획(${item.at}): ${item.intent}`,
      suggested: "send_message",
      detail: item.intent,
      agendaIndex: idx,
    });
  });

  for (const f of obs.followups) {
    if (!f.due) continue;
    const dedupeKey = `followup:${f.id}:${obs.date}`;
    if (blocked(obs, dedupeKey)) continue;
    out.push({
      id: `followup:${f.id}`,
      kind: "followup",
      rule: null,
      dedupeKey,
      label: `예약해 둔 후속 확인: ${f.reason}`,
      suggested: "send_message",
      detail: f.reason,
      followupId: f.id,
    });
  }

  if (obs.newUserMessage) {
    const dedupeKey = `activity:${obs.newUserMessage.id}:${obs.date}`;
    if (!blocked(obs, dedupeKey)) {
      out.push({
        id: `activity:${obs.newUserMessage.id}`,
        kind: "activity",
        rule: null,
        dedupeKey,
        label: `사용자가 방금 한 말: "${obs.newUserMessage.content.slice(0, 80)}"`,
        suggested: "do_nothing",
      });
    }
  }
  return out;
}

/** Template copy per rule (no LLM). Never mentions points or kcal; no guilt words. */
export function ruleTemplateText(trigger: Trigger, obs: Observation): string {
  switch (trigger.rule) {
    case "safety_checkin":
      return SAFETY_CHECKIN_COPY;
    case "memory_event_today":
      return `오늘 ${trigger.detail ?? "중요한 일정"} 날이지? 긴장되면 숨 한 번 크게 쉬고 가. 끝나면 어땠는지 들려줘.`;
    case "saju_morning_reading": {
      const f = obs.saju?.fortune;
      return f
        ? `좋은 아침이야. 오늘은 ${f.theme} 흐름이래. ${f.advice}`
        : "좋은 아침이야. 오늘의 기운 카드 가져왔어, 한번 볼래?";
    }
    case "meal_lunch_nudge":
      return "점심 뭐 먹었어? 사진 한 장 찍어 주면 내가 같이 기록해 둘게.";
    case "water_nudge":
      return "오후엔 물 한 잔 어때? 지금 한 잔만 마셔도 훨씬 개운할 거야.";
    case "saju_evening_review":
      return "오늘 하루 어땠어? 제일 기억에 남는 순간 하나만 들려줘.";
    case "absence_hello":
      return "오랜만이야. 그동안 잘 지냈어? 편할 때 한마디만 남겨 줘도 좋아.";
    default:
      if (trigger.kind === "followup") return `아까 말한 ${trigger.detail ?? "일"}, 어떻게 됐어?`;
      return "";
  }
}

const RULE_REASONS: Record<RuleId, string> = {
  safety_checkin: "안전 신호가 있어서 안부 확인",
  memory_event_today: "기억해 둔 일정이 오늘이라서",
  saju_morning_reading: "아침이라 오늘 기운 전하기",
  meal_lunch_nudge: "13:30까지 점심 기록이 없어서",
  water_nudge: "15시인데 물이 목표의 30% 미만",
  saju_evening_review: "밤이라 하루 돌아보기",
  absence_hello: "며칠 못 봐서 안부 묻기",
};

/** The deterministic action for a trigger (fallback planner). null when the trigger needs no contact. */
export function ruleActionFor(trigger: Trigger, obs: Observation): AgentAction | null {
  if (trigger.kind === "rule" && trigger.rule) {
    const text = ruleTemplateText(trigger, obs);
    return makeAction({
      tool: trigger.suggested,
      reason: RULE_REASONS[trigger.rule],
      trigger: trigger.id,
      text,
      mealSlot: trigger.mealSlot ?? null,
    });
  }
  if (trigger.kind === "followup") {
    return makeAction({
      tool: "send_message",
      reason: "예약해 둔 후속 확인",
      trigger: trigger.id,
      text: ruleTemplateText(trigger, obs),
    });
  }
  return null;
}

/** Fallback planner: the highest-priority rule/follow-up action, or null (do nothing). */
export function fallbackAction(obs: Observation): AgentAction | null {
  const triggers = obs.triggers;
  for (const rule of RULE_PRIORITY) {
    const t = triggers.find((x) => x.rule === rule);
    if (t) return ruleActionFor(t, obs);
  }
  const f = triggers.find((x) => x.kind === "followup");
  return f ? ruleActionFor(f, obs) : null;
}

/** Deterministic agenda used when the LLM cannot write one (max 4, sorted by time). */
export function fallbackAgenda(obs: Observation): AgendaItem[] {
  const items: AgendaItem[] = [];
  for (const mem of obs.todayMemories.slice(0, 1)) {
    items.push({ at: "09:00", intent: `${memoryLabel(mem.content)} 응원하기`, why: "기억해 둔 일정이 오늘이야", rule: "memory_event_today", done: false });
  }
  if (isSajuCategory(obs.category)) {
    items.push({ at: "08:00", intent: "오늘의 기운 전하기", why: "아침에 하루 흐름을 알면 마음이 가벼워져", rule: "saju_morning_reading", done: false });
    items.push({ at: "18:00", intent: "별 보러 관측대 가기", why: "저녁 하늘이 맑으면 기분이 좋아져", rule: null, done: false });
    items.push({ at: "21:30", intent: "하루 돌아보기 질문", why: "잠들기 전에 오늘을 정리하면 좋아", rule: "saju_evening_review", done: false });
  } else if (obs.category === "meal") {
    items.push({ at: "13:30", intent: "점심 기록 챙기기", why: "점심을 거르면 오후가 힘들어", rule: "meal_lunch_nudge", done: false });
    items.push({ at: "15:00", intent: "물 한 잔 권하기", why: "오후엔 물을 자주 잊어", rule: "water_nudge", done: false });
    items.push({ at: "20:00", intent: "오늘 식사 돌아보기", why: "하루를 가볍게 정리하려고", rule: null, done: false });
  } else {
    items.push({ at: "09:00", intent: "오늘 할 일 하나 같이 고르기", why: "작게 시작하면 끝까지 가", rule: null, done: false });
    items.push({ at: "21:00", intent: "하루 돌아보기", why: "잘한 걸 하나 찾아 주고 싶어", rule: null, done: false });
  }
  return items.sort((a, b) => a.at.localeCompare(b.at)).slice(0, 4);
}
