/** Client-only ablation: alternate identical inputs, record llama.cpp's actual token/timing counters. */
import fs from "node:fs";
import { createHash } from "node:crypto";
import { buildDialogueSystemPrompt, DIALOGUE_JSON_SCHEMA } from "../src/lib/llm/agent";

const fixtures = JSON.parse(fs.readFileSync(new URL("../tests/llm-eval/raon-cases.json", import.meta.url), "utf8"));
async function main() {
  console.log("SOURCE_SHA256 " + createHash("sha256").update(fs.readFileSync(new URL("../src/lib/llm/agent.ts", import.meta.url))).digest("hex"));
  const rows = [];
  for (const c of fixtures.judgment.filter((_: unknown, i: number) => [0, 6, 16, 29].includes(i))) {
    const system = buildDialogueSystemPrompt({
      pet: { name: "콩이", species: "panda", track: "goal", category: "study", formStage: 1, archetype: "다정한 동반자", mood: "calm", level: 1, streak: 0 },
      memories: [], todoTasks: c.todos.map((title: string) => ({ title, difficulty: 1, phase: 1 })), activePlanTitle: null, latestReadingSummary: null,
    });
    for (const variant of ["full", "sparse", "short-prompt"] as const) {
      const sparse = { ...DIALOGUE_JSON_SCHEMA, required: ["intent", "reply"] };
      const full = { ...DIALOGUE_JSON_SCHEMA, required: Object.keys(DIALOGUE_JSON_SCHEMA.properties as object) };
      const prompt = variant === "short-prompt"
        ? `너는 다정한 펫 콩이야. JSON으로 답해. intent는 chat/complete_task/add_task/adjust_plan/generate_reading/save_reflection 중 하나야. 명확한 완료 보고만 complete_task와 taskIndex(1부터)를 채워. 하기 싫다, 진행 중, 내일 할게, 반쯤은 완료가 아니야. 오래 기억할 사실만 memoryNote {key,content,importance:1~3}에 남겨. reply는 반말 한 문장, 이모지·점수·도구명 없이. 해당 없는 필드는 생략해. 할 일: ${c.todos.map((s: string, i: number) => `${i + 1}. ${s}`).join(" / ")}`
        : system + (variant === "sparse" ? "\n해당 없는 필드는 생략해. reply는 짧은 한 문장." : "");
      const start = performance.now();
      const res = await fetch(`${process.env.LOCAL_LLM_BASE_URL ?? "http://127.0.0.1:8000/v1"}/chat/completions`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: "Raon-1-nano", messages: [{ role: "system", content: prompt }, { role: "user", content: c.input }], temperature: 0.1, max_tokens: 400, chat_template_kwargs: { enable_thinking: false }, response_format: { type: "json_schema", json_schema: { name: "structured_response", strict: true, schema: variant === "full" ? full : sparse } } }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const row = { id: c.id, variant, wallMs: Math.round(performance.now() - start), promptChars: prompt.length, usage: data.usage, timings: data.timings, content: data.choices[0].message.content };
      rows.push(row); console.log(JSON.stringify(row));
    }
  }
  console.log("PROFILE_JSON " + JSON.stringify(rows));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
