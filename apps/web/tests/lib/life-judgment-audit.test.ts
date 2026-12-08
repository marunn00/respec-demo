import { expect, it } from "vitest";
import cases from "../llm-eval/raon-cases.json";
import { judgeCompletion, extractMemoryFact } from "@/lib/llm/judge";
import { applyRuleJudgment } from "@/lib/llm/agent";
import type { LlmDialogueOutput } from "@/lib/llm/templates";
import { kstInstant } from "@/lib/life/clock";

// Characterize the deterministic coverage independently of model sampling/latency.
it.each(cases.judgment)("$id: verifies completion and owner facts even when the model omits them", c => {
  const todos = c.todos.map((title, i) => ({ id: 100 + i, title }));
  const empty: LlmDialogueOutput = { intent: "chat", taskIndex: null, memoryNote: null, reply: "응.", title: null, reflectionText: null, adjustmentInstruction: null, readingKind: null, readingTopic: null };
  const output = applyRuleJudgment(empty, todos, judgeCompletion(c.input, todos), extractMemoryFact(c.input, kstInstant("2026-12-05", "10:00")));
  expect(output.intent).toBe(c.expectIntent);
  expect(output.taskIndex).toBe(c.expectTaskIndex);
  expect(!!output.memoryNote).toBe(c.expectMemory);
  if ("expectMemoryKey" in c) expect(output.memoryNote?.key).toBe(c.expectMemoryKey);
});

it.each([
  { id: "j07", input: "물 아직 반밖에 못 마셨어", titles: ["물 2L 마시기", "스트레칭 10분"] },
  { id: "j34", input: "할 일 다 했어", titles: ["독서 30분", "일기 쓰기"] },
])("$id: rejects a guessed target even when the model declares completion", c => {
  const todos = c.titles.map((title, i) => ({ id: 100 + i, title }));
  const model: LlmDialogueOutput = { intent: "complete_task", taskIndex: 1, memoryNote: null, reply: "다 했구나.", title: null, reflectionText: null, adjustmentInstruction: null, readingKind: null, readingTopic: null };
  expect(applyRuleJudgment(model, todos, judgeCompletion(c.input, todos), null)).toMatchObject({ intent: "chat", taskIndex: null });
});
