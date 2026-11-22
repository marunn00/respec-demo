// re:spec 데스크톱 펫 — 렌더러 로직
// qrcode 생성은 이 렌더러에서 수행(qrcode 패키지). 네트워크는 메인 프로세스 IPC 프록시 사용.
const { ipcRenderer } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const TIMEOUT_MS = 8000; // 컨트랙트: 요청 8초 초과 시 기본 문구
const MAX_HISTORY = 5; // 대화 영역 최근 4~5개
const DRAG_THRESHOLD = 4; // 이 픽셀 이상 움직이면 '드래그'로 판정(그 미만은 클릭)
const IDLE_BUBBLE = '오늘 목표 정해볼까? 🐾';
const FALLBACK_SLOW = '응답이 조금 늦네! 천천히 같이 하자 💪';
const FALLBACK_OFFLINE = '서버에 연결할 수 없어 😢 서버 상태를 확인하고 다시 시도해줄래?';
const SPRITE_DIR = path.resolve(__dirname, '../../web/public/assets'); // apps/web/public/assets — 컨트랙트 고정 파일명
const IDLE_SPRITE = path.join(SPRITE_DIR, 'pet_study_idle.png');
const TALK_SPRITE = path.join(SPRITE_DIR, 'pet_study_talk.png');

const $ = (id) => document.getElementById(id);

const el = {
  bubble: $('bubble'),
  dialog: $('dialog'),
  headUser: $('head-user'),
  headPoints: $('head-points'),
  btnQr: $('btn-qr'),
  btnCloseDialog: $('btn-close-dialog'),
  questText: $('quest-text'),
  btnComplete: $('btn-complete'),
  chat: $('chat'),
  chatForm: $('chat-form'),
  chatInput: $('chat-input'),
  netBanner: $('net-banner'),
  netText: $('net-text'),
  btnRetry: $('btn-retry'),
  pet: $('pet'),
  petImg: $('pet-img'),
  petFallback: $('pet-fallback'),
  entry: $('entry'),
  entryForm: $('entry-form'),
  entryInput: $('entry-input'),
  entryError: $('entry-error'),
  qrModal: $('qr-modal'),
  qrBox: $('qr-box'),
  qrFallback: $('qr-fallback'),
  qrUrl: $('qr-url'),
  btnQrClose: $('btn-qr-close'),
};

const state = {
  nickname: null,
  points: null,
  quests: [],
  history: [],
  busy: false,
  spriteMode: null, // 'idle' | 'talk' | null
  drag: null,
};

let baseUrl = '';

const petHttp = (method, path, body) => ipcRenderer.invoke('pet:http', { method, path, body });

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error('timeout');
      err.__timeout = true;
      reject(err);
    }, ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (err) => { clearTimeout(timer); reject(err); },
    );
  });
}

function consoleLog(...args) { console.log('[pet:ui]', ...args); }

/* ── 펫 스프라이트 (에셋 없으면 CSS 캐릭터) ───────────────── */
function setSprite(talking) {
  const mode = talking ? 'talk' : 'idle';
  state.spriteMode = mode;
  el.pet.classList.toggle('is-talking', Boolean(talking));
  const targetFile = talking ? TALK_SPRITE : IDLE_SPRITE;
  try {
    if (fs.existsSync(targetFile)) {
      el.petImg.src = 'file://' + targetFile;
      el.petImg.dataset.src = targetFile;
      el.petImg.hidden = false;
      el.petFallback.hidden = true;
      return;
    }
  } catch { /* noop */ }
  el.petImg.hidden = true;
  el.petFallback.hidden = false;
}

el.petImg.addEventListener('error', () => {
  el.petImg.hidden = true;
  el.petFallback.hidden = false;
  consoleLog('sprite load failed → CSS 임시 캐릭터 표시', el.petImg.dataset.src || '');
});
el.petImg.addEventListener('load', () => {
  el.petImg.hidden = false;
  el.petFallback.hidden = true;
});

/* ── 대화창 / 말풍선 ─────────────────────────────────────── */
function showBubble() {
  el.dialog.hidden = true;
  el.bubble.hidden = false;
  setSprite(false);
}

function openDialog() {
  if (!state.nickname) {
    el.bubble.hidden = true;
    el.entry.hidden = false;
    el.entryInput.focus();
    return;
  }
  el.entry.hidden = true;
  el.bubble.hidden = true;
  el.dialog.hidden = false;
  if (el.chat.children.length === 0) {
    addMessage('pet', '안녕! 오늘도 같이 열심히 공부해볼까? 🐾');
  }
  el.chat.scrollTop = el.chat.scrollHeight;
  setSprite(false);
}

function closeDialog() {
  el.dialog.hidden = true;
  if (state.nickname) el.bubble.hidden = false;
  setSprite(false);
}

function toggleDialog() {
  if (el.dialog.hidden) {
    openDialog();
  } else {
    closeDialog();
  }
}

el.btnCloseDialog.addEventListener('click', closeDialog);

el.pet.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 && event.pointerType === 'mouse') return;
  state.drag = { id: event.pointerId, x: event.screenX, y: event.screenY, moved: false };
  el.pet.classList.add('is-dragging');
  if (el.pet.setPointerCapture) el.pet.setPointerCapture(event.pointerId);
  event.preventDefault();
});

el.pet.addEventListener('pointermove', (event) => {
  const drag = state.drag;
  if (!drag || event.pointerId !== drag.id) return;
  const dx = event.screenX - drag.x;
  const dy = event.screenY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD) drag.moved = true;
  if (drag.moved) {
    drag.x = event.screenX;
    drag.y = event.screenY;
    ipcRenderer.send('pet:drag', dx, dy);
  }
});

function endDrag(event) {
  const drag = state.drag;
  if (!drag || event.pointerId !== drag.id) return;
  state.drag = null;
  el.pet.classList.remove('is-dragging');
  if (el.pet.hasPointerCapture && el.pet.hasPointerCapture(event.pointerId)) {
    el.pet.releasePointerCapture(event.pointerId);
  }
  if (!drag.moved) toggleDialog(); // 클릭 시 미니 대화창 열기/접기 토글
}
el.pet.addEventListener('pointerup', endDrag);
el.pet.addEventListener('pointercancel', endDrag);

/* ── 채팅 ──────────────────────────────────────────────── */
function addMessage(who, text) {
  const row = document.createElement('div');
  row.className = `msg msg--${who}`;
  row.textContent = text;
  el.chat.appendChild(row);
  while (el.chat.children.length > MAX_HISTORY) el.chat.removeChild(el.chat.firstChild);
  el.chat.scrollTop = el.chat.scrollHeight;
}

function renderErrorBubble(error) {
  const isTimeout = error === 'timeout' || error === '요청 시간 초과';
  addMessage('pet', isTimeout ? FALLBACK_SLOW : FALLBACK_OFFLINE);
  if (error && error !== 'timeout') consoleLog('request failed:', error);
}

async function sendMessage(rawText) {
  const text = String(rawText || '').trim();
  if (!state.nickname || state.busy || !text) return;
  addMessage('user', text);
  state.busy = true;
  el.chatInput.disabled = true;
  el.btnComplete.disabled = true;
  setSprite(true);
  let result = null;
  try {
    result = await withTimeout(petHttp('POST', '/api/pet/chat', { nickname: state.nickname, message: text }), TIMEOUT_MS);
  } catch (err) {
    result = { ok: false, error: err && err.__timeout ? 'timeout' : (err && err.message) || 'network error' };
  } finally {
    state.busy = false;
    el.chatInput.disabled = false;
    el.btnComplete.disabled = false;
  }
  if (result && result.ok) {
    addMessage('pet', String(result.reply == null ? '' : result.reply));
    if (typeof result.points === 'number') el.headPoints.textContent = `${result.points}P`;
    if (Array.isArray(result.quests)) { state.quests = result.quests; renderQuests(); }
  } else {
    renderErrorBubble(result && result.error);
  }
  setTimeout(() => { if (!state.busy) setSprite(false); }, 1500);
}

el.chatForm.addEventListener('submit', (event) => {
  event.preventDefault();
  sendMessage(el.chatInput.value);
  el.chatInput.value = '';
});

/* ── 목표 카드 / 완료 처리 ──────────────────────────────── */
function renderQuests() {
  const open = state.quests.find((q) => q && !q.isCompleted);
  if (open) {
    el.questText.textContent = String(open.title == null ? '목표' : open.title);
  } else if (state.quests.length) {
    el.questText.textContent = '오늘 목표는 모두 완료했어 🎉';
  } else {
    el.questText.textContent = '아직 목표가 없어 — 채팅으로 말해봐!';
  }
}

async function completeQuest() {
  if (!state.nickname || state.busy) return;
  state.busy = true;
  el.btnComplete.disabled = true;
  el.btnComplete.textContent = '처리 중…';
  let result = null;
  try {
    result = await withTimeout(petHttp('POST', '/api/quests/complete', { nickname: state.nickname }), TIMEOUT_MS);
  } catch (err) {
    result = { ok: false, error: err && err.__timeout ? 'timeout' : (err && err.message) || 'network error' };
  } finally {
    state.busy = false;
    el.btnComplete.disabled = false;
    el.btnComplete.textContent = '[완료 체크]';
  }
  if (result && result.ok) {
    if (result.alreadyCompleted) {
      addMessage('pet', '이미 완료된 목표야! 중복 지급은 안 돼~ 새 목표를 해볼래?');
    } else {
      const reward = typeof result.reward === 'number' ? `+${result.reward}P` : (typeof result.points === 'number' ? `현재 ${result.points}P` : '적립 완료!');
      addMessage('pet', `목표 완료! ${reward} 적립됐어 🎉`);
    }
    if (typeof result.points === 'number') el.headPoints.textContent = `${result.points}P`;
    await loadSession();
  } else {
    renderErrorBubble(result && result.error);
  }
}

el.btnComplete.addEventListener('click', () => { completeQuest(); });

/* ── 세션 로드 (users/enter) ───────────────────────────── */
function showNetBanner(error) {
  el.netText.textContent = `서버에 연결할 수 없어 (${error || '알 수 없는 오류'})`;
  el.netBanner.hidden = false;
  consoleLog('session load failed:', error || 'unknown');
}

async function loadSession() {
  if (!state.nickname) return true;
  let result = null;
  try {
    result = await withTimeout(petHttp('POST', '/api/users/enter', { nickname: state.nickname }), TIMEOUT_MS);
  } catch (err) {
    result = { ok: false, error: err && err.__timeout ? 'timeout' : (err && err.message) || 'network error' };
  }
  if (result && result.ok) {
    el.netBanner.hidden = true;
    const serverNickname = result.user && typeof result.user.nickname === 'string' ? result.user.nickname : state.nickname;
    state.nickname = serverNickname;
    el.headUser.textContent = serverNickname;
    const pts = result.user && typeof result.user.points === 'number' ? result.user.points : (typeof result.points === 'number' ? result.points : null);
    if (pts !== null) { state.points = pts; el.headPoints.textContent = `${pts}P`; }
    state.quests = Array.isArray(result.quests) ? result.quests : [];
    renderQuests();
    consoleLog('session ok:', serverNickname, 'points =', state.points);
    return true;
  }
  showNetBanner(result && result.error);
  return false;
}

el.btnRetry.addEventListener('click', () => { loadSession(); });

/* ── 닉네임 입장 (최초 1회, 이후 로컬 저장 재사용) ─────────── */
function setEntryError(message) {
  el.entryError.textContent = message || '';
  el.entryError.hidden = !message;
}

el.entryForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const nickname = el.entryInput.value.trim();
  if (!nickname) { setEntryError('닉네임을 입력해줘'); return; }
  if (nickname.length > 20) { setEntryError('닉네임은 20자 이내로 입력해줘'); return; }
  if (/[\u0000-\u001f\u007f]/.test(nickname)) { setEntryError('사용할 수 없는 문자가 포함되어 있어'); return; }
  setEntryError('');
  const saved = await ipcRenderer.invoke('pet:state:save', nickname);
  if (!saved || (!saved.ok && saved !== nickname)) {
    setEntryError((saved && saved.error) || '닉네임을 저장하지 못했어');
    return;
  }
  state.nickname = nickname;
  el.headUser.textContent = nickname;
  el.entry.hidden = true;
  el.bubble.hidden = false;
  consoleLog('nickname accepted & saved:', nickname);
  await loadSession();
});

/* ── QR 연결 (qrcode 패키지, 렌더러에서 생성) ───────────── */
function openQr() {
  if (!state.nickname) { openDialog(); return; }
  const url = `${baseUrl}/room/${encodeURIComponent(state.nickname)}`;
  el.qrUrl.textContent = `${baseUrl}/room/${state.nickname}`;
  el.qrBox.hidden = false;
  el.qrFallback.hidden = true;
  el.qrBox.textContent = '';
  (async () => {
    try {
      // eslint-disable-next-line global-require
      const QRCode = require('qrcode');
      const svg = await QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, width: 220, height: 220 });
      el.qrBox.innerHTML = svg;
      consoleLog('qr rendered for', url);
    } catch (err) {
      consoleLog('qrcode 생성 실패:', err && err.message);
      el.qrBox.hidden = true;
      el.qrFallback.hidden = false;
      el.qrFallback.textContent = `QR을 생성할 수 없어. 주소를 직접 열어줘: ${baseUrl}/room/${state.nickname}`;
    }
  })();
  el.qrModal.hidden = false;
}

function closeQr() { el.qrModal.hidden = true; }

el.btnQr.addEventListener('click', openQr);
el.btnQrClose.addEventListener('click', closeQr);
el.qrModal.addEventListener('click', (e) => {
  if (e.target.hasAttribute('data-close') || e.target === el.qrModal) closeQr();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!el.qrModal.hidden) {
      closeQr();
    } else if (!el.dialog.hidden) {
      closeDialog();
    }
  }
});

/* ── 부트스트랩 ─────────────────────────────────────────── */
(async function init() {
  setSprite(false);
  try {
    const config = await ipcRenderer.invoke('pet:config');
    baseUrl = config.baseUrl || `http://${config.host}:${config.port}`;
    consoleLog('config:', baseUrl);
  } catch (err) {
    consoleLog('config 실패:', err && err.message);
  }
  const saved = await ipcRenderer.invoke('pet:state:load');
  if (saved && saved.nickname) {
    state.nickname = saved.nickname;
    el.headUser.textContent = saved.nickname;
    el.entry.hidden = true;
    el.bubble.hidden = false;
    await loadSession();
  } else {
    el.bubble.hidden = true;
    el.entry.hidden = false;
    el.entryInput.focus();
  }
})().catch((err) => {
  consoleLog('init 실패:', err && err.message);
});
