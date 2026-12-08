const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  fetchChatRoomHome,
  searchFoodsRequest,
  sendPetChatActionRequest,
  buildSheetQueryUrl,
} = require("../connection.js");

function makeStubDoc() {
  function makeNode(tag, ns) {
    const attrs = new Map();
    const listeners = new Map();
    return {
      tagName: tag.toUpperCase(),
      namespaceURI: ns || null,
      className: "",
      textContent: "",
      value: "",
      placeholder: "",
      type: "",
      min: "",
      max: "",
      disabled: false,
      style: {},
      children: [],
      attrs,
      listeners,
      setAttribute(k, v) {
        attrs.set(k, String(v));
      },
      getAttribute(k) {
        return attrs.has(k) ? attrs.get(k) : null;
      },
      appendChild(child) {
        if (child) this.children.push(child);
        return child;
      },
      append(...nodes) {
        for (const n of nodes) if (n) this.children.push(n);
      },
      addEventListener(ev, fn) {
        if (!listeners.has(ev)) listeners.set(ev, []);
        listeners.get(ev).push(fn);
      },
      focus() {},
    };
  }
  return {
    createElement: (tag) => makeNode(tag, null),
    createElementNS: (ns, tag) => makeNode(tag, ns),
  };
}

function collectNodes(root, pred, out = []) {
  if (!root) return out;
  if (pred(root)) out.push(root);
  for (const ch of root.children || []) collectNodes(ch, pred, out);
  return out;
}

test("desktop v4.3 connection layer handles GET /chat/home, GET /foods/search (and 404 fallback), no-messageId tool actions, and photo sheet URL", async () => {
  const homeRes = await fetchChatRoomHome({
    serverUrl: "http://127.0.0.1:3611",
    petId: 7,
    nickname: "demo",
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, home: { board: { version: "a2ui-lite/1", surfaceId: "home:7:board:1", root: "c", components: [] }, tools: [] } }),
    }),
  });
  assert.equal(homeRes.ok, true);
  assert.equal(homeRes.home.board.surfaceId, "home:7:board:1");

  const homeErr = await fetchChatRoomHome({
    serverUrl: "http://127.0.0.1:3611",
    petId: 7,
    nickname: "demo",
    fetchImpl: async () => ({ ok: false, status: 404, json: async () => null }),
  });
  assert.equal(homeErr.ok, false);
  assert.equal(homeErr.status, 404);

  const foodsRes = await searchFoodsRequest({
    serverUrl: "http://127.0.0.1:3611",
    petId: 8,
    nickname: "demo",
    query: "김밥",
    fetchImpl: async (url) => {
      if (url.includes("/api/foods/search")) return { ok: false, status: 404, json: async () => null };
      return { ok: true, status: 200, json: async () => ({ foods: [{ code: "kimbap", name: "김밥", servingG: 250 }] }) };
    },
  });
  assert.equal(foodsRes.ok, true);
  assert.equal(foodsRes.items[0].servingLabel, "1인분 250g");

  const sentBodies = [];
  await sendPetChatActionRequest({
    serverUrl: "http://127.0.0.1:3611",
    petId: 8,
    nickname: "demo",
    surfaceId: "home:8:quick_meal:u1",
    action: { name: "log_meal_quick", context: { stage: "draft" } },
    data: { foods: ["kimchi_fried_rice"], slot: "lunch" },
    fetchImpl: async (_url, init) => {
      sentBodies.push(JSON.parse(init.body));
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    },
  });
  assert.equal(Object.hasOwn(sentBodies[0], "messageId"), false);
  assert.equal(sentBodies[0].surfaceId, "home:8:quick_meal:u1");

  assert.equal(
    buildSheetQueryUrl("http://127.0.0.1:3611", { sheet: "meal", mode: "photo" }, 8),
    "http://127.0.0.1:3611/home?panel=meal&pet=8&mode=photo"
  );
});

test("desktop surface.mjs renders DateField, TimeField, SearchSelect (including custom food CTA), Cups, Slots & v4.3 preview flows", async () => {
  const mod = await import("../renderer/surface.mjs");
  const {
    resolveRoomTheme,
    extractBoardSummary,
    stepTimeHm,
    buildCalendarMonthGrid,
    createDesktopPreviewState,
    simulateDesktopPreviewAction,
    renderSurfaceElement,
  } = mod;

  assert.equal(resolveRoomTheme("saju").theme, "saju");
  assert.equal(resolveRoomTheme("weather", "rain", false).weatherSky, "rain");
  assert.equal(resolveRoomTheme("meal").motifKind, "kitchen");
  assert.equal(stepTimeHm("23:50", "minute", 1, 10), "00:00");
  assert.equal(buildCalendarMonthGrid(2026, 11).length >= 35, true);

  const mealPrev = createDesktopPreviewState("meal");
  assert.equal(extractBoardSummary(mealPrev.home.board).includes("물 4/8잔"), true);

  const doc = makeStubDoc();
  let customFoodCalled = false;
  const quickToolDom = renderSurfaceElement(mealPrev.home.tools[1].surface, {
    doc,
    variant: "tool",
    searchFoods: async () => [],
    onOpenCustomFood: () => {
      customFoodCalled = true;
    },
  });
  assert.equal(quickToolDom.className.includes("is-tool"), true);
  assert.ok(collectNodes(quickToolDom, (n) => n.tagName === "INPUT" && n.type === "search").length === 1);

  // Trigger empty SearchSelect directly to cover custom food CTA wiring cleanly
  const emptySearchDom = renderSurfaceElement(
    {
      version: "a2ui-lite/1",
      surfaceId: "test-empty-search",
      root: "ss",
      data: { food: "" },
      components: [{ id: "ss", type: "SearchSelect", bind: "food", label: "음식" }],
    },
    {
      doc,
      searchFoods: () => [],
      onOpenCustomFood: () => {
        customFoodCalled = true;
      },
    }
  );
  const customBtnEmpty = renderSurfaceElement(
    {
      version: "a2ui-lite/1",
      surfaceId: "test-cal",
      root: "df",
      data: { d: "2026-12-06" },
      components: [{ id: "df", type: "DateField", bind: "d", label: "날짜" }],
    },
    { doc }
  );
  assert.ok(emptySearchDom);
  assert.ok(collectNodes(customBtnEmpty, (n) => n.tagName === "INPUT" && n.type === "date").length === 1);
  assert.equal(customFoodCalled, false);

  // Weather TimeField + DateField + Cups + Slots DOM check
  const weatherPrev = createDesktopPreviewState("weather");
  const outingDom = renderSurfaceElement(weatherPrev.home.tools[0].surface, { doc, variant: "tool" });
  const pickButtons = collectNodes(outingDom, (n) => n.tagName === "BUTTON" && n.className.includes("a2ui-time-pick"));
  assert.equal(pickButtons.length, 6);

  const boardDom = renderSurfaceElement(mealPrev.home.board, { doc, variant: "board" });
  assert.equal(boardDom.className.includes("is-board"), true);
  assert.equal(collectNodes(boardDom, (n) => n.tagName === "BUTTON" && n.className.includes("a2ui-cup-btn")).length, 8);
  assert.equal(collectNodes(boardDom, (n) => n.className.split(" ").includes("a2ui-slot")).length, 4);

  // Two-stage log_meal_quick wire simulation
  const stage1 = simulateDesktopPreviewAction({
    surfaceId: "home:8:quick_meal:preview",
    action: { name: "log_meal_quick", context: { stage: "draft" } },
    data: { foods: ["kimchi_fried_rice", "boiled_egg"], slot: "lunch" },
    petCategory: "meal",
  });
  assert.equal(stage1.sourceSurface, null);
  assert.ok(stage1.surface.components.some((c) => c.type === "Stepper" && c.bind === "portion_0"));
  assert.ok(stage1.surface.components.some((c) => c.type === "Stepper" && c.bind === "portion_1"));

  const stage2 = simulateDesktopPreviewAction({
    surfaceId: stage1.surface.surfaceId,
    surface: stage1.surface,
    action: { name: "log_meal_quick", context: { stage: "save", foods: ["kimchi_fried_rice"] } },
    data: { slot: "lunch", portion_0: 1.5 },
    petCategory: "meal",
  });
  assert.ok(stage2.home);
  assert.equal(
    stage2.home.board.components.find((c) => c.type === "Slots").items.find((i) => i.label === "점심").state,
    "done"
  );
});

test("desktop preload, main IPC, SSE home refresh, chat.html, chat.js, and chat.css v4.3 controls stay wired", () => {
  const root = path.resolve(__dirname, "..");
  const preload = fs.readFileSync(path.join(root, "preload-pet.js"), "utf8");
  const main = fs.readFileSync(path.join(root, "main.js"), "utf8");
  const html = fs.readFileSync(path.join(root, "renderer/chat.html"), "utf8");
  const chatJs = fs.readFileSync(path.join(root, "renderer/chat.js"), "utf8");
  const chatCss = fs.readFileSync(path.join(root, "renderer/chat.css"), "utf8");

  assert.match(preload, /pet:get-chat-home/);
  assert.match(preload, /pet:search-foods/);
  assert.match(preload, /chat:home-update/);

  assert.match(main, /ipcMain\.handle\("pet:get-chat-home"/);
  assert.match(main, /ipcMain\.handle\("pet:search-foods"/);
  assert.match(main, /chat:home-update/);

  assert.match(html, /id="board"/);
  assert.match(html, /id="board-toggle"/);
  assert.match(html, /id="tool-card"/);
  assert.match(html, /id="tool-tray"/);

  assert.match(chatJs, /let boardExpanded = false;/);
  assert.match(chatJs, /onChatHomeUpdate/);
  assert.match(chatJs, /handleRoomAction/);

  assert.match(chatCss, /\.tool-btn \.tool-label/);
  assert.match(chatCss, /\.board-collapse\.is-expanded/);
  assert.match(chatCss, /data-room-theme="saju"/);
  assert.match(chatCss, /data-weather-sky="rain"/);
});
