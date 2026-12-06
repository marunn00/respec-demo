// Demo origin (tailnet only, served via `tailscale serve`). Overridable on the
// connect screen (persisted in config.json) or with RESPEC_SERVER_URL for dev.
const DEFAULT_SERVER_URL = "https://macbookair-1.tail0934b6.ts.net";
const CHAT_TIMEOUT_MS = 10500;
const ROUTINE_SLOTS = ["sleep", "wake", "morning", "meal", "rest", "evening"];

function normalizeServerUrl(rawUrl) {
  const trimmed = typeof rawUrl === "string" ? rawUrl.trim() : "";
  if (!trimmed) return DEFAULT_SERVER_URL;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return DEFAULT_SERVER_URL;
    }
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return DEFAULT_SERVER_URL;
  }
}

/**
 * Checks `${serverUrl}/api/health` within timeoutMs and determines whether to
 * load the Next.js web client or fall back to the local offline connect screen.
 */
async function resolveStartupTarget(
  serverUrl,
  fetchImpl = globalThis.fetch,
  timeoutMs = 2500
) {
  const normalized = normalizeServerUrl(serverUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(`${normalized}/api/health`, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response || !response.ok) {
      return {
        mode: "offline",
        file: "renderer/connect.html",
        serverUrl: normalized,
        reason: `http_${response ? response.status : 0}`,
      };
    }

    const payload = await response.json().catch(() => null);
    if (!payload || payload.ok !== true) {
      return {
        mode: "offline",
        file: "renderer/connect.html",
        serverUrl: normalized,
        reason: "invalid_health_payload",
      };
    }

    return {
      mode: "web",
      url: normalized,
      version: payload.version || null,
    };
  } catch (err) {
    return {
      mode: "offline",
      file: "renderer/connect.html",
      serverUrl: normalized,
      reason: err && err.message ? err.message : "unreachable",
    };
  } finally {
    clearTimeout(timer);
  }
}

function parseSseBlock(block) {
  const lines = block.split(/\r?\n/);
  const dataLines = [];
  for (const line of lines) {
    if (!line || line.startsWith(":")) continue;
    if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trimStart());
    }
  }
  if (dataLines.length === 0) return null;
  const raw = dataLines.join("\n");
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Creates a single-stream SSE client with exponential backoff and strict
 * cleanup of previous AbortControllers and timers on every reconnect.
 */
function createSseClient(opts = {}) {
  let serverUrl = normalizeServerUrl(opts.serverUrl);
  let nickname = typeof opts.nickname === "string" ? opts.nickname.trim() : "";
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const setTimer = opts.setTimer || globalThis.setTimeout;
  const clearTimer = opts.clearTimer || globalThis.clearTimeout;
  const baseDelayMs = Number.isFinite(opts.baseDelayMs) ? opts.baseDelayMs : 1000;
  const maxDelayMs = Number.isFinite(opts.maxDelayMs) ? opts.maxDelayMs : 30000;
  const onEvent = typeof opts.onEvent === "function" ? opts.onEvent : () => {};
  const onStatus = typeof opts.onStatus === "function" ? opts.onStatus : () => {};

  let closed = true;
  let attempt = 0;
  let generation = 0;
  let activeController = null;
  let reconnectTimer = null;

  function cleanupActive() {
    generation += 1;
    if (reconnectTimer !== null) {
      clearTimer(reconnectTimer);
      reconnectTimer = null;
    }
    if (activeController) {
      try {
        activeController.abort();
      } catch {
        // Ignore abort errors on already-closed controllers
      }
      activeController = null;
    }
  }

  function scheduleReconnect(reason) {
    if (closed || reconnectTimer !== null) return;
    const delayMs = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempt));
    attempt += 1;
    onStatus({
      connected: false,
      reconnecting: true,
      attempt,
      delayMs,
      reason,
    });
    reconnectTimer = setTimer(() => {
      reconnectTimer = null;
      if (!closed) {
        connect();
      }
    }, delayMs);
  }

  async function connect() {
    cleanupActive();
    if (closed || !nickname) return;

    const myGen = generation;
    const controller = new AbortController();
    activeController = controller;
    const streamUrl = `${serverUrl}/api/events/stream?nickname=${encodeURIComponent(
      nickname
    )}&client=desktop`;

    try {
      const response = await fetchImpl(streamUrl, {
        headers: { Accept: "text/event-stream" },
        cache: "no-store",
        signal: controller.signal,
      });

      if (myGen !== generation || closed) return;

      if (!response || !response.ok || !response.body) {
        cleanupActive();
        scheduleReconnect(`http_${response ? response.status : 0}`);
        return;
      }

      attempt = 0;
      onStatus({ connected: true, reconnecting: false });

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (myGen === generation && !closed) {
        const { done, value } = await reader.read();
        if (myGen !== generation || closed) {
          await reader.cancel().catch(() => {});
          return;
        }
        if (done) {
          break;
        }

        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
        let splitIdx = buffer.indexOf("\n\n");
        while (splitIdx !== -1) {
          const block = buffer.slice(0, splitIdx);
          buffer = buffer.slice(splitIdx + 2);
          const parsed = parseSseBlock(block);
          if (parsed) {
            onEvent(parsed);
          }
          splitIdx = buffer.indexOf("\n\n");
        }
      }

      if (myGen === generation && !closed) {
        cleanupActive();
        scheduleReconnect("stream_ended");
      }
    } catch (err) {
      if (myGen === generation && !closed) {
        cleanupActive();
        scheduleReconnect(err && err.message ? err.message : "stream_error");
      }
    }
  }

  function start() {
    closed = false;
    attempt = 0;
    connect();
  }

  function restart(nextOpts = {}) {
    if (typeof nextOpts.serverUrl === "string") {
      serverUrl = normalizeServerUrl(nextOpts.serverUrl);
    }
    if (typeof nextOpts.nickname === "string") {
      nickname = nextOpts.nickname.trim();
    }
    closed = false;
    attempt = 0;
    connect();
  }

  function close() {
    closed = true;
    cleanupActive();
    onStatus({ connected: false, reconnecting: false, closed: true });
  }

  return {
    start,
    restart,
    close,
  };
}

/**
 * Determines whether connecting to the web server should restore a previously
 * popped-out desktop pet window.
 */
function shouldRestorePetOnConnect(cfg, target) {
  return Boolean(
    target &&
      target.mode === "web" &&
      cfg &&
      cfg.petPoppedOut &&
      cfg.activeNickname &&
      cfg.activePetId
  );
}

async function postChatJson({ url, body, fetchImpl, timeoutMs }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    let data = null;
    if (res) {
      try {
        data = await res.json();
      } catch (jsonErr) {
        if (
          controller.signal.aborted ||
          (jsonErr && jsonErr.name === "AbortError")
        ) {
          throw jsonErr;
        }
        data = null;
      }
    }

    if (!res || !res.ok || !data || data.ok === false) {
      return {
        ok: false,
        timedOut: false,
        error: (data && data.error) || `http_${res ? res.status : 0}`,
        reply: "잠시 연결이 원활하지 않아. 조금 뒤에 다시 말해줄래?",
      };
    }

    return data;
  } catch (err) {
    if (controller.signal.aborted || (err && err.name === "AbortError")) {
      return {
        ok: true,
        timedOut: true,
        reply: "응답이 조금 늦네! 천천히 같이 하자.",
      };
    }
    return {
      ok: false,
      timedOut: false,
      error: err && err.message ? err.message : "network_error",
      reply: "서버와 연결할 수 없어. 잠시 뒤 다시 시도해 줘!",
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sends a quick chat message to `/api/pets/${petId}/chat` with a timeout budget
 * aligned to the web client, distinguishing AbortError timeouts from failures.
 */
async function sendPetChatRequest({
  serverUrl,
  petId,
  nickname,
  message,
  fetchImpl = globalThis.fetch,
  timeoutMs = CHAT_TIMEOUT_MS,
}) {
  const base = normalizeServerUrl(serverUrl);
  return postChatJson({
    url: `${base}/api/pets/${petId}/chat`,
    body: { nickname, message },
    fetchImpl,
    timeoutMs,
  });
}

/**
 * Sends an A2UI card, home board/tool, or plain-reply chip action to `/api/pets/${petId}/chat/action`.
 * Home board/tool actions include `surfaceId` and omit `messageId`; plain-reply chips include `messageId` and omit `surfaceId`.
 */
async function sendPetChatActionRequest({
  serverUrl,
  petId,
  nickname,
  messageId,
  surfaceId,
  action,
  data,
  fetchImpl = globalThis.fetch,
  timeoutMs = CHAT_TIMEOUT_MS,
}) {
  const base = normalizeServerUrl(serverUrl);
  const sid = typeof surfaceId === "string" ? surfaceId.trim() : "";
  const mid = Number(messageId);
  const body = { nickname, action };
  if (Number.isInteger(mid) && mid > 0) {
    body.messageId = mid;
  }
  if (sid) {
    body.surfaceId = sid;
  }
  if (data && typeof data === "object") {
    body.data = data;
  }
  return postChatJson({
    url: `${base}/api/pets/${petId}/chat/action`,
    body,
    fetchImpl,
    timeoutMs,
  });
}

/** Fetches the pet-specific v4.3 room board & tool tray via `GET /api/pets/[id]/chat/home`. */
async function fetchChatRoomHome({
  serverUrl,
  petId,
  nickname,
  fetchImpl = globalThis.fetch,
  timeoutMs = 6000,
}) {
  const base = normalizeServerUrl(serverUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(
      `${base}/api/pets/${petId}/chat/home?nickname=${encodeURIComponent(nickname || "")}`,
      { cache: "no-store", signal: controller.signal }
    );
    const data = res ? await res.json().catch(() => null) : null;
    if (!res || !res.ok || !data || data.ok === false || !data.home) {
      return { ok: false, home: null, status: res ? res.status : 0, error: (data && data.error) || `http_${res ? res.status : 0}` };
    }
    return { ok: true, home: data.home };
  } catch (err) {
    return { ok: false, home: null, status: 0, error: err && err.message ? err.message : "network_error" };
  } finally {
    clearTimeout(timer);
  }
}

/** Searches foods via `GET /api/foods/search` (falling back to `/api/pets/[id]/meal/foods` on 404). */
async function searchFoodsRequest({
  serverUrl,
  petId,
  nickname,
  query = "",
  fetchImpl = globalThis.fetch,
  timeoutMs = 6000,
}) {
  const base = normalizeServerUrl(serverUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const normalizeRows = (rows) =>
    Array.isArray(rows)
      ? rows
          .filter((r) => r && typeof r.code === "string" && typeof r.name === "string")
          .map((r) => ({
            code: r.code,
            name: r.name,
            servingLabel:
              typeof r.servingLabel === "string" && r.servingLabel
                ? r.servingLabel
                : typeof r.servingG === "number"
                  ? `1인분 ${r.servingG}g`
                  : "1인분",
          }))
      : [];
  try {
    const res = await fetchImpl(
      `${base}/api/foods/search?nickname=${encodeURIComponent(nickname || "")}&q=${encodeURIComponent(query)}`,
      { cache: "no-store", signal: controller.signal }
    );
    if (res && res.status === 404 && Number(petId) > 0) {
      const legacy = await fetchImpl(
        `${base}/api/pets/${petId}/meal/foods?nickname=${encodeURIComponent(nickname || "")}&q=${encodeURIComponent(query)}`,
        { cache: "no-store", signal: controller.signal }
      );
      const legacyData = legacy ? await legacy.json().catch(() => null) : null;
      if (legacy && legacy.ok && legacyData) {
        return { ok: true, items: normalizeRows(legacyData.foods || legacyData.items) };
      }
      return { ok: false, items: [], error: `http_${legacy ? legacy.status : 0}` };
    }
    const data = res ? await res.json().catch(() => null) : null;
    if (!res || !res.ok || !data || data.ok === false) {
      return { ok: false, items: [], error: (data && data.error) || `http_${res ? res.status : 0}` };
    }
    return { ok: true, items: normalizeRows(data.items || data.foods) };
  } catch (err) {
    return { ok: false, items: [], error: err && err.message ? err.message : "network_error" };
  } finally {
    clearTimeout(timer);
  }
}

const VALID_SAJU_TABS = new Set(["today", "chart", "daewoon", "period", "compat"]);

/** Builds the target web URL for `open_sheet` actions triggered from the Mac chat popover. */
function buildSheetQueryUrl(serverUrl, context, defaultPetId) {
  const base = normalizeServerUrl(serverUrl);
  const ctx = context && typeof context === "object" ? context : {};
  const sheet = typeof ctx.sheet === "string" ? ctx.sheet.trim().toLowerCase() : "";
  const rawPetId = Number(ctx.petId);
  const petId =
    Number.isInteger(rawPetId) && rawPetId > 0
      ? rawPetId
      : Number.isInteger(Number(defaultPetId)) && Number(defaultPetId) > 0
        ? Number(defaultPetId)
        : null;

  switch (sheet) {
    case "saju":
    case "life": {
      const tab = VALID_SAJU_TABS.has(String(ctx.tab || "today")) ? String(ctx.tab) : "today";
      return `${base}/home?saju=${encodeURIComponent(tab)}${petId ? `&pet=${petId}` : ""}`;
    }
    case "weather":
      return `${base}/home?weather=1`;
    case "meal":
    case "goal":
    case "evolution":
    case "shop":
      return `${base}/home?panel=${encodeURIComponent(sheet)}${petId ? `&pet=${petId}` : ""}${ctx.mode ? `&mode=${encodeURIComponent(String(ctx.mode))}` : ""}`;
    case "growth":
      return `${base}/home?panel=evolution${petId ? `&pet=${petId}` : ""}`;
    case "today":
      return `${base}/home?today=1`;
    case "pet":
      return petId ? `${base}/home?pet=${petId}` : `${base}/home`;
    case "chat":
      return petId ? `${base}/home?chat=${petId}` : `${base}/home`;
    case "collection":
      return `${base}/home?collection=1`;
    case "gift": {
      const giftId = Number(ctx.giftId);
      return `${base}/home?gift=${Number.isInteger(giftId) && giftId > 0 ? giftId : 1}`;
    }
    case "records":
      return `${base}/records${petId ? `?pet=${petId}` : ""}`;
    default:
      return `${base}/home`;
  }
}

/**
 * Startup server URL: RESPEC_SERVER_URL (dev/testing, not persisted) wins over
 * the URL saved from the connect screen, which wins over the demo default.
 */
function resolveInitialServerUrl({ envUrl, savedUrl } = {}) {
  if (typeof envUrl === "string" && envUrl.trim()) return normalizeServerUrl(envUrl);
  return normalizeServerUrl(savedUrl);
}

/**
 * Loads chat history via GET /api/pets/[id]/chat and keeps the last `limit`
 * messages (server returns oldest-first).
 */
async function fetchChatHistory({
  serverUrl,
  petId,
  nickname,
  limit = 5,
  fetchImpl = globalThis.fetch,
  timeoutMs = 6000,
}) {
  const base = normalizeServerUrl(serverUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(
      `${base}/api/pets/${petId}/chat?nickname=${encodeURIComponent(nickname || "")}`,
      { cache: "no-store", signal: controller.signal }
    );
    const data = res ? await res.json().catch(() => null) : null;
    if (!res || !res.ok || !data || data.ok === false || !Array.isArray(data.messages)) {
      return { ok: false, messages: [], error: (data && data.error) || `http_${res ? res.status : 0}` };
    }
    const n = Math.max(1, Number(limit) || 5);
    return {
      ok: true,
      messages: data.messages.slice(-n),
      ...(Array.isArray(data.suggestions) ? { suggestions: data.suggestions } : {}),
    };
  } catch (err) {
    return { ok: false, messages: [], error: err && err.message ? err.message : "network_error" };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Pulls routineSlot out of a life_state_changed event (flat payload, nested
 * PetLifeStateDto under payload.state, or a bare `{ state }`).
 */
function extractRoutineSlot(event) {
  if (!event || typeof event !== "object") return null;
  const payload = event.payload && typeof event.payload === "object" ? event.payload : event;
  const candidates = [
    payload.routineSlot,
    payload.state && payload.state.routineSlot,
    event.state && event.state.routineSlot,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && ROUTINE_SLOTS.includes(c)) return c;
  }
  return null;
}

module.exports = {
  DEFAULT_SERVER_URL,
  CHAT_TIMEOUT_MS,
  normalizeServerUrl,
  resolveInitialServerUrl,
  fetchChatHistory,
  fetchChatRoomHome,
  searchFoodsRequest,
  extractRoutineSlot,
  resolveStartupTarget,
  createSseClient,
  shouldRestorePetOnConnect,
  sendPetChatRequest,
  sendPetChatActionRequest,
  buildSheetQueryUrl,
};
