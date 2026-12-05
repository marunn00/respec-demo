import { describe, expect, it } from "vitest";
import { parseSheetQuery, withSheetQuery } from "@/components/shell/sheetUrl";
import { cardFromServer, itemsFromHistory } from "@/components/chat/chatModel";

describe("sheet ⇄ URL (QA P1-7)", () => {
  it("round-trips every sheet kind", () => {
    for (const s of [
      { kind: "chat" as const, petId: 12 },
      { kind: "pet" as const, petId: 3 },
      { kind: "today" as const, petId: null },
      { kind: "install" as const, petId: null },
      { kind: "panel" as const, petId: 4, panel: "meal" },
    ]) {
      const url = withSheetQuery("/home", s);
      expect(parseSheetQuery(url.slice(url.indexOf("?")))).toEqual(s.kind === "panel" ? s : { kind: s.kind, petId: s.petId });
    }
  });
  it("swapping replaces the previous sheet query; closing strips it and keeps other params", () => {
    const chat = withSheetQuery("/home?room=4", { kind: "chat", petId: 2 });
    expect(chat).toBe("/home?room=4&chat=2");
    expect(withSheetQuery(chat, { kind: "pet", petId: 2 })).toBe("/home?room=4&pet=2");
    expect(withSheetQuery(chat, null)).toBe("/home?room=4");
  });
  it("garbage ids do not open sheets", () => {
    expect(parseSheetQuery("?chat=abc")).toBeNull();
    expect(parseSheetQuery("?room=3")).toBeNull();
  });
});

describe("server chat cards", () => {
  it("saju-today and meal_saved cards render from server items (survive reload)", () => {
    expect(cardFromServer({ kind: "saju-today", headline: "맑은 출발", summary: "s", fortune: { theme: "t" } })).toMatchObject({
      kind: "saju",
      headline: "맑은 출발",
    });
    expect(cardFromServer({ kind: "meal_saved", data: { slot: "lunch", items: [{ name: "비빔밥" }] } })).toEqual({
      kind: "meal_saved",
      slot: "lunch",
      names: ["비빔밥"],
    });
    expect(cardFromServer({ kind: "unknown" })).toBeUndefined();
    expect(cardFromServer(null)).toBeUndefined();
  });
  it("history items carry card + intent", () => {
    const items = itemsFromHistory([
      {
        id: 9,
        petId: 1,
        role: "assistant",
        content: "오늘 기운 왔어",
        factBadge: null,
        isProactive: true,
        createdAt: "2026-12-05T00:00:00.000Z",
        agentReason: "아침 첫 기운",
        agentIntent: "saju_morning",
        card: { kind: "saju-today", headline: "h", summary: "s" },
      },
    ]);
    const last = items[items.length - 1];
    expect(last.intent).toBe("saju_morning");
    expect(last.attachment?.kind).toBe("saju");
  });
});
