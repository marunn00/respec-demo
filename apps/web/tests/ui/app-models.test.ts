import { describe, expect, it } from "vitest";
import {
  buildHomeModel,
  buildTodayCard,
  fallbackLifeState,
  fallbackRoutineSlot,
  nextPlanLine,
  type AgentLifeState,
} from "@/components/home/homeModel";
import {
  badgeLabel,
  buildFallbackThreads,
  relativeTimeKo,
  sortThreads,
  unreadTotal,
} from "@/components/inbox/inboxModel";
import { annotateReason, appendDialogueResult, itemsFromHistory, mergeLocalItems, userItem } from "@/components/chat/chatModel";
import { josa } from "@/components/shell/josa";
import type { InboxThreadDto } from "@/lib/contracts";
import type { PetSummary } from "@/lib/pets";

function pet(id: number, category: PetSummary["category"], name = `펫${id}`): PetSummary {
  return {
    id,
    userId: 1,
    track: category === "saju" ? "life" : "goal",
    category,
    name,
    species: category === "saju" ? "spirit" : "panda",
    formStage: 1,
    rarity: "common",
    archetype: "",
    genome: {} as PetSummary["genome"],
    wearables: { head: null, face: null, back: null },
    xp: 0,
    level: 1,
    streak: 0,
    mood: "neutral",
    isOnDesktop: false,
    lastProactiveAt: null,
    room: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
}

// 2026-12-05 13:30 KST
const NOW = new Date("2026-12-05T04:30:00.000Z");

function thread(petId: number, unread: number, createdAt: string | null): InboxThreadDto {
  return {
    petId,
    petName: `펫${petId}`,
    species: "panda",
    formStage: 1,
    category: "meal",
    lastMessage: createdAt ? { id: petId, content: "안녕", isProactive: true, createdAt } : null,
    unread,
  };
}

describe("home model", () => {
  it("home_renders_empty_state: zero pets shows the adopt CTA and no village pets", () => {
    const m = buildHomeModel({ pets: [], lifeStates: {}, threads: [], now: NOW });
    expect(m.isEmpty).toBe(true);
    expect(m.showAdoptCta).toBe(true);
    expect(m.villagePets).toEqual([]);
    expect(m.cards).toEqual([]);
  });

  it("one pet with missing life-state falls back to a routine without crashing", () => {
    const m = buildHomeModel({ pets: [pet(1, "meal")], lifeStates: { 1: null }, threads: [], now: NOW });
    expect(m.showAdoptCta).toBe(false);
    expect(m.villagePets).toHaveLength(1);
    expect(m.villagePets[0].routineSlot).toBe("meal");
    expect(m.villagePets[0].location).toBe("kitchen");
    expect(m.cards[0].nextPlan).toMatch(/^14:00 /);
  });

  it("unread threads mark the pet with ! and sort first", () => {
    const m = buildHomeModel({
      pets: [pet(1, "saju"), pet(2, "meal")],
      lifeStates: {},
      threads: [thread(1, 0, "2026-12-05T04:00:00.000Z"), thread(2, 2, "2026-12-05T01:00:00.000Z")],
      now: NOW,
    });
    expect(m.villagePets.find((p) => p.id === 2)?.hasUnread).toBe(true);
    expect(m.cards[0].petId).toBe(2);
    expect(m.unreadTotal).toBe(2);
  });

  it("agenda wins over routine for the next plan line", () => {
    const state: AgentLifeState = {
      ...fallbackLifeState(pet(1, "meal"), NOW),
      agenda: [
        { at: "2026-12-05T03:00:00.000Z", intent: "아침 확인", done: true },
        { at: "2026-12-05T06:00:00.000Z", intent: "물 한 잔 권하기", done: false },
      ],
    };
    expect(nextPlanLine(state, NOW)).toBe("15:00 물 한 잔 권하기");
  });

  it("agenda wall times (HH:MM, KST) from the life engine work like ISO times", () => {
    const state: AgentLifeState = {
      ...fallbackLifeState(pet(1, "meal"), NOW),
      agenda: [
        { at: "08:00", intent: "아침 확인", done: true },
        { at: "13:00", intent: "지난 일", done: false },
        { at: "15:00", intent: "물 한 잔 권하기", done: false },
      ],
    };
    expect(nextPlanLine(state, NOW)).toBe("15:00 물 한 잔 권하기");
  });

  it("routine slots follow KST", () => {
    expect(fallbackRoutineSlot(new Date("2026-12-05T15:00:00.000Z"))).toBe("sleep"); // 00:00 KST
    expect(fallbackRoutineSlot(new Date("2026-12-05T00:30:00.000Z"))).toBe("morning"); // 09:30 KST
    expect(fallbackRoutineSlot(new Date("2026-12-05T12:00:00.000Z"))).toBe("evening"); // 21:00 KST
  });
});

describe("inbox model", () => {
  it("inbox_sorts_and_badges", () => {
    const sorted = sortThreads([
      thread(1, 0, "2026-12-05T01:00:00.000Z"),
      thread(2, 3, null),
      thread(3, 1, "2026-12-05T04:00:00.000Z"),
    ]);
    expect(sorted.map((t) => t.petId)).toEqual([3, 1, 2]);
    expect(unreadTotal(sorted)).toBe(4);
    expect(badgeLabel(0)).toBeNull();
    expect(badgeLabel(4)).toBe("4");
    expect(badgeLabel(12)).toBe("9+");
  });

  it("fallback threads count pet messages after the last read id", () => {
    const threads = buildFallbackThreads(
      [pet(1, "saju")],
      {
        1: [
          { id: 10, petId: 1, role: "pet", content: "a", factBadge: null, isProactive: false, createdAt: "2026-12-05T01:00:00.000Z" },
          { id: 11, petId: 1, role: "user", content: "b", factBadge: null, isProactive: false, createdAt: "2026-12-05T01:01:00.000Z" },
          { id: 12, petId: 1, role: "pet", content: "c", factBadge: null, isProactive: true, createdAt: "2026-12-05T01:02:00.000Z" },
        ],
      },
      { 1: 10 }
    );
    expect(threads[0].unread).toBe(1);
    expect(threads[0].lastMessage?.isProactive).toBe(true);
  });

  it("relative time reads like a DM list", () => {
    expect(relativeTimeKo("2026-12-05T04:29:40.000Z", NOW)).toBe("방금");
    expect(relativeTimeKo("2026-12-05T04:10:00.000Z", NOW)).toBe("20분");
    expect(relativeTimeKo("2026-12-04T04:00:00.000Z", NOW)).toBe("어제");
    expect(relativeTimeKo("2026-12-01T04:00:00.000Z", NOW)).toBe("12월 1일");
  });
});

describe("chat model", () => {
  it("chat_attaches_meal_draft_card to the last reply bubble", () => {
    const items = [userItem("점심에 비빔밥 먹었어", NOW)];
    const draft = {
      slot: "lunch" as const,
      items: [{ code: "bibimbap", name: "비빔밥", portion: 1, sure: true }],
      unmatched: [],
      source: "template",
    };
    const out = appendDialogueResult(
      items,
      { reply: "맛있었겠다", replyParts: ["맛있었겠다", "이거 저장할까?"], factBadge: null, mealDraft: draft as never },
      NOW
    );
    expect(out).toHaveLength(3);
    expect(out[0].pending).toBe(false);
    expect(out[1].attachment).toBeUndefined();
    expect(out[2].attachment).toEqual({ kind: "meal_draft", draft });
  });

  it("no card when the draft is empty", () => {
    const out = appendDialogueResult([], {
      reply: "응",
      replyParts: [],
      factBadge: null,
      mealDraft: { slot: null, items: [], unmatched: [], source: "template" } as never,
    });
    expect(out).toHaveLength(1);
    expect(out[0].attachment).toBeUndefined();
  });

  it("agent reason goes under the latest proactive message only", () => {
    const items = itemsFromHistory([
      { id: 1, petId: 1, role: "pet", content: "아침", factBadge: null, isProactive: true, createdAt: "2026-12-05T00:00:00.000Z" },
      { id: 2, petId: 1, role: "pet", content: "점심 뭐 먹었어?", factBadge: null, isProactive: true, createdAt: "2026-12-05T04:30:00.000Z" },
      { id: 3, petId: 1, role: "user", content: "아직", factBadge: null, isProactive: false, createdAt: "2026-12-05T04:31:00.000Z" },
    ]);
    const out = annotateReason(items, { tool: "send_message", reason: "점심 기록이 아직 없어서", at: NOW.toISOString(), source: "agent" });
    expect(out[0].reason).toBeUndefined();
    expect(out[1].reason).toBe("점심 기록이 아직 없어서");
    expect(annotateReason(items, undefined)).toBe(items);
  });
});

describe("chat reload merge", () => {
  const draft = { slot: "lunch" as const, items: [{ code: "x", name: "비빔밥", portion: 1, sure: true }], unmatched: [], source: "t" };
  const server = itemsFromHistory([
    { id: 1, petId: 1, role: "user", content: "비빔밥 먹었어", factBadge: null, isProactive: false, createdAt: "2026-12-05T04:31:00.000Z" },
    { id: 2, petId: 1, role: "assistant", content: "맞아?", factBadge: null, isProactive: false, createdAt: "2026-12-05T04:31:05.000Z" },
  ]);
  it("re-attaches a local card to the server copy instead of duplicating the bubble", () => {
    const local = [
      { ...userItem("비빔밥 먹었어", new Date("2026-12-05T04:31:00.000Z")), pending: false },
      { key: "r1", role: "pet" as const, text: "맞아?", createdAt: "2026-12-05T04:31:04.000Z", isProactive: false, attachment: { kind: "meal_draft" as const, draft } },
      { key: "l1", role: "pet" as const, text: "물 한 잔 기록했어", createdAt: "2026-12-05T04:32:00.000Z", isProactive: false },
    ];
    const out = mergeLocalItems(server, local);
    expect(out.map((i) => i.text)).toEqual(["비빔밥 먹었어", "맞아?", "물 한 잔 기록했어"]);
    expect(out[1].id).toBe(2);
    expect(out[1].attachment?.kind).toBe("meal_draft");
    // a second reload keeps the card on the same server message
    expect(mergeLocalItems(server, out.filter((i) => i.attachment || !i.id))[1].attachment?.kind).toBe("meal_draft");
  });
  it("server agentReason shows under proactive messages", () => {
    const items = itemsFromHistory([
      { id: 5, petId: 1, role: "assistant", content: "점심 뭐 먹었어?", factBadge: null, isProactive: true, createdAt: "x", agentReason: "점심 기록이 없어서", agentSource: "rules" },
    ]);
    expect(items[0]).toMatchObject({ reason: "점심 기록이 없어서", reasonSource: "rules" });
  });
});

describe("today card priority", () => {
  const base = { lifeStates: {}, now: NOW, showInstall: false, reunion: false };
  it("zero pets → adopt", () => {
    expect(buildTodayCard({ ...base, pets: [], threads: [] }).kind).toBe("adopt");
  });
  it("unread proactive beats install and plan", () => {
    const c = buildTodayCard({ ...base, showInstall: true, pets: [pet(2, "meal")], threads: [thread(2, 1, "2026-12-05T04:00:00.000Z")] });
    expect(c.kind).toBe("unread");
    expect(c.text).toBe("펫2 · 안녕");
  });
  it("install beats the next plan", () => {
    expect(buildTodayCard({ ...base, showInstall: true, pets: [pet(1, "saju")], threads: [] }).kind).toBe("install");
  });
  it("reunion summarises unread news", () => {
    const c = buildTodayCard({
      ...base,
      reunion: true,
      pets: [pet(1, "saju", "별이"), pet(2, "meal", "콩이")],
      threads: [{ ...thread(1, 2, "2026-12-05T01:00:00.000Z"), lastMessage: null }, { ...thread(2, 1, null) }],
    });
    expect(c.text).toBe("그동안 별이와 콩이가 소식 3개를 남겼어요");
  });
  it("next plan picks the earliest upcoming item across pets", () => {
    const c = buildTodayCard({
      ...base,
      pets: [pet(1, "saju", "별이"), pet(2, "meal", "콩이")],
      lifeStates: {
        1: { ...fallbackLifeState(pet(1, "saju"), NOW), agenda: [{ at: "2026-12-05T12:00:00.000Z", intent: "하루 돌아보기", done: false }] },
        2: { ...fallbackLifeState(pet(2, "meal"), NOW), agenda: [{ at: "2026-12-05T04:40:00.000Z", intent: "점심 챙기기", done: false }] },
      },
      threads: [],
    });
    expect(c).toEqual({ kind: "next", petId: 2, text: "다음 · 13:40 콩이 · 점심 챙기기" });
  });
});

describe("josa", () => {
  it("picks particles by final consonant", () => {
    expect(josa("별이", "이/가")).toBe("별이가");
    expect(josa("판다곰", "이/가")).toBe("판다곰이");
    expect(josa("re:spec", "을/를")).toBe("re:spec를");
  });
});
