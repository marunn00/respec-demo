import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  formatPlanProposal,
  estimateBubbleHeight,
  placeBubble,
  getPetSceneRect,
} from "../../src/components/bubble/bubbleUtils";
import type { PlanDraft } from "../../src/lib/contractTypes";
import { HttpGameClient } from "../../src/lib/gameClient";

describe("T8a: formatPlanProposal", () => {
  it("formats single-phase plan without duplicate '1단계:' and without '총 1단계' phrase", () => {
    const singlePhasePlan: PlanDraft = {
      summary: "기초 개발 습관 형성 코스",
      phases: [
        {
          index: 1,
          title: "1단계: 기초 습관 형성",
          weeks: 2,
          tasks: [
            { title: "알고리즘 1문제 풀기", difficulty: 1 },
            { title: "기술 블로그 정리", difficulty: 2 },
          ],
        },
      ],
    };

    const formatted = formatPlanProposal(singlePhasePlan);

    // Must NOT contain repeated "1단계: 1단계:"
    expect(formatted).not.toContain("1단계: 1단계:");
    // Must NOT contain "총 1단계" (단계 수 문구는 둘 이상일 때만)
    expect(formatted).not.toContain("총 1단계");
    // Must include the summary
    expect(formatted).toContain("기초 개발 습관 형성 코스");
    // Must mention the cleaned phase title
    expect(formatted).toContain("기초 습관 형성");
  });

  it("formats multi-phase plan cleanly with total phase count and no duplicate step prefixes", () => {
    const multiPhasePlan: PlanDraft = {
      summary: "정처기 실기 4주 집중 코스",
      phases: [
        {
          index: 1,
          title: "1단계: 핵심 이론 완성",
          weeks: 2,
          tasks: [{ title: "기출 1회독", difficulty: 2 }],
        },
        {
          index: 2,
          title: "실전 모의고사 풀이",
          weeks: 2,
          tasks: [{ title: "CBT 모의고사", difficulty: 3 }],
        },
      ],
    };

    const formatted = formatPlanProposal(multiPhasePlan);

    expect(formatted).not.toContain("1단계: 1단계:");
    expect(formatted).toContain("총 2단계");
    expect(formatted).toContain("정처기 실기 4주 집중 코스");
    expect(formatted).toContain("핵심 이론 완성");
  });
});

describe("T8a: estimateBubbleHeight & placeBubble with 3+ lines", () => {
  it("estimates taller height for 3+ line text than 1 line text", () => {
    const shortText = "안녕! 오늘 힘내자.";
    const longText =
      "\"정처기 실기 4주 집중 코스\"\n1단계 '핵심 이론 완성' 등 총 2단계 계획을 준비했어! 지금 바로 시작해볼래?";

    const hShort = estimateBubbleHeight(shortText);
    const hLong = estimateBubbleHeight(longText);

    expect(hShort).toBeLessThan(95);
    expect(hLong).toBeGreaterThanOrEqual(110);
  });

  it("calculates placeBubble with actual tall height so bubble never covers pet head", () => {
    const petRect = getPetSceneRect(3, 3); // x: 150, y: 401, w: 48, h: 48
    const tallBubbleSize = { width: 260, height: 135 }; // 3-4 line bubble
    const viewport = { width: 390, height: 844 };

    const placement = placeBubble(petRect, tallBubbleSize, viewport, {
      topHudHeight: 64,
      bottomHudHeight: 135,
    });

    expect(placement.orientation).toBe("above");
    // Bubble bottom (top + height) must be at or above pet top (petRect.y)
    expect(placement.top + tallBubbleSize.height).toBeLessThanOrEqual(petRect.y);
    // Bubble top must be below TopBar (64px)
    expect(placement.top).toBeGreaterThanOrEqual(64);
  });
});

describe("T8a: HttpGameClient Chat Action & Safety & StarterItems", () => {
  let originalFetch: typeof global.fetch;

  beforeEach(() => {
    originalFetch = global.fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("chat returns action and replyParts", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        reply: "오늘 할 일을 확인해봐! 멋진 하루가 될 거야.",
        replyParts: ["오늘 할 일을 확인해봐! 멋진 하루가 될 거야."],
        points: 50,
        action: { type: "open_tasks" },
      }),
    });

    const client = new HttpGameClient();
    const res = await client.chat("demo", "오늘 할 일 뭐야?");
    expect(res.ok).toBe(true);
    expect(res.action).toEqual({ type: "open_tasks" });
    expect(res.replyParts).toEqual(["오늘 할 일을 확인해봐! 멋진 하루가 될 거야."]);
  });

  it("interview returns safety payload when crisis or eating disorder is detected", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        safety: {
          kind: "crisis",
          message: "지금 많이 힘든 시간을 보내고 계신가요? 24시간 상담전화 109로 연락해 주세요.",
        },
      }),
    });

    const client = new HttpGameClient();
    const res = await client.interview(1, "demo", "weight", "죽고 싶어");
    expect(res.ok).toBe(true);
    expect(res.safety).toBeDefined();
    expect(res.safety?.kind).toBe("crisis");
    expect(res.safety?.message).toContain("109");
  });

  it("confirmPlan returns starterItems when provided by server", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        goal: { id: 1, status: "active" },
        bonusPaid: 50,
        starterItems: [
          { id: 10, itemCode: "item_desk", x: 2, y: 3 },
          { id: 11, itemCode: "item_lamp", x: 3, y: 3 },
        ],
      }),
    });

    const client = new HttpGameClient();
    const res = await client.confirmPlan(1, "demo");
    expect(res.ok).toBe(true);
    expect(res.starterItems).toBeDefined();
    expect(res.starterItems?.length).toBe(2);
  });

  it("confirmPlan works gracefully when starterItems is omitted", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        goal: { id: 1, status: "active" },
        bonusPaid: 50,
      }),
    });

    const client = new HttpGameClient();
    const res = await client.confirmPlan(1, "demo");
    expect(res.ok).toBe(true);
    expect(res.starterItems).toBeUndefined();
  });
});
