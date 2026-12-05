import { describe, expect, it } from "vitest";
import { appendDialogueResult, itemsFromHistory, mergeLocalItems, userItem } from "@/components/chat/chatModel";

describe("chat reply is shown once after the history reload", () => {
  it("multi-sentence pet reply does not duplicate when the server stores it as one message", () => {
    const now = new Date("2026-12-05T11:05:00Z");
    const full = "안녕! 나는 코코야. 오늘은 어떤 이야기로 나랑 놀아줄래?";
    const local = appendDialogueResult([userItem("안녕?", now)], {
      reply: full,
      replyParts: ["안녕! 나는 코코야.", "오늘은 어떤 이야기로 나랑 놀아줄래?"],
      factBadge: null,
      mealDraft: null,
    }, now);
    const server = itemsFromHistory([
      { id: 9, role: "user", content: "안녕?", factBadge: null, isProactive: false, createdAt: "2026-12-05T11:05:00.000Z" },
      { id: 10, role: "assistant", content: full, factBadge: null, isProactive: false, createdAt: "2026-12-05T11:05:00.002Z" },
    ] as never);
    const merged = mergeLocalItems(server, local);
    const petTexts = merged.filter((m) => m.role === "pet").map((m) => m.text);
    expect(petTexts).toEqual(["안녕! 나는 코코야.", "오늘은 어떤 이야기로 나랑 놀아줄래?"]);
    expect(merged.filter((m) => m.role === "user")).toHaveLength(1);
  });
});
