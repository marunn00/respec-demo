/**
 * Deterministic contact rules (spec §5.2 table). In the agent design they play two roles:
 *  1. Triggers: situations worth a decision this tick (the agent sees them as a list).
 *  2. Fallback planner: when the LLM fails or its action is rejected, the top rule acts with template copy.
 * Everything here is pure over an Observation.
 */
import { fixedSafetyMessage } from "../safety";
import { extractMemoryFact } from "../llm/judge";
import { kstDateKey } from "./clock";
import type { AgentMealSlot, AgentTool } from "./agent/tools";
import { makeAction, type AgentAction } from "./agent/tools";
import type { AgendaItem, Observation } from "./agent/observe";
import { deadlineText, type DeadlineRuleId } from "../deadlines/schedule";
import { deadlineTriggers } from "../deadlines/triggers";
import {
  eveningPreviewLine,
  isWetNow,
  morningBriefLine,
  outingMinutes,
  outingRainProbability,
  rainSoonLine,
  rainSoonProbability,
  umbrellaLine,
  type WeatherFacts,
} from "../weather/petCopy";

export type RuleId =
  | "safety_checkin"
  | "memory_event_today"
  | "saju_morning_reading"
  | "meal_lunch_nudge"
  | "reading_reminder"
  | "water_nudge"
  | "exercise_evening_nudge"
  | "saju_evening_review"
  | "absence_hello"
  | "umbrella_alert"
  | "rain_soon"
  | "weather_morning_brief"
  | "weather_evening_preview"
  | "seasonal_term"
  | "ritual_gentle_nudge"
  | "study_return_quest"
  | DeadlineRuleId;

/** Priority order for the fallback planner. */
export const RULE_PRIORITY: RuleId[] = [
  "safety_checkin",
  "deadline_start",
  "deadline_start_late",
  "deadline_eve",
  "deadline_overdue",
  "deadline_d3",
  "deadline_brief",
  "umbrella_alert",
  "rain_soon",
  "weather_morning_brief",
  "memory_event_today",
  "seasonal_term",
  "saju_morning_reading",
  "meal_lunch_nudge",
  "reading_reminder",
  "water_nudge",
  "exercise_evening_nudge",
  "saju_evening_review",
  "weather_evening_preview",
  "ritual_gentle_nudge",
  "study_return_quest",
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
  commitmentId?: number;
  taskId?: number;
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

/** Weather-pet rules (cached data only). Caps, quiet hours and dedupe still go through policy. */
function weatherTriggers(obs: Observation, f: WeatherFacts): Trigger[] {
  const out: Trigger[] = [];
  const m = obs.minutes;
  const d = obs.date;
  const at = new Date(obs.at);
  if (m >= 7 * 60 && m < 9 * 60) {
    out.push({
      id: "rule:weather_morning_brief",
      kind: "rule",
      rule: "weather_morning_brief",
      dedupeKey: `weather_morning_brief:${d}`,
      label: "아침, 오늘 날씨 브리핑",
      suggested: "send_weather_card",
    });
  }
  const o = outingMinutes(f.outingTime);
  if (o !== null && m >= o - 60 && m <= o - 30) {
    const pop = outingRainProbability(f, d);
    if (pop !== null && pop >= 60) {
      out.push({
        id: "rule:umbrella_alert",
        kind: "rule",
        rule: "umbrella_alert",
        dedupeKey: `umbrella_alert:${d}`,
        label: `외출 시간 즈음 비 올 확률 ${pop}% — 우산`,
        suggested: "send_message",
        detail: String(Math.round(pop)),
      });
    }
  }
  if (!isWetNow(f)) {
    const pop = rainSoonProbability(f, at);
    const recent = Object.entries(obs.fired).some(
      ([k, v]) => k.startsWith("rain_soon:") && at.getTime() - Date.parse(v) < 6 * 3600_000 && Date.parse(v) <= at.getTime()
    );
    if (pop >= 70 && !recent) {
      out.push({
        id: "rule:rain_soon",
        kind: "rule",
        rule: "rain_soon",
        dedupeKey: `rain_soon:${Math.floor(m / 60)}:${d}`,
        label: `두 시간 안에 비 올 확률 ${pop}%`,
        suggested: "send_message",
        detail: String(Math.round(pop)),
      });
    }
  }
  if (m >= 20 * 60 && m < 21 * 60 + 30) {
    out.push({
      id: "rule:weather_evening_preview",
      kind: "rule",
      rule: "weather_evening_preview",
      dedupeKey: `weather_evening_preview:${d}`,
      label: "저녁, 내일 날씨 미리 알려 주기",
      suggested: "send_message",
    });
  }
  return out;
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

  // Some terms start late at night; quiet-hours mediation keeps those greetings in-app.
  if (obs.season && !obs.seasonalGreeted && kstDateKey(new Date(obs.season.solarTerm.startsAt)) === d) {
    add({ id: "rule:seasonal_term", kind: "rule", rule: "seasonal_term", dedupeKey: `seasonal_term:${d}`, label: `오늘 ${obs.season.solarTerm.name} 시작`, detail: obs.season.solarTerm.name, suggested: "send_message" });
  }
  if (m >= 19 * 60 && m < 21 * 60 && obs.ritual?.litLamps === 0 && !obs.ritual.nudgedToday && !obs.ritual.nudgedYesterday) {
    add({ id: "rule:ritual_gentle_nudge", kind: "rule", rule: "ritual_gentle_nudge", dedupeKey: `ritual_gentle_nudge:${d}`, label: "저녁에 잠깐 같이 쉴 시간", suggested: "send_message" });
  }

  for (const t of deadlineTriggers(obs)) add(t);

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

  // 운동 펫 (eunji 프로토타입): 저녁에 하루 한 번까지만. 이번 주를 채웠거나, 이미 인증/쉬는 날이거나,
  // 7일 이상 쉬었으면 말 걸지 않음 (그 판단은 exerciseNudgeFacts가 함). 조용한 시간·상한은 policy가 지킨다.
  if (obs.category === "exercise" && obs.exercise && m >= 18 * 60 && m < 22 * 60) {
    add({
      id: "rule:exercise_evening_nudge",
      kind: "rule",
      rule: "exercise_evening_nudge",
      dedupeKey: `exercise_evening_nudge:${d}`,
      label: "저녁인데 오늘 운동이 아직이고 이번 주 횟수가 남음",
      suggested: "send_message",
    });
  }
  if (obs.category === "book" && obs.reading?.reminderOn && !obs.reading.doneToday) {
    const at = hhmmToMinutes(obs.reading.reminderTime);
    // 정한 시각부터 3시간 안, 하루 한 번. 조용한 시간·하루 한도는 policy가 그대로 본다.
    if (at >= 0 && m >= at && m < at + 180) {
      add({
        id: "rule:reading_reminder",
        kind: "rule",
        rule: "reading_reminder",
        dedupeKey: `reading_reminder:${d}`,
        label: `${obs.reading.reminderTime} 독서 알림, 오늘 ${obs.reading.fromPage}~${obs.reading.toPage}쪽 아직 인증 전`,
        suggested: "send_message",
      });
    }
  }

  if (obs.category === "weather" && obs.weather) {
    for (const t of weatherTriggers(obs, obs.weather)) add(t);
  }

  // 이수용's 복귀 퀘스트: after 2+ planned study days without a recognized day, one gentle
  // invitation per day (caps, quiet hours and mute still go through policy).
  if (obs.category === "study" && obs.study && obs.study.idleStudyDays >= 2 && obs.study.todayStatus !== "recognized" && m >= 10 * 60 && m < 21 * 60) {
    add({
      id: "rule:study_return_quest",
      kind: "rule",
      rule: "study_return_quest",
      dedupeKey: `study_return_quest:${d}`,
      label: `공부하는 날 ${obs.study.idleStudyDays}번째 쉬는 중, 복귀 퀘스트 제안`,
      suggested: "send_message",
    });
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
    if (item.done || item.status === "missed" || item.status === "skipped") return;
    if (item.dueAt && item.dueAt > obs.at) return;
    // Rule-linked items are covered by their rule trigger (which also closes the item when it fires).
    if (item.rule) return;
    const atMin = hhmmToMinutes(item.at);
    if (atMin < 0 || atMin > obs.minutes || obs.minutes - atMin > 180) return;
    if (item.commitmentId && /(점심|물)/.test(item.intent)) {
      const matching = out.find(t => t.rule === (/물/.test(item.intent) ? "water_nudge" : "meal_lunch_nudge"));
      if (matching) { matching.commitmentId = item.commitmentId; return; }
    }
    const dedupeKey = item.commitmentId ? `commitment:${item.commitmentId}:${obs.date}` : `agenda:${idx}:${obs.date}`;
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
      commitmentId: item.commitmentId ?? undefined,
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

/** '대설' → '이래.', '소한' → '이래.', '입춘' → '이래.', vowel-ending → '래.' */
function ieraeSuffix(word: string): string {
  const ch = word.charCodeAt(word.length - 1);
  const hasBatchim = ch >= 0xac00 && ch <= 0xd7a3 && (ch - 0xac00) % 28 !== 0;
  return hasBatchim ? "이래." : "래.";
}

/** Template copy per rule (no LLM). Never mentions points or kcal; no guilt words. */
export function ruleTemplateText(trigger: Trigger, obs: Observation): string {
  switch (trigger.rule) {
    case "safety_checkin":
      return SAFETY_CHECKIN_COPY;
    case "seasonal_term":
      return `오늘부터 ${trigger.detail ?? "새 절기"}${ieraeSuffix(trigger.detail ?? "절기")} 계절 바뀌는 풍경을 같이 찾아보자.`;
    case "ritual_gentle_nudge":
      return "잠깐 같이 쉴래? 편하면 오늘 이야기 하나만 들려줘. 쉬어도 괜찮아.";
    case "memory_event_today":
      return `오늘 ${trigger.detail ?? "중요한 일정"} 날이지? 긴장되면 숨 한 번 크게 쉬고 가. 끝나면 어땠는지 들려줘.`;
    case "saju_morning_reading": {
      // One short line; the details travel in the saju card (QA P1-3).
      const theme = obs.saju?.fortune?.theme;
      return theme ? `좋은 아침이야. 오늘 키워드는 '${theme}'래.` : "좋은 아침이야. 오늘 기운 카드 가져왔어.";
    }
    case "meal_lunch_nudge":
      return "점심은 맛있게 먹었어? 사진 한 장 보내 주면 같이 남겨 둘게.";
    case "reading_reminder": {
      const r = obs.reading;
      return r
        ? `「${r.title}」 읽을 시간이야. 오늘은 ${r.fromPage}~${r.toPage}쪽! 다 읽으면 마지막 쪽 사진 한 장 찍어 줘.`
        : "책 읽을 시간이야. 조금만 같이 읽어 볼까?";
    }
    case "water_nudge":
      return "물 한 잔 같이 마실래? 한 모금만 마셔도 개운해질 거야.";
    case "exercise_evening_nudge":
      // 프로토타입 LINES.nudge 그대로
      return `오늘은 ${obs.exercise?.goal ?? "가볍게"}만 같이 움직여 볼까? 바쁘면 3분도 좋아.`;
    case "saju_evening_review":
      return "오늘 하루 어땠어? 제일 기억에 남는 순간 하나만 들려줘.";
    case "study_return_quest":
      return "복귀 퀘스트 하나 준비해 뒀어. 오늘은 딱 하나만 같이 해 볼래?";
    case "absence_hello":
      return "오랜만이야. 그동안 잘 지냈어? 편할 때 한마디만 남겨 줘도 좋아.";
    case "weather_morning_brief":
      return obs.weather ? morningBriefLine(obs.weather, new Date(obs.at)) : "좋은 아침이야. 오늘 날씨 카드 가져왔어.";
    case "umbrella_alert":
      return umbrellaLine(Number(trigger.detail ?? 60));
    case "rain_soon":
      return rainSoonLine(Number(trigger.detail ?? 70));
    case "weather_evening_preview":
      return (obs.weather && eveningPreviewLine(obs.weather, new Date(obs.at))) || "내일 날씨는 아침에 다시 알려 줄게.";
    case "deadline_brief":
    case "deadline_d3":
    case "deadline_start":
    case "deadline_start_late":
    case "deadline_eve":
    case "deadline_overdue":
      return deadlineText(trigger.rule, obs.deadlines?.find(d => d.taskId === trigger.taskId), new Date(obs.at));
    default:
      if (trigger.kind === "followup") return `아까 말한 ${trigger.detail ?? "일"}, 어떻게 됐어?`;
      return "";
  }
}

export const RULE_REASONS: Record<RuleId, string> = {
  safety_checkin: "네가 괜찮은지 마음이 쓰여서",
  seasonal_term: "새 계절의 시작을 함께 느끼고 싶어서",
  ritual_gentle_nudge: "저녁에 잠깐 같이 쉬고 싶어서",
  memory_event_today: "오늘 중요한 날이라 응원하고 싶어서",
  saju_morning_reading: "아침에 오늘 기운을 전해 주고 싶어서",
  meal_lunch_nudge: "점심은 잘 챙겼는지 궁금해서",
  water_nudge: "오후에 물 한 잔 챙겨 주고 싶어서",
  exercise_evening_nudge: "저녁에 같이 조금 움직이고 싶어서",
  reading_reminder: "오늘 같이 읽기로 한 시간이라서",
  saju_evening_review: "오늘 하루가 어땠는지 듣고 싶어서",
  absence_hello: "오랜만에 안부가 궁금해서",
  study_return_quest: "다시 같이 공부할 작은 한 걸음을 주고 싶어서",
  weather_morning_brief: "아침에 오늘 날씨를 알려 주고 싶어서",
  umbrella_alert: "나갈 때 비 맞을까 봐",
  rain_soon: "곧 비가 올 것 같아서",
  weather_evening_preview: "내일 날씨를 미리 알려 주고 싶어서",
  deadline_brief: "오늘 챙길 일정을 같이 보고 싶어서",
  deadline_d3: "마감 전에 여유 있게 시작하도록 돕고 싶어서",
  deadline_start: "정해 둔 시작 시간이라서",
  deadline_start_late: "시작이 조금 늦어져서 도와주고 싶어서",
  deadline_eve: "마감 전날 저녁이라 챙겨 주고 싶어서",
  deadline_overdue: "마감이 지나서 같이 정리하고 싶어서",
};

/** Reasons shown to the user must be warm, blame-free and number-free (QA P1-12). */
export function warmReason(reason: string, trigger: { rule: RuleId | null; kind: string } | null): string {
  const bad = /(\d|미달|미만|없어서|안 했|못 했|안했|못했|기록이 없|목표|%)/;
  if (reason && !bad.test(reason)) return reason;
  if (trigger?.rule) return RULE_REASONS[trigger.rule];
  if (trigger?.kind === "followup") return "아까 얘기가 궁금해서";
  if (trigger?.kind === "agenda") return "오늘 계획해 둔 일이라서";
  return "네 하루가 궁금해서";
}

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
  if (trigger.kind === "agenda" && /(아침|점심|저녁|식사|밥|사진|기록)/.test(trigger.detail ?? "")) {
    const mealSlot = /아침/.test(trigger.detail ?? "") ? "breakfast" : /저녁/.test(trigger.detail ?? "") ? "dinner" : "lunch";
    return makeAction({ tool: obs.category === "meal" ? "request_photo" : "send_message", trigger: trigger.id, reason: "같이 하기로 한 약속이라서", mealSlot, text: "같이 남기기로 한 기록, 지금 남겨 볼까? 바쁘면 나중에 해도 돼." });
  }
  return null;
}

/** Offline intake is deterministic and takes precedence over optional social contact. */
export function ownerActivityAction(obs: Observation): AgentAction | null {
  const t = obs.triggers.find(t => t.kind === "activity");
  const message = obs.newUserMessage?.content;
  if (!t || !message) return null;
  const fact = extractMemoryFact(message, new Date(obs.at));
  const future = /(할게|할래|해볼|거야|싶어)/.test(message);
  const clock = /(오전|오후|저녁|밤)?\s*(\d{1,2})\s*시/.exec(message);
  if (future && clock && /(발표|연습|시험|면접)/.test(message)) {
    let hour = Number(clock[2]);
    if (/(오후|저녁|밤)/.test(clock[1] ?? "") && hour < 12) hour += 12;
    const followupHour = Math.min(23, hour + 1);
    return makeAction({ tool: "schedule_followup", trigger: t.id, at: `${String(followupHour).padStart(2, "0")}:00`, content: /발표/.test(message) ? "발표 연습" : "말해 준 일정", reason: "일정 끝나면 안부 묻기" });
  }
  if (fact) return makeAction({ tool: "save_memory", trigger: t.id, key: fact.key, content: fact.content, reason: "네가 알려 준 사실 기억하기" });
  if (!future) return null;
  if (/(걷기|산책|공부|운동|독서)/.test(message)) {
    const minutes = Number(/(\d+)\s*분/.exec(message)?.[1] ?? 10);
    const title = /걷기|산책/.test(message) ? `${minutes}분 걷기` : /독서/.test(message) ? "독서" : /공부/.test(message) ? "공부" : "운동";
    return makeAction({ tool: "create_task", trigger: t.id, title, minutes, reason: "네가 하겠다고 한 일 남기기" });
  }
  return null;
}

/** Fallback planner: the highest-priority rule/follow-up action, or null (do nothing). */
export function fallbackAction(obs: Observation): AgentAction | null {
  if (!obs.meal?.riskAlert) {
    const intake = ownerActivityAction(obs);
    if (intake) return intake;
  }
  const triggers = obs.triggers;
  for (const rule of RULE_PRIORITY) {
    const t = triggers.find((x) => x.rule === rule);
    if (t) return ruleActionFor(t, obs);
  }
  const f = triggers.find((x) => x.kind === "followup");
  if (f) return ruleActionFor(f, obs);
  const agenda = triggers.find(t => t.kind === "agenda");
  return agenda ? ruleActionFor(agenda, obs) : null;
}

/** Deterministic agenda used when the LLM cannot write one (max 4, sorted by time). */
export function fallbackAgenda(obs: Observation): AgendaItem[] {
  const items: AgendaItem[] = [];
  for (const mem of obs.todayMemories.slice(0, 1)) {
    items.push({ at: "09:00", intent: `${memoryLabel(mem.content)} 응원하기`.slice(0, 16), why: "오늘이 그날이니까", rule: "memory_event_today", done: false });
  }
  if (isSajuCategory(obs.category)) {
    items.push({ at: "08:00", intent: "오늘 기운 알려 주기", why: "아침에 알면 하루 계획 세우기 편하니까", rule: "saju_morning_reading", done: false });
    items.push({ at: "18:00", intent: "별 보러 가기", why: "저녁 하늘이 맑으면 기분이 좋아", rule: null, done: false });
    items.push({ at: "21:30", intent: "오늘 하루 물어보기", why: "잠들기 전에 같이 정리하고 싶어", rule: "saju_evening_review", done: false });
  } else if (obs.category === "weather") {
    items.push({ at: "07:30", intent: "오늘 날씨 알려 주기", why: "나가기 전에 알면 든든하니까", rule: "weather_morning_brief", done: false });
    items.push({ at: "16:00", intent: "구름 구경하기", why: "하늘 보는 게 제일 좋아", rule: null, done: false });
    items.push({ at: "20:30", intent: "내일 날씨 알려 주기", why: "내일 옷 고를 때 편하게", rule: "weather_evening_preview", done: false });
  } else if (obs.category === "exercise") {
    items.push({ at: "18:30", intent: "같이 움직이기", why: "바쁘면 3분도 괜찮으니까", rule: "exercise_evening_nudge", done: false });
    items.push({ at: "21:00", intent: "오늘 하루 물어보기", why: "쉬는 날도 같이 쉬고 싶어서", rule: null, done: false });
  } else if (obs.category === "meal") {
    items.push({ at: "13:30", intent: "점심 챙겨 주기", why: "점심 잘 먹었는지 궁금하니까", rule: "meal_lunch_nudge", done: false });
    items.push({ at: "15:00", intent: "물 한 잔 같이 마시기", why: "오후엔 물 마시는 걸 놓치기 쉬워서", rule: "water_nudge", done: false });
    items.push({ at: "20:00", intent: "오늘 밥 얘기하기", why: "오늘 먹은 걸 같이 돌아보려고", rule: null, done: false });
  } else if (obs.category === "book") {
    if (obs.reading?.reminderOn && !obs.reading.doneToday) items.push({ at: obs.reading.reminderTime, intent: "오늘 읽을 분량 알려 주기", why: "정해 둔 시간에 같이 읽고 싶어서", rule: "reading_reminder", done: false });
    items.push({ at: "15:00", intent: "책장 정리하기", why: "다 읽은 책을 보면 뿌듯하니까", rule: null, done: false });
  } else {
    items.push({ at: "09:00", intent: "할 일 하나 같이 고르기", why: "하나만 골라 두면 시작하기 쉬우니까", rule: null, done: false });
    items.push({ at: "21:00", intent: "오늘 하루 물어보기", why: "잘한 걸 하나 찾아 주고 싶어", rule: null, done: false });
  }
  return items.sort((a, b) => a.at.localeCompare(b.at)).slice(0, 4);
}
