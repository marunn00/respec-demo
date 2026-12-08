import {
  chatRoleClass,
  extractAgentReason,
  filterPendingTasks,
  isNightHourKst,
  resolveRenderableGenome,
} from "./pet-helpers.mjs";
import {
  boardCollapseStorageKey,
  createDesktopPreviewState,
  createSvgIcon,
  defaultResolvedLabel,
  deriveActionUserEcho,
  extractBoardSummary,
  findLastPetSuggestions,
  hasVisibleSurfaceContent,
  isCameraAction,
  isResolvingAction,
  normalizeResolved,
  normalizeRoomHome,
  normalizeSuggestions,
  normalizeSurface,
  renderSurfaceElement,
  resolveRoomTheme,
  searchWireFoods,
  simulateDesktopPreviewAction,
} from "./surface.mjs";

let composePetFrame = null;
let GRID_SIZE = 32;
let SUPPORTED_SPECIES = null;

async function loadPixelEngine() {
  try {
    const [engineMod, manifestMod] = await Promise.all([
      import("./vendor/pixel-engine.mjs"),
      import("./vendor/pixel-engine-manifest.mjs"),
    ]);
    composePetFrame = engineMod.composePetFrame;
    GRID_SIZE = engineMod.GRID_SIZE || 32;
    avatarEl.width = GRID_SIZE;
    avatarEl.height = GRID_SIZE;
    const manifest = manifestMod && manifestMod.default ? manifestMod.default : manifestMod;
    SUPPORTED_SPECIES = manifest && Array.isArray(manifest.species) ? manifest.species : null;
  } catch {
    // Allow renderer preview/UI logic to run even if vendor bundle hasn't been built yet.
  }
}

const cardEl = document.querySelector(".card");
const nameEl = document.getElementById("pet-name");
const levelEl = document.getElementById("pet-level");
const avatarEl = document.getElementById("avatar");
const boardEl = document.getElementById("board");
const boardToggleEl = document.getElementById("board-toggle");
const boardTitleEl = document.getElementById("board-title");
const boardSummaryEl = document.getElementById("board-summary");
const boardChevronEl = document.getElementById("board-chevron");
const boardPanelEl = document.getElementById("board-panel");
const boardSurfaceEl = document.getElementById("board-surface");
const messagesEl = document.getElementById("messages");
const tasksEl = document.getElementById("tasks");
const taskListEl = document.getElementById("task-list");
const toolCardEl = document.getElementById("tool-card");
const toolTrayEl = document.getElementById("tool-tray");
const quickChipsEl = document.getElementById("quick-chips");
const formEl = document.getElementById("chat-form");
const inputEl = document.getElementById("chat-input");
// Korean IME: Enter that confirms a syllable must not submit the form.
inputEl?.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.isComposing || e.keyCode === 229)) e.preventDefault();
});
const sendBtn = document.getElementById("send-btn");

const urlParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
const isPreview = Boolean(urlParams && urlParams.get("preview") === "1");

let petId = null;
let pet = null;
let messages = [];
let pending = false;
const pendingSurfaceIds = new Set();
let serverSuggestions = [];
let roomHome = null;
let boardExpanded = false; // Mac collapses the pinned board by default to a 1-line summary.
let activeTool = null;
let isNightState = isNightHourKst();

function readBoardExpandedPref(id) {
  const override = urlParams ? urlParams.get("board") : null;
  if (override === "open") return true;
  if (override === "closed") return false;
  if (!id) return false;
  try {
    return window.localStorage?.getItem(boardCollapseStorageKey(id)) === "1";
  } catch {
    return false;
  }
}

function writeBoardExpandedPref(id, expanded) {
  if (!id) return;
  try {
    window.localStorage?.setItem(boardCollapseStorageKey(id), expanded ? "1" : "0");
  } catch {
    // Ignore storage errors in sandboxed renderers.
  }
}

function applyRoomThemeAttr() {
  if (!cardEl) return;
  const meta = resolveRoomTheme(pet?.category, pet?.weatherCondition, isNightState);
  cardEl.dataset.roomTheme = meta.theme;
  if (meta.weatherSky) cardEl.dataset.weatherSky = meta.weatherSky;
  else delete cardEl.dataset.weatherSky;
}

function applyTheme(explicitNight) {
  const timeParam = urlParams ? urlParams.get("time") : null;
  let night = isNightHourKst();
  if (typeof explicitNight === "boolean") night = explicitNight;
  else if (timeParam === "night") night = true;
  else if (timeParam === "day") night = false;
  isNightState = night;
  document.documentElement.dataset.time = night ? "night" : "day";
  applyRoomThemeAttr();
}

function renderAvatar() {
  const ctx = avatarEl.getContext("2d");
  ctx.clearRect(0, 0, avatarEl.width, avatarEl.height);
  if (!pet || !composePetFrame) return;
  try {
    const rgba = composePetFrame(
      resolveRenderableGenome(pet.genome, SUPPORTED_SPECIES),
      pet.wearables || { head: null, face: null, back: null },
      "idle",
      0,
      "front"
    );
    const img = new ImageData(new Uint8ClampedArray(rgba), GRID_SIZE, GRID_SIZE);
    ctx.putImageData(img, 0, 0);
  } catch {
    // Avatar is decorative; ignore render failures.
  }
}

const QUICK_CHIPS = {
  weather: [["오늘 날씨", "오늘 날씨 어때?"], ["우산 필요해?", "오늘 우산 필요해?"], ["뭐 입을까", "오늘 뭐 입을까?"]],
  meal: [["물 한 잔", "물 한 잔 마셨어"], ["점심 기록", "점심 먹었어"], ["뭐 먹지", "뭐 먹을까?"]],
  saju: [["오늘 기운", "오늘 운세 어때?"], ["조심할 것", "오늘 조심할 거 있어?"]],
};

function lastPetMessage() {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i] && messages[i].role !== "user") return messages[i];
  }
  return null;
}

/**
 * Prefers server `suggestions` when present under the last pet reply;
 * falls back cleanly to the pet's per-job `QUICK_CHIPS`.
 */
function renderQuickChips() {
  if (!quickChipsEl) return;
  if (activeTool) {
    quickChipsEl.classList.add("hidden");
    return;
  }
  quickChipsEl.classList.remove("hidden");
  const lastMsg = messages[messages.length - 1];
  const lastIsPet = !lastMsg || lastMsg.role !== "user";
  const activeSuggestions =
    !pending && lastIsPet
      ? serverSuggestions.length > 0
        ? serverSuggestions
        : findLastPetSuggestions(messages)
      : [];

  if (activeSuggestions.length > 0) {
    quickChipsEl.replaceChildren(
      ...activeSuggestions.map((s) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "quick-chip is-suggestion";
        b.textContent = s.label;
        b.disabled = pending;
        b.addEventListener("click", () => {
          void handleSurfaceAction(lastPetMessage(), s.action, { label: s.label });
        });
        return b;
      })
    );
    return;
  }

  const cat = pet && pet.category;
  const chips = QUICK_CHIPS[cat === "compat" || cat === "love" ? "saju" : cat] || QUICK_CHIPS.saju;
  quickChipsEl.replaceChildren(
    ...chips.map(([label, msg]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "quick-chip";
      b.dataset.msg = msg;
      b.textContent = label;
      b.disabled = pending;
      b.addEventListener("click", () => {
        void sendMessage(msg);
      });
      return b;
    })
  );
}

function renderHeader() {
  applyRoomThemeAttr();
  renderQuickChips();
  renderBoard();
  renderToolTray();
  renderToolCard();
  nameEl.textContent = pet && pet.name ? pet.name : "내 펫";
  levelEl.textContent = pet ? `Lv.${pet.level || 1}` : "Lv.-";
  renderAvatar();
}

async function searchFoodsForTool(query) {
  if (window.respecPet?.searchFoods) {
    try {
      const res = await window.respecPet.searchFoods(query);
      const list = Array.isArray(res?.items) ? res.items : Array.isArray(res?.foods) ? res.foods : null;
      if (res && res.ok && list) return list;
    } catch {
      // Fallback to local wire catalog.
    }
  }
  return searchWireFoods(query);
}

function openToolById(toolId, seedData) {
  const tool = roomHome?.tools?.find((t) => t.id === toolId && t.surface);
  if (!tool || !tool.surface) return;
  const nextSurface = seedData
    ? { ...tool.surface, data: { ...(tool.surface.data || {}), ...seedData } }
    : tool.surface;
  activeTool = { id: tool.id, label: tool.label, surface: nextSurface };
  renderToolTray();
  renderToolCard();
}

function renderBoard() {
  if (!boardEl || !boardSurfaceEl || !boardPanelEl || !boardToggleEl) return;
  const board = roomHome?.board;
  if (!board || !hasVisibleSurfaceContent(board)) {
    boardEl.classList.add("hidden");
    boardSurfaceEl.innerHTML = "";
    return;
  }
  boardEl.classList.remove("hidden");
  const themeMeta = resolveRoomTheme(pet?.category, pet?.weatherCondition, isNightState);
  if (boardTitleEl) boardTitleEl.textContent = themeMeta.boardTitle;
  if (boardSummaryEl) {
    const sum = extractBoardSummary(board);
    boardSummaryEl.textContent = sum || "요약 보기";
  }
  if (boardChevronEl && !boardChevronEl.firstChild) {
    const chev = createSvgIcon(document, "chevron", 14);
    if (chev) boardChevronEl.appendChild(chev);
  }
  boardEl.classList.toggle("is-expanded", boardExpanded);
  boardPanelEl.classList.toggle("is-expanded", boardExpanded);
  boardToggleEl.setAttribute("aria-expanded", String(boardExpanded));

  const rendered = renderSurfaceElement(board, {
    variant: "board",
    pending: pendingSurfaceIds.has(board.surfaceId),
    disabled: pending && !pendingSurfaceIds.has(board.surfaceId),
    onAction: (action, payload) => {
      void handleRoomAction(action, payload, board);
    },
    searchFoods: searchFoodsForTool,
    onOpenCustomFood: () => void window.respecPet?.openSheet?.({ sheet: "meal" }),
  });
  boardSurfaceEl.replaceChildren(rendered || "");
}

function renderToolTray() {
  if (!toolTrayEl) return;
  const tools = roomHome?.tools || [];
  if (tools.length === 0) {
    toolTrayEl.classList.add("hidden");
    toolTrayEl.replaceChildren();
    return;
  }
  toolTrayEl.classList.remove("hidden");
  toolTrayEl.replaceChildren(
    ...tools.map((tool) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const isActive = Boolean(activeTool && activeTool.id === tool.id);
      btn.className = `tool-btn${isActive ? " is-active" : ""}`;
      btn.disabled = pending;
      btn.setAttribute("aria-label", tool.label);
      if (tool.surface) btn.setAttribute("aria-expanded", String(isActive));

      const icon = createSvgIcon(document, TOOL_ICON[tool.id] || tool.icon, 18);
      if (icon) btn.appendChild(icon);

      const lbl = document.createElement("span");
      lbl.className = "tool-label";
      lbl.textContent = tool.label;
      btn.appendChild(lbl);

      btn.addEventListener("click", () => {
        if (pending) return;
        if (tool.surface) {
          activeTool =
            activeTool && activeTool.id === tool.id
              ? null
              : { id: tool.id, label: tool.label, surface: tool.surface };
          renderToolTray();
          renderToolCard();
          return;
        }
        const toolAct = tool.action;
        if (!toolAct) return;
        if (isCameraAction(toolAct)) {
          const photoSid = toolAct.context?.surfaceId;
          if (photoSid && window.respecPet?.sendChatAction) {
            void handleRoomAction(toolAct, { label: tool.label, surfaceId: photoSid }, null);
          } else {
            void window.respecPet?.openSheet?.({ sheet: "meal", mode: "photo" });
          }
          return;
        }
        void handleRoomAction(
          toolAct,
          { label: tool.label, surfaceId: toolAct.context?.surfaceId },
          null
        );
      });
      return btn;
    })
  );
}

function renderToolCard() {
  if (!toolCardEl) return;
  if (!activeTool || !hasVisibleSurfaceContent(activeTool.surface)) {
    toolCardEl.classList.add("hidden");
    toolCardEl.replaceChildren();
    renderQuickChips();
    return;
  }
  toolCardEl.classList.remove("hidden");

  const head = document.createElement("div");
  head.className = "tool-card-head";
  const title = document.createElement("span");
  title.className = "tool-card-title";
  title.textContent = activeTool.label;
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "tool-card-close";
  closeBtn.setAttribute("aria-label", `${activeTool.label} 닫기`);
  const closeIcon = createSvgIcon(document, "close", 14);
  if (closeIcon) closeBtn.appendChild(closeIcon);
  else closeBtn.textContent = "×";
  closeBtn.addEventListener("click", () => {
    activeTool = null;
    renderToolTray();
    renderToolCard();
  });
  head.append(title, closeBtn);

  const rendered = renderSurfaceElement(activeTool.surface, {
    variant: "tool",
    pending: pendingSurfaceIds.has(activeTool.surface.surfaceId),
    disabled: pending && !pendingSurfaceIds.has(activeTool.surface.surfaceId),
    onAction: (action, payload) => {
      void handleRoomAction(action, payload, activeTool.surface);
    },
    searchFoods: searchFoodsForTool,
    onOpenCustomFood: () => void window.respecPet?.openSheet?.({ sheet: "meal" }),
  });
  toolCardEl.replaceChildren(head, rendered || "");
  renderQuickChips();
}

function appendReplyToMessages(res) {
  const rawParts =
    res && Array.isArray(res.replyParts) && res.replyParts.length > 0
      ? res.replyParts.filter((p) => typeof p === "string" && p.trim())
      : [];
  const replyText =
    res && typeof res.reply === "string" && res.reply.trim()
      ? res.reply
      : "";
  const parts = rawParts.length > 0 ? rawParts : replyText ? [replyText] : [];
  const parsedSurface = normalizeSurface(res?.surface);
  const parsedSuggestions = normalizeSuggestions(res?.suggestions);
  const msgId = typeof res?.messageId === "number" && res.messageId > 0 ? res.messageId : undefined;

  if (parts.length === 0 && parsedSurface) {
    messages = [
      ...messages,
      {
        ...(msgId ? { id: msgId } : {}),
        role: "assistant",
        content: "",
        surface: parsedSurface,
        ...(parsedSuggestions.length ? { suggestions: parsedSuggestions } : {}),
      },
    ];
  } else {
    const fallback = parts.length > 0 ? parts : ["응답을 받아오지 못했어. 다시 말해줄래?"];
    const nextMsgs = fallback.map((text, idx) => {
      const isLast = idx === fallback.length - 1;
      return {
        ...(isLast && msgId ? { id: msgId } : {}),
        role: "assistant",
        content: text,
        ...(isLast && parsedSurface ? { surface: parsedSurface } : {}),
        ...(isLast && parsedSuggestions.length ? { suggestions: parsedSuggestions } : {}),
      };
    });
    messages = [...messages, ...nextMsgs];
  }

  serverSuggestions = parsedSuggestions;
}

const openedSurfaceIds = new Set();

/** Tool icons by tool id (the server's generic keys would give two tools the same icon). */
const TOOL_ICON = {
  saju_date: "calendar", saju_week: "calendarWeeks", saju_compat: "heart", saju_worry: "lightbulb",
  meal_photo: "camera", meal_quick: "plus", meal_water: "water", meal_suggest: "bowl",
  weather_outing: "clock", weather_forecast: "partlyCloudy", weather_city: "mapPin", weather_air: "wind",
};

function firstSentence(text) {
  const m = String(text || "").match(/^[\s\S]*?[.!?~](?=\s|$)/);
  return (m ? m[0] : String(text || "")).trim();
}

/** One line for a folded card: its title, then its lead fact. */
function surfaceSummary(surface) {
  const comps = Array.isArray(surface?.components) ? surface.components : [];
  const title = comps.find((c) => c.type === "Text" && (c.style === "title" || c.style === "emphasis"));
  const lead = comps.find((c) => c.type === "Stat" && c.value);
  const parts = [title?.text, lead ? lead.value : null].filter(Boolean).map((t) => String(t).trim());
  if (surface?.resolved?.label) parts.push(surface.resolved.label);
  return parts.slice(0, 2).join(", ");
}

function renderMessages() {
  messagesEl.innerHTML = "";
  if (messages.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = pending ? "" : "아직 나눈 대화가 없어요. 먼저 말을 걸어 보세요!";
    messagesEl.appendChild(li);
  }
  // Only the newest card is open; older ones fold into one line (click to open again).
  let lastSurfaceIdx = -1;
  messages.forEach((m, i) => {
    if (m.role !== "user" && hasVisibleSurfaceContent(m.surface)) lastSurfaceIdx = i;
  });
  messages.forEach((m, idx) => {
    const roleCls = chatRoleClass(m);
    const hasSurface = m.role !== "user" && hasVisibleSurfaceContent(m.surface);
    const folded = hasSurface && idx !== lastSurfaceIdx && !openedSurfaceIds.has(m.surface.surfaceId);
    const row = document.createElement("li");
    row.className = `msg-row ${roleCls}${hasSurface ? " has-surface" : ""}`;

    if (m.content || m.role === "user" || extractAgentReason(m)) {
      const bubble = document.createElement("div");
      bubble.className = `msg ${roleCls}`;
      if (m.content) {
        const bodyEl = document.createElement("span");
        bodyEl.className = "msg-body";
        // With a card attached, the bubble keeps the pet's opening line; the card holds the rest.
        bodyEl.textContent = hasSurface ? firstSentence(m.content) : m.content;
        bubble.appendChild(bodyEl);
      }
      const reason = extractAgentReason(m);
      if (reason) {
        const whyEl = document.createElement("span");
        whyEl.className = "msg-why";
        whyEl.replaceChildren();
        const q = document.createElement("b");
        q.textContent = "왜?";
        q.style.marginRight = "4px";
        whyEl.append(q, document.createTextNode(reason));
        bubble.appendChild(whyEl);
      }
      row.appendChild(bubble);
    }

    if (hasSurface && folded) {
      const line = document.createElement("button");
      line.type = "button";
      line.className = "a2ui-fold";
      line.textContent = surfaceSummary(m.surface) || "카드 열기";
      line.setAttribute("aria-label", `${line.textContent}, 카드 펼치기`);
      line.addEventListener("click", () => {
        openedSurfaceIds.add(m.surface.surfaceId);
        renderMessages();
      });
      row.appendChild(line);
    } else if (hasSurface) {
      const surfaceEl = renderSurfaceElement(m.surface, {
        pending: pendingSurfaceIds.has(m.surface.surfaceId),
        disabled: pending && !pendingSurfaceIds.has(m.surface.surfaceId),
        onAction: (action, payload) => {
          void handleSurfaceAction(m, action, payload);
        },
      });
      if (surfaceEl) {
        row.appendChild(surfaceEl);
      }
    } else if (m.role !== "user" && m.resolved?.label) {
      const resolvedEl = document.createElement("div");
      resolvedEl.className = "a2ui-resolved";
      resolvedEl.setAttribute("role", "status");
      resolvedEl.textContent = m.resolved.label;
      row.appendChild(resolvedEl);
    }

    messagesEl.appendChild(row);
  });
  if (pending) {
    const li = document.createElement("li");
    li.className = "msg-row pet";
    const bubble = document.createElement("div");
    bubble.className = "msg pet typing";
    bubble.textContent = "생각 중...";
    li.appendChild(bubble);
    messagesEl.appendChild(li);
  }
  renderQuickChips();
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function renderTasks(tasks) {
  const todo = filterPendingTasks(tasks, 3);
  tasksEl.classList.toggle("hidden", todo.length === 0);
  taskListEl.innerHTML = "";
  for (const task of todo) {
    const li = document.createElement("li");
    li.className = "task";
    const title = document.createElement("span");
    title.textContent = task.title;
    title.title = task.title;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "완료";
    btn.addEventListener("click", async () => {
      if (!window.respecPet) return;
      btn.disabled = true;
      const res = await window.respecPet.completeTask(task.id);
      if (!res || !res.ok) btn.disabled = false;
    });
    li.append(title, btn);
    taskListEl.appendChild(li);
  }
}

async function handleRoomAction(action, payload = {}, sourceSurface = null) {
  if (!action || !action.name) return;
  if (action.name === "open_tool") {
    const tid = typeof action.context?.toolId === "string" ? action.context.toolId : "";
    const seed = typeof action.context?.slot === "string" ? { slot: action.context.slot } : null;
    if (tid) openToolById(tid, seed);
    return;
  }
  if (action.name === "open_sheet" && !(isCameraAction(action) && payload.surfaceId && window.respecPet?.sendChatAction)) {
    await window.respecPet?.openSheet?.(action.context || {});
    return;
  }
  const isHomeSurface = typeof payload.surfaceId === "string" && payload.surfaceId.startsWith("home:") && !isPreview;
  if (action.name === "send_message" && !isHomeSurface) {
    const text =
      typeof action.context?.text === "string" ? action.context.text.trim() : payload.label || "";
    if (text) await sendMessage(text);
    return;
  }

  const cardSurfaceId =
    typeof payload.surfaceId === "string" && payload.surfaceId.trim()
      ? payload.surfaceId.trim()
      : sourceSurface?.surfaceId || "";
  if (pending || (cardSurfaceId && pendingSurfaceIds.has(cardSurfaceId))) return;

  const forPet = petId;
  const echo = deriveActionUserEcho(action, payload.label, payload.data);
  if (echo) {
    serverSuggestions = [];
    messages = [...messages, { role: "user", content: echo }];
  }
  if (cardSurfaceId) pendingSurfaceIds.add(cardSurfaceId);
  pending = true;
  sendBtn.disabled = true;
  renderBoard();
  renderToolCard();
  renderMessages();

  try {
    let res;
    if (window.respecPet?.sendChatAction) {
      res = await window.respecPet.sendChatAction({
        ...(cardSurfaceId ? { surfaceId: cardSurfaceId } : {}),
        action,
        data: payload.data,
      });
    } else if (isPreview) {
      await new Promise((r) => setTimeout(r, 120));
      res = simulateDesktopPreviewAction(
        {
          action,
          data: payload.data,
          surface: sourceSurface,
          surfaceId: cardSurfaceId || undefined,
          petCategory: pet?.category,
        },
        payload.label
      );
    } else {
      res = { ok: false, reply: "지금은 연결되지 않았어." };
    }

    if (forPet !== petId) return;

    if (res?.home) {
      const parsedHome = normalizeRoomHome(res.home);
      if (parsedHome) roomHome = parsedHome;
    }

    const isTwoStageDraft =
      action.name === "log_meal_quick" &&
      action.context?.stage === "draft" &&
      hasVisibleSurfaceContent(res?.surface);

    if (isTwoStageDraft) {
      activeTool = {
        id: activeTool?.id || "quick_meal",
        label: "양 맞추기",
        surface: normalizeSurface(res.surface),
      };
    } else {
      if (activeTool && sourceSurface && activeTool.surface?.surfaceId === sourceSurface.surfaceId) {
        activeTool = null;
      }
      if (res?.reply || (Array.isArray(res?.replyParts) && res.replyParts.length) || res?.surface) {
        appendReplyToMessages(res);
      } else {
        serverSuggestions = normalizeSuggestions(res?.suggestions);
      }
    }

    if (res?.pet) pet = res.pet;
    if (res?.clientAction?.name === "open_sheet") {
      await window.respecPet?.openSheet?.(res.clientAction.context || {});
    }
  } finally {
    if (cardSurfaceId) pendingSurfaceIds.delete(cardSurfaceId);
    pending = false;
    sendBtn.disabled = false;
    renderHeader();
    renderMessages();
    inputEl.focus();
  }
}

async function handleSurfaceAction(sourceMsg, action, payload = {}) {
  if (!action || !action.name) return;
  if (action.name === "open_tool") {
    const tid = typeof action.context?.toolId === "string" ? action.context.toolId : "";
    const seed = typeof action.context?.slot === "string" ? { slot: action.context.slot } : null;
    if (tid) openToolById(tid, seed);
    return;
  }
  if (action.name === "open_sheet") {
    await window.respecPet?.openSheet?.(action.context || {});
    return;
  }
  if (action.name === "send_message") {
    const text =
      typeof action.context?.text === "string" ? action.context.text.trim() : payload.label || "";
    if (text) await sendMessage(text);
    return;
  }

  const cardSurfaceId =
    typeof payload.surfaceId === "string" && payload.surfaceId.trim()
      ? payload.surfaceId.trim()
      : "";
  const messageId = sourceMsg?.id || 0;
  if (pending || (cardSurfaceId && pendingSurfaceIds.has(cardSurfaceId))) return;
  if (!cardSurfaceId && messageId <= 0 && !isPreview) return;

  const forPet = petId;
  const echo = deriveActionUserEcho(action, payload.label, payload.data);
  if (echo) {
    serverSuggestions = [];
    messages = [...messages, { role: "user", content: echo }];
  }
  if (cardSurfaceId) pendingSurfaceIds.add(cardSurfaceId);
  pending = true;
  sendBtn.disabled = true;
  renderMessages();

  try {
    let res;
    if (window.respecPet?.sendChatAction) {
      res = await window.respecPet.sendChatAction({
        messageId,
        ...(cardSurfaceId ? { surfaceId: cardSurfaceId } : {}),
        action,
        data: payload.data,
      });
    } else if (isPreview) {
      await new Promise((r) => setTimeout(r, 140));
      res = simulateDesktopPreviewAction(
        { action, data: payload.data, surface: cardSurfaceId ? sourceMsg?.surface : null },
        payload.label
      );
    } else {
      res = { ok: false, reply: "지금은 연결되지 않았어." };
    }

    if (forPet !== petId) return;

    const resolvedSurface = normalizeSurface(res?.sourceSurface);
    const resolvedMeta = normalizeResolved(res?.sourceResolved);
    if (resolvedSurface) {
      messages = messages.map((m) =>
        m.surface?.surfaceId === resolvedSurface.surfaceId ||
        (sourceMsg?.id && m.id === sourceMsg.id)
          ? { ...m, surface: resolvedSurface, suggestions: undefined }
          : m
      );
    } else if (resolvedMeta) {
      messages = messages.map((m) =>
        m === sourceMsg || (sourceMsg?.id && m.id === sourceMsg.id)
          ? { ...m, resolved: resolvedMeta, suggestions: undefined }
          : m
      );
    } else if (cardSurfaceId && res?.ok !== false && isResolvingAction(action)) {
      messages = messages.map((m) =>
        m.surface?.surfaceId === cardSurfaceId
          ? {
              ...m,
              surface: {
                ...m.surface,
                resolved: {
                  label: defaultResolvedLabel(action, payload.label),
                  at: new Date().toISOString(),
                },
              },
              suggestions: undefined,
            }
          : m
      );
    } else if (!cardSurfaceId && res?.ok !== false && isResolvingAction(action)) {
      messages = messages.map((m) =>
        m === sourceMsg || (sourceMsg?.id && m.id === sourceMsg.id)
          ? {
              ...m,
              resolved: {
                label: defaultResolvedLabel(action, payload.label),
                at: new Date().toISOString(),
              },
              suggestions: undefined,
            }
          : m
      );
    }

    if (res?.reply || (Array.isArray(res?.replyParts) && res.replyParts.length) || res?.surface) {
      appendReplyToMessages(res);
    } else {
      serverSuggestions = normalizeSuggestions(res?.suggestions);
    }

    if (res?.home) {
      const parsedHome = normalizeRoomHome(res.home);
      if (parsedHome) roomHome = parsedHome;
    }
    if (res?.pet) {
      pet = res.pet;
    }
    if (res?.home || res?.pet) {
      renderHeader();
    }
    if (res?.clientAction?.name === "open_sheet") {
      await window.respecPet?.openSheet?.(res.clientAction.context || {});
    }
  } finally {
    if (cardSurfaceId) pendingSurfaceIds.delete(cardSurfaceId);
    pending = false;
    sendBtn.disabled = false;
    renderBoard();
    renderToolTray();
    renderToolCard();
    renderMessages();
    inputEl.focus();
  }
}

async function sendMessage(rawText) {
  const text = rawText.trim();
  if (!text || pending) return;
  const forPet = petId;
  serverSuggestions = [];
  messages = [...messages, { role: "user", content: text }];
  if (!window.respecPet && !isPreview) {
    renderMessages();
    return;
  }
  pending = true;
  sendBtn.disabled = true;
  renderMessages();
  try {
    let res;
    if (window.respecPet) {
      res = await window.respecPet.sendChat(text);
    } else {
      await new Promise((r) => setTimeout(r, 140));
      res = {
        ok: true,
        messageId: Date.now(),
        reply: `"${text}" 들었어! 지금 바로 기록해 둘게.`,
        suggestions: [{ label: "물 한 잔", action: { name: "log_water", context: {} } }],
      };
    }
    if (forPet !== petId) return; // popover switched pets meanwhile
    appendReplyToMessages(res);
    if (res && res.pet) {
      pet = res.pet;
      renderHeader();
    }
  } finally {
    pending = false;
    sendBtn.disabled = false;
    renderMessages();
    inputEl.focus();
  }
}

if (window.respecPet) {
  window.respecPet.onChatContext((ctx) => {
    if (!ctx) return;
    const switched = ctx.petId !== petId;
    petId = ctx.petId;
    if (typeof ctx.isNight === "boolean") applyTheme(ctx.isNight);
    if (ctx.pet) pet = ctx.pet;
    else if (switched) pet = null;
    if (ctx.home) {
      roomHome = normalizeRoomHome(ctx.home);
    } else if (switched) {
      roomHome = null;
      if (window.respecPet.getChatHome) {
        const expectedPet = petId;
        void window.respecPet.getChatHome().then((hRes) => {
          if (expectedPet !== petId || !hRes?.ok || !hRes.home) return;
          roomHome = normalizeRoomHome(hRes.home);
          renderHeader();
        });
      }
    }
    if (switched) {
      boardExpanded = readBoardExpandedPref(petId);
      activeTool = null;
    }
    if (Array.isArray(ctx.messages)) {
      messages = ctx.messages.map((m) => {
        const surface = normalizeSurface(m.surface, m.resolved);
        const resolved = m.role !== "user" ? normalizeResolved(m.resolved) || surface?.resolved || null : null;
        const suggestions = resolved ? [] : normalizeSuggestions(m.suggestions);
        return {
          ...m,
          ...(surface ? { surface } : {}),
          ...(!surface && resolved ? { resolved } : {}),
          ...(suggestions.length ? { suggestions } : {}),
        };
      });
    } else if (switched) {
      messages = [];
    }
    const topSuggestions = normalizeSuggestions(ctx.suggestions);
    serverSuggestions =
      topSuggestions.length > 0 ? topSuggestions : findLastPetSuggestions(messages);
    if (switched) {
      pending = false;
      pendingSurfaceIds.clear();
      inputEl.value = "";
    }
    renderHeader();
    renderMessages();
    renderTasks(ctx.tasks);
    inputEl.focus();
  });

  if (window.respecPet.onChatHomeUpdate) {
    window.respecPet.onChatHomeUpdate((payload) => {
      if (!payload || payload.petId !== petId || !payload.home) return;
      const parsedHome = normalizeRoomHome(payload.home);
      if (!parsedHome) return;
      roomHome = parsedHome;
      renderBoard();
      renderToolTray();
    });
  }
}

if (boardToggleEl) {
  boardToggleEl.addEventListener("click", () => {
    boardExpanded = !boardExpanded;
    writeBoardExpandedPref(petId, boardExpanded);
    renderBoard();
  });
}

formEl.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = inputEl.value.trim();
  if (!text || pending) return;
  inputEl.value = "";
  await sendMessage(text);
});

document.getElementById("close-btn").addEventListener("click", () => {
  window.respecPet?.closeChat();
});
document.getElementById("open-main-btn").addEventListener("click", () => {
  window.respecPet?.openMain();
});
document.getElementById("recall-btn").addEventListener("click", () => {
  window.respecPet?.recallPet();
});
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (activeTool) {
      activeTool = null;
      renderToolTray();
      renderToolCard();
      return;
    }
    window.respecPet?.closeChat();
  }
});

applyTheme();
if (!window.respecPet && isPreview) {
  const prev = createDesktopPreviewState(urlParams?.get("pet") || "weather");
  petId = prev.pet.id;
  pet = prev.pet;
  roomHome = prev.home;
  boardExpanded = readBoardExpandedPref(petId);
  messages = prev.messages;
  serverSuggestions = prev.suggestions;
}
renderHeader();
renderMessages();
loadPixelEngine().then(() => renderAvatar());
