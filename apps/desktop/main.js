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
const { createDesktopPetFsm, isNightHour } = require("./fsm.js");
const {
  DEFAULT_SERVER_URL,
  CHAT_TIMEOUT_MS,
  normalizeServerUrl,
  resolveStartupTarget,
  createSseClient,
  shouldRestorePetOnConnect,
  sendPetChatRequest,
} = require("./connection.js");

const PET_WIN_WIDTH = 280;
const PET_WIN_HEIGHT = 310;
const FSM_TICK_MS = 100;

let mainWindow = null;
let petWindow = null;
let tray = null;
let petFsm = null;
let fsmInterval = null;
let sseClient = null;
let isScreenLocked = false;
let isQuitting = false;
let lastConnectionReason = null;

let dragAnchor = null;
let currentPetData = null;
let currentPetTasks = [];
let lastEmittedFsmKey = "";

let config = {
  serverUrl: DEFAULT_SERVER_URL,
  activeNickname: "",
  activePetId: null,
  petPoppedOut: false,
};

function getConfigPath() {
  return path.join(app.getPath("userData"), "config.json");
}

function loadConfig() {
  try {
    const raw = fs.readFileSync(getConfigPath(), "utf8");
    const parsed = JSON.parse(raw);
    config = {
      serverUrl: normalizeServerUrl(parsed.serverUrl),
      activeNickname:
        typeof parsed.activeNickname === "string"
          ? parsed.activeNickname.trim()
          : "",
      activePetId: Number.isInteger(parsed.activePetId)
        ? parsed.activePetId
        : null,
      petPoppedOut: Boolean(parsed.petPoppedOut),
    };
  } catch {
    config = {
      serverUrl: DEFAULT_SERVER_URL,
      activeNickname: "",
      activePetId: null,
      petPoppedOut: false,
    };
  }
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
 * Generates a crisp 16x16 monochrome PNG icon for the macOS menu bar tray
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
    raw[rowStart] = 0; // filter type 0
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
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makePngChunk("IHDR", ihdr),
    makePngChunk("IDAT", idat),
    makePngChunk("IEND", Buffer.alloc(0)),
  ]);

  const img = nativeImage.createFromBuffer(png);
  if (process.platform === "darwin") {
    img.setTemplateImage(true);
  }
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

async function refreshPetSnapshot() {
  if (!config.activeNickname || !config.activePetId) {
    return null;
  }
  const base = normalizeServerUrl(config.serverUrl);
  const nick = encodeURIComponent(config.activeNickname);
  const [petRes, tasksRes] = await Promise.all([
    fetchJsonWithTimeout(`${base}/api/pets/${config.activePetId}?nickname=${nick}`),
    fetchJsonWithTimeout(
      `${base}/api/pets/${config.activePetId}/tasks?nickname=${nick}`
    ),
  ]);

  if (petRes.ok && petRes.data && petRes.data.ok && petRes.data.pet) {
    currentPetData = petRes.data.pet;
  }
  if (tasksRes.ok && tasksRes.data && tasksRes.data.ok && Array.isArray(tasksRes.data.tasks)) {
    currentPetTasks = tasksRes.data.tasks;
  }

  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.webContents.send("pet:data-update", {
      pet: currentPetData,
      tasks: currentPetTasks,
      nickname: config.activeNickname,
    });
  }

  return { pet: currentPetData, tasks: currentPetTasks };
}

function getWorkAreaBounds() {
  const display = petWindow && !petWindow.isDestroyed()
    ? screen.getDisplayNearestPoint(petWindow.getBounds())
    : screen.getPrimaryDisplay();
  return {
    ...display.workArea,
    petWidth: PET_WIN_WIDTH,
    petHeight: PET_WIN_HEIGHT,
  };
}

function emitFsmState(force = false) {
  if (!petWindow || petWindow.isDestroyed() || !petFsm) return;
  const state = petFsm.getState();
  const direction = petFsm.getDirection();
  const isNight = isNightHour();
  const key = `${state}:${direction}:${isNight}`;
  if (!force && key === lastEmittedFsmKey) return;
  lastEmittedFsmKey = key;
  petWindow.webContents.send("pet:fsm-state", { state, direction, isNight });
}

function startFsmLoop() {
  if (fsmInterval) return;
  let lastTick = Date.now();
  fsmInterval = setInterval(() => {
    const now = Date.now();
    const dt = now - lastTick;
    lastTick = now;

    if (isScreenLocked || !petWindow || petWindow.isDestroyed() || !petFsm) {
      return;
    }

    const result = petFsm.step(dt, { isNight: isNightHour() });
    if (result.dx !== 0 || result.dy !== 0) {
      petWindow.setPosition(Math.round(result.x), Math.round(result.y));
    }
    emitFsmState(false);
  }, FSM_TICK_MS);
}

function stopFsmLoop() {
  if (fsmInterval) {
    clearInterval(fsmInterval);
    fsmInterval = null;
  }
}

function ensureSseRunning() {
  if (!config.activeNickname) {
    if (sseClient) {
      sseClient.close();
      sseClient = null;
    }
    return;
  }

  if (!sseClient) {
    sseClient = createSseClient({
      serverUrl: config.serverUrl,
      nickname: config.activeNickname,
      onEvent: handleServerEvent,
      onStatus: () => {},
    });
    sseClient.start();
  } else {
    sseClient.restart({
      serverUrl: config.serverUrl,
      nickname: config.activeNickname,
    });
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
  if (
    event.petId &&
    config.activePetId &&
    Number(event.petId) !== Number(config.activePetId)
  ) {
    return;
  }

  if (event.type === "desktop_toggled") {
    if (event.payload && event.payload.isOnDesktop === false) {
      closePetWindowLocally();
    }
    return;
  }

  if (event.type === "task_completed") {
    if (petFsm) {
      petFsm.triggerCelebrate();
      emitFsmState(true);
    }
    await refreshPetSnapshot().catch(() => {});
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.webContents.send("pet:server-event", {
        type: "task_completed",
        event,
        pet: currentPetData,
        tasks: currentPetTasks,
      });
    }
    return;
  }

  if (event.type === "pet_evolved" || event.type === "pet_updated") {
    await refreshPetSnapshot().catch(() => {});
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.webContents.send("pet:server-event", {
        type: event.type,
        event,
        pet: currentPetData,
        tasks: currentPetTasks,
      });
    }
    return;
  }

  if (event.type === "proactive_message") {
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.webContents.send("pet:server-event", {
        type: "proactive_message",
        event,
      });
    }
  }
}

function createOrShowPetWindow() {
  const workAreaBounds = getWorkAreaBounds();
  if (!petFsm) {
    petFsm = createDesktopPetFsm(workAreaBounds);
  } else {
    petFsm.setBounds(workAreaBounds);
  }

  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.showInactive();
    return petWindow;
  }

  const pos = petFsm.getPos();
  petWindow = new BrowserWindow({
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
    webPreferences: {
      preload: path.join(__dirname, "preload-pet.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.platform === "darwin") {
    petWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }
  petWindow.setAlwaysOnTop(true, "floating");
  petWindow.setIgnoreMouseEvents(true, { forward: true });

  petWindow.loadFile(path.join(__dirname, "renderer/pet.html"));
  petWindow.webContents.on("did-finish-load", () => {
    emitFsmState(true);
    if (currentPetData) {
      petWindow.webContents.send("pet:data-update", {
        pet: currentPetData,
        tasks: currentPetTasks,
        nickname: config.activeNickname,
      });
    }
  });

  petWindow.on("closed", () => {
    petWindow = null;
    dragAnchor = null;
    lastEmittedFsmKey = "";
    if (petFsm) {
      petFsm.resetInteraction();
    }
    stopFsmLoop();
    updateTrayMenu();
  });

  startFsmLoop();
  console.log(
    "[pet] window ready — { transparent: true, frame: false, alwaysOnTop: true }"
  );
  return petWindow;
}

function resetPetInteractionState() {
  dragAnchor = null;
  lastEmittedFsmKey = "";
  if (petFsm) {
    petFsm.resetInteraction();
  }
}

function closePetWindowLocally() {
  config.petPoppedOut = false;
  saveConfig();
  stopFsmLoop();
  stopSse();
  resetPetInteractionState();
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.close();
  }
  petWindow = null;
  updateTrayMenu();
}

async function popOutPet(nickname, petId) {
  const cleanNickname = typeof nickname === "string" ? nickname.trim() : "";
  const numericPetId = Number(petId);
  if (!cleanNickname || !Number.isInteger(numericPetId) || numericPetId <= 0) {
    return;
  }

  config.activeNickname = cleanNickname;
  config.activePetId = numericPetId;
  config.petPoppedOut = true;
  saveConfig();

  // Clear any prior pet/task snapshot before creating or showing the pet window
  currentPetData = null;
  currentPetTasks = [];
  resetPetInteractionState();

  const win = createOrShowPetWindow();
  if (win && !win.isDestroyed()) {
    win.webContents.send("pet:data-update", {
      pet: null,
      tasks: [],
      nickname: cleanNickname,
    });
    emitFsmState(true);
  }

  await refreshPetSnapshot().catch(() => {});
  ensureSseRunning();
  updateTrayMenu();
}

async function recallPet(syncServer = false) {
  const nick = config.activeNickname;
  const petId = config.activePetId;
  closePetWindowLocally();

  if (syncServer && nick && petId) {
    const base = normalizeServerUrl(config.serverUrl);
    await fetchJsonWithTimeout(`${base}/api/pets/${petId}/desktop`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname: nick, isOnDesktop: false }),
    }).catch(() => {});
  }
}

async function loadMainTarget() {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  const target = await resolveStartupTarget(config.serverUrl, fetch, 2500);
  if (target.mode === "web") {
    lastConnectionReason = null;
    await mainWindow.loadURL(target.url);
  } else {
    lastConnectionReason = target.reason || "unreachable";
    await mainWindow.loadFile(path.join(__dirname, target.file));
  }
  return target;
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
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
    backgroundColor: "#FAF4E8",
    webPreferences: {
      preload: path.join(__dirname, "preload-main.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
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

function updateTrayMenu() {
  if (!tray) return;
  const isPopped = Boolean(petWindow && !petWindow.isDestroyed());
  const canPop = Boolean(config.activeNickname && config.activePetId);

  const template = [
    {
      label: "Open Manager",
      click: () => showMainWindow(),
    },
    isPopped
      ? {
          label: "Recall Pet",
          click: () => {
            recallPet(true).catch(() => {});
          },
        }
      : {
          label: canPop ? "Pop Out Pet" : "Pop Out Pet (Select in Manager)",
          click: () => {
            if (canPop) {
              popOutPet(config.activeNickname, config.activePetId).catch(() => {});
            } else {
              showMainWindow();
            }
          },
        },
    {
      label: "Server Settings",
      click: () => {
        showMainWindow();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.loadFile(path.join(__dirname, "renderer/connect.html"));
        }
      },
    },
    { type: "separator" },
    {
      label: "Quit",
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ];

  tray.setContextMenu(Menu.buildFromTemplate(template));
}

function registerIpcHandlers() {
  ipcMain.handle("desktop:pop-out-pet", async (_event, payload = {}) => {
    await popOutPet(payload.nickname, payload.petId);
    return { ok: true };
  });

  ipcMain.handle("desktop:recall-pet", async () => {
    await recallPet(false);
    return { ok: true };
  });

  ipcMain.handle("desktop:get-server-url", () => config.serverUrl);

  ipcMain.handle("desktop:set-server-url", async (_event, rawUrl) => {
    config.serverUrl = normalizeServerUrl(rawUrl);
    saveConfig();
    const target = await loadMainTarget();
    if (shouldRestorePetOnConnect(config, target)) {
      await popOutPet(config.activeNickname, config.activePetId);
    }
    return { ok: true, serverUrl: config.serverUrl, target };
  });

  ipcMain.handle("desktop:retry-connection", async () => {
    const target = await loadMainTarget();
    if (shouldRestorePetOnConnect(config, target)) {
      await popOutPet(config.activeNickname, config.activePetId);
    }
    return {
      ok: Boolean(target && target.mode === "web"),
      target,
    };
  });

  ipcMain.handle("desktop:get-connection-info", () => ({
    serverUrl: config.serverUrl,
    reason: lastConnectionReason,
  }));

  ipcMain.handle("pet:get-initial-state", async () => {
    if (!currentPetData && config.activeNickname && config.activePetId) {
      await refreshPetSnapshot().catch(() => {});
    }
    return {
      pet: currentPetData,
      tasks: currentPetTasks,
      nickname: config.activeNickname,
      serverUrl: config.serverUrl,
      fsmState: petFsm ? petFsm.getState() : "IDLE",
      direction: petFsm ? petFsm.getDirection() : 1,
      isNight: isNightHour(),
    };
  });

  ipcMain.handle("pet:refresh", async () => {
    const snap = await refreshPetSnapshot().catch(() => null);
    return { ok: Boolean(snap), ...(snap || {}) };
  });

  ipcMain.handle("pet:complete-task", async (_event, payload = {}) => {
    const taskId = Number(payload.taskId);
    if (!config.activeNickname || !Number.isInteger(taskId) || taskId <= 0) {
      return { ok: false, error: "invalid_task" };
    }
    const base = normalizeServerUrl(config.serverUrl);
    const res = await fetchJsonWithTimeout(`${base}/api/tasks/${taskId}/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname: config.activeNickname }),
    }).catch(() => null);

    if (!res || !res.ok || !res.data || !res.data.ok) {
      return { ok: false, error: (res && res.data && res.data.error) || "complete_failed" };
    }

    if (petFsm) {
      petFsm.triggerCelebrate();
      emitFsmState(true);
    }
    await refreshPetSnapshot().catch(() => {});
    return res.data;
  });

  ipcMain.handle("pet:send-chat", async (_event, payload = {}) => {
    const message = typeof payload.message === "string" ? payload.message.trim() : "";
    if (!message || !config.activeNickname || !config.activePetId) {
      return { ok: false, error: "empty_message" };
    }

    const result = await sendPetChatRequest({
      serverUrl: config.serverUrl,
      petId: config.activePetId,
      nickname: config.activeNickname,
      message,
      fetchImpl: fetch,
      timeoutMs: CHAT_TIMEOUT_MS,
    });
    if (result && result.pet) {
      currentPetData = result.pet;
    }
    return result;
  });

  ipcMain.handle("pet:open-main", () => {
    showMainWindow();
    return { ok: true };
  });

  ipcMain.handle("pet:recall", async () => {
    await recallPet(true);
    return { ok: true };
  });

  ipcMain.on("pet:set-ignore-mouse", (_event, ignore) => {
    if (!petWindow || petWindow.isDestroyed()) return;
    if (ignore) {
      petWindow.setIgnoreMouseEvents(true, { forward: true });
    } else {
      petWindow.setIgnoreMouseEvents(false);
    }
  });

  ipcMain.on("pet:set-hover", (_event, hovered) => {
    if (petFsm) {
      petFsm.setHover(Boolean(hovered));
    }
  });

  ipcMain.on("pet:set-talking", (_event, talking) => {
    if (petFsm) {
      petFsm.setTalking(Boolean(talking));
      emitFsmState(true);
    }
  });

  ipcMain.on("pet:drag-start", (_event, pos = {}) => {
    if (!petWindow || petWindow.isDestroyed() || !petFsm) return;
    const [winX, winY] = petWindow.getPosition();
    dragAnchor = {
      startScreenX: Number(pos.screenX) || 0,
      startScreenY: Number(pos.screenY) || 0,
      startWinX: winX,
      startWinY: winY,
    };
    petFsm.startDrag();
    emitFsmState(true);
  });

  ipcMain.on("pet:drag-move", (_event, pos = {}) => {
    if (!petWindow || petWindow.isDestroyed() || !petFsm || !dragAnchor) return;
    const dx = (Number(pos.screenX) || 0) - dragAnchor.startScreenX;
    const dy = (Number(pos.screenY) || 0) - dragAnchor.startScreenY;
    const clamped = petFsm.dragTo(
      dragAnchor.startWinX + dx,
      dragAnchor.startWinY + dy
    );
    petWindow.setPosition(Math.round(clamped.x), Math.round(clamped.y));
  });

  ipcMain.on("pet:drag-end", () => {
    dragAnchor = null;
    if (petFsm) {
      petFsm.endDrag();
      emitFsmState(true);
    }
  });
}

app.whenReady().then(async () => {
  loadConfig();
  registerIpcHandlers();

  tray = new Tray(createTrayPixelIcon());
  tray.setToolTip("re:spec Desktop Pet");
  updateTrayMenu();

  createMainWindow();
  const target = await loadMainTarget();

  if (
    target &&
    target.mode === "web" &&
    config.petPoppedOut &&
    config.activeNickname &&
    config.activePetId
  ) {
    await popOutPet(config.activeNickname, config.activePetId);
  }

  screen.on("display-metrics-changed", () => {
    if (petFsm) {
      petFsm.setBounds(getWorkAreaBounds());
      const pos = petFsm.getPos();
      if (petWindow && !petWindow.isDestroyed()) {
        petWindow.setPosition(Math.round(pos.x), Math.round(pos.y));
      }
    }
  });

  powerMonitor.on("lock-screen", () => {
    isScreenLocked = true;
  });
  powerMonitor.on("unlock-screen", () => {
    isScreenLocked = false;
  });

  console.log("[desktop] ready");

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
  stopFsmLoop();
  stopSse();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
