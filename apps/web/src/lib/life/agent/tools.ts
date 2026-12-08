/**
 * The pet agent's fixed tool menu. The LLM picks exactly ONE action per decision; policy.ts
 * validates it before act.ts executes it.
 */
import type { VillageLocation } from "../../contracts";

export const AGENT_TOOLS = [
  "send_message",
  "request_photo",
  "send_saju_card",
  "send_weather_card",
  "schedule_followup",
  "create_task",
  "save_memory",
  "move_to",
  "do_nothing",
] as const;
export type AgentTool = (typeof AGENT_TOOLS)[number];

/** Tools that put a message in the user's inbox (count toward caps, need a trigger). */
export const CONTACT_TOOLS: ReadonlySet<AgentTool> = new Set(["send_message", "request_photo", "send_saju_card", "send_weather_card"]);

export const VILLAGE_LOCATIONS: readonly VillageLocation[] = ["home", "plaza", "garden", "observatory", "kitchen"];
export const MEAL_SLOTS = ["breakfast", "lunch", "dinner", "snack"] as const;
export type AgentMealSlot = (typeof MEAL_SLOTS)[number];

export interface AgentAction {
  tool: AgentTool;
  /** Korean, ≤40 chars: why the pet does this (shown in the UI). */
  reason: string;
  /** Trigger id from the observation this action answers, or null. */
  trigger: string | null;
  text: string | null;
  /** schedule_followup: "HH:MM" (KST, today/tomorrow) */
  at: string | null;
  title: string | null;
  minutes: number | null;
  key: string | null;
  content: string | null;
  location: VillageLocation | null;
  mealSlot: AgentMealSlot | null;
}

export type ActionSource = "agent" | "rules";

export const DO_NOTHING: AgentAction = {
  tool: "do_nothing",
  reason: "지금은 조용히 지켜보기",
  trigger: null,
  text: null,
  at: null,
  title: null,
  minutes: null,
  key: null,
  content: null,
  location: null,
  mealSlot: null,
};

export function makeAction(partial: Partial<AgentAction> & { tool: AgentTool; reason: string }): AgentAction {
  return { ...DO_NOTHING, ...partial };
}

/** Flat JSON schema (all fields present, unused ones null) — easiest shape for a small local model. */
export const AGENT_ACTION_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  properties: {
    tool: { type: "string", enum: [...AGENT_TOOLS] },
    trigger: { type: ["string", "null"] },
    reason: { type: "string" },
    text: { type: ["string", "null"] },
    at: { type: ["string", "null"] },
    title: { type: ["string", "null"] },
    minutes: { type: ["integer", "null"] },
    key: { type: ["string", "null"] },
    content: { type: ["string", "null"] },
    location: { type: ["string", "null"], enum: [...VILLAGE_LOCATIONS, null] },
    mealSlot: { type: ["string", "null"], enum: [...MEAL_SLOTS, null] },
  },
  required: ["tool", "trigger", "reason", "text", "at", "title", "minutes", "key", "content", "location", "mealSlot"],
};

function str(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  return t.length > 0 ? t.slice(0, max) : null;
}

/** Parses raw LLM output into an AgentAction; throws on an unknown tool so the caller falls back. */
export function normalizeAction(raw: unknown): AgentAction {
  if (!raw || typeof raw !== "object") throw new Error("agent_action_not_object");
  const r = raw as Record<string, unknown>;
  const tool = r.tool;
  if (typeof tool !== "string" || !(AGENT_TOOLS as readonly string[]).includes(tool)) {
    throw new Error("agent_action_unknown_tool");
  }
  const location = typeof r.location === "string" && (VILLAGE_LOCATIONS as readonly string[]).includes(r.location)
    ? (r.location as VillageLocation)
    : null;
  const mealSlot = typeof r.mealSlot === "string" && (MEAL_SLOTS as readonly string[]).includes(r.mealSlot)
    ? (r.mealSlot as AgentMealSlot)
    : null;
  const minutes = typeof r.minutes === "number" && Number.isFinite(r.minutes) ? Math.round(r.minutes) : null;
  return {
    tool: tool as AgentTool,
    trigger: str(r.trigger, 80),
    reason: str(r.reason, 40) ?? "",
    text: str(r.text, 300),
    at: str(r.at, 25),
    title: str(r.title, 60),
    minutes,
    key: str(r.key, 40),
    content: str(r.content, 200),
    location,
    mealSlot,
  };
}

export const TOOL_MENU_KO = `- send_message{text}: 먼저 말 걸기 (트리거가 있을 때만)
- request_photo{mealSlot,text}: 끼니 사진 기록 부탁 (식단 펫)
- send_saju_card{text}: 오늘의 기운 카드 보내기 (사주 펫)
- send_weather_card{text}: 오늘 날씨 카드 보내기 (날씨 펫)
- schedule_followup{at:"HH:MM",content}: 나중에 다시 물어볼 일 예약
- create_task{title,minutes}: 사용자가 하겠다고 한 일을 할 일로 등록
- save_memory{key,content}: 오래 기억할 사실 저장
- move_to{location}: 마을 안에서 이동 (home|plaza|garden|observatory|kitchen)
- do_nothing{}: 지금은 아무것도 안 하기`;
