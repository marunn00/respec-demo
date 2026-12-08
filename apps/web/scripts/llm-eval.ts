/**
 * Raon / local LLM eval against tests/llm-eval/raon-cases.json.
 *
 *   LOCAL_LLM_BASE_URL=http://127.0.0.1:8000/v1 npx tsx scripts/llm-eval.ts [--label Q8_MTP] [--suite judgment|agent|all]
 *
 * judgment suite — dialogue turns:
 *   llm-only  : the model's own intent/taskIndex/memory decision (what we measured before: 4/8)
 *   pipeline  : model output followed by deterministic completion/memory verification (applyRuleJudgment)
 * agent suite — tool choice for life-engine scenarios:
 *   llm-raw   : the model's chosen tool
 *   pipeline  : after the policy layer (rejected → rules fallback / do_nothing), i.e. what the pet actually does
 * Also reports JSON validity and mean/p95 latency. Never falls back to other tiers.
 */
import fs from "node:fs";
import path from "node:path";
import { requestSparkJson, type ChatTurn } from "../src/lib/llm/client";
import { applyRuleJudgment, buildDialogueSystemPrompt, DIALOGUE_JSON_SCHEMA } from "../src/lib/llm/agent";
import { extractMemoryFact, judgeCompletion } from "../src/lib/llm/judge";
import type { LlmDialogueOutput } from "../src/lib/llm/templates";
import { buildActionCandidates, buildCandidateSystemPrompt, buildCandidateUserPrompt, candidateSchema, chooseCandidate } from "../src/lib/life/agent/plan";
import { checkAction } from "../src/lib/life/agent/policy";
import { AGENT_ACTION_SCHEMA, normalizeAction } from "../src/lib/life/agent/tools";
import type { Observation } from "../src/lib/life/agent/observe";
import { collectTriggers, fallbackAction } from "../src/lib/life/rules";
import { routineSlotAt } from "../src/lib/life/routine";
import { kstInstant } from "../src/lib/life/clock";

interface JudgmentCase {
  id: string;
  input: string;
  todos: string[];
  expectIntent: string;
  expectTaskIndex: number | null;
  expectMemory: boolean;
  expectMemoryKey?: string;
}
interface AgentCase {
  id: string;
  category: "meal" | "saju";
  kst: string;
  facts: Record<string, unknown>;
  contactsToday: number;
  lastUserMessage?: string;
  /** Pet-written agenda items (no rule) — tests the agent acting on its own plan. */
  agenda?: { at: string; intent: string }[];
  expectTool: string[];
}

const args = process.argv.slice(2);
const arg = (name: string, def: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const label = arg("label", process.env.LOCAL_LLM_MODEL ?? "local");
const suite = arg("suite", "all");
const baseUrl = process.env.LOCAL_LLM_BASE_URL ?? "http://127.0.0.1:8000/v1";
const model = process.env.LOCAL_LLM_MODEL ?? "Raon-1-nano";
const EVAL_DATE = "2026-12-05";

const cases = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, "../tests/llm-eval/raon-cases.json"), "utf8")
) as { judgment: JudgmentCase[]; agent: AgentCase[] };

async function call(system: string, messages: ChatTurn[], schema: Record<string, unknown>, temperature: number) {
  const t0 = Date.now();
  try {
    const raw = await requestSparkJson({
      baseUrl,
      apiKey: "local",
      omitAuth: true,
      model,
      system,
      messages,
      schema,
      timeoutMs: 30_000,
      temperature,
      maxTokens: 400,
    });
    return { raw, ms: Date.now() - t0, ok: true as const };
  } catch (err) {
    return { raw: null, ms: Date.now() - t0, ok: false as const, err: err instanceof Error ? err.message : String(err) };
  }
}

function stats(ms: number[]) {
  const s = [...ms].sort((a, b) => a - b);
  const mean = s.reduce((a, b) => a + b, 0) / Math.max(1, s.length);
  const p50 = s.length % 2 ? s[Math.floor(s.length / 2)] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  return { mean: Math.round(mean), p50, p95: s[Math.min(s.length - 1, Math.floor(s.length * 0.95))] ?? 0 };
}

function judgmentCorrect(out: LlmDialogueOutput, c: JudgmentCase): boolean {
  // save_reflection with a taskIndex also completes that task in agent.ts.
  const completes = (out.intent === "complete_task" || out.intent === "save_reflection") && out.taskIndex !== null;
  const intentOk =
    c.expectIntent === "complete_task" ? completes && out.taskIndex === c.expectTaskIndex : !completes;
  const memOk = c.expectMemory ? !!out.memoryNote : !out.memoryNote;
  return intentOk && memOk;
}

async function runJudgment() {
  let jsonOk = 0;
  let llmOnly = 0;
  let pipeline = 0;
  const lat: number[] = [];
  const ruleLat: number[] = [];
  const misses: string[] = [];
  const now = kstInstant(EVAL_DATE, "10:00");
  for (const c of cases.judgment) {
    const todos = c.todos.map((title, i) => ({ id: 100 + i, title }));
    const system = buildDialogueSystemPrompt({
      pet: { name: "콩이", species: "panda", track: "goal", category: "study", formStage: 1, archetype: "다정한 동반자", mood: "calm", level: 1, streak: 0 },
      memories: [],
      todoTasks: todos.map((t) => ({ title: t.title, difficulty: 1, phase: 1 })),
      activePlanTitle: null,
      latestReadingSummary: null,
    });
    const r = await call(system, [{ role: "user", content: c.input }], DIALOGUE_JSON_SCHEMA, 0.1);
    lat.push(r.ms);
    let out: LlmDialogueOutput | null = null;
    if (r.ok && r.raw && typeof r.raw === "object" && typeof (r.raw as { intent?: unknown }).intent === "string") {
      jsonOk += 1;
      const raw = r.raw as Record<string, unknown>;
      out = {
        intent: raw.intent as LlmDialogueOutput["intent"],
        taskIndex: typeof raw.taskIndex === "number" ? raw.taskIndex : null,
        title: null,
        reflectionText: null,
        adjustmentInstruction: null,
        readingKind: null,
        readingTopic: null,
        memoryNote: raw.memoryNote && typeof raw.memoryNote === "object" ? (raw.memoryNote as LlmDialogueOutput["memoryNote"]) : null,
        reply: typeof raw.reply === "string" ? raw.reply : "",
      };
    }
    const base: LlmDialogueOutput = out ?? {
      intent: "chat", taskIndex: null, title: null, reflectionText: null, adjustmentInstruction: null,
      readingKind: null, readingTopic: null, memoryNote: null, reply: "",
    };
    const ruleStart = performance.now();
    const piped = applyRuleJudgment(base, todos, judgeCompletion(c.input, todos), extractMemoryFact(c.input, now));
    ruleLat.push(performance.now() - ruleStart);
    const a = out ? judgmentCorrect(out, c) : false;
    const b = judgmentCorrect(piped, c);
    if (a) llmOnly += 1;
    if (b) pipeline += 1;
    if (!b) misses.push(`${c.id} "${c.input}" → ${piped.intent}/${piped.taskIndex}/${piped.memoryNote ? "mem" : "-"}`);
  }
  const n = cases.judgment.length;
  const l = stats(lat);
  console.log(`\n[${label}] judgment (${n} cases)`);
  console.log(`  JSON valid      ${jsonOk}/${n} (${Math.round((jsonOk / n) * 100)}%)`);
  console.log(`  llm-only        ${llmOnly}/${n} (${Math.round((llmOnly / n) * 100)}%)`);
  console.log(`  pipeline(rules) ${pipeline}/${n} (${Math.round((pipeline / n) * 100)}%)`);
  console.log(`  latency mean ${l.mean} ms, p50 ${l.p50} ms, p95 ${l.p95} ms`);
  const ruleMaxMs = Math.round(Math.max(...ruleLat) * 1000) / 1000;
  console.log(`  deterministic verification max ${ruleMaxMs} ms (no model call)`);
  for (const m of misses) console.log(`  miss: ${m}`);
  return { n, jsonOk, llmOnly, pipeline, ...l, ruleMaxMs };
}

function scenarioObservation(c: AgentCase): Observation {
  const at = kstInstant(EVAL_DATE, c.kst);
  const [h, m] = c.kst.split(":").map(Number);
  const f = c.facts as Record<string, number | boolean | string | undefined>;
  const obs: Observation = {
    petId: 1, userId: 1, nickname: "eval", petName: c.category === "meal" ? "콩이" : "별이",
    category: c.category, track: c.category === "meal" ? "goal" : "life",
    species: c.category === "meal" ? "panda" : "spirit", archetype: "다정한 동반자", minor: false,
    at: at.toISOString(), date: EVAL_DATE, hhmm: c.kst, minutes: h * 60 + m,
    slot: routineSlotAt(c.category, at), quiet: h >= 23 || h < 7, mood: 70, energy: 70,
    contactsToday: c.contactsToday, userContactsToday: c.contactsToday, caps: { pet: 4, user: 6 },
    fired: f.eveningAsked ? { [`saju_evening_review:${EVAL_DATE}`]: at.toISOString() } : {},
    mutedIntents: {},
    lastContactAt: null, lastAction: null,
    meal: c.category === "meal"
      ? {
          hasProfile: true, breakfast: !!f.breakfastLogged, lunch: !!f.lunchLogged, dinner: !!f.dinnerLogged,
          waterMl: Number(f.waterPct ?? 0) * 15, waterGoalMl: 1500, waterPct: Number(f.waterPct ?? 0), riskAlert: !!f.riskAlert,
        }
      : null,
    saju: c.category === "saju"
      ? { readingToday: !!f.readingToday, fortune: { dayPillar: "갑자", theme: "차분한 정리", advice: "미뤄 둔 일 하나만 끝내 보자." } }
      : null,
    memories: f.memoryToday ? [{ key: "exam", content: `${EVAL_DATE}(토) ${String(f.memoryToday).replace("오늘 ", "")}` }] : [],
    reflections: [],
    todayMemories: f.memoryToday ? [{ key: "exam", content: `${EVAL_DATE}(토) ${String(f.memoryToday).replace("오늘 ", "")}` }] : [],
    recentMessages: c.lastUserMessage ? [{ role: "user", content: c.lastUserMessage, proactive: false, at: at.toISOString() }] : [],
    followups: [],
    agenda: c.agenda ? c.agenda.map((a) => ({ at: a.at, intent: a.intent, why: "", rule: null, done: false })) : null, lastSeenAt: null, daysAway: Number(f.daysAway ?? 0),
    newUserMessage: c.lastUserMessage ? { id: 7, content: c.lastUserMessage } : null,
    triggers: [],
  };
  obs.triggers = collectTriggers(obs);
  return obs;
}

async function runAgent() {
  let jsonOk = 0;
  let raw = 0;
  let pipeline = 0;
  const lat: number[] = [];
  const misses: string[] = [];
  for (const c of cases.agent) {
    const obs = scenarioObservation(c);
    const candidates = buildActionCandidates(obs);
    const r = await call(buildCandidateSystemPrompt(obs), [{ role: "user", content: buildCandidateUserPrompt(obs, candidates) }], candidateSchema(candidates), 0.1);
    lat.push(r.ms);
    let tool = "invalid";
    let final = "do_nothing";
    try {
      const action = chooseCandidate(r.raw, candidates);
      jsonOk += 1;
      tool = action.tool;
      const v = checkAction(action, obs);
      if (v.ok) final = v.action.tool;
      else {
        const fb = fallbackAction(obs);
        const fv = fb ? checkAction(fb, obs) : null;
        final = fv && fv.ok ? fv.action.tool : "do_nothing";
      }
    } catch {
      const fb = fallbackAction(obs);
      const fv = fb ? checkAction(fb, obs) : null;
      final = fv && fv.ok ? fv.action.tool : "do_nothing";
    }
    if (c.expectTool.includes(tool)) raw += 1;
    if (c.expectTool.includes(final)) pipeline += 1;
    if (!c.expectTool.includes(final) || !c.expectTool.includes(tool)) {
      misses.push(`${c.id} expect ${c.expectTool.join("|")} raw=${tool} final=${final}`);
    }
  }
  const n = cases.agent.length;
  const l = stats(lat);
  console.log(`\n[${label}] agent tool choice (${n} scenarios)`);
  console.log(`  JSON valid      ${jsonOk}/${n} (${Math.round((jsonOk / n) * 100)}%)`);
  console.log(`  llm-raw         ${raw}/${n} (${Math.round((raw / n) * 100)}%)`);
  console.log(`  pipeline(policy) ${pipeline}/${n} (${Math.round((pipeline / n) * 100)}%)`);
  console.log(`  latency mean ${l.mean} ms, p50 ${l.p50} ms, p95 ${l.p95} ms`);
  for (const m of misses) console.log(`  miss: ${m}`);
  return { n, jsonOk, raw, pipeline, ...l };
}

async function main() {
  console.log(`eval ${label} @ ${baseUrl} model=${model}`);
  const result: Record<string, unknown> = { label, model, baseUrl };
  if (suite === "all" || suite === "judgment") result.judgment = await runJudgment();
  if (suite === "all" || suite === "agent") result.agent = await runAgent();
  console.log(`RESULT_JSON ${JSON.stringify(result)}`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
