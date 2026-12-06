const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const {
  CHAT_TIMEOUT_MS,
  fetchChatHistory,
  sendPetChatRequest,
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
  for (const ch of root.children || []) {
    collectNodes(ch, pred, out);
  }
  return out;
}

test("sendPetChatActionRequest posts be1 action payload, handles timeout and network errors", async () => {
  const sent = [];
  const res = await sendPetChatActionRequest({
    serverUrl: "http://127.0.0.1:3615/",
    petId: 3,
    nickname: "demo",
    messageId: 12,
    surfaceId: "s-1",
    action: { name: "submit", context: { formId: "meal_draft" } },
    data: { slot: "lunch", portion_0: 1.5 },
    fetchImpl: async (url, init) => {
      sent.push({ url, init });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          messageId: 13,
          reply: "저장했어!",
          sourceSurface: {
            version: "a2ui-lite/1",
            surfaceId: "s-1",
            root: "card",
            components: [{ id: "card", type: "Card", children: [] }],
            resolved: { label: "저장했어요", at: "2026-12-06T03:00:00.000Z" },
          },
          clientAction: { name: "open_sheet", context: { sheet: "meal" } },
        }),
      };
    },
  });

  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, "http://127.0.0.1:3615/api/pets/3/chat/action");
  assert.deepEqual(JSON.parse(sent[0].init.body), {
    nickname: "demo",
    messageId: 12,
    surfaceId: "s-1",
    action: { name: "submit", context: { formId: "meal_draft" } },
    data: { slot: "lunch", portion_0: 1.5 },
  });
  assert.equal(res.ok, true);
  assert.equal(res.sourceSurface.resolved.label, "저장했어요");
  assert.equal(res.clientAction.name, "open_sheet");

  assert.ok(CHAT_TIMEOUT_MS >= 10500);
  const netErr = await sendPetChatActionRequest({
    serverUrl: "http://127.0.0.1:3615",
    petId: 3,
    nickname: "demo",
    surfaceId: "s-1",
    action: { name: "log_water" },
    fetchImpl: async () => {
      throw new Error("ECONNREFUSED");
    },
  });
  assert.equal(netErr.ok, false);
  assert.equal(netErr.error, "ECONNREFUSED");
});

test("buildSheetQueryUrl maps every open_sheet context to web sheet URLs", () => {
  const base = "http://127.0.0.1:3611";
  assert.equal(
    buildSheetQueryUrl(base, { sheet: "saju", tab: "compat" }, 2),
    "http://127.0.0.1:3611/home?saju=compat&pet=2"
  );
  assert.equal(buildSheetQueryUrl(base, { sheet: "weather" }, 2), "http://127.0.0.1:3611/home?weather=1");
  assert.equal(
    buildSheetQueryUrl(base, { sheet: "meal", petId: 5 }, 2),
    "http://127.0.0.1:3611/home?panel=meal&pet=5"
  );
  assert.equal(
    buildSheetQueryUrl(base, { sheet: "growth" }, 2),
    "http://127.0.0.1:3611/home?panel=evolution&pet=2"
  );
  assert.equal(
    buildSheetQueryUrl(base, { sheet: "records" }, 2),
    "http://127.0.0.1:3611/records?pet=2"
  );
  assert.equal(
    buildSheetQueryUrl(base, { sheet: "collection" }, 2),
    "http://127.0.0.1:3611/home?collection=1"
  );
});

test("desktop surface.mjs normalizes wire data and renders all 18 catalog types, pending & resolved states", async () => {
  const mod = await import("../renderer/surface.mjs");
  const {
    VALID_TYPES,
    normalizeSurface,
    hasVisibleSurfaceContent,
    findLastPetSuggestions,
    clampStepperValue,
    toggleChoiceValue,
    deriveActionUserEcho,
    createDesktopPreviewState,
    simulateDesktopPreviewAction,
    renderSurfaceElement,
  } = mod;

  assert.equal(VALID_TYPES.size, 18);
  assert.equal(clampStepperValue(1.5000001, 0.5, 2, 0.5), 1.5);
  assert.deepEqual(toggleChoiceValue(["a"], "b", true), ["a", "b"]);
  assert.equal(
    deriveActionUserEcho({ name: "set_outing_time" }, "맞추기", { outing_time: "08:30" }),
    "우산 알림 08:30"
  );

  // Top-level resolved merges into GET history surface
  const withTopResolved = normalizeSurface(
    {
      version: "a2ui-lite/1",
      surfaceId: "hist-1",
      root: "card",
      components: [{ id: "card", type: "Card", children: [] }],
    },
    { label: "수락했어요", at: "2026-12-06T03:00:00.000Z" }
  );
  assert.equal(withTopResolved.resolved.label, "수락했어요");

  const preview = createDesktopPreviewState("weather");
  const allPreviewStates = [
    preview,
    createDesktopPreviewState("meal"),
    createDesktopPreviewState("saju"),
  ];
  const seen = new Set();
  for (const st of allPreviewStates) {
    for (const m of st.messages) {
      if (m.surface) {
        for (const c of m.surface.components) seen.add(c.type);
      }
    }
    if (st.home?.board) {
      for (const c of st.home.board.components) seen.add(c.type);
    }
    for (const t of st.home?.tools || []) {
      if (t.surface) {
        for (const c of t.surface.components) seen.add(c.type);
      }
    }
  }
  assert.equal(seen.size, 18);

  const doc = makeStubDoc();
  const mealSurface = preview.messages[1].surface;
  let capturedAction = null;
  const dom = renderSurfaceElement(mealSurface, {
    doc,
    onAction: (action, payload) => {
      capturedAction = { action, payload };
    },
  });

  const buttons = collectNodes(dom, (n) => n.tagName === "BUTTON");
  // Reply cards drop their in-card chip row (suggestions under the message carry the next step),
  // so only the card's own controls remain: steppers, slot choices and the save/fix buttons.
  assert.ok(buttons.length >= 4);
  const saveBtn = buttons.find((b) => b.textContent === "저장");
  assert.ok(saveBtn && !saveBtn.disabled);
  // Trigger click listener cleanly
  saveBtn.listeners.get("click")[0]();
  assert.equal(capturedAction.action.name, "submit");
  assert.equal(capturedAction.payload.data.slot, "lunch");
  assert.equal(capturedAction.payload.data.portion_0, 1);

  // Pending disables all buttons & sets aria-busy
  const pendingDom = renderSurfaceElement(mealSurface, { doc, pending: true });
  assert.equal(pendingDom.getAttribute("aria-busy"), "true");
  for (const b of collectNodes(pendingDom, (n) => n.tagName === "BUTTON")) {
    assert.equal(b.disabled, true);
  }

  // Resolved shows caption & disables inputs/buttons
  const actionRes = simulateDesktopPreviewAction(
    { action: capturedAction.action, data: capturedAction.payload.data, surface: mealSurface },
    "저장"
  );
  const resolvedDom = renderSurfaceElement(actionRes.sourceSurface, { doc });
  assert.equal(resolvedDom.getAttribute("data-resolved"), "true");
  const resolvedFooter = collectNodes(resolvedDom, (n) => n.className === "a2ui-resolved")[0];
  assert.ok(resolvedFooter);
  assert.ok(
    collectNodes(resolvedFooter, (n) => n.textContent.includes("저장했어요")).length >= 1
  );
  for (const b of collectNodes(resolvedDom, (n) => n.tagName === "BUTTON")) {
    assert.equal(b.disabled, true);
  }
  for (const inp of collectNodes(resolvedDom, (n) => n.tagName === "INPUT")) {
    assert.equal(inp.disabled, true);
  }

  // Empty-surface guard: root with no visible children returns null and hasVisibleSurfaceContent === false
  for (const emptySurf of [
    {
      version: "a2ui-lite/1",
      surfaceId: "empty-1",
      root: "card",
      components: [{ id: "card", type: "Card", children: [] }],
      resolved: { label: "저장했어요", at: "2026-12-06T03:00:00.000Z" },
    },
    {
      version: "a2ui-lite/1",
      surfaceId: "empty-2",
      root: "card",
      components: [
        { id: "card", type: "Card", children: ["t", "d"] },
        { id: "t", type: "Text", text: "   " },
        { id: "d", type: "Divider" },
      ],
    },
  ]) {
    assert.equal(hasVisibleSurfaceContent(emptySurf), false);
    assert.equal(renderSurfaceElement(emptySurf, { doc }), null);
  }

  // Resolved plain reply keeps suggestion chips closed
  assert.deepEqual(
    findLastPetSuggestions([
      {
        id: 88,
        role: "assistant",
        content: "물 한 잔 챙겨 봐",
        resolved: { label: "기록했어요", at: "2026-12-06T03:20:00.000Z" },
        suggestions: [{ label: "물 한 잔", action: { name: "log_water" } }],
      },
    ]),
    []
  );
});

test("Mac chat connection layer handles GET history, plain chat (surface: null + suggestions), and POST /chat/action over HTTP", async () => {
  const srv = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      res.setHeader("Content-Type", "application/json");
      if (req.method === "GET" && req.url.startsWith("/api/pets/7/chat")) {
        res.end(
          JSON.stringify({
            ok: true,
            messages: [
              {
                id: 1,
                role: "assistant",
                content: "오늘 기운 괜찮아!",
                isProactive: false,
                createdAt: "2026-12-06T03:00:00.000Z",
                surface: null,
                resolved: null,
                suggestions: [{ label: "자세히 보기", action: { name: "open_sheet", context: { sheet: "saju" } } }],
              },
            ],
          })
        );
        return;
      }
      if (req.method === "POST" && req.url === "/api/pets/7/chat") {
        const body = JSON.parse(raw);
        assert.equal(body.nickname, "demo");
        res.end(
          JSON.stringify({
            ok: true,
            messageId: 22,
            reply: "오늘 꽤 차분한 흐름이야.",
            replyParts: ["오늘 꽤 차분한 흐름이야."],
            surface: null,
            suggestions: [{ label: "내일은?", action: { name: "send_message", context: { text: "내일 어때?" } } }],
          })
        );
        return;
      }
      if (req.method === "POST" && req.url === "/api/pets/7/chat/action") {
        const body = JSON.parse(raw);
        if (body.surfaceId) {
          assert.equal(body.surfaceId, "s-mac");
          res.end(
            JSON.stringify({
              ok: true,
              messageId: 23,
              reply: "저장했어!",
              sourceSurface: {
                version: "a2ui-lite/1",
                surfaceId: "s-mac",
                root: "card",
                components: [
                  { id: "card", type: "Card", children: ["txt"] },
                  { id: "txt", type: "Text", text: "완료 카드" },
                ],
                resolved: { label: "저장했어요", at: "2026-12-06T03:01:00.000Z" },
              },
              clientAction: { name: "open_sheet", context: { sheet: "meal" } },
            })
          );
          return;
        }
        // Plain-reply suggestion chip omits surfaceId and sends messageId; returns sourceSurface: null + sourceResolved
        assert.equal("surfaceId" in body, false);
        assert.equal(body.messageId, 22);
        res.end(
          JSON.stringify({
            ok: true,
            messageId: 24,
            reply: "물 한 잔 기록했어!",
            sourceSurface: null,
            sourceResolved: { label: "기록했어요", at: "2026-12-06T03:02:00.000Z" },
          })
        );
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ ok: false }));
    });
  });

  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  try {
    const { port } = srv.address();
    const base = `http://127.0.0.1:${port}`;

    const hist = await fetchChatHistory({ serverUrl: base, petId: 7, nickname: "demo" });
    assert.equal(hist.ok, true);
    assert.equal(hist.messages[0].surface, null);
    assert.equal(hist.messages[0].suggestions[0].label, "자세히 보기");

    const plain = await sendPetChatRequest({
      serverUrl: base,
      petId: 7,
      nickname: "demo",
      message: "오늘 기분 어때?",
    });
    assert.equal(plain.ok, true);
    assert.equal(plain.messageId, 22);
    assert.equal(plain.surface, null);
    assert.equal(plain.suggestions[0].label, "내일은?");

    const act = await sendPetChatActionRequest({
      serverUrl: base,
      petId: 7,
      nickname: "demo",
      messageId: 22,
      surfaceId: "s-mac",
      action: { name: "submit", context: { formId: "meal_draft" } },
      data: { slot: "lunch", portion_0: 1 },
    });
    assert.equal(act.ok, true);
    assert.equal(act.sourceSurface.resolved.label, "저장했어요");
    assert.equal(act.clientAction.name, "open_sheet");

    const chipAct = await sendPetChatActionRequest({
      serverUrl: base,
      petId: 7,
      nickname: "demo",
      messageId: 22,
      action: { name: "log_water", context: {} },
    });
    assert.equal(chipAct.ok, true);
    assert.equal(chipAct.sourceSurface, null);
    assert.equal(chipAct.sourceResolved.label, "기록했어요");
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
});

test("desktop preload, main IPC, chat.js suggestions preference, and chat.css tokens stay wired", () => {
  const preloadSrc = fs.readFileSync(path.join(__dirname, "../preload-pet.js"), "utf8");
  assert.match(preloadSrc, /pet:send-chat-action/);
  assert.match(preloadSrc, /pet:open-sheet/);

  const mainSrc = fs.readFileSync(path.join(__dirname, "../main.js"), "utf8");
  assert.match(mainSrc, /ipcMain\.handle\("pet:send-chat-action"/);
  assert.match(mainSrc, /ipcMain\.handle\("pet:open-sheet"/);

  const chatSrc = fs.readFileSync(path.join(__dirname, "../renderer/chat.js"), "utf8");
  assert.match(chatSrc, /serverSuggestions\.length > 0/);
  assert.match(chatSrc, /findLastPetSuggestions/);

  const chatCss = fs.readFileSync(path.join(__dirname, "../renderer/chat.css"), "utf8");
  assert.match(chatCss, /data-time="night"/);
  assert.match(chatCss, /\.a2ui-btn[\s\S]*min-height:\s*44px/);
  assert.match(chatCss, /\.a2ui-step-btn[\s\S]*min-width:\s*44px/);
});
