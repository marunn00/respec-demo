// re:spec 데스크톱 펫 — 렌더러 로직
// 7대 행동 FSM 연동, CSS steps() 가로 스트립 스프라이트 재생, 목표 전환 및 오늘의 할 일 패널
const { ipcRenderer } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const TIMEOUT_MS = 8000; // 컨트랙트: 요청 8초 초과 시 기본 문구
const MAX_HISTORY = 5; // 대화 영역 최근 4~5개
const DRAG_THRESHOLD = 4; // 이 픽셀 이상 움직이면 '드래그'로 판정(그 미만은 클릭)
const IDLE_BUBBLE = '오늘 목표 정해볼까? 🐾';
const FALLBACK_SLOW = '응답이 조금 늦네! 천천히 같이 하자 💪';
const FALLBACK_OFFLINE = '서버에 연결할 수 없어 😢 서버 상태를 확인하고 다시 시도해줄래?';
const SPRITE_DIR = path.resolve(__dirname, '../../web/public/assets'); // apps/web/public/assets

const $ = (id) => document.getElementById(id);

const el = {
  bubble: $('bubble'),
  dialog: $('dialog'),
  headUser: $('head-user'),
  headPoints: $('head-points'),
  btnQr: $('btn-qr'),
  btnCloseDialog: $('btn-close-dialog'),
  goalSelect: $('goal-select'),
  tasksSummary: $('tasks-summary'),
  tasksList: $('tasks-list'),
  chat: $('chat'),
  chatForm: $('chat-form'),
  chatInput: $('chat-input'),
  netBanner: $('net-banner'),
  netText: $('net-text'),
  btnRetry: $('btn-retry'),
  pet: $('pet'),
  petSprite: $('pet-sprite'),
  petFallback: $('pet-fallback'),
  entry: $('entry'),
  entryForm: $('entry-form'),
  entryInput: $('entry-input'),
  entryBirthYear: $('entry-birth-year'),
  entryError: $('entry-error'),
  qrModal: $('qr-modal'),
  qrBox: $('qr-box'),
  qrFallback: $('qr-fallback'),
  qrUrl: $('qr-url'),
  btnQrClose: $('btn-qr-close'),
};

const state = {
  nickname: null,
  birthYear: null,
  points: 0,
  activeGoalId: null,
  goals: [],
  tasks: [],
  petSpecies: 'cat', // cat | dog | owl | rabbit
  fsmState: 'IDLE',
  fsmFlip: false,
  busy: false,
  drag: null,
};

let baseUrl = '';
let bubbleTimer = null;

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

/* ── 스프라이트 애니메이션 (순수 CSS steps() 가로 스트립) ────── */
function updateSpriteDisplay() {
  let stateName = 'idle';
  if (state.busy) {
    stateName = 'talk';
  } else if (state.fsmState === 'WALK') {
    stateName = 'walk';
  } else if (state.fsmState === 'REST') {
    stateName = 'rest';
  } else if (state.fsmState === 'CELEBRATE') {
    stateName = 'celebrate';
  } else {
    stateName = 'idle';
  }

  const species = state.petSpecies || 'cat';
  const frames = (stateName === 'walk' || stateName === 'celebrate') ? 4 : 2;
  const spriteFile = `pet_${species}_${stateName}.png`;
  const spritePath = path.join(SPRITE_DIR, spriteFile);

  el.pet.classList.toggle('is-flipped', Boolean(state.fsmFlip));

  try {
    if (fs.existsSync(spritePath)) {
      el.petSprite.style.backgroundImage = `url('file://${spritePath}')`;
      el.petSprite.className = `pet__sprite pet-anim-${frames}`;
      el.petSprite.hidden = false;
      el.petFallback.hidden = true;
      return;
    }
  } catch (err) {
    consoleLog('sprite load error:', err.message);
  }

  // 에셋 없을 경우 CSS 폴백 캐릭터 표시
  el.petSprite.hidden = true;
  el.petFallback.hidden = false;
}

// 메인 프로세스 FSM 상태 업데이트 수신
ipcRenderer.on('pet:fsm-update', (_event, { state: fsmState, flip: fsmFlip }) => {
  state.fsmState = fsmState;
  state.fsmFlip = fsmFlip;
  updateSpriteDisplay();
});

/* ── 마우스 클릭 투과 & 히트박스 이벤트 ──────────────────── */
const interactiveElements = [el.pet, el.dialog, el.entry, el.qrModal, el.bubble, el.netBanner];

interactiveElements.forEach((element) => {
  if (!element) return;
  element.addEventListener('mouseenter', () => {
    ipcRenderer.send('pet:mouse-ignore', false); // 마우스 클릭 수신
    ipcRenderer.send('pet:fsm-event', 'mouseenter');
  });
  element.addEventListener('mouseleave', () => {
    ipcRenderer.send('pet:mouse-ignore', true);  // 마우스 클릭 투과
    ipcRenderer.send('pet:fsm-event', 'mouseleave');
  });
});

/* ── 말풍선 표시 ───────────────────────────────────────── */
function showTempBubble(text, durationMs = 3500) {
  el.bubble.textContent = text;
  el.bubble.hidden = false;
  if (bubbleTimer) clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => {
    if (el.dialog.hidden && state.nickname) {
      el.bubble.textContent = IDLE_BUBBLE;
      el.bubble.hidden = false;
    }
  }, durationMs);
}

/* ── 대화창 열기 / 접기 ─────────────────────────────────── */
function openDialog() {
  ipcRenderer.send('pet:fsm-event', 'dialogopen');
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
    addMessage('pet', '안녕! 오늘도 같이 열심히 달려볼까? 🐾');
  }
  el.chat.scrollTop = el.chat.scrollHeight;
  updateSpriteDisplay();
}

function closeDialog() {
  ipcRenderer.send('pet:fsm-event', 'dialogclose');
  el.dialog.hidden = true;
  if (state.nickname) el.bubble.hidden = false;
  updateSpriteDisplay();
}

function toggleDialog() {
  if (el.dialog.hidden) {
    openDialog();
  } else {
    closeDialog();
  }
}

el.btnCloseDialog.addEventListener('click', closeDialog);

/* ── 펫 몸체 드래그 / 클릭 판정 ────────────────────────── */
el.pet.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 && event.pointerType === 'mouse') return;
  state.drag = { id: event.pointerId, x: event.screenX, y: event.screenY, moved: false };
  el.pet.classList.add('is-dragging');
  ipcRenderer.send('pet:fsm-event', 'dragstart');
  if (el.pet.setPointerCapture) el.pet.setPointerCapture(event.pointerId);
  event.preventDefault();
});

el.pet.addEventListener('pointermove', (event) => {
  const drag = state.drag;
  if (!drag || event.pointerId !== drag.id) return;
  const dx = event.screenX - drag.x;
  const dy = event.screenY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD) {
    drag.moved = true;
  }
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
  ipcRenderer.send('pet:fsm-event', 'dragend');
  if (el.pet.hasPointerCapture && el.pet.hasPointerCapture(event.pointerId)) {
    el.pet.releasePointerCapture(event.pointerId);
  }
  if (!drag.moved) toggleDialog(); // 클릭 판정: 미니 대화창 토글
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
  ipcRenderer.send('pet:fsm-event', 'userinput');
  addMessage('user', text);
  state.busy = true;
  el.chatInput.disabled = true;
  updateSpriteDisplay();

  let result = null;
  try {
    const payload = { nickname: state.nickname, message: text };
    if (state.activeGoalId) payload.goalId = state.activeGoalId;
    result = await withTimeout(petHttp('POST', '/api/pet/chat', payload), TIMEOUT_MS);
  } catch (err) {
    result = { ok: false, error: err && err.__timeout ? 'timeout' : (err && err.message) || 'network error' };
  } finally {
    state.busy = false;
    el.chatInput.disabled = false;
    updateSpriteDisplay();
  }

  if (result && result.ok) {
    addMessage('pet', String(result.reply == null ? '' : result.reply));
    if (typeof result.points === 'number') {
      state.points = result.points;
      el.headPoints.textContent = `${result.points}P`;
    }
  } else {
    renderErrorBubble(result && result.error);
  }
}

el.chatForm.addEventListener('submit', (event) => {
  event.preventDefault();
  sendMessage(el.chatInput.value);
  el.chatInput.value = '';
});

/* ── 목표 전환 (GET /api/goals, POST /api/goals/active) ── */
async function loadGoals() {
  if (!state.nickname) return;
  let res = null;
  try {
    res = await withTimeout(petHttp('GET', `/api/goals?nickname=${encodeURIComponent(state.nickname)}`), TIMEOUT_MS);
  } catch { /* noop */ }

  if (res && res.ok && Array.isArray(res.goals)) {
    state.goals = res.goals;
    el.goalSelect.innerHTML = '';
    if (res.goals.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = '목표 없음';
      el.goalSelect.appendChild(opt);
    } else {
      res.goals.forEach((g) => {
        const opt = document.createElement('option');
        opt.value = String(g.id);
        opt.textContent = `${g.petName || g.title} (${g.title})`;
        if (g.id === state.activeGoalId) opt.selected = true;
        el.goalSelect.appendChild(opt);
      });
      // 활성 목표에 맞는 펫 종 설정
      const current = res.goals.find((g) => g.id === state.activeGoalId) || res.goals[0];
      if (current) {
        state.activeGoalId = current.id;
        state.petSpecies = current.petSpecies || 'cat';
        el.goalSelect.value = String(current.id);
      }
    }
    updateSpriteDisplay();
  }
}

el.goalSelect.addEventListener('change', async () => {
  const selectedGoalId = Number(el.goalSelect.value);
  if (!selectedGoalId || selectedGoalId === state.activeGoalId) return;
  ipcRenderer.send('pet:fsm-event', 'userinput');

  const res = await petHttp('POST', '/api/goals/active', {
    nickname: state.nickname,
    goalId: selectedGoalId,
  });

  if (res && res.ok) {
    state.activeGoalId = selectedGoalId;
    const targetGoal = state.goals.find((g) => g.id === selectedGoalId);
    if (targetGoal) {
      state.petSpecies = targetGoal.petSpecies || 'cat';
      updateSpriteDisplay();
      showTempBubble(`${targetGoal.petName || targetGoal.title} (으)로 전환했어! 🐾`);
    }
    await loadTasks();
  }
});

/* ── 오늘의 할 일 (GET /api/tasks, POST /api/tasks/complete) ── */
async function loadTasks() {
  if (!state.nickname) return;
  let res = null;
  try {
    const goalParam = state.activeGoalId ? `&goalId=${state.activeGoalId}` : '';
    res = await withTimeout(petHttp('GET', `/api/tasks?nickname=${encodeURIComponent(state.nickname)}${goalParam}`), TIMEOUT_MS);
  } catch { /* noop */ }

  if (res && res.ok && Array.isArray(res.tasks)) {
    state.tasks = res.tasks;
    const done = res.summary ? res.summary.done : state.tasks.filter((t) => t.status === 'done').length;
    const total = res.summary ? res.summary.total : state.tasks.length;
    el.tasksSummary.textContent = `${done}/${total}`;

    el.tasksList.innerHTML = '';
    if (state.tasks.length === 0) {
      const emptyDiv = document.createElement('div');
      emptyDiv.className = 'tasks-empty';
      emptyDiv.textContent = '오늘 할 일이 아직 없어 🌱';
      el.tasksList.appendChild(emptyDiv);
      return;
    }

    state.tasks.forEach((task) => {
      const row = document.createElement('div');
      row.className = 'task-item';

      const titleSpan = document.createElement('span');
      titleSpan.className = 'task-item__title';
      titleSpan.textContent = task.title;
      titleSpan.title = task.title;

      const pointsSpan = document.createElement('span');
      pointsSpan.className = 'task-item__points';
      pointsSpan.textContent = `+${task.points}P`;

      const completeBtn = document.createElement('button');
      completeBtn.type = 'button';
      completeBtn.className = `btn btn--task-check ${task.status === 'done' ? 'is-done' : ''}`;
      completeBtn.textContent = task.status === 'done' ? '✓ 완료' : '완료';
      completeBtn.disabled = task.status === 'done';

      if (task.status !== 'done') {
        completeBtn.addEventListener('click', () => completeTask(task.id));
      }

      row.appendChild(titleSpan);
      row.appendChild(pointsSpan);
      row.appendChild(completeBtn);
      el.tasksList.appendChild(row);
    });
  }
}

async function completeTask(taskId) {
  if (!state.nickname || state.busy) return;
  state.busy = true;
  ipcRenderer.send('pet:fsm-event', 'userinput');

  let result = null;
  try {
    result = await withTimeout(
      petHttp('POST', '/api/tasks/complete', { nickname: state.nickname, taskId }),
      TIMEOUT_MS
    );
  } catch (err) {
    result = { ok: false, error: err && err.__timeout ? 'timeout' : (err && err.message) || 'network error' };
  } finally {
    state.busy = false;
  }

  if (result && result.ok) {
    if (result.alreadyCompleted) {
      showTempBubble('이미 완료된 할 일이야! 👏');
      addMessage('pet', '이미 완료된 할 일이야! 중복 지급은 안 돼~');
    } else {
      const reward = typeof result.reward === 'number' ? `+${result.reward}P` : (typeof result.points === 'number' ? `현재 ${result.points}P` : '적립 완료!');
      showTempBubble(`할 일 완료! ${reward} 🎉`);
      addMessage('pet', `할 일 완료! ${reward} 적립됐어 🎉`);
      ipcRenderer.send('pet:fsm-event', 'taskcompleted');
    }
    if (typeof result.points === 'number') {
      state.points = result.points;
      el.headPoints.textContent = `${result.points}P`;
    }
    await loadSession();
    await loadTasks();
  } else {
    renderErrorBubble(result && result.error);
  }
}

/* ── 세션 로드 (users/enter, room/[nickname]) ───────────── */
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
    if (pts !== null) {
      state.points = pts;
      el.headPoints.textContent = `${pts}P`;
    }

    state.activeGoalId = result.activeGoalId || (result.user && result.user.activeGoalId) || null;

    // 방 정보에서 활성 펫 종 조회 (GET /api/room/[nickname])
    try {
      const roomRes = await petHttp('GET', `/api/room/${encodeURIComponent(state.nickname)}`);
      if (roomRes && roomRes.ok && Array.isArray(roomRes.pets) && roomRes.pets.length) {
        const activePet = roomRes.pets.find((p) => p.goalId === state.activeGoalId) || roomRes.pets[0];
        if (activePet && activePet.petSpecies) {
          state.petSpecies = activePet.petSpecies;
        }
      }
    } catch { /* noop */ }

    await loadGoals();
    await loadTasks();
    updateSpriteDisplay();
    consoleLog('session ok:', serverNickname, 'points =', state.points, 'species =', state.petSpecies);
    return true;
  }

  showNetBanner(result && result.error);
  return false;
}

el.btnRetry.addEventListener('click', () => { loadSession(); });

/* ── 닉네임 & 출생연도 입장 (설계 12.1절: 연령 확인) ────────── */
function setEntryError(message) {
  el.entryError.textContent = message || '';
  el.entryError.hidden = !message;
}

el.entryForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const nickname = el.entryInput.value.trim();
  const birthYearStr = el.entryBirthYear.value.trim();

  if (!nickname) { setEntryError('닉네임을 입력해줘'); return; }
  if (nickname.length > 20) { setEntryError('닉네임은 20자 이내로 입력해줘'); return; }
  if (/[\u0000-\u001f\u007f]/.test(nickname)) { setEntryError('사용할 수 없는 문자가 포함되어 있어'); return; }
  if (!birthYearStr) { setEntryError('출생연도를 입력해줘 (예: 2000)'); return; }

  const birthYear = Number(birthYearStr);
  const currentYear = new Date().getFullYear();
  if (!Number.isFinite(birthYear) || birthYear < 1900 || birthYear > currentYear) {
    setEntryError('올바른 출생연도를 입력해줘');
    return;
  }
  if (currentYear - birthYear < 14) {
    setEntryError('만 14세 이상만 이용할 수 있어 😢');
    return;
  }

  setEntryError('');
  ipcRenderer.send('pet:fsm-event', 'userinput');

  // 서버에 닉네임 및 연령 확인 요청
  let enterRes = null;
  try {
    enterRes = await withTimeout(petHttp('POST', '/api/users/enter', { nickname, birthYear }), TIMEOUT_MS);
  } catch (err) {
    enterRes = { ok: false, error: err && err.message };
  }

  if (!enterRes || !enterRes.ok) {
    if (enterRes && enterRes.error === 'under_age') {
      setEntryError('만 14세 이상만 이용할 수 있어 😢');
      return;
    }
    if (enterRes && enterRes.error === 'birthyear_required') {
      setEntryError('출생연도를 입력해줘');
      return;
    }
    setEntryError((enterRes && enterRes.error) || '입장에 실패했어');
    return;
  }

  const saved = await ipcRenderer.invoke('pet:state:save', nickname);
  if (!saved || (!saved.ok && saved !== nickname)) {
    setEntryError((saved && saved.error) || '닉네임을 저장하지 못했어');
    return;
  }

  state.nickname = nickname;
  state.birthYear = birthYear;
  el.headUser.textContent = nickname;
  el.entry.hidden = true;
  el.bubble.hidden = false;
  consoleLog('nickname accepted & saved:', nickname, 'birthYear =', birthYear);
  await loadSession();
});

/* ── QR 연결 ────────────────────────────────────────────── */
function openQr() {
  if (!state.nickname) { openDialog(); return; }
  ipcRenderer.send('pet:fsm-event', 'userinput');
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
  updateSpriteDisplay();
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
