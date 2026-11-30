import React from "react";
import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect, vi } from "vitest";
import { resolveChatComposerOpen } from "@/components/hud/BottomNav";
import { shouldHandlePetCreateEscape } from "@/components/modals/PetCreateModal";
import { resolveChatBadgeTargetPanel } from "@/components/panels/ChatHistoryPanel";
import {
  classifyOwnershipLabel,
  buildPlanChecklistSummary,
} from "@/components/panels/ShopPanel";
import {
  EvolutionPanel,
  FORM_NAMES,
  computeEvolutionProgressPercent,
  createInitialEvolutionPanelState,
  shouldApplyAsyncResult,
} from "@/components/panels/EvolutionPanel";
import {
  createInitialGoalPanelState,
  normalizePlanPhases,
} from "@/components/panels/GoalPanel";
import {
  FiveElementsChart,
  SajuWongukCard,
  createInitialLifePanelState,
  findLatestSajuProfile,
  selectActiveLifeReading,
} from "@/components/panels/LifePanel";
import { shouldHandleDrawerEscape } from "@/components/panels/SideDrawer";
import { nextRoomRotation } from "@/components/panels/RoomEditorBar";
import {
  performDesktopToggle,
  resolveDialogueResultAction,
  shouldDisplayProactiveMessage,
  shouldShowEmptyHubCta,
} from "@/hooks/useGameState";
import type { LifeReadingSummary } from "@/lib/life";
import type { PetSummary } from "@/lib/pets";
import { computeFourPillars } from "@/lib/saju";
import { previewKoreanSolarTime, type SajuProfile } from "@/lib/sajuMeta";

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
      targetBirthMinute: "",
      targetCalendarType: "solar",
      targetIsLeapMonth: false,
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

  it("uses Spec-compliant Korean form labels without childish '유년기' copy", () => {
    expect(FORM_NAMES[1]).toBe("Form I · 기본형");
    expect(FORM_NAMES[2]).toBe("Form II · 성장형");
    expect(FORM_NAMES[3]).toBe("Form III · 각성형");

    const samplePet: PetSummary = {
      id: 1,
      userId: 1,
      track: "goal",
      category: "study",
      name: "루미",
      species: "fox",
      formStage: 1,
      rarity: "common",
      archetype: "집중 탐구자",
      genome: {
        species: "fox",
        formStage: 1,
        paletteId: "default",
        rarity: "common",
        traits: {
          headGear: "none",
          tailBack: "tail_1",
          auraWing: "none",
          eyes: "sharp",
          effect: "spark",
        },
        archetype: "집중 탐구자",
      },
      wearables: { head: null, face: null, back: null },
      xp: 195,
      level: 4,
      streak: 4,
      mood: "focused",
      isOnDesktop: false,
      lastProactiveAt: null,
      room: null,
      createdAt: "2026-11-30T00:00:00.000Z",
      updatedAt: "2026-11-30T00:00:00.000Z",
    };

    const html = renderToStaticMarkup(
      React.createElement(EvolutionPanel, {
        nickname: "demo",
        pet: samplePet,
        onRefresh: async () => {},
        onTriggerVfx: () => {},
        onShowBubble: () => {},
        onError: () => {},
      })
    );
    expect(html).toContain("Form I · 기본형");
    expect(html).not.toContain("유년기");
  });

  it("suppresses SideDrawer Escape handling when a higher modal is open", () => {
    expect(shouldHandleDrawerEscape({ open: true, suppressed: false })).toBe(true);
    expect(shouldHandleDrawerEscape({ open: true, suppressed: true })).toBe(false);
    expect(shouldHandleDrawerEscape({ open: false, suppressed: false })).toBe(false);
  });

  it("finds latest LifeReading with valid saju.elements and guards FiveElementsChart", () => {
    const validSaju: SajuProfile = {
      birthDate: "1998-05-14",
      birthHour: 10,
      yearPillar: "무인",
      monthPillar: "정사",
      dayPillar: "갑자",
      hourPillar: "기사",
      dayMaster: "갑",
      dayMasterElement: "wood",
      elements: { wood: 2, fire: 2, earth: 2, metal: 0, water: 2 },
      dominant: "wood",
      lacking: "metal",
    };

    const readings = [
      {
        id: 2,
        petId: 3,
        kind: "compat",
        targetName: "지수",
        targetBirthDate: null,
        targetBirthHour: null,
        topic: null,
        sajuData: {} as LifeReadingSummary["sajuData"],
        summaryText: "궁합 기록",
        rewarded: false,
        createdAt: "2026-11-30T01:00:00.000Z",
      },
      {
        id: 1,
        petId: 3,
        kind: "saju",
        targetName: null,
        targetBirthDate: null,
        targetBirthHour: null,
        topic: null,
        sajuData: { saju: validSaju },
        summaryText: "사주 기록",
        rewarded: true,
        createdAt: "2026-11-30T00:00:00.000Z",
      },
    ] satisfies LifeReadingSummary[];

    expect(findLatestSajuProfile(readings)).toEqual(validSaju);
    expect(findLatestSajuProfile([readings[0]])).toBeNull();

    // Guarded FiveElementsChart does not crash if elements is missing
    const unsafeHtml = renderToStaticMarkup(
      React.createElement(FiveElementsChart, {
        saju: { dayPillar: "갑자" } as unknown as typeof validSaju,
      })
    );
    expect(unsafeHtml).toBe("");
  });

  it("deduplicates proactive messages, guards empty-hub CTA on failed load, and orders toggleDesktop persistence before IPC", async () => {
    // 1. Proactive dedup regardless of SSE vs HTTP order
    const first = shouldDisplayProactiveMessage(null, 42);
    expect(first).toEqual({ show: true, nextSeenId: 42 });
    const dup = shouldDisplayProactiveMessage(first.nextSeenId, 42);
    expect(dup).toEqual({ show: false, nextSeenId: 42 });
    const second = shouldDisplayProactiveMessage(dup.nextSeenId, 43);
    expect(second).toEqual({ show: true, nextSeenId: 43 });

    // 2. Empty-hub CTA guard
    expect(
      shouldShowEmptyHubCta({
        visitingFriend: false,
        loading: false,
        hasUser: false,
        petCount: 0,
      })
    ).toBe(false);
    expect(
      shouldShowEmptyHubCta({
        visitingFriend: false,
        loading: false,
        hasUser: true,
        petCount: 0,
      })
    ).toBe(true);

    // 3. toggleDesktop persists API BEFORE Electron IPC and aborts IPC on API failure
    const callOrder: string[] = [];
    const bridge = {
      popOutPet: vi.fn(async () => {
        callOrder.push("ipc:pop");
      }),
      recallPet: vi.fn(async () => {
        callOrder.push("ipc:recall");
      }),
    };

    await performDesktopToggle({
      nickname: "demo",
      petId: 1,
      nextOnDesktop: true,
      persistDesktop: async () => {
        callOrder.push("api:persist");
      },
      bridge,
    });
    expect(callOrder).toEqual(["api:persist", "ipc:pop"]);

    await expect(
      performDesktopToggle({
        nickname: "demo",
        petId: 1,
        nextOnDesktop: false,
        persistDesktop: async () => {
          throw new Error("network_error");
        },
        bridge,
      })
    ).rejects.toThrow("network_error");
    expect(bridge.recallPet).not.toHaveBeenCalled();
  });

  it("resolves chat composer open state without side effects inside setState updaters", () => {
    expect(resolveChatComposerOpen(true, true)).toBe(true);
    expect(resolveChatComposerOpen(true, false)).toBe(false);
    expect(resolveChatComposerOpen(false, true)).toBe(false);

    const bottomNavSrc = fs.readFileSync(
      path.resolve(__dirname, "../../src/components/hud/BottomNav.tsx"),
      "utf-8"
    );
    expect(bottomNavSrc).not.toMatch(/setChatOpen\(\(prev\)\s*=>\s*\{[\s\S]*?onChatOpenChange/);
  });

  it("suppresses PetCreateModal Escape handling when SafetyModal is open above it", () => {
    expect(
      shouldHandlePetCreateEscape({
        open: true,
        canClose: true,
        submitting: false,
        suppressed: false,
      })
    ).toBe(true);
    expect(
      shouldHandlePetCreateEscape({
        open: true,
        canClose: true,
        submitting: false,
        suppressed: true,
      })
    ).toBe(false);
    expect(
      shouldHandlePetCreateEscape({
        open: true,
        canClose: false,
        submitting: false,
        suppressed: false,
      })
    ).toBe(false);
    expect(
      shouldHandlePetCreateEscape({
        open: true,
        canClose: true,
        submitting: true,
        suppressed: false,
      })
    ).toBe(false);
  });

  it("maps dialogue intents to readable report/drawer actions and auto-open flags", () => {
    expect(resolveDialogueResultAction("generate_reading", "life")).toEqual({
      panel: "life",
      label: "사주 리포트 보기",
      autoOpen: true,
    });
    expect(resolveDialogueResultAction("adjust_plan", "goal")).toEqual({
      panel: "goal",
      label: "조정된 플랜 보기",
      autoOpen: true,
    });
    expect(resolveDialogueResultAction("add_task", "goal")).toEqual({
      panel: "goal",
      label: "오늘 할 일 보기",
      autoOpen: false,
    });
    expect(resolveDialogueResultAction("complete_task", "goal")).toEqual({
      panel: "goal",
      label: "오늘 할 일 보기",
      autoOpen: false,
    });
    expect(resolveDialogueResultAction("save_reflection", "goal")).toEqual({
      panel: "chat",
      label: "대화 기록 보기",
      autoOpen: false,
    });
    expect(resolveDialogueResultAction("chat", "goal")).toBeNull();
    expect(resolveDialogueResultAction("generate_reading", "goal")).toBeNull();
  });

  it("selects active historical LifeReading cleanly and maps chat badges to target panels", () => {
    const dummySaju: SajuProfile = {
      birthDate: "1998-05-14",
      birthHour: 10,
      yearPillar: "무인",
      monthPillar: "정사",
      dayPillar: "갑자",
      hourPillar: "기사",
      elements: { wood: 2, fire: 2, earth: 2, metal: 0, water: 2 },
      dominant: "wood",
      lacking: "metal",
      dayMaster: "갑",
      dayMasterElement: "wood",
    };
    const items: LifeReadingSummary[] = [
      {
        id: 10,
        petId: 3,
        kind: "saju",
        targetName: null,
        targetBirthDate: null,
        targetBirthHour: null,
        topic: null,
        sajuData: { saju: dummySaju },
        summaryText: "최신 풀이",
        rewarded: true,
        createdAt: "2026-11-30T02:00:00.000Z",
      },
      {
        id: 7,
        petId: 3,
        kind: "love",
        targetName: null,
        targetBirthDate: null,
        targetBirthHour: null,
        topic: null,
        sajuData: { saju: dummySaju },
        summaryText: "이전 풀이",
        rewarded: true,
        createdAt: "2026-11-30T01:00:00.000Z",
      },
    ];

    expect(selectActiveLifeReading(items, 7)?.id).toBe(7);
    expect(selectActiveLifeReading(items, null)?.id).toBe(10);
    expect(selectActiveLifeReading(items, 999)?.id).toBe(10);
    expect(selectActiveLifeReading([], null)).toBeNull();

    expect(resolveChatBadgeTargetPanel("+15P · XP +30 · 운세 풀이", "life")).toBe("life");
    expect(resolveChatBadgeTargetPanel("운세 풀이 (일일 보상 완료)", "life")).toBe("life");
    expect(resolveChatBadgeTargetPanel("목표 계획 조정됨", "goal")).toBe("goal");
    expect(resolveChatBadgeTargetPanel("할 일 등록: 영단어", "goal")).toBe("goal");
    expect(resolveChatBadgeTargetPanel("회고 기억 저장됨", "goal")).toBeNull();
    expect(resolveChatBadgeTargetPanel(null, "life")).toBeNull();
  });

  it("renders SajuWongukCard in easy mode by default, supports expert toggle, renders everyday trait bars, and guards legacy Saju", () => {
    const rich = computeFourPillars("1990-08-30", 21, { birthMinute: 0 });
    const easyHtml = renderToStaticMarkup(
      React.createElement(SajuWongukCard, { saju: rich })
    );
    expect(easyHtml).toContain("내 사주 4기둥 (정묘 일주)");
    expect(easyHtml).toContain("말띠");
    expect(easyHtml).toContain("庚");
    expect(easyHtml).toContain("戌");
    expect(easyHtml).toContain("충전이 중요한 회복 중시형");
    expect(easyHtml).toContain("채우면 좋은 기운: 나무(목)");
    expect(easyHtml).toContain("비어 있는 기운: 물(수)");
    expect(easyHtml).toContain("전문 만세력 보기");
    expect(easyHtml).not.toContain("신·정·무");
    expect(easyHtml).not.toContain("건록");

    const expertHtml = renderToStaticMarkup(
      React.createElement(SajuWongukCard, { saju: rich, defaultExpanded: true })
    );
    expect(expertHtml).toContain("전문 만세력 접기");
    expect(expertHtml).toContain("건록");
    expect(expertHtml).toContain("신·정·무");
    expect(expertHtml).toContain("묘술합");

    const chartHtml = renderToStaticMarkup(
      React.createElement(FiveElementsChart, { saju: rich })
    );
    expect(chartHtml).toContain("주도력");
    expect(chartHtml).toContain("표현력");
    expect(chartHtml).toContain("성과력");
    expect(chartHtml).toContain("책임감");
    expect(chartHtml).toContain("배움·회복");

    // Legacy SajuProfile lacking detailed `pillars` does not crash
    const legacyHtml = renderToStaticMarkup(
      React.createElement(SajuWongukCard, {
        saju: { dayPillar: "갑자" } as unknown as SajuProfile,
      })
    );
    expect(legacyHtml).toBe("");

    // Client-safe Korean solar time (-30 min) 시진 preview
    expect(previewKoreanSolarTime(21, 0)).toMatchObject({
      correctedTime: "20:30",
      sijinName: "술시",
    });
    expect(previewKoreanSolarTime(21, 30)).toMatchObject({
      correctedTime: "21:00",
      sijinName: "해시",
    });
    expect(previewKoreanSolarTime(null, 0)).toBeNull();
  });
});
