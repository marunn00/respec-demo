const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  ipcMain,
  nativeImage,
  powerMonitor,
  screen,
} = require("electron");
const { createDesktopPetFsm, isDrowsy } = require("./fsm.js");
const {
  DEFAULT_SERVER_URL,
  CHAT_TIMEOUT_MS,
  normalizeServerUrl,
  resolveInitialServerUrl,
  resolveStartupTarget,
  createSseClient,
  sendPetChatRequest,
  sendPetChatActionRequest,
  buildSheetQueryUrl,
  fetchChatHistory,
  fetchChatRoomHome,
  searchFoodsRequest,
  extractRoutineSlot,
} = require("./connection.js");
const {
  MAX_DESKTOP_PETS,
  createDesktopPetSet,
  applySummon,
  buildSummonMenuItems,
} = require("./desktopPetSet.js");
const { computePopoverBounds, shouldTogglePopoverClosed } = require("./popover.js");

// Dev/testing: isolate config from the installed app (e.g. a scratch dir).
if (process.env.RESPEC_USER_DATA_DIR) {
  app.setPath("userData", path.resolve(process.env.RESPEC_USER_DATA_DIR));
}

const PET_WIN_WIDTH = 220;
const PET_WIN_HEIGHT = 250;
const CHAT_WIN_WIDTH = 348;
const CHAT_WIN_HEIGHT = 504;
const CHAT_HISTORY_LIMIT = 5;
const FSM_TICK_MS = 100;
const PETS_MENU_REFRESH_MS = 60000;
const NICKNAME_STORAGE_KEY = "respec.nickname";

let mainWindow = null;
let tray = null;
let fsmInterval = null;
let menuRefreshInterval = null;
let sseClient = null;
let isScreenLocked = false;
let isQuitting = false;
let lastConnectionReason = null;

/** petId -> { petId, win, fsm, pet, tasks, routineSlot, dragAnchor, lastKey } */
const petEntries = new Map();
let summonState = createDesktopPetSet();
let myPets = [];

let chatWindow = null;
let chatPetId = null;
let chatLastHide = { lastPetId: null, hiddenAt: 0 };

let config = {
  serverUrl: DEFAULT_SERVER_URL,
  activeNickname: "",
  desktopPets: [],
};

function getConfigPath() {
  return path.join(app.getPath("userData"), "config.json");
}

function loadConfig() {
  let parsed = {};
  try {
    parsed = JSON.parse(fs.readFileSync(getConfigPath(), "utf8")) || {};
  } catch {
    parsed = {};
  }
  // v2 configs stored a single popped-out pet.
  let desktopPets = Array.isArray(parsed.desktopPets) ? parsed.desktopPets : [];
  if (!Array.isArray(parsed.desktopPets) && parsed.petPoppedOut && parsed.activePetId) {
    desktopPets = [parsed.activePetId];
  }
  config = {
    serverUrl: normalizeServerUrl(parsed.serverUrl),
    activeNickname:
      typeof parsed.activeNickname === "string" ? parsed.activeNickname.trim() : "",
    desktopPets: createDesktopPetSet(desktopPets).pets.slice(-MAX_DESKTOP_PETS),
  };
}

function saveConfig() {
  try {
    const cfgPath = getConfigPath();
    fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
    fs.writeFileSync(cfgPath, JSON.stringify(config, null, 2), "utf8");
  } catch (err) {
    console.error("[desktop] failed to save config:", err);
  }
}

// The env override (RESPEC_SERVER_URL) is used for this run only, never saved.
let runtimeServerUrl = DEFAULT_SERVER_URL;
function serverBase() {
  return normalizeServerUrl(runtimeServerUrl);
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Generates a crisp 16x16 monochrome PNG icon for the menu bar tray
 * without relying on external binary icon files.
 */
function createTrayPixelIcon() {
  const size = 16;
  const rows = [
    "................",
    "..##........##..",
    ".####......####.",
    ".#####....#####.",
    ".##############.",
    ".##############.",
    ".###..####..###.",
    ".###..####..###.",
    ".##############.",
    "..#####..#####..",
    "..############..",
    "...##########...",
    "....########....",
    "...##########...",
    "................",
    "................",
  ];

  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0;
    const rowStr = rows[y] || "";
    for (let x = 0; x < size; x += 1) {
      const px = rowStart + 1 + x * 4;
      const on = rowStr[x] === "#";
      raw[px] = 0;
      raw[px + 1] = 0;
      raw[px + 2] = 0;
      raw[px + 3] = on ? 255 : 0;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makePngChunk("IHDR", ihdr),
    makePngChunk("IDAT", zlib.deflateSync(raw)),
    makePngChunk("IEND", Buffer.alloc(0)),
  ]);

  const img = nativeImage.createFromBuffer(png);
  if (process.platform === "darwin") img.setTemplateImage(true);
  return img;
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      cache: "no-store",
      ...options,
      signal: controller.signal,
    });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

function isLiveWindow(win) {
  return Boolean(win && !win.isDestroyed());
}

function sendToPet(entry, channel, payload) {
  if (entry && isLiveWindow(entry.win)) {
    entry.win.webContents.send(channel, payload);
  }
}

function entryForSender(sender) {
  for (const entry of petEntries.values()) {
    if (isLiveWindow(entry.win) && entry.win.webContents.id === sender.id) {
      return entry;
    }
  }
  return null;
}

function isChatSender(sender) {
  return isLiveWindow(chatWindow) && chatWindow.webContents.id === sender.id;
}

// ---------------------------------------------------------------- pet data

async function refreshPetSnapshot(entry) {
  if (!entry || !config.activeNickname) return null;
  const nick = encodeURIComponent(config.activeNickname);
  const [petRes, tasksRes] = await Promise.all([
    fetchJsonWithTimeout(`${serverBase()}/api/pets/${entry.petId}?nickname=${nick}`).catch(
      () => null
    ),
    fetchJsonWithTimeout(`${serverBase()}/api/pets/${entry.petId}/tasks?nickname=${nick}`).catch(
      () => null
    ),
  ]);
  if (petRes && petRes.ok && petRes.data && petRes.data.ok && petRes.data.pet) {
    entry.pet = petRes.data.pet;
  }
  if (tasksRes && tasksRes.ok && tasksRes.data && Array.isArray(tasksRes.data.tasks)) {
    entry.tasks = tasksRes.data.tasks;
  }
  sendToPet(entry, "pet:data-update", {
    pet: entry.pet,
    tasks: entry.tasks,
    nickname: config.activeNickname,
  });
  if (chatPetId === entry.petId) pushChatContext({ reloadHistory: false });
  return entry;
}

async function refreshLifeState(entry) {
  if (!entry || !config.activeNickname) return;
  const nick = encodeURIComponent(config.activeNickname);
  const res = await fetchJsonWithTimeout(
    `${serverBase()}/api/pets/${entry.petId}/life-state?nickname=${nick}`
  ).catch(() => null);
  // Endpoint comes from the life engine (W4); absent → night-hour fallback.
  const slot = res && res.ok && res.data ? extractRoutineSlot({ payload: res.data }) : null;
  if (slot) entry.routineSlot = slot;
  const state = res && res.ok && res.data && res.data.state ? res.data.state : null;
  if (state) applyActivity(entry, state.activity || null);
  if (slot || state) emitFsmState(entry, true);
}

/** Tracks the pet's real life-sim activity; a new activity shows one short bubble on the desktop. */
function applyActivity(entry, activity) {
  const kind = activity && activity.kind ? activity.kind : null;
  const changed = kind !== entry.activityKind;
  entry.activityKind = kind;
  entry.activity = activity;
  if (changed && activity && (activity.thought || activity.label)) {
    sendToPet(entry, "pet:server-event", {
      type: "activity",
      text: activity.thought || activity.label,
      label: activity.label || null,
    });
  }
}

async function refreshMyPets() {
  if (!config.activeNickname) {
    myPets = [];
    updateTrayMenu();
    return;
  }
  const nick = encodeURIComponent(config.activeNickname);
  const res = await fetchJsonWithTimeout(`${serverBase()}/api/pets?nickname=${nick}`).catch(
    () => null
  );
  if (res && res.ok && res.data && Array.isArray(res.data.pets)) {
    myPets = res.data.pets;
    reconcileDesktopPets(myPets);
  }
  updateTrayMenu();
}

/**
 * The server's isOnDesktop flag is the source of truth. SSE events can be missed while the
 * web server restarts, so on every (re)connect we align open pet windows with the server.
 */
function reconcileDesktopPets(pets) {
  const known = new Set(pets.map((p) => p.id));
  const wanted = pets.filter((p) => p.isOnDesktop).map((p) => p.id);
  for (const id of [...summonState.pets]) {
    if (!known.has(id) || !wanted.includes(id)) applyDesktopEvent({ petId: id, isOnDesktop: false }, { syncEvicted: false });
  }
  for (const id of wanted) {
    if (!summonState.pets.includes(id)) applyDesktopEvent({ petId: id, isOnDesktop: true }, { syncEvicted: false });
  }
}

// ---------------------------------------------------------------- FSM loop

function getWorkArea(entry) {
  const display =
    entry && isLiveWindow(entry.win)
      ? screen.getDisplayNearestPoint({
          x: entry.win.getBounds().x,
          y: entry.win.getBounds().y,
        })
      : screen.getPrimaryDisplay();
  return display.workArea;
}

function petBoundsFor(entry, extra = {}) {
  return { ...getWorkArea(entry), petWidth: PET_WIN_WIDTH, petHeight: PET_WIN_HEIGHT, ...extra };
}

function entryDrowsy(entry) {
  return isDrowsy(entry.routineSlot, new Date(), entry.activityKind || null);
}

function emitFsmState(entry, force = false) {
  if (!entry || !isLiveWindow(entry.win)) return;
  const state = entry.fsm.getState();
  const direction = entry.fsm.getDirection();
  const isNight = entryDrowsy(entry);
  const key = `${state}:${direction}:${isNight}`;
  if (!force && key === entry.lastKey) return;
  entry.lastKey = key;
  entry.win.webContents.send("pet:fsm-state", { state, direction, isNight });
}

function startFsmLoop() {
  if (fsmInterval) return;
  let lastTick = Date.now();
  fsmInterval = setInterval(() => {
    const now = Date.now();
    const dt = now - lastTick;
    lastTick = now;
    if (isScreenLocked) return;
    for (const entry of petEntries.values()) {
      if (!isLiveWindow(entry.win)) continue;
      // Follow the pet's real life every 90 s (activity, sleep) even when an SSE nudge is missed.
      if (!entry.lastLifeAt || now - entry.lastLifeAt > 90_000) {
        entry.lastLifeAt = now;
        refreshLifeState(entry).catch(() => {});
      }
      const result = entry.fsm.step(dt, { isNight: entryDrowsy(entry) });
      if (result.dx !== 0 || result.dy !== 0) {
        entry.win.setPosition(Math.round(result.x), Math.round(result.y));
      }
      emitFsmState(entry, false);
    }
  }, FSM_TICK_MS);
}

function stopFsmLoopIfIdle() {
  if (fsmInterval && petEntries.size === 0) {
    clearInterval(fsmInterval);
    fsmInterval = null;
  }
}

// ---------------------------------------------------------------- pet windows

function openPetWindow(petId) {
  if (petEntries.has(petId)) {
    const existing = petEntries.get(petId);
    if (isLiveWindow(existing.win)) existing.win.showInactive();
    return existing;
  }

  const fsm = createDesktopPetFsm(petBoundsFor(null, { slotIndex: petEntries.size }));
  const pos = fsm.getPos();
  const win = new BrowserWindow({
    width: PET_WIN_WIDTH,
    height: PET_WIN_HEIGHT,
    x: Math.round(pos.x),
    y: Math.round(pos.y),
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    hasShadow: false,
    resizable: false,
    skipTaskbar: true,
    focusable: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload-pet.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const entry = {
    petId,
    win,
    fsm,
    pet: null,
    tasks: [],
    routineSlot: null,
    activityKind: null,
    activity: null,
    dragAnchor: null,
    lastKey: "",
  };
  petEntries.set(petId, entry);

  if (process.platform === "darwin") {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }
  win.setAlwaysOnTop(true, "floating");
  win.setIgnoreMouseEvents(true, { forward: true });
  win.loadFile(path.join(__dirname, "renderer/pet.html"));
  win.once("ready-to-show", () => win.showInactive());
  win.webContents.on("did-finish-load", () => {
    emitFsmState(entry, true);
    sendToPet(entry, "pet:data-update", {
      pet: entry.pet,
      tasks: entry.tasks,
      nickname: config.activeNickname,
    });
  });
  win.on("closed", () => {
    if (petEntries.get(petId) === entry) petEntries.delete(petId);
    if (chatPetId === petId) hideChatWindow();
    stopFsmLoopIfIdle();
  });

  startFsmLoop();
  // Dev/screenshot hook: auto-open the chat popover for this pet.
  if (Number(process.env.RESPEC_DEV_OPEN_CHAT) === petId) {
    setTimeout(() => openChatFor(petEntries.get(petId)).catch(() => {}), 2500);
  }
  refreshPetSnapshot(entry).catch(() => {});
  refreshLifeState(entry).catch(() => {});
  console.log(`[pet] window ready for pet ${petId} (transparent, frameless, alwaysOnTop)`);
  return entry;
}

function closePetWindow(petId) {
  const entry = petEntries.get(petId);
  petEntries.delete(petId);
  if (chatPetId === petId) hideChatWindow();
  if (entry && isLiveWindow(entry.win)) entry.win.close();
  stopFsmLoopIfIdle();
}

function closeAllPetWindows() {
  for (const petId of [...petEntries.keys()]) closePetWindow(petId);
  summonState = createDesktopPetSet();
}

async function postDesktopFlag(petId, isOnDesktop) {
  if (!config.activeNickname) return null;
  return fetchJsonWithTimeout(`${serverBase()}/api/pets/${petId}/desktop`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname: config.activeNickname, isOnDesktop }),
  }).catch(() => null);
}

/**
 * Single entry point for every summon/dismiss source (SSE desktop_toggled,
 * web bridge, tray). Windows follow `applySummon`; evicted pets are synced
 * back to the server so the web toggle reflects reality.
 */
function applyDesktopEvent(event, { syncEvicted = true } = {}) {
  const prev = summonState.pets;
  const next = applySummon(summonState, event, MAX_DESKTOP_PETS);
  summonState = { pets: next.pets };

  for (const id of prev) {
    if (!next.pets.includes(id)) closePetWindow(id);
  }
  for (const id of next.pets) {
    if (!prev.includes(id)) openPetWindow(id);
  }
  if (syncEvicted) {
    for (const id of next.evicted) postDesktopFlag(id, false);
  }

  config.desktopPets = next.pets;
  saveConfig();
  updateTrayMenu();
  return next;
}

async function togglePetFromTray(petId, isOnDesktop) {
  const res = await postDesktopFlag(petId, isOnDesktop);
  if ((res && res.ok) || !isOnDesktop) {
    // Apply locally too; the SSE echo is ignored as a duplicate.
    applyDesktopEvent({ petId, isOnDesktop });
  } else {
    console.warn(`[desktop] summon failed for pet ${petId}:`, res && res.status);
  }
  refreshMyPets().catch(() => {});
}

function setNickname(nickname) {
  const clean = typeof nickname === "string" ? nickname.trim() : "";
  if (!clean || clean === config.activeNickname) return false;
  const switchedUser = Boolean(config.activeNickname);
  config.activeNickname = clean;
  if (switchedUser) {
    closeAllPetWindows();
    config.desktopPets = [];
  }
  saveConfig();
  ensureSseRunning();
  refreshMyPets().catch(() => {});
  return true;
}

// ---------------------------------------------------------------- SSE

function ensureSseRunning() {
  if (!config.activeNickname) {
    stopSse();
    return;
  }
  if (!sseClient) {
    sseClient = createSseClient({
      serverUrl: serverBase(),
      nickname: config.activeNickname,
      onEvent: (event) => {
        handleServerEvent(event).catch((err) =>
          console.error("[desktop] event handling failed:", err)
        );
      },
      onStatus: (status) => {
        // Re-sync after every (re)connect: events sent while we were disconnected are lost.
        if (status && status.connected) refreshMyPets().catch(() => {});
      },
    });
    sseClient.start();
  } else {
    sseClient.restart({ serverUrl: serverBase(), nickname: config.activeNickname });
  }
}

function stopSse() {
  if (sseClient) {
    sseClient.close();
    sseClient = null;
  }
}

async function handleServerEvent(event) {
  if (!event || typeof event !== "object") return;
  const petId = Number(event.petId) || null;
  const entry = petId ? petEntries.get(petId) : null;

  switch (event.type) {
    case "desktop_toggled":
      applyDesktopEvent(event);
      refreshMyPets().catch(() => {});
      return;

    case "life_state_changed": {
      const slot = extractRoutineSlot(event);
      if (entry && slot) entry.routineSlot = slot;
      // The event is a nudge; read the full state (activity included) from the server.
      if (entry) refreshLifeState(entry).catch(() => {});
      refreshOpenChatHome(petId);
      return;
    }

    case "weather_updated":
      refreshOpenChatHome(null);
      return;

    case "proactive_message":
      if (entry) {
        sendToPet(entry, "pet:server-event", { type: "proactive_message", event });
      }
      if (chatPetId === petId && isLiveWindow(chatWindow) && chatWindow.isVisible()) {
        pushChatContext({ reloadHistory: true });
      }
      return;

    case "task_completed":
    case "meal_logged":
    case "water_logged":
    case "pet_evolved":
    case "pet_updated":
    case "gift_found":
    case "collection_unlocked":
      if (event.type === "pet_evolved" || event.type === "pet_updated") {
        refreshMyPets().catch(() => {});
      }
      if (event.type === "meal_logged" || event.type === "water_logged") {
        refreshOpenChatHome(petId);
      }
      if (!entry) return;
      if (event.type !== "pet_updated") {
        entry.fsm.triggerCelebrate();
        emitFsmState(entry, true);
      }
      await refreshPetSnapshot(entry).catch(() => {});
      sendToPet(entry, "pet:server-event", {
        type: event.type,
        event,
        pet: entry.pet,
        tasks: entry.tasks,
      });
      return;

    case "pet_progressed":
      refreshMyPets().catch(() => {});
      if (entry) await refreshPetSnapshot(entry).catch(() => {});
      return;

    case "ritual_updated":
      refreshOpenChatHome(petId);
      if (entry) await refreshPetSnapshot(entry).catch(() => {});
      return;

    default:
      return;
  }
}

// ---------------------------------------------------------------- chat popover

function ensureChatWindow() {
  if (isLiveWindow(chatWindow)) return chatWindow;
  chatWindow = new BrowserWindow({
    width: CHAT_WIN_WIDTH,
    height: CHAT_WIN_HEIGHT,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    hasShadow: false,
    resizable: false,
    skipTaskbar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload-pet.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  chatWindow.setAlwaysOnTop(true, "floating");
  if (process.platform === "darwin") {
    chatWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }
  chatWindow.loadFile(path.join(__dirname, "renderer/chat.html"));
  chatWindow.on("blur", () => {
    if (process.env.RESPEC_KEEP_CHAT_OPEN) return; // screenshots/debug
    hideChatWindow();
  });
  chatWindow.on("closed", () => {
    chatWindow = null;
    chatPetId = null;
  });
  return chatWindow;
}

function hideChatWindow() {
  if (chatPetId != null) {
    chatLastHide = { lastPetId: chatPetId, hiddenAt: Date.now() };
    const entry = petEntries.get(chatPetId);
    if (entry) {
      entry.fsm.setTalking(false);
      emitFsmState(entry, true);
    }
  }
  if (isLiveWindow(chatWindow) && chatWindow.isVisible()) chatWindow.hide();
  chatPetId = null;
}

function refreshOpenChatHome(eventPetId) {
  if (!isLiveWindow(chatWindow) || chatPetId == null || !config.activeNickname) return;
  if (eventPetId && chatPetId !== eventPetId) return;
  fetchChatRoomHome({
    serverUrl: serverBase(),
    petId: chatPetId,
    nickname: config.activeNickname,
    fetchImpl: fetch,
  })
    .then((res) => {
      if (res && res.ok && res.home && isLiveWindow(chatWindow)) {
        chatWindow.webContents.send("chat:home-update", { petId: chatPetId, home: res.home });
      }
    })
    .catch(() => {});
}

async function pushChatContext({ reloadHistory }) {
  if (!isLiveWindow(chatWindow) || chatPetId == null) return;
  const entry = petEntries.get(chatPetId);
  const payload = {
    petId: chatPetId,
    pet: entry ? entry.pet : null,
    tasks: entry ? entry.tasks : [],
    isNight: entry ? entryDrowsy(entry) : false,
  };
  if (reloadHistory) {
    const [history, homeRes] = await Promise.all([
      fetchChatHistory({
        serverUrl: serverBase(),
        petId: chatPetId,
        nickname: config.activeNickname,
        limit: CHAT_HISTORY_LIMIT,
      }),
      fetchChatRoomHome({
        serverUrl: serverBase(),
        petId: chatPetId,
        nickname: config.activeNickname,
        fetchImpl: fetch,
      }).catch(() => null),
    ]);
    payload.messages = history.messages;
    if (Array.isArray(history.suggestions)) payload.suggestions = history.suggestions;
    payload.historyOk = history.ok;
    if (homeRes && homeRes.ok && homeRes.home) payload.home = homeRes.home;
  }
  if (isLiveWindow(chatWindow)) chatWindow.webContents.send("chat:context", payload);
}

async function openChatFor(entry) {
  if (!entry || !isLiveWindow(entry.win)) return;
  if (shouldTogglePopoverClosed(chatLastHide, entry.petId, Date.now())) {
    chatLastHide = { lastPetId: null, hiddenAt: 0 };
    return;
  }
  if (chatPetId === entry.petId && isLiveWindow(chatWindow) && chatWindow.isVisible()) {
    hideChatWindow();
    return;
  }
  const win = ensureChatWindow();
  chatPetId = entry.petId;
  const bounds = computePopoverBounds(entry.win.getBounds(), getWorkArea(entry), {
    width: CHAT_WIN_WIDTH,
    height: CHAT_WIN_HEIGHT,
  });
  win.setBounds(bounds);
  entry.fsm.setTalking(true);
  emitFsmState(entry, true);

  const show = () => {
    win.show();
    win.focus();
    pushChatContext({ reloadHistory: true }).catch(() => {});
  };
  if (win.webContents.isLoading()) {
    win.webContents.once("did-finish-load", show);
  } else {
    show();
  }
}

// ---------------------------------------------------------------- main window

async function loadMainTarget() {
  if (!isLiveWindow(mainWindow)) return null;
  const target = await resolveStartupTarget(serverBase(), fetch, 2500);
  if (target.mode === "web") {
    lastConnectionReason = null;
    await mainWindow.loadURL(target.url).catch(() => {});
  } else {
    lastConnectionReason = target.reason || "unreachable";
    await mainWindow.loadFile(path.join(__dirname, target.file));
  }
  return target;
}

/** Learns the logged-in nickname from the web app's localStorage. */
async function syncNicknameFromMainWindow() {
  if (!isLiveWindow(mainWindow)) return;
  const url = mainWindow.webContents.getURL();
  if (!url.startsWith(serverBase())) return;
  try {
    const nick = await mainWindow.webContents.executeJavaScript(
      `(() => { try { return localStorage.getItem(${JSON.stringify(NICKNAME_STORAGE_KEY)}) || ""; } catch { return ""; } })()`,
      true
    );
    setNickname(nick);
  } catch {
    // Page not ready or navigated away; retried on next navigation/interval.
  }
}

function showMainWindow() {
  if (!isLiveWindow(mainWindow)) {
    createMainWindow();
    loadMainTarget().catch(() => {});
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 620,
    title: "re:spec",
    backgroundColor: "#0d111a",
    webPreferences: {
      preload: path.join(__dirname, "preload-main.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.on("did-finish-load", () => {
    syncNicknameFromMainWindow();
  });
  mainWindow.webContents.on("did-navigate-in-page", () => {
    syncNicknameFromMainWindow();
  });

  mainWindow.on("close", (event) => {
    if (!isQuitting && process.platform === "darwin") {
      event.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  return mainWindow;
}

function openConnectScreen() {
  showMainWindow();
  if (isLiveWindow(mainWindow)) {
    lastConnectionReason = null;
    mainWindow.loadFile(path.join(__dirname, "renderer/connect.html"));
  }
}

// ---------------------------------------------------------------- tray

function buildSummonSubmenu() {
  if (!config.activeNickname) {
    return [{ label: "메인 창에서 먼저 로그인해 주세요", enabled: false }];
  }
  const items = buildSummonMenuItems(myPets, summonState.pets);
  if (items.length === 0) {
    return [{ label: "아직 펫이 없어요", enabled: false }];
  }
  return [
    ...items.map((item) => ({
      label: item.label,
      type: "checkbox",
      checked: item.checked,
      click: () => {
        togglePetFromTray(item.petId, !item.checked).catch(() => {});
      },
    })),
    { type: "separator" },
    { label: `최대 ${MAX_DESKTOP_PETS}마리까지 함께 있을 수 있어요`, enabled: false },
  ];
}

function updateTrayMenu() {
  if (!tray) return;
  const template = [
    { label: "메인 창 열기", click: () => showMainWindow() },
    { label: "펫 부르기", submenu: buildSummonSubmenu() },
  ];
  if (summonState.pets.length > 0) {
    template.push({
      label: "모두 내리기",
      click: () => {
        for (const id of [...summonState.pets]) togglePetFromTray(id, false).catch(() => {});
      },
    });
  }
  template.push(
    { label: "서버 연결 설정", click: () => openConnectScreen() },
    { type: "separator" },
    {
      label: "종료",
      click: () => {
        isQuitting = true;
        app.quit();
      },
    }
  );
  tray.setContextMenu(Menu.buildFromTemplate(template));
}

// ---------------------------------------------------------------- IPC

async function applyServerUrlChange() {
  stopSse();
  closeAllPetWindows();
  const restore = [...config.desktopPets];
  const target = await loadMainTarget();
  if (target && target.mode === "web" && config.activeNickname) {
    ensureSseRunning();
    for (const id of restore) applyDesktopEvent({ petId: id, isOnDesktop: true }, { syncEvicted: false });
    refreshMyPets().catch(() => {});
  }
  return target;
}

function registerIpcHandlers() {
  // ---- main window bridge (web app "PC로 꺼내기")
  ipcMain.handle("desktop:pop-out-pet", async (_event, payload = {}) => {
    setNickname(payload.nickname);
    applyDesktopEvent({ petId: payload.petId, isOnDesktop: true });
    return { ok: true };
  });

  ipcMain.handle("desktop:recall-pet", async (_event, payload = {}) => {
    const petId = Number(payload && payload.petId);
    if (Number.isInteger(petId) && petId > 0) {
      applyDesktopEvent({ petId, isOnDesktop: false });
    } else if (!sseClient) {
      // Without SSE we can't learn which pet was dismissed; clear them all.
      closeAllPetWindows();
      config.desktopPets = [];
      saveConfig();
      updateTrayMenu();
    }
    // With SSE running the desktop_toggled event names the exact pet.
    return { ok: true };
  });

  ipcMain.handle("desktop:get-server-url", () => serverBase());

  ipcMain.handle("desktop:set-server-url", async (_event, rawUrl) => {
    config.serverUrl = normalizeServerUrl(rawUrl);
    runtimeServerUrl = config.serverUrl;
    saveConfig();
    const target = await applyServerUrlChange();
    return { ok: true, serverUrl: config.serverUrl, target };
  });

  ipcMain.handle("desktop:retry-connection", async () => {
    const target = await applyServerUrlChange();
    return { ok: Boolean(target && target.mode === "web"), target };
  });

  ipcMain.handle("desktop:get-connection-info", () => ({
    serverUrl: serverBase(),
    defaultServerUrl: DEFAULT_SERVER_URL,
    reason: lastConnectionReason,
  }));

  // ---- pet windows
  ipcMain.handle("pet:get-initial-state", async (event) => {
    const entry = entryForSender(event.sender);
    if (!entry) return null;
    return {
      petId: entry.petId,
      pet: entry.pet,
      tasks: entry.tasks,
      nickname: config.activeNickname,
      serverUrl: serverBase(),
      fsmState: entry.fsm.getState(),
      direction: entry.fsm.getDirection(),
      isNight: entryDrowsy(entry),
    };
  });

  ipcMain.handle("pet:refresh", async (event) => {
    const entry = isChatSender(event.sender)
      ? petEntries.get(chatPetId)
      : entryForSender(event.sender);
    const snap = entry ? await refreshPetSnapshot(entry).catch(() => null) : null;
    return { ok: Boolean(snap), pet: snap && snap.pet, tasks: snap && snap.tasks };
  });

  ipcMain.handle("pet:open-chat", async (event) => {
    await openChatFor(entryForSender(event.sender));
    return { ok: true };
  });

  ipcMain.handle("pet:complete-task", async (event, payload = {}) => {
    const taskId = Number(payload.taskId);
    if (!config.activeNickname || !Number.isInteger(taskId) || taskId <= 0) {
      return { ok: false, error: "invalid_task" };
    }
    const res = await fetchJsonWithTimeout(`${serverBase()}/api/tasks/${taskId}/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname: config.activeNickname }),
    }).catch(() => null);
    if (!res || !res.ok || !res.data || !res.data.ok) {
      return { ok: false, error: (res && res.data && res.data.error) || "complete_failed" };
    }
    const entry = isChatSender(event.sender)
      ? petEntries.get(chatPetId)
      : entryForSender(event.sender);
    if (entry) {
      entry.fsm.triggerCelebrate();
      emitFsmState(entry, true);
      await refreshPetSnapshot(entry).catch(() => {});
    }
    return res.data;
  });

  ipcMain.handle("pet:send-chat", async (event, payload = {}) => {
    const message = typeof payload.message === "string" ? payload.message.trim() : "";
    const petId = isChatSender(event.sender)
      ? chatPetId
      : (entryForSender(event.sender) || {}).petId;
    if (!message || !config.activeNickname || !petId) {
      return { ok: false, error: "empty_message" };
    }
    const result = await sendPetChatRequest({
      serverUrl: serverBase(),
      petId,
      nickname: config.activeNickname,
      message,
      fetchImpl: fetch,
      timeoutMs: CHAT_TIMEOUT_MS,
    });
    const entry = petEntries.get(petId);
    if (entry && result && result.pet) {
      entry.pet = result.pet;
      sendToPet(entry, "pet:data-update", { pet: entry.pet, nickname: config.activeNickname });
    }
    return result;
  });

  ipcMain.handle("pet:send-chat-action", async (event, payload = {}) => {
    const petId = isChatSender(event.sender)
      ? chatPetId
      : (entryForSender(event.sender) || {}).petId;
    const messageId = Number(payload.messageId) || 0;
    const surfaceId =
      typeof payload.surfaceId === "string" && payload.surfaceId.trim()
        ? payload.surfaceId.trim()
        : undefined;
    if ((!surfaceId && messageId <= 0) || !payload.action || !config.activeNickname || !petId) {
      return { ok: false, error: "invalid_action" };
    }
    const result = await sendPetChatActionRequest({
      serverUrl: serverBase(),
      petId,
      nickname: config.activeNickname,
      ...(messageId > 0 ? { messageId } : {}),
      surfaceId,
      action: payload.action,
      data: payload.data,
      fetchImpl: fetch,
      timeoutMs: CHAT_TIMEOUT_MS,
    });
    const entry = petEntries.get(petId);
    if (entry && result && result.pet) {
      entry.pet = result.pet;
      sendToPet(entry, "pet:data-update", { pet: entry.pet, nickname: config.activeNickname });
    }
    return result;
  });

  ipcMain.handle("pet:get-chat-home", async (event) => {
    const petId = isChatSender(event.sender)
      ? chatPetId
      : (entryForSender(event.sender) || {}).petId;
    if (!config.activeNickname || !petId) {
      return { ok: false, home: null, error: "not_connected" };
    }
    return fetchChatRoomHome({
      serverUrl: serverBase(),
      petId,
      nickname: config.activeNickname,
      fetchImpl: fetch,
    });
  });

  ipcMain.handle("pet:search-foods", async (event, payload = {}) => {
    const petId = isChatSender(event.sender)
      ? chatPetId
      : (entryForSender(event.sender) || {}).petId;
    if (!config.activeNickname) {
      return { ok: false, items: [], error: "not_connected" };
    }
    return searchFoodsRequest({
      serverUrl: serverBase(),
      petId,
      nickname: config.activeNickname,
      query: typeof payload.query === "string" ? payload.query : "",
      fetchImpl: fetch,
    });
  });

  ipcMain.handle("pet:open-sheet", (event, payload = {}) => {
    const petId = isChatSender(event.sender)
      ? chatPetId
      : (entryForSender(event.sender) || {}).petId;
    const url = buildSheetQueryUrl(serverBase(), payload.context, petId);
    if (!isLiveWindow(mainWindow)) createMainWindow();
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    mainWindow.loadURL(url).catch(() => {});
    return { ok: true, url };
  });

  ipcMain.handle("pet:close-chat", () => {
    hideChatWindow();
    return { ok: true };
  });

  ipcMain.handle("pet:open-main", () => {
    showMainWindow();
    return { ok: true };
  });

  ipcMain.handle("pet:recall", async (event) => {
    const petId = isChatSender(event.sender)
      ? chatPetId
      : (entryForSender(event.sender) || {}).petId;
    if (petId) await togglePetFromTray(petId, false);
    return { ok: true };
  });

  ipcMain.on("pet:set-ignore-mouse", (event, ignore) => {
    const entry = entryForSender(event.sender);
    if (!entry || !isLiveWindow(entry.win)) return;
    if (ignore) entry.win.setIgnoreMouseEvents(true, { forward: true });
    else entry.win.setIgnoreMouseEvents(false);
  });

  ipcMain.on("pet:set-hover", (event, hovered) => {
    const entry = entryForSender(event.sender);
    if (entry) entry.fsm.setHover(Boolean(hovered));
  });

  ipcMain.on("pet:set-talking", (event, talking) => {
    const entry = entryForSender(event.sender);
    if (!entry) return;
    // Keep TALK while the chat popover for this pet is open.
    entry.fsm.setTalking(Boolean(talking) || chatPetId === entry.petId);
    emitFsmState(entry, true);
  });

  ipcMain.on("pet:drag-start", (event, pos = {}) => {
    const entry = entryForSender(event.sender);
    if (!entry || !isLiveWindow(entry.win)) return;
    const [winX, winY] = entry.win.getPosition();
    entry.dragAnchor = {
      startScreenX: Number(pos.screenX) || 0,
      startScreenY: Number(pos.screenY) || 0,
      startWinX: winX,
      startWinY: winY,
    };
    if (chatPetId === entry.petId) hideChatWindow();
    entry.fsm.startDrag();
    emitFsmState(entry, true);
  });

  ipcMain.on("pet:drag-move", (event, pos = {}) => {
    const entry = entryForSender(event.sender);
    if (!entry || !isLiveWindow(entry.win) || !entry.dragAnchor) return;
    const a = entry.dragAnchor;
    const clamped = entry.fsm.dragTo(
      a.startWinX + ((Number(pos.screenX) || 0) - a.startScreenX),
      a.startWinY + ((Number(pos.screenY) || 0) - a.startScreenY)
    );
    entry.win.setPosition(Math.round(clamped.x), Math.round(clamped.y));
  });

  ipcMain.on("pet:drag-end", (event) => {
    const entry = entryForSender(event.sender);
    if (!entry) return;
    entry.dragAnchor = null;
    entry.fsm.endDrag();
    emitFsmState(entry, true);
  });
}

// ---------------------------------------------------------------- lifecycle

app.whenReady().then(async () => {
  loadConfig();
  runtimeServerUrl = resolveInitialServerUrl({
    envUrl: process.env.RESPEC_SERVER_URL,
    savedUrl: config.serverUrl,
  });
  registerIpcHandlers();

  tray = new Tray(createTrayPixelIcon());
  tray.setToolTip("re:spec 데스크톱 펫");
  updateTrayMenu();

  createMainWindow();
  const target = await loadMainTarget();

  if (target && target.mode === "web" && config.activeNickname) {
    ensureSseRunning();
    const restore = [...config.desktopPets];
    for (const id of restore) {
      applyDesktopEvent({ petId: id, isOnDesktop: true }, { syncEvicted: false });
    }
    refreshMyPets().catch(() => {});
  }

  menuRefreshInterval = setInterval(() => {
    syncNicknameFromMainWindow();
    refreshMyPets().catch(() => {});
  }, PETS_MENU_REFRESH_MS);

  screen.on("display-metrics-changed", () => {
    for (const entry of petEntries.values()) {
      entry.fsm.setBounds(petBoundsFor(entry));
      const pos = entry.fsm.getPos();
      if (isLiveWindow(entry.win)) entry.win.setPosition(Math.round(pos.x), Math.round(pos.y));
    }
  });

  powerMonitor.on("lock-screen", () => {
    isScreenLocked = true;
  });
  powerMonitor.on("unlock-screen", () => {
    isScreenLocked = false;
  });

  console.log(`[desktop] ready (server ${serverBase()})`);

  const smokeMs = Number(process.env.RESPEC_DESKTOP_SMOKE_MS || 0);
  if (Number.isFinite(smokeMs) && smokeMs > 0) {
    setTimeout(() => {
      isQuitting = true;
      app.quit();
    }, smokeMs);
  }
});

app.on("activate", () => {
  showMainWindow();
});

app.on("before-quit", () => {
  isQuitting = true;
  if (fsmInterval) clearInterval(fsmInterval);
  if (menuRefreshInterval) clearInterval(menuRefreshInterval);
  stopSse();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
