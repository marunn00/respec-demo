import { expect, it } from "vitest";
import { DIALOGUE_JSON_SCHEMA, buildDialogueSystemPrompt } from "@/lib/llm/agent";

it("does not spend decode time on irrelevant null fields", () => {
  expect(DIALOGUE_JSON_SCHEMA.required).toEqual(["intent", "reply"]);
});

it("keeps judgment, owner facts and complete-task indices in a compact prompt", () => {
  const prompt = buildDialogueSystemPrompt({
    pet: { name: "콩이", species: "panda", track: "goal", category: "study", formStage: 1, archetype: "다정한 동반자", mood: "calm", level: 1, streak: 0 },
    memories: [{ key: "allergy", content: "땅콩 알레르기" }], todoTasks: [{ title: "영어 단어", difficulty: 1, phase: 1 }], activePlanTitle: "영어 연습", latestReadingSummary: null,
  });
  expect(prompt).toContain("땅콩 알레르기");
  expect(prompt).toContain("1.");
  expect(prompt).toContain("진행 중");
  expect(prompt.length).toBeLessThan(1100);
});
