/**
 * Policy layer: every agent action (LLM or rules) passes here BEFORE execution.
 * Caps, quiet hours, risk → safety copy only, minors' meal rules, no invented points/kcal,
 * same-trigger dedupe per KST date, max 2 open follow-ups.
 */
import { checkRisk, sanitizeReply } from "../../safety";
import { BANNED_PHRASES } from "../../study/rules";
import { stillFormal, tamePetText, toBanmal } from "../../llm/voice";
import { numbersFromWeather } from "../../weather/petCopy";
import { kstDateKey, kstInstant, shiftKstDate } from "../clock";
import { INBOX_ONLY_RULES, isDeadlineRule } from "../../deadlines/schedule";
import { GUILT_WORDS_RE, isMuted, ruleTemplateText, SAFETY_CHECKIN_COPY, warmReason, type Trigger } from "../rules";
import type { Observation } from "./observe";
import { CONTACT_TOOLS, type AgentAction } from "./tools";

export const MAX_OPEN_FOLLOWUPS = 2;
export const MAX_TASKS_PER_DAY = 2;

export type PolicyResult =
  | { ok: true; action: AgentAction; trigger: Trigger | null; push: boolean; followupAt?: Date }
  | { ok: false; reason: string };

const INVENTED_NUMBERS_RE = /\d[\d,]*\s*(kcal|칼로리|킬로칼로리|㎉|포인트|xp|p(?![a-z])|점(?!심))/i;
const MINOR_DIET_RE = /(감량|살\s*(을\s*)?빼|살\s*빠|다이어트|굶|단식|체중\s*줄)/;

export function cleanPetText(raw: string): string {
  return sanitizeReply(
    tamePetText(toBanmal(raw.replace(/[\p{Extended_Pictographic}​-‍︎️﻿]/gu, "").replace(/\s+/g, " ").trim()))
  );
}

/** A proactive opener never starts as if answering ("응!", "그래!") (QA P1-15). */
function stripReplyOpener(text: string): string {
  return text.replace(/^(응|그래|좋아|맞아|웅)[!,.~\s]+/, "").trim();
}

function isSaju(category: string): boolean {
  return category === "saju" || category === "compat" || category === "love";
}

function numbersFromReading(text: string, r: { fromPage: number; toPage: number }): boolean {
  const allowed = new Set([String(r.fromPage), String(r.toPage)]);
  return (text.match(/\d+/g) ?? []).every((n) => allowed.has(n));
}

/** Validates the text a pet would send. Returns the cleaned text or a rejection reason. */
export function checkPetText(
  text: string | null,
  obs: Observation,
  trigger: Trigger | null
): { ok: true; text: string } | { ok: false; reason: string } {
  if (!text) return { ok: false, reason: "empty_text" };
  if (INVENTED_NUMBERS_RE.test(text)) return { ok: false, reason: "invented_numbers" };
  const cleaned = stripReplyOpener(cleanPetText(text));
  // Bubbles carry no numbers (quantities, times, scores live on cards) — QA P1-14.
  // Weather pets may say numbers, but only ones that come from the weather data.
  // Book pets may say today's page range, but only numbers from the reading plan.
  if (
    /\d/.test(cleaned) && !isDeadlineRule(trigger?.rule) &&
    !(obs.category === "weather" && obs.weather && numbersFromWeather(cleaned, obs.weather)) &&
    !(obs.category === "book" && obs.reading && numbersFromReading(cleaned, obs.reading))
  ) {
    return { ok: false, reason: "numbers_in_bubble" };
  }
  if (stillFormal(cleaned)) return { ok: false, reason: "formal_voice" };
  if (/(\S{2,})\s+\1/.test(cleaned) || /우선\s*우선/.test(cleaned)) return { ok: false, reason: "repeated_words" };
  if (cleaned.length < 2) return { ok: false, reason: "empty_text" };
  if (cleaned.length > 220) return { ok: false, reason: "too_long" };
  if (checkRisk(cleaned).risk) return { ok: false, reason: "risky_text" };
  if (obs.minor && MINOR_DIET_RE.test(cleaned)) return { ok: false, reason: "minor_diet" };
  if ((trigger?.rule === "absence_hello" || trigger?.rule === "ritual_gentle_nudge" || trigger?.rule === "study_return_quest" || isDeadlineRule(trigger?.rule)) && GUILT_WORDS_RE.test(cleaned)) return { ok: false, reason: "guilt_words" };
  // 이수용's study pet never says 연속 기록이 끊겼다 / 실패 / 뒤처졌다.
  if (obs.category === "study" && BANNED_PHRASES.some((p) => cleaned.includes(p))) return { ok: false, reason: "guilt_words" };
  return { ok: true, text: cleaned };
}

/** Next KST instant for "HH:MM" after `at` (today if still ahead, else tomorrow). */
export function resolveFollowupAt(hhmmOrIso: string, at: Date): Date | null {
  const m = hhmmOrIso.match(/^(\d{1,2}):(\d{2})$/);
  let due: Date;
  if (m) {
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h > 23 || min > 59) return null;
    const hhmm = `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
    const date = kstDateKey(at);
    due = kstInstant(date, hhmm);
    if (due.getTime() <= at.getTime()) due = kstInstant(shiftKstDate(date, 1), hhmm);
  } else {
    due = new Date(hhmmOrIso);
    if (Number.isNaN(due.getTime())) return null;
  }
  const diff = due.getTime() - at.getTime();
  if (diff < 10 * 60_000 || diff > 24 * 3600_000) return null;
  return due;
}

export function checkAction(action: AgentAction, obs: Observation): PolicyResult {
  const trigger = action.trigger ? (obs.triggers.find((t) => t.id === action.trigger) ?? null) : null;
  const reason = warmReason(cleanPetText(action.reason || ""), trigger).slice(0, 40);
  const base = { ...action, reason };

  if (action.tool === "do_nothing") {
    return { ok: true, action: { ...base, reason: reason || "지금은 조용히 지켜보기" }, trigger, push: false };
  }

  if (CONTACT_TOOLS.has(action.tool)) {
    if (obs.preferences?.autonomyLevel === "quiet" && trigger?.rule !== "safety_checkin" && !trigger?.commitmentId) return { ok: false, reason: "autonomy_quiet" };
    if (obs.meal?.riskAlert && trigger?.rule !== "safety_checkin") {
      return { ok: false, reason: "risk_requires_safety_copy" };
    }
    if (!trigger || trigger.kind === "activity") return { ok: false, reason: "contact_without_trigger" };
    if (obs.fired[trigger.dedupeKey]) return { ok: false, reason: "duplicate_same_day" };
    if (isMuted(obs.mutedIntents, trigger, obs.at)) return { ok: false, reason: "muted_by_user" };
    if (obs.contactsToday >= obs.caps.pet) return { ok: false, reason: "pet_daily_cap" };
    if (obs.userContactsToday >= obs.caps.user) return { ok: false, reason: "user_daily_cap" };

    // Risk signal: only the fixed safety copy may go out.
    if (obs.meal?.riskAlert) {
      return {
        ok: true,
        action: { ...base, tool: "send_message", text: SAFETY_CHECKIN_COPY, reason: "안전 신호가 있어서 안부 확인" },
        trigger,
        push: !obs.quiet,
      };
    }
    if (action.tool === "request_photo" && obs.category !== "meal") return { ok: false, reason: "photo_not_meal_pet" };
    if (action.tool === "send_saju_card" && !isSaju(obs.category)) return { ok: false, reason: "saju_card_not_saju_pet" };
    if (action.tool === "send_weather_card" && (obs.category !== "weather" || !obs.weather)) {
      return { ok: false, reason: "weather_card_needs_weather_pet" };
    }

    const text =
      action.tool === "send_weather_card"
        ? ruleTemplateText(trigger.rule === "weather_morning_brief" ? trigger : { ...trigger, rule: "weather_morning_brief" }, obs)
        : (action.text ?? (action.tool === "send_saju_card" ? ruleTemplateText(trigger, obs) : null));
    const checked = checkPetText(text, obs, trigger);
    if (!checked.ok) return checked;
    return {
      ok: true,
      action: { ...base, text: checked.text, mealSlot: action.tool === "request_photo" ? (action.mealSlot ?? trigger.mealSlot ?? "lunch") : null },
      trigger,
      push: !obs.quiet && !INBOX_ONLY_RULES.has(trigger.rule ?? ""),
    };
  }

  if (obs.meal?.riskAlert && action.tool !== "move_to") return { ok: false, reason: "risk_day_quiet" };

  switch (action.tool) {
    case "schedule_followup": {
      if (obs.followups.length >= MAX_OPEN_FOLLOWUPS) return { ok: false, reason: "too_many_followups" };
      const due = action.at ? resolveFollowupAt(action.at, new Date(obs.at)) : null;
      if (!due) return { ok: false, reason: "bad_followup_time" };
      const what = (action.content ?? action.reason ?? "").trim();
      if (!what || checkRisk(what).risk) return { ok: false, reason: "bad_followup_reason" };
      return { ok: true, action: { ...base, content: what.slice(0, 60) }, trigger, push: false, followupAt: due };
    }
    case "create_task": {
      const title = (action.title ?? "").trim();
      if (title.length < 2) return { ok: false, reason: "empty_title" };
      if (checkRisk(title).risk) return { ok: false, reason: "risky_title" };
      if (obs.minor && MINOR_DIET_RE.test(title)) return { ok: false, reason: "minor_diet" };
      const created = Object.keys(obs.fired).filter((k) => k.startsWith("create_task:") && k.endsWith(obs.date));
      if (created.length >= MAX_TASKS_PER_DAY) return { ok: false, reason: "task_daily_cap" };
      if (obs.fired[`create_task:${title}:${obs.date}`]) return { ok: false, reason: "duplicate_same_day" };
      return { ok: true, action: { ...base, title: title.slice(0, 60) }, trigger, push: false };
    }
    case "save_memory": {
      const key = (action.key ?? "").replace(/[^a-zA-Z0-9_가-힣]/g, "_").slice(0, 40);
      const content = (action.content ?? "").trim();
      if (!key || !content) return { ok: false, reason: "empty_memory" };
      if (checkRisk(content).risk) return { ok: false, reason: "risky_memory" };
      return { ok: true, action: { ...base, key, content: content.slice(0, 200) }, trigger, push: false };
    }
    case "move_to": {
      if (!action.location) return { ok: false, reason: "bad_location" };
      return { ok: true, action: base, trigger, push: false };
    }
    default:
      return { ok: false, reason: "unknown_tool" };
  }
}
