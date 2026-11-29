import { describe, it, expect } from "vitest";
import {
  classifyOwnershipLabel,
  buildPlanChecklistSummary,
} from "@/components/panels/ShopPanel";
import {
  computeEvolutionProgressPercent,
  createInitialEvolutionPanelState,
  shouldApplyAsyncResult,
} from "@/components/panels/EvolutionPanel";
import {
  createInitialGoalPanelState,
  normalizePlanPhases,
} from "@/components/panels/GoalPanel";
import { createInitialLifePanelState } from "@/components/panels/LifePanel";
import { nextRoomRotation } from "@/components/panels/RoomEditorBar";

describe("panel helpers", () => {
  it("displays '보유 중' for unlocked room_theme and quantity breakdown for furniture/wearables", () => {
    expect(
      classifyOwnershipLabel({ type: "room_theme", ownedQty: 1, usedQty: 2 })
    ).toBe("보유 중 (전체 방 사용 가능)");
    expect(
      classifyOwnershipLabel({ type: "furniture", ownedQty: 2, usedQty: 1 })
    ).toBe("여유 1 / 보유 2");
    expect(
      classifyOwnershipLabel({ type: "wearable", ownedQty: 1, usedQty: 1 })
    ).toBe("모두 사용 중 (회수/이동 가능)");
    expect(
      classifyOwnershipLabel({ type: "furniture", ownedQty: 0, usedQty: 0 })
    ).toBe("미보유");
  });

  it("computes evolution progress percent clamped 0..100", () => {
    expect(computeEvolutionProgressPercent(195, 1)).toBeGreaterThanOrEqual(95);
    expect(computeEvolutionProgressPercent(250, 1)).toBe(100);
    expect(computeEvolutionProgressPercent(-10, 1)).toBe(0);
    expect(computeEvolutionProgressPercent(225, 2)).toBe(50);
    expect(computeEvolutionProgressPercent(450, 2)).toBe(100);
    expect(computeEvolutionProgressPercent(10, 3)).toBe(100);
  });

  it("summarizes goal task counts cleanly", () => {
    expect(
      buildPlanChecklistSummary([
        { status: "done" },
        { status: "todo" },
        { status: "done" },
      ])
    ).toEqual({ done: 2, total: 3 });
    expect(buildPlanChecklistSummary([])).toEqual({ done: 0, total: 0 });
  });

  it("cycles room furniture rotation in 90-degree increments", () => {
    expect(nextRoomRotation(0)).toBe(90);
    expect(nextRoomRotation(90)).toBe(180);
    expect(nextRoomRotation(180)).toBe(270);
    expect(nextRoomRotation(270)).toBe(0);
  });

  it("guards async pet fetches against stale pet IDs and provides clean reset states", () => {
    expect(shouldApplyAsyncResult(1, 1)).toBe(true);
    expect(shouldApplyAsyncResult(1, 2)).toBe(false);
    expect(shouldApplyAsyncResult(null, 1)).toBe(false);
    expect(shouldApplyAsyncResult(1, null)).toBe(false);

    expect(createInitialEvolutionPanelState()).toEqual({
      eligibility: null,
      history: [],
      behaviorMetrics: { doneCount: 0, proofCount: 0, nightCount: 0 },
    });

    expect(createInitialGoalPanelState()).toEqual({
      plan: null,
      draft: null,
      tasks: [],
      goalTitleInput: "",
      adjustInput: "",
      newTaskTitle: "",
      reflectionText: "",
      proofFile: null,
    });

    expect(createInitialLifePanelState()).toEqual({
      readings: [],
      memories: [],
      latestCompat: null,
      topic: "",
      targetName: "",
      targetBirthDate: "",
      targetBirthHour: "",
    });
  });

  it("normalizes seeded or partial GoalPlan phases lacking a tasks array", () => {
    const partialDraft = {
      phases: [
        { phase: 1, title: "핵심 문법 & 파트5 속도전" },
        { phase: 2, title: "실전 모의고사 & 오답 루프", tasks: [{ title: "모의고사", difficulty: 2 }] },
      ],
    };
    expect(normalizePlanPhases(partialDraft)).toEqual([
      { phase: 1, title: "핵심 문법 & 파트5 속도전", tasks: [] },
      {
        phase: 2,
        title: "실전 모의고사 & 오답 루프",
        tasks: [{ title: "모의고사", difficulty: 2 }],
      },
    ]);
    expect(normalizePlanPhases(null)).toEqual([]);
  });
});
