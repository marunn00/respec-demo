import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ChatSurfaceDto } from "@/lib/contracts";
import { ChatRoomBoard } from "@/components/chat/ChatRoomBoard";
import { ToolSurfaceHost } from "@/components/chat/ToolSurfaceHost";
import { ToolTray } from "@/components/chat/ToolTray";
import { SurfaceRenderer } from "@/components/chat/surface/SurfaceRenderer";
import {
  boardCollapseStorageKey,
  buildCalendarMonthGrid,
  extractBoardSummary,
  isCameraAction,
  isTallToolSurface,
  mapWeatherSkyTone,
  resolveRoomTheme,
  stepTimeHm,
} from "@/components/chat/surface/roomTheme";
import { fetchChatRoomHome, searchFoodsApi } from "@/components/chat/surface/roomHomeApi";
import { sendChatAction } from "@/components/chat/surface/surfaceApi";
import { buildPreviewRoomHome, simulateWireAction } from "@/components/chat/surface/surfaceFixtures";
import { hasVisibleSurfaceContent } from "@/components/chat/surface/surfaceModel";

function noop() {}

describe("v4.3 pet-specific chat rooms (web)", () => {
  it("renders all 5 new v4.3 A2UI catalog components with accessible markup", () => {
    const mealHome = buildPreviewRoomHome({ category: "meal", minor: true });
    const weatherHome = buildPreviewRoomHome({ category: "weather" });
    const sajuHome = buildPreviewRoomHome({ category: "saju" });

    const html = [
      mealHome.board,
      mealHome.tools[1].surface!,
      weatherHome.tools[0].surface!,
      sajuHome.tools[0].surface!,
    ]
      .map((surface) => renderToStaticMarkup(React.createElement(SurfaceRenderer, { surface, previewMode: true, onAction: noop })))
      .join("\n");

    // DateField
    expect(html).toContain('type="date"');
    expect(html).toContain('aria-label="달력 열기"');
    // TimeField
    expect(html).toContain("시간 줄이기");
    expect(html).toContain("분 늘리기");
    expect(html).toContain("08:30");
    // SearchSelect
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-autocomplete="list"');
    expect(html).toContain("김치볶음밥");
    // Cups
    expect(html).toContain("4/8잔");
    expect(html).toContain("1번째 물컵");
    // Slots
    expect(html).toContain('role="list"');
    expect(html).toContain('aria-current="true"');
  });

  it("enforces empty-surface visibility guards on new v4.3 component types", () => {
    const invalidDate: ChatSurfaceDto = {
      version: "a2ui-lite/1",
      surfaceId: "empty-date",
      root: "d",
      components: [{ id: "d", type: "DateField", bind: "  " }],
    };
    const invalidCups: ChatSurfaceDto = {
      version: "a2ui-lite/1",
      surfaceId: "empty-cups",
      root: "c",
      components: [{ id: "c", type: "Cups", label: "오늘 물", filled: 0, total: 0 }],
    };
    const invalidSlots: ChatSurfaceDto = {
      version: "a2ui-lite/1",
      surfaceId: "empty-slots",
      root: "s",
      components: [{ id: "s", type: "Slots", items: [] }],
    };
    const validTime: ChatSurfaceDto = {
      version: "a2ui-lite/1",
      surfaceId: "valid-time",
      root: "t",
      components: [{ id: "t", type: "TimeField", bind: "outing_time" }],
    };

    expect(hasVisibleSurfaceContent(invalidDate)).toBe(false);
    expect(hasVisibleSurfaceContent(invalidCups)).toBe(false);
    expect(hasVisibleSurfaceContent(invalidSlots)).toBe(false);
    expect(hasVisibleSurfaceContent(validTime)).toBe(true);
  });

  it("resolves room themes, weather sky tones, calendar grid, time stepping, and board summary", () => {
    expect(resolveRoomTheme("saju").theme).toBe("saju");
    expect(resolveRoomTheme("saju").motifKind).toBe("stars");
    expect(resolveRoomTheme("meal").motifKind).toBe("kitchen");
    expect(resolveRoomTheme("weather", "rain", false).weatherSky).toBe("rain");
    expect(mapWeatherSkyTone("clear", true)).toBe("clear-night");
    expect(boardCollapseStorageKey(7)).toBe("respec.chatBoardCollapsed.7");

    expect(stepTimeHm("23:50", "minute", 1, 10)).toBe("00:00");
    expect(stepTimeHm("00:00", "minute", -1, 10)).toBe("23:50");
    expect(stepTimeHm("23:30", "hour", 1)).toBe("00:30");

    const grid = buildCalendarMonthGrid(2026, 11); // Dec 2026
    expect(grid.length === 35 || grid.length === 42).toBe(true);
    expect(grid.some((c) => c.iso === "2026-12-06" && c.inMonth)).toBe(true);

    const mealBoard = buildPreviewRoomHome({ category: "meal", minor: true }).board;
    const summary = extractBoardSummary(mealBoard);
    expect(summary).toContain("물 4/8잔");
    expect(summary).not.toContain("kcal");

    expect(isTallToolSurface(buildPreviewRoomHome({ category: "meal" }).tools[1].surface)).toBe(true);
    expect(isTallToolSurface(buildPreviewRoomHome({ category: "weather" }).tools[0].surface)).toBe(false);
    expect(isCameraAction({ name: "open_sheet", context: { sheet: "meal", mode: "photo" } })).toBe(true);
  });

  it("renders ChatRoomBoard collapsed/expanded, error retry, and minor-safe meal board without calories", () => {
    const minorMeal = buildPreviewRoomHome({ category: "meal", minor: true });
    const adultMeal = buildPreviewRoomHome({ category: "meal", minor: false });
    const themeMeta = resolveRoomTheme("meal");

    const minorHtml = renderToStaticMarkup(
      React.createElement(ChatRoomBoard, {
        themeMeta,
        board: minorMeal.board,
        loading: false,
        error: null,
        collapsed: false,
        onToggleCollapse: noop,
        onRetry: noop,
        onAction: noop,
      })
    );
    expect(minorHtml).toContain('data-collapsed="false"');
    expect(minorHtml).toContain('aria-expanded="true"');
    expect(minorHtml).toContain("오늘의 식단");
    expect(minorHtml).not.toContain("kcal");

    const adultHtml = renderToStaticMarkup(
      React.createElement(ChatRoomBoard, {
        themeMeta,
        board: adultMeal.board,
        loading: false,
        error: null,
        collapsed: true,
        onToggleCollapse: noop,
        onRetry: noop,
        onAction: noop,
      })
    );
    expect(adultHtml).toContain('data-collapsed="true"');
    expect(adultHtml).toContain('aria-expanded="false"');
    expect(adultHtml).toContain("물 4/8잔");
    expect(adultHtml).toContain("740 kcal");

    const errHtml = renderToStaticMarkup(
      React.createElement(ChatRoomBoard, {
        themeMeta,
        board: null,
        loading: false,
        error: "boom",
        collapsed: false,
        onToggleCollapse: noop,
        onRetry: noop,
        onAction: noop,
      })
    );
    expect(errHtml).toContain("다시 불러오기");
  });

  it("renders ToolTray and opens tall tools as a mobile sheet on narrow viewports", () => {
    const mealHome = buildPreviewRoomHome({ category: "meal", minor: true });
    const trayHtml = renderToStaticMarkup(
      React.createElement(ToolTray, {
        tools: mealHome.tools,
        activeToolId: "quick_meal",
        onSelect: noop,
      })
    );
    expect(trayHtml).toContain('role="toolbar"');
    expect(trayHtml).toContain("사진 기록");
    expect(trayHtml).toContain("빠른 기록");
    expect(trayHtml).toContain('aria-pressed="true"');

    const quickTool = mealHome.tools[1];
    const sheetHtml = renderToStaticMarkup(
      React.createElement(ToolSurfaceHost, {
        tool: quickTool,
        isNarrow: true,
        previewMode: true,
        onClose: noop,
        onAction: noop,
      })
    );
    expect(sheetHtml).toContain('role="dialog"');
    expect(sheetHtml).toContain('aria-modal="true"');
    expect(sheetHtml).toContain("먹은 음식 찾기");

    const inlineHtml = renderToStaticMarkup(
      React.createElement(ToolSurfaceHost, {
        tool: quickTool,
        isNarrow: false,
        previewMode: true,
        onClose: noop,
        onAction: noop,
      })
    );
    expect(inlineHtml).not.toContain('role="dialog"');
    expect(inlineHtml).toContain("다음 · 양 고르기");
  });

  it("handles GET /chat/home, GET /api/foods/search with 404 fallback, and be1 v4.3 POST /chat/action contract", async () => {
    // 1) fetchChatRoomHome 200 live + 404 fallback + 500 error
    const liveHome = buildPreviewRoomHome({ category: "saju" });
    const liveRes = await fetchChatRoomHome("demo", 7, {
      fetchImpl: async () =>
        new Response(JSON.stringify({ ok: true, home: liveHome }), { status: 200 }),
    });
    expect(liveRes.source).toBe("live");
    expect(liveRes.home.board.surfaceId).toBe(liveHome.board.surfaceId);

    const fallbackRes = await fetchChatRoomHome("demo", 8, {
      pet: { id: 8, name: "콩이", category: "meal", level: 4 } as never,
      minor: true,
      fetchImpl: async () => new Response("Not found", { status: 404 }),
    });
    expect(fallbackRes.source).toBe("wire_fixture");
    expect(JSON.stringify(fallbackRes.home.board)).not.toContain("kcal");

    await expect(
      fetchChatRoomHome("demo", 7, {
        fetchImpl: async () => new Response(JSON.stringify({ ok: false, error: "bad_room" }), { status: 500 }),
      })
    ).rejects.toThrow("bad_room");

    // 2) searchFoodsApi 200 and 404 -> legacy /meal/foods
    const foods200 = await searchFoodsApi("demo", 8, "김치", {
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ ok: true, items: [{ code: "kfr", name: "김치볶음밥", servingLabel: "1그릇" }] }),
          { status: 200 }
        ),
    });
    expect(foods200[0].name).toBe("김치볶음밥");

    const fetchSpy = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).includes("/api/foods/search")) return new Response("Not found", { status: 404 });
      return new Response(
        JSON.stringify({ foods: [{ code: "egg", name: "달걀말이", servingG: 80 }] }),
        { status: 200 }
      );
    });
    const foodsLegacy = await searchFoodsApi("demo", 8, "달걀", { fetchImpl: fetchSpy as unknown as typeof fetch });
    expect(foodsLegacy).toEqual([{ code: "egg", name: "달걀말이", servingLabel: "1인분 80g" }]);

    // 3) be1 v4.3 sendChatAction omits messageId when dispatching room board/tool actions
    const bodies: Array<Record<string, unknown>> = [];
    const actionRes = await sendChatAction(
      8,
      {
        nickname: "demo",
        surfaceId: "home:8:quick_meal:u1",
        action: { name: "log_meal_quick", context: { stage: "draft" } },
        data: { foods: ["kimchi_fried_rice"], slot: "lunch" },
      },
      {
        fetchImpl: async (_url, init) => {
          bodies.push(JSON.parse(String(init?.body)));
          return new Response(
            JSON.stringify({
              ok: true,
              messageId: null,
              sourceSurfaceId: "home:8:quick_meal:u1",
              sourceResolved: { label: "선택했어요", at: "2026-12-06T04:00:00.000Z" },
              surface: simulateWireAction({
                nickname: "demo",
                surfaceId: "home:8:quick_meal:u1",
                action: { name: "log_meal_quick", context: { stage: "draft" } },
                data: { foods: ["kimchi_fried_rice"], slot: "lunch" },
              }).surface,
            }),
            { status: 200 }
          );
        },
      }
    );
    expect(bodies[0]).not.toHaveProperty("messageId");
    expect(bodies[0].surfaceId).toBe("home:8:quick_meal:u1");
    expect(actionRes.surface?.components.some((c) => c.type === "Stepper")).toBe(true);
  });
});
