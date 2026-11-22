'use strict';

// re:spec (리스펙) — MacBook 투명 2D 공부펫, Electron 메인 프로세스.
//
// 역할:
//  - 투명·프레임 없음·그림자 없음·항상 최상단 창(320x380) 생성
//  - macOS: setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
//  - 메인 프로세스 타이머로 FSM 틱 실행 및 창 자율 이동 (workArea 내 클램프)
//  - 마우스 클릭 투과 (setIgnoreMouseEvents) 제어
//  - 절전/화면 잠금 시 FSM 및 이동 일시정지 (powerMonitor)
//  - 렌더러에 서버 설정(PUBLIC_HOST/PORT) 전달 + IPC 제공
//    · pet:http        → 서버 API 프록시 (8초 타임아웃)
//    · pet:state       → 닉네임 로컬 저장 (userData/pet-state.json)
//    · pet:drag        → 펫 몸체 드래그
//    · pet:fsm-event   → 렌더러 FSM 이벤트 수신
//    · pet:mouse-ignore → 마우스 클릭 투과 여부 토글

const { app, BrowserWindow, ipcMain, screen, powerMonitor } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { createFsm } = require('./fsm.js');

const WINDOW_OPTIONS = Object.freeze({
  width: 320,
  height: 380,
  transparent: true,
  frame: false,
  hasShadow: false,
  alwaysOnTop: true,
  backgroundColor: '#00000000',
  resizable: false,
});

const DEFAULT_HOST = 'localhost';
const DEFAULT_PORT = 3000;
const HTTP_TIMEOUT_MS = 8000; // 응답 지연 대비 기본 문구 기준
const MAX_NICKNAME_LEN = 20;
const DRAG_KEEP_VISIBLE = 32; // 드래그 시 화면 밖으로 완전히 나가지 않도록 남길 px

const SERVER = readServerConfig();
const baseUrl = () => SERVER.baseUrl;
const log = (...args) => console.log('[pet]', ...args);

let petWindow = null;
let fsm = null;
let moveTimer = null;
let isScreenLocked = false;

function readServerConfig() {
  try {
    const envPath = path.resolve(__dirname, '../../.env');
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8');
      for (const line of content.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const [k, ...v] = trimmed.split('=');
        if (k && v.length) {
          const key = k.trim();
          const val = v.join('=').trim().replace(/^["']|["']$/g, '');
          if (!process.env[key]) process.env[key] = val;
        }
      }
    }
  } catch { /* ignore */ }

  const host = (process.env.PUBLIC_HOST || '').trim() || DEFAULT_HOST;
  const rawPort = (process.env.PORT || '').trim() || String(DEFAULT_PORT);
  const port = /^\d+$/.test(rawPort) ? Number(rawPort) : DEFAULT_PORT;
  return { host, port, baseUrl: buildBaseUrl(host, port) };
}

function buildBaseUrl(host, port) {
  if (!/^https?:\/\//i.test(host)) return `http://${host}:${port}`;
  try {
    const url = new URL(host);
    if (!url.port) url.port = String(port);
    return url.origin;
  } catch {
    return host;
  }
}

function stateFilePath() {
  return path.join(app.getPath('userData'), 'pet-state.json');
}

function loadNickname() {
  try {
    const parsed = JSON.parse(fs.readFileSync(stateFilePath(), 'utf8'));
    const nickname = parsed && typeof parsed.nickname === 'string' ? parsed.nickname.trim() : '';
    return nickname ? nickname.slice(0, MAX_NICKNAME_LEN) : null;
  } catch {
    return null; // 파일 없음/파손 → 최초 실행 취급
  }
}

function saveNickname(nickname) {
  const clean = String(nickname == null ? '' : nickname).trim().replace(/\s+/g, ' ').slice(0, MAX_NICKNAME_LEN);
  if (!clean) throw new Error('닉네임이 비어 있어요');
  fs.mkdirSync(path.dirname(stateFilePath()), { recursive: true });
  fs.writeFileSync(stateFilePath(), JSON.stringify({ nickname: clean, updatedAt: new Date().toISOString() }, null, 2));
  return clean;
}

// 드래그가 보조 디스플레이 밖으로 완전히 나가지 않도록 디스플레이 합집합 기준으로 클램프
function clampToDisplays(bounds) {
  const displays = screen.getAllDisplays();
  if (!displays.length) return bounds;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const d of displays) {
    minX = Math.min(minX, d.bounds.x);
    minY = Math.min(minY, d.bounds.y);
    maxX = Math.max(maxX, d.bounds.x + d.bounds.width);
    maxY = Math.max(maxY, d.bounds.y + d.bounds.height);
  }
  const x = Math.round(Math.min(Math.max(bounds.x, minX - bounds.width + DRAG_KEEP_VISIBLE), maxX - DRAG_KEEP_VISIBLE));
  const y = Math.round(Math.min(Math.max(bounds.y, minY - bounds.height + DRAG_KEEP_VISIBLE), maxY - DRAG_KEEP_VISIBLE));
  return { x, y, width: bounds.width, height: bounds.height };
}

function startFsmLoop(win) {
  if (moveTimer) clearInterval(moveTimer);
  moveTimer = setInterval(() => {
    if (!win || win.isDestroyed() || isScreenLocked) return;
    try {
      const bounds = win.getBounds();
      const currentPoint = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      const display = screen.getDisplayNearestPoint(currentPoint);
      const { workArea } = display;
      const minX = workArea.x;
      const maxX = workArea.x + workArea.width - bounds.width;

      if (fsm) {
        fsm.setBounds({ minX, maxX });
        const res = fsm.tick(100);

        if (res.dx !== 0) {
          const targetX = bounds.x + Math.round(res.dx);
          const newX = Math.round(Math.min(Math.max(targetX, minX), maxX));
          if (newX !== bounds.x) {
            log('window move:', { fromX: bounds.x, toX: newX, dx: newX - bounds.x, state: res.state, flip: res.flip });
            win.setBounds({ x: newX, y: bounds.y, width: bounds.width, height: bounds.height });
          }
        }

        if (!win.isDestroyed()) {
          win.webContents.send('pet:fsm-update', { state: res.state, flip: res.flip, dx: res.dx });
        }
      }
    } catch (err) {
      log('fsm loop err:', err.message);
    }
  }, 100);
}

function createPetWindow() {
  let initialX = undefined;
  let initialY = undefined;
  let primaryBounds = { minX: 0, maxX: 1000, x: 0 };

  try {
    const primaryDisplay = screen.getPrimaryDisplay();
    const { workArea } = primaryDisplay;
    initialX = Math.round(workArea.x + workArea.width - WINDOW_OPTIONS.width - 24);
    initialY = Math.round(workArea.y + workArea.height - WINDOW_OPTIONS.height - 24);
    primaryBounds = {
      minX: workArea.x,
      maxX: workArea.x + workArea.width - WINDOW_OPTIONS.width,
      x: initialX,
    };
  } catch { /* noop */ }

  const win = new BrowserWindow({
    ...WINDOW_OPTIONS,
    ...(Number.isFinite(initialX) && Number.isFinite(initialY) ? { x: initialX, y: initialY } : {}),
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      sandbox: false,
    },
  });

  if (process.platform === 'darwin') {
    try {
      if (typeof win.setVisibleOnAllWorkspaces === 'function') {
        win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
        log('window: setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }) 적용됨');
      } else {
        log('window: setVisibleOnAllWorkspaces 미지원 플랫폼');
      }
    } catch (err) {
      log('window: setVisibleOnAllWorkspaces 실패', err.message);
    }
    try {
      win.setAlwaysOnTop(true, 'floating');
    } catch (err) {
      log('window: setAlwaysOnTop floating 실패', err.message);
    }
  }

  // 투명 배경 영역 마우스 투과 기본 활성화 (렌더러 히트박스에서 해제)
  try {
    win.setIgnoreMouseEvents(true, { forward: true });
  } catch (err) {
    log('window: setIgnoreMouseEvents 실패', err.message);
  }

  // FSM 인스턴스 생성 및 메인 이동 타이머 기동
  const quickMove = process.env.PET_QUICK_MOVE === '1';
  fsm = createFsm({
    bounds: primaryBounds,
    initialIdleMs: quickMove ? 1000 : undefined,
    forceFirstWalk: quickMove,
  });
  startFsmLoop(win);

  logWindowVerification(win);
  win.webContents.on('did-finish-load', () => {
    logWindowVerification(win);
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  return win;
}

// 코드상 창 옵션 적용값을 로그로 남겨 실행 검증에 쓴다(스크린샷이 어려우면 이 로그가 증거).
function logWindowVerification(win) {
  let background = 'unavailable';
  let alwaysOnTop = 'unavailable';
  let visibleOnAllWorkspaces = 'unavailable';
  try {
    const color = win.getBackgroundColor();
    background = typeof color.hexString === 'string' ? color.hexString : String(color);
  } catch { /* noop */ }
  try { alwaysOnTop = win.isAlwaysOnTop(); } catch { /* noop */ }
  try { visibleOnAllWorkspaces = win.isVisibleOnAllWorkspaces(); } catch { /* noop */ }
  console.log('[pet] window ready —', JSON.stringify({
    size: win.getBounds(),
    transparent: WINDOW_OPTIONS.transparent,
    frame: false,
    hasShadow: false,
    alwaysOnTop: WINDOW_OPTIONS.alwaysOnTop,
    visibleOnAllWorkspaces: process.platform === 'darwin' ? true : 'n/a(macOS 전용)',
    backgroundColor: background,
    isAlwaysOnTop: alwaysOnTop,
    isVisibleOnAllWorkspaces: visibleOnAllWorkspaces,
    url: win.webContents.getURL(),
  }));
}

// 렌더러 → 메인: 서버 설정 전달
ipcMain.handle('pet:config', () => ({ host: SERVER.host, port: SERVER.port, baseUrl: SERVER.baseUrl }));

// ── IPC: pet:http (서버 API 프록시, 8초 타임아웃) ────────────────────────────
ipcMain.handle('pet:http', async (_event, { method = 'GET', path: reqPath = '', body } = {}) => {
  if (typeof reqPath !== 'string' || !reqPath.startsWith('/api/')) {
    return { ok: false, error: '허용되지 않은 경로' };
  }
  try {
    const res = await fetch(baseUrl() + reqPath, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* 비 JSON 응답은 data null */ }
    if (!res.ok) return { ok: false, error: (data && data.error) || `HTTP ${res.status}`, data };
    if (data && typeof data.ok === 'boolean') return data;
    return { ok: false, error: '잘못된 응답 형식', data };
  } catch (err) {
    if (err && (err.name === 'TimeoutError' || err.code === 'ETIMEDOUT')) {
      return { ok: false, error: 'timeout' };
    }
    return { ok: false, error: `네트워크 오류: ${err && err.message ? err.message : '알 수 없음'}` };
  }
});

// 닉네임 로컬 저장 (userData/pet-state.json)
ipcMain.handle('pet:state:load', () => ({ nickname: loadNickname() }));
ipcMain.handle('pet:state:save', (_event, nickname) => {
  try {
    const clean = typeof nickname === 'string' ? nickname.trim().slice(0, MAX_NICKNAME_LEN) : '';
    if (!clean) return { ok: false, error: '빈 닉네임' };
    const saved = saveNickname(clean);
    return { ok: true, nickname: saved };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : '저장 실패' };
  }
});

// 렌더러 → 메인: 펫 드래그(창 이동). 화면 픽셀 1:1 증분
ipcMain.on('pet:drag', (_event, dx, dy) => {
  const win = petWindow;
  if (!win || win.isDestroyed() || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
  if (dx === 0 && dy === 0) return;
  const bounds = win.getBounds();
  const clamped = clampToDisplays({ x: bounds.x + Math.round(dx), y: bounds.y + Math.round(dy), width: bounds.width, height: bounds.height });
  win.setBounds(clamped);
  if (fsm) {
    fsm.setX(clamped.x);
    fsm.on('userinput');
  }
});

// 렌더러 → 메인: 마우스 투과 제어 (setIgnoreMouseEvents)
ipcMain.on('pet:mouse-ignore', (_event, ignore) => {
  if (!petWindow || petWindow.isDestroyed()) return;
  try {
    petWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
  } catch { /* noop */ }
});

// 렌더러 → 메인: FSM 이벤트 전달
ipcMain.on('pet:fsm-event', (_event, eventName) => {
  if (fsm && typeof fsm.on === 'function') {
    fsm.on(eventName);
  }
});

// 시스템 절전 및 화면 잠금 감지 (powerMonitor)
if (powerMonitor) {
  powerMonitor.on('lock-screen', () => {
    isScreenLocked = true;
    log('power: screen locked — movement paused');
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.webContents.send('pet:power', 'paused');
    }
  });

  powerMonitor.on('unlock-screen', () => {
    isScreenLocked = false;
    log('power: screen unlocked — movement resumed');
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.webContents.send('pet:power', 'resumed');
    }
  });
}

app.on('second-instance', () => {
  if (petWindow && !petWindow.isDestroyed()) {
    if (petWindow.isMinimized()) petWindow.restore();
    petWindow.focus();
  }
});

app.on('window-all-closed', () => {
  if (moveTimer) clearInterval(moveTimer);
  app.quit();
});

app.on('before-quit', () => {
  if (moveTimer) clearInterval(moveTimer);
  log('app: 종료');
});

app.whenReady().then(() => {
  if (!app.requestSingleInstanceLock()) {
    log('app: 이미 실행 중 — 두 번째 인스턴스 종료');
    app.quit();
    return;
  }
  petWindow = createPetWindow();
  log('app: 준비 완료 — 펫 창 표시');
}).catch((err) => {
  log('app: 시작 실패', err);
  app.exit(1);
});
