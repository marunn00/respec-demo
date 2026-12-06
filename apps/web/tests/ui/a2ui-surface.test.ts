import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ChatSurfaceDto } from "@/lib/contracts";
import type { SheetsApi } from "@/components/shell/sheetsContext";
import { SurfaceRenderer } from "@/components/chat/surface/SurfaceRenderer";
import { SuggestionBar } from "@/components/chat/surface/SuggestionBar";
import { sendChatAction } from "@/components/chat/surface/surfaceApi";
import {
  buildPreviewRoomHome,
  buildPreviewThreadItems,
  COMMITMENT_PREVIEW_SURFACE,
  MEAL_DRAFT_PREVIEW_SURFACE,
  PREVIEW_SUGGESTIONS,
  RESOLVED_PREVIEW_SURFACE,
  SAJU_PREVIEW_SURFACE,
  WEATHER_PREVIEW_SURFACE,
} from "@/components/chat/surface/surfaceFixtures";
import {
  clampMeterValue,
  clampStepperValue,
  defaultResolvedLabel,
  deriveActionUserEcho,
  formatStepperValue,
  hasVisibleSurfaceContent,
  initSurfaceData,
  isChoiceSelected,
  openSheetFromContext,
  stepValue,
  suggestionsFromServer,
  surfaceFromServer,
  toggleChoiceValue,
  VALID_COMPONENT_TYPES,
} from "@/components/chat/surface/surfaceModel";
import {
  appendDialogueResult,
  applySourceResolved,
  applySourceSurface,
  findLastPetSuggestions,
  itemsFromHistory,
  mergeLocalItems,
} from "@/components/chat/chatModel";

function noop() {}

describe("A2UI-lite web SurfaceRenderer & catalog coverage", () => {
  it("renders all 18 catalog component types with semantic markup and ARIA attributes", () => {
    const mealHome = buildPreviewRoomHome({ category: "meal", minor: true });
    const weatherHome = buildPreviewRoomHome({ category: "weather" });
    const sajuHome = buildPreviewRoomHome({ category: "saju" });
    const surfaces: ChatSurfaceDto[] = [
      SAJU_PREVIEW_SURFACE,
      WEATHER_PREVIEW_SURFACE,
      MEAL_DRAFT_PREVIEW_SURFACE,
      COMMITMENT_PREVIEW_SURFACE,
      mealHome.board,
      ...mealHome.tools.flatMap((t) => (t.surface ? [t.surface] : [])),
      ...weatherHome.tools.flatMap((t) => (t.surface ? [t.surface] : [])),
      ...sajuHome.tools.flatMap((t) => (t.surface ? [t.surface] : [])),
    ];
    const html = surfaces
      .map((surface) =>
        renderToStaticMarkup(
          React.createElement(SurfaceRenderer, {
            surface,
            onAction: noop,
          })
        )
      )
      .join("\n");

    // Verify fixture coverage of all 18 catalog types
    const seenTypes = new Set(surfaces.flatMap((s) => s.components.map((c) => c.type)));
    for (const expectedType of VALID_COMPONENT_TYPES) {
      expect(seenTypes.has(expectedType)).toBe(true);
    }

    // Card tones & text content
    expect(html).toContain('data-tone="saju"');
    expect(html).toContain('data-tone="weather"');
    expect(html).toContain('data-tone="meal"');
    expect(html).toContain('data-tone="neutral"');
    expect(html).toContain("마음이 차분하게 모이는 날");

    // Stat, Meter, Timeline, Divider
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="67"');
    expect(html).toContain('role="list"');
    expect(html).toContain('role="listitem"');
    expect(html).toContain("18시");
    expect(html).toContain("<hr");

    // ChoicePicker (single radiogroup & multiple group)
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('role="radio"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('aria-pressed="true"');

    // Stepper spinbutton with exact be1 data model bindings
    expect(html).toContain('role="spinbutton"');
    expect(html).toContain('aria-label="김치볶음밥"');
    expect(html).toContain('aria-valuenow="1"');
    expect(html).toContain("김치볶음밥 줄이기");
    expect(html).toContain("김치볶음밥 늘리기");

    // TextField & Chips & Button
    expect(html).toContain('placeholder="예: 반만 먹고 물이랑 함께"');
    expect(html).toContain("외출 시간 우산 알림 맞추기");
    expect(html).toContain("저장");
    expect(html).toContain("자세히");
  });

  it("renders resolved caption and disables every interactive control in resolved state", () => {
    const mealResolved: ChatSurfaceDto = {
      ...MEAL_DRAFT_PREVIEW_SURFACE,
      resolved: { label: "저장했어요", at: "2026-12-06T01:00:00.000Z" },
    };
    const html = renderToStaticMarkup(
      React.createElement(SurfaceRenderer, { surface: mealResolved, onAction: noop })
    );
    expect(html).toContain('data-resolved="true"');
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain("저장했어요");

    // Every <button and <input inside a resolved surface must have disabled=""
    const buttons = html.match(/<button\b[^>]*>/g) ?? [];
    expect(buttons.length).toBeGreaterThan(3);
    for (const tag of buttons) {
      expect(tag).toContain("disabled");
    }
    const inputs = html.match(/<input\b[^>]*>/g) ?? [];
    expect(inputs.length).toBe(1);
    expect(inputs[0]).toContain("disabled");

    const resolvedCardHtml = renderToStaticMarkup(
      React.createElement(SurfaceRenderer, {
        surface: RESOLVED_PREVIEW_SURFACE,
        onAction: noop,
      })
    );
    expect(resolvedCardHtml).toContain("저장했어요");
  });

  it("sets aria-busy and disables controls while an action is pending in flight", () => {
    const html = renderToStaticMarkup(
      React.createElement(SurfaceRenderer, {
        surface: WEATHER_PREVIEW_SURFACE,
        pending: true,
        onAction: noop,
      })
    );
    expect(html).toContain('aria-busy="true"');
    const buttons = html.match(/<button\b[^>]*>/g) ?? [];
    expect(buttons.length).toBeGreaterThan(2);
    for (const tag of buttons) {
      expect(tag).toContain("disabled");
    }
  });

  it("survives cyclic component graphs and ignores unknown component types safely", () => {
    const cyclic = surfaceFromServer({
      version: "a2ui-lite/1",
      surfaceId: "cyc-1",
      root: "card",
      components: [
        { id: "card", type: "Card", children: ["col"] },
        { id: "col", type: "Column", children: ["card", "txt", "bogus"] },
        { id: "txt", type: "Text", text: "안전 렌더" },
        { id: "bogus", type: "UnknownWidget", text: "ignored" },
      ],
    });
    expect(cyclic).not.toBeNull();
    expect(cyclic!.components.some((c) => c.id === "bogus")).toBe(false);
    const html = renderToStaticMarkup(
      React.createElement(SurfaceRenderer, { surface: cyclic!, onAction: noop })
    );
    expect(html).toContain("안전 렌더");
  });

  it("renders contextual suggestions bar with accessible buttons", () => {
    const html = renderToStaticMarkup(
      React.createElement(SuggestionBar, {
        suggestions: PREVIEW_SUGGESTIONS,
        onSelect: noop,
      })
    );
    expect(html).toContain('aria-label="이어서 물어보기"');
    expect(html).toContain("오늘 우산 챙길까");
    expect(html).toContain("날씨 자세히");
  });

  it("renders nothing when root has no visible children (empty Card, blank Text, missing IDs, Divider only)", () => {
    const emptyCases: ChatSurfaceDto[] = [
      {
        version: "a2ui-lite/1",
        surfaceId: "empty-card",
        root: "card",
        components: [{ id: "card", type: "Card", children: [] }],
        resolved: { label: "저장했어요", at: "2026-12-06T03:00:00.000Z" },
      },
      {
        version: "a2ui-lite/1",
        surfaceId: "missing-kids",
        root: "card",
        components: [{ id: "card", type: "Card", children: ["ghost"] }],
      },
      {
        version: "a2ui-lite/1",
        surfaceId: "blank-text-div",
        root: "card",
        components: [
          { id: "card", type: "Card", children: ["col"] },
          { id: "col", type: "Column", children: ["t", "d"] },
          { id: "t", type: "Text", text: "   " },
          { id: "d", type: "Divider" },
        ],
      },
    ];
    for (const s of emptyCases) {
      expect(hasVisibleSurfaceContent(s)).toBe(false);
      const html = renderToStaticMarkup(
        React.createElement(SurfaceRenderer, { surface: s, onAction: noop })
      );
      expect(html).toBe("");
    }
  });
});

describe("A2UI-lite surfaceModel bindings, wire parsing & sheet routing", () => {
  it("clamps stepper increments cleanly without floating-point drift", () => {
    expect(clampStepperValue(1.5000000000000002, 0.5, 2, 0.5)).toBe(1.5);
    expect(stepValue(1, 1, 0.5, 2, 0.5)).toBe(1.5);
    expect(stepValue(2, 1, 0.5, 2, 0.5)).toBe(2);
    expect(stepValue(0.5, -1, 0.5, 2, 0.5)).toBe(0.5);
    expect(formatStepperValue(1.5)).toBe("1.5");
    expect(formatStepperValue(2.0)).toBe("2");
  });

  it("initializes and toggles single/multi ChoicePicker and Meter values accurately", () => {
    const initial = initSurfaceData(MEAL_DRAFT_PREVIEW_SURFACE);
    expect(initial.slot).toBe("lunch");
    expect(initial.portion_0).toBe(1);
    expect(initial.portion_1).toBe(1);
    expect(initial.memo).toBe("");

    expect(toggleChoiceValue("lunch", "dinner", false)).toBe("dinner");
    expect(toggleChoiceValue(["morning", "lunch"], "lunch", true)).toEqual(["morning"]);
    expect(toggleChoiceValue(["morning"], "evening", true)).toEqual(["morning", "evening"]);
    expect(isChoiceSelected(["morning", "evening"], "evening", true)).toBe(true);

    expect(clampMeterValue(1.4)).toEqual({ ratio: 1, percent: 100 });
    expect(clampMeterValue(-0.2)).toEqual({ ratio: 0, percent: 0 });
    expect(clampMeterValue(0.67)).toEqual({ ratio: 0.67, percent: 67 });
  });

  it("derives natural user bubble echoes and fallback resolved labels", () => {
    expect(deriveActionUserEcho({ name: "open_sheet", context: { sheet: "saju" } })).toBeNull();
    expect(
      deriveActionUserEcho(
        { name: "set_outing_time" },
        "맞추기",
        { outing_time: "08:30" }
      )
    ).toBe("우산 알림 08:30");
    expect(deriveActionUserEcho({ name: "log_water" })).toBe("물 한 잔 마셨어");
    expect(
      deriveActionUserEcho({ name: "submit", context: { formId: "meal_draft" } }, "저장", {
        slot: "dinner",
      })
    ).toBe("저녁 기록 저장");
    expect(defaultResolvedLabel({ name: "commitment", context: { action: "accept" } })).toBe(
      "수락했어요"
    );
    expect(defaultResolvedLabel({ name: "commitment", context: { action: "snooze" } })).toBe(
      "조금 미뤘어요"
    );
  });

  it("routes all open_sheet actions cleanly via SheetsApi and router", () => {
    const calls: string[] = [];
    const sheets: SheetsApi = {
      openChat: (id) => calls.push(`chat:${id}`),
      openPet: (id) => calls.push(`pet:${id}`),
      openToday: () => calls.push("today"),
      openPanel: (kind, id) => calls.push(`panel:${kind}:${id}`),
      openInstall: () => calls.push("install"),
      openSaju: (id, tab) => calls.push(`saju:${id}:${tab}`),
      openWeather: () => calls.push("weather"),
      openCollection: () => calls.push("collection"),
      openGift: (giftId) => calls.push(`gift:${giftId ?? "all"}`),
      confirm: async () => "cancel",
      closeAll: () => calls.push("closeAll"),
    };
    const push = (href: string) => calls.push(`route:${href}`);

    expect(openSheetFromContext(sheets, push, 4, { sheet: "saju", tab: "compat" })).toBe(true);
    expect(openSheetFromContext(sheets, push, 4, { sheet: "weather" })).toBe(true);
    expect(openSheetFromContext(sheets, push, 4, { sheet: "meal" })).toBe(true);
    expect(openSheetFromContext(sheets, push, 4, { sheet: "growth", petId: 9 })).toBe(true);
    expect(openSheetFromContext(sheets, push, 4, { sheet: "records" })).toBe(true);
    expect(openSheetFromContext(sheets, push, 4, { sheet: "collection" })).toBe(true);
    expect(openSheetFromContext(sheets, push, 4, { sheet: "gift", giftId: 7 })).toBe(true);

    expect(calls).toEqual([
      "saju:4:compat",
      "weather",
      "panel:meal:4",
      "panel:evolution:9",
      "route:/records?pet=4",
      "collection",
      "gift:7",
    ]);
  });

  it("parses be1 GET history (surface + top-level resolved + suggestions), POST replies, and sourceSurface updates", () => {
    const unresolvedHist = itemsFromHistory([
      {
        id: 100,
        role: "assistant",
        content: "오늘 날씨 어때?",
        factBadge: null,
        isProactive: false,
        createdAt: "2026-12-06T00:55:00.000Z",
        surface: WEATHER_PREVIEW_SURFACE,
        suggestions: PREVIEW_SUGGESTIONS,
      } as never,
    ]);
    expect(findLastPetSuggestions(unresolvedHist)).toHaveLength(3);

    const historyItems = itemsFromHistory([
      {
        id: 101,
        role: "assistant",
        content: "오늘 기운 챙겼어!",
        factBadge: null,
        isProactive: false,
        createdAt: "2026-12-06T01:00:00.000Z",
        surface: SAJU_PREVIEW_SURFACE,
        resolved: { label: "확인했어요", at: "2026-12-06T01:02:00.000Z" },
        suggestions: PREVIEW_SUGGESTIONS,
      } as never,
    ]);
    expect(historyItems).toHaveLength(1);
    expect(historyItems[0].surface?.surfaceId).toBe("v4w-saju-today");
    expect(historyItems[0].surface?.resolved?.label).toBe("확인했어요");
    // Resolved history closes attached chips automatically
    expect(findLastPetSuggestions(historyItems)).toEqual([]);

    // Plain reply (surface: null, suggestions) then chip resolution via sourceResolved:
    const afterPlain = appendDialogueResult(historyItems, {
      messageId: 1015,
      reply: "오늘 기분 꽤 가벼운 편이야!",
      replyParts: ["오늘 기분 꽤 가벼운 편이야!"],
      factBadge: null,
      surface: null,
      suggestions: [{ label: "물 한 잔", action: { name: "log_water", context: {} } }],
    });
    expect(afterPlain[afterPlain.length - 1].surface).toBeUndefined();
    expect(findLastPetSuggestions(afterPlain).map((s) => s.label)).toEqual(["물 한 잔"]);

    const closedPlain = applySourceResolved(
      afterPlain,
      { label: "물 한 잔 기록했어요", at: "2026-12-06T03:10:00.000Z" },
      1015
    );
    expect(closedPlain[closedPlain.length - 1].resolved?.label).toBe("물 한 잔 기록했어요");
    expect(findLastPetSuggestions(closedPlain)).toEqual([]);

    // History row with surface: null and top-level resolved keeps its chips closed on reload:
    const resolvedHist = itemsFromHistory([
      {
        id: 1016,
        role: "assistant",
        content: "물 한 잔 챙겨 볼까?",
        factBadge: null,
        isProactive: false,
        createdAt: "2026-12-06T03:12:00.000Z",
        surface: null,
        resolved: { label: "기록했어요", at: "2026-12-06T03:13:00.000Z" },
        suggestions: [{ label: "물 한 잔", action: { name: "log_water", context: {} } }],
      } as never,
    ]);
    expect(resolvedHist[0].resolved?.label).toBe("기록했어요");
    expect(findLastPetSuggestions(resolvedHist)).toEqual([]);

    const afterReply = appendDialogueResult(historyItems, {
      messageId: 102,
      reply: "우산 챙기자!",
      replyParts: ["우산 챙기자!"],
      factBadge: null,
      surface: WEATHER_PREVIEW_SURFACE,
      suggestions: [{ label: "내일은?", action: { name: "send_message", context: { text: "내일 날씨" } } }],
    });
    expect(afterReply[afterReply.length - 1].id).toBe(102);
    expect(afterReply[afterReply.length - 1].surface?.surfaceId).toBe("v4w-weather-outing");
    expect(findLastPetSuggestions(afterReply).map((s) => s.label)).toEqual(["내일은?"]);

    const resolvedWeather: ChatSurfaceDto = {
      ...WEATHER_PREVIEW_SURFACE,
      resolved: { label: "알림을 맞췄어요", at: "2026-12-06T01:05:00.000Z" },
    };
    const updated = applySourceSurface(afterReply, resolvedWeather, 102);
    expect(updated[updated.length - 1].surface?.resolved?.label).toBe("알림을 맞췄어요");

    // Server history with resolved state wins over unresolved local surface on reload
    const localUnresolved = [
      {
        ...updated[updated.length - 1],
        surface: WEATHER_PREVIEW_SURFACE,
      },
    ];
    const merged = mergeLocalItems([updated[updated.length - 1]], localUnresolved);
    expect(merged[0].surface?.resolved?.label).toBe("알림을 맞췄어요");
  });

  it("calls POST /api/pets/[id]/chat/action with be1 payload and propagates real errors", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      expect(body).toEqual({
        nickname: "demo",
        messageId: 55,
        surfaceId: "v4w-meal-draft",
        action: { name: "submit", context: { formId: "meal_draft" } },
        data: { slot: "lunch", portion_0: 1.5, portion_1: 1 },
      });
      return new Response(
        JSON.stringify({
          ok: true,
          messageId: 56,
          reply: "기록했어!",
          sourceSurface: {
            ...MEAL_DRAFT_PREVIEW_SURFACE,
            resolved: { label: "저장했어요", at: "2026-12-06T02:00:00.000Z" },
          },
          clientAction: { name: "open_sheet", context: { sheet: "meal" } },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });

    const okRes = await sendChatAction(
      2,
      {
        nickname: "demo",
        messageId: 55,
        surfaceId: "v4w-meal-draft",
        action: { name: "submit", context: { formId: "meal_draft" } },
        data: { slot: "lunch", portion_0: 1.5, portion_1: 1 },
      },
      { fetchImpl: fetchMock as unknown as typeof fetch }
    );
    expect(okRes.ok).toBe(true);
    expect(okRes.sourceSurface?.resolved?.label).toBe("저장했어요");
    expect(okRes.clientAction?.name).toBe("open_sheet");

    // Plain-reply chip action (surface is null): omits surfaceId and sends messageId; accepts sourceSurface: null + sourceResolved
    const plainChipFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      expect(body).toEqual({
        nickname: "demo",
        messageId: 77,
        action: { name: "log_water", context: {} },
      });
      expect("surfaceId" in body).toBe(false);
      return new Response(
        JSON.stringify({
          ok: true,
          messageId: 78,
          reply: "꿀꺽!",
          sourceSurface: null,
          sourceResolved: { label: "기록했어요", at: "2026-12-06T03:15:00.000Z" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    const plainChipRes = await sendChatAction(
      2,
      {
        nickname: "demo",
        messageId: 77,
        action: { name: "log_water", context: {} },
      },
      { fetchImpl: plainChipFetch as unknown as typeof fetch }
    );
    expect(plainChipRes.sourceSurface).toBeNull();
    expect(plainChipRes.sourceResolved?.label).toBe("기록했어요");

    // 404 triggers V4-WIRE fallback; 500 throws error
    const fallbackRes = await sendChatAction(
      2,
      {
        nickname: "demo",
        messageId: 55,
        surfaceId: "v4w-meal-draft",
        action: { name: "log_water", context: {} },
      },
      {
        sourceSurface: MEAL_DRAFT_PREVIEW_SURFACE,
        fetchImpl: (async () => new Response("{}", { status: 404 })) as unknown as typeof fetch,
      }
    );
    expect(fallbackRes.ok).toBe(true);
    expect(fallbackRes.sourceSurface?.resolved?.label).toBe("물 한 잔 기록했어요");

    await expect(
      sendChatAction(
        2,
        {
          nickname: "demo",
          messageId: 55,
          surfaceId: "v4w-meal-draft",
          action: { name: "submit", context: {} },
        },
        {
          fetchImpl: (async () =>
            new Response(JSON.stringify({ ok: false, error: "server_boom" }), {
              status: 500,
            })) as unknown as typeof fetch,
        }
      )
    ).rejects.toThrow("server_boom");
  });

  it("keeps legacy InlineCards fallback in ChatThread and 44px touch targets in surface CSS", () => {
    const threadSrc = fs.readFileSync(
      path.resolve(__dirname, "../../src/components/chat/ChatThread.tsx"),
      "utf-8"
    );
    expect(threadSrc).toContain("<SurfaceRenderer");
    expect(threadSrc).toContain("<SuggestionBar");
    expect(threadSrc).toContain("!hasSurface && item.attachment?.kind ===");

    const cssSrc = fs.readFileSync(
      path.resolve(__dirname, "../../src/components/chat/surface/surface.module.css"),
      "utf-8"
    );
    const minHeight44Matches = cssSrc.match(/min-height:\s*44px/g) ?? [];
    expect(minHeight44Matches.length).toBeGreaterThanOrEqual(5);
    expect(cssSrc).toMatch(/min-width:\s*44px/);

    const preview = buildPreviewThreadItems(new Date("2026-12-06T03:00:00.000Z"));
    expect(preview.items.some((i) => !i.surface && i.attachment?.kind === "saju")).toBe(true);
    expect(preview.items.some((i) => Boolean(i.surface?.resolved))).toBe(true);
  });
});
