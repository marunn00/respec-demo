import { afterEach, expect, it, vi } from "vitest";
import { callLlmJson } from "@/lib/llm/client";
import { applyRuleJudgment } from "@/lib/llm/agent";
import { judgeCompletion } from "@/lib/llm/judge";
import { recognizeMealPhoto } from "@/lib/meal/vision";
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("never calls the remote text tier even with its key configured", async () => {
  vi.stubEnv("LLM_API_KEY", "configured-but-unused");
  vi.stubEnv("LLM_BASE_URL", "https://remote.invalid/v1");
  const fetcher = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
  const result = await callLlmJson({ kind: "chat", system: "s", messages: [], schema: {}, fallback: () => "template", config: { skipLocal: true, skipOllama: true } });
  expect(result).toMatchObject({ source: "template", data: "template" });
  expect(fetcher).not.toHaveBeenCalled();
});

it("makes at most one generation request when the local model fails", async () => {
  const fetcher = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
  const result = await callLlmJson({ kind: "chat", system: "s", messages: [], schema: {}, fallback: () => "template", config: { localBaseUrl: "http://127.0.0.1:1/v1", ollamaUrl: "http://127.0.0.1:2" } });
  expect(result.source).toBe("template"); expect(fetcher).toHaveBeenCalledTimes(1);
});

it("does not complete a guessed task when the owner's claim is ambiguous", () => {
  const todos = [{ id: 1, title: "독서" }, { id: 2, title: "일기" }];
  const ai = { intent: "complete_task" as const, taskIndex: 1, title: null, reflectionText: null, adjustmentInstruction: null, readingKind: null, readingTopic: null, memoryNote: null, reply: "다 했네" };
  expect(applyRuleJudgment(ai, todos, judgeCompletion("할 일 다 했어", todos), null)).toMatchObject({ intent: "chat", taskIndex: null });
});

it("uses only local Ollama vision even when legacy remote vision is configured", async () => {
  const calls: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => { calls.push(String(input)); throw new Error("offline"); });
  const draft = await recognizeMealPhoto({ buffer: Buffer.from([0]), mime: "image/png" }, { sparkBaseUrl: "https://remote.invalid/v1", sparkApiKey: "configured", sparkVisionModel: "vision", ollamaUrl: "http://127.0.0.1:1" });
  expect(draft.visionSource).toBe("none");
  expect(calls).toEqual(["http://127.0.0.1:1/api/chat"]);
});
