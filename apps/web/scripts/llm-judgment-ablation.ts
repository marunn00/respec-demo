/** Read-only Raon client: same 34 inputs, crossed prompt/schema variants and complete raw evidence. */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import ts from "typescript";
import { createHash } from "node:crypto";
import { buildDialogueSystemPrompt, DIALOGUE_JSON_SCHEMA, applyRuleJudgment } from "../src/lib/llm/agent";
import { judgeCompletion, extractMemoryFact } from "../src/lib/llm/judge";
import type { LlmDialogueOutput } from "../src/lib/llm/templates";
import { kstInstant } from "../src/lib/life/clock";

interface Case { id: string; input: string; todos: string[]; expectIntent: string; expectTaskIndex: number | null; expectMemory: boolean }
const cases = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../tests/llm-eval/raon-cases.json"), "utf8")).judgment as Case[];
const baselineRef = process.env.ABLATION_BASELINE_REF ?? "2188471";
const source = execFileSync("git", ["show", `${baselineRef}:apps/web/src/lib/llm/agent.ts`], { encoding: "utf8" });
const parsed = ts.createSourceFile("historical-agent.ts", source, ts.ScriptTarget.Latest, true);
const names = ["buildDialogueSystemPrompt", "describeUser", "dialogueFewShot"];
const blocks = parsed.statements.filter(s => ts.isFunctionDeclaration(s) && names.includes(s.name?.text ?? "") || ts.isVariableStatement(s) && s.declarationList.declarations.some(d => d.name.getText(parsed) === "DIALOGUE_JSON_SCHEMA"));
if (blocks.length !== 4) throw new Error("historical_prompt_definitions_missing");
const historical = {} as { buildDialogueSystemPrompt: typeof buildDialogueSystemPrompt; DIALOGUE_JSON_SCHEMA: typeof DIALOGUE_JSON_SCHEMA };
vm.runInNewContext(ts.transpileModule(blocks.map(b => b.getText(parsed)).join("\n"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports: historical });

function normalized(raw: Record<string, unknown>): LlmDialogueOutput {
  return { intent: raw.intent as LlmDialogueOutput["intent"], taskIndex: typeof raw.taskIndex === "number" ? raw.taskIndex : null, title: null, reflectionText: null, adjustmentInstruction: null, readingKind: null, readingTopic: null, memoryNote: raw.memoryNote as LlmDialogueOutput["memoryNote"] ?? null, reply: typeof raw.reply === "string" ? raw.reply : "" };
}
function correct(out: LlmDialogueOutput, c: Case) {
  const completes = ["complete_task", "save_reflection"].includes(out.intent) && out.taskIndex !== null;
  return (c.expectIntent === "complete_task" ? completes && out.taskIndex === c.expectTaskIndex : !completes) && !!out.memoryNote === c.expectMemory;
}
function stats(values: number[]) {
  const a = [...values].sort((x, y) => x - y);
  return { p50: (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2, p95: a[Math.min(a.length - 1, Math.floor(a.length * .95))] };
}

async function main() {
  console.log("SOURCE_SHA256 " + createHash("sha256").update(fs.readFileSync(path.resolve(__dirname, "../src/lib/llm/agent.ts"))).digest("hex"));
  const rows: { id: string; variant: string; rawOk: boolean; pipelineOk: boolean; ms: number }[] = [];
  const selected = process.env.ABLATION_VARIANTS?.split(",") ?? ["old/full", "old/sparse", "compact/full", "compact/sparse"];
  for (const c of cases) {
    const params: Parameters<typeof buildDialogueSystemPrompt>[0] = { pet: { name: "콩이", species: "panda", track: "goal", category: "study", formStage: 1, archetype: "다정한 동반자", mood: "calm", level: 1, streak: 0 }, memories: [], todoTasks: c.todos.map(title => ({ title, difficulty: 1, phase: 1 })), activePlanTitle: null, latestReadingSummary: null };
    const todos = c.todos.map((title, i) => ({ id: 100 + i, title }));
    const judgment = judgeCompletion(c.input, todos);
    const fact = extractMemoryFact(c.input, kstInstant("2026-12-05", "10:00"));
    for (const variant of selected) {
      const system = variant.startsWith("old/") ? historical.buildDialogueSystemPrompt(params) : buildDialogueSystemPrompt(params);
      const schema = variant.endsWith("/full") ? historical.DIALOGUE_JSON_SCHEMA : DIALOGUE_JSON_SCHEMA;
      const started = performance.now();
      const response = await fetch(`${process.env.LOCAL_LLM_BASE_URL ?? "http://127.0.0.1:8000/v1"}/chat/completions`, { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(30_000), body: JSON.stringify({ model: "Raon-1-nano", messages: [{ role: "system", content: system }, { role: "user", content: c.input }], temperature: .1, max_tokens: 400, chat_template_kwargs: { enable_thinking: false }, response_format: { type: "json_schema", json_schema: { name: "structured_response", strict: true, schema } } }) });
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${await response.text()}`);
      const data = await response.json();
      const ms = Math.round(performance.now() - started);
      const raw = JSON.parse(data.choices[0].message.content) as Record<string, unknown>;
      const output = normalized(raw);
      const pipeline = applyRuleJudgment(output, todos, judgment, fact);
      const row = { id: c.id, variant, rawOk: correct(output, c), pipelineOk: correct(pipeline, c), ms };
      rows.push(row);
      console.log(JSON.stringify({ ...row, raw, pipeline, judgment, fact, usage: data.usage, timings: data.timings, promptChars: system.length, baselineRef }));
    }
  }
  for (const variant of selected) {
    const a = rows.filter(r => r.variant === variant);
    console.log("SUMMARY_JSON " + JSON.stringify({ variant, n: a.length, raw: a.filter(r => r.rawOk).length, pipeline: a.filter(r => r.pipelineOk).length, ...stats(a.map(r => r.ms)) }));
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
