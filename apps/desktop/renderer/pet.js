import {
  composePetFrame,
  getAnimationFrameCount,
  GRID_SIZE,
} from "./vendor/pixel-engine.mjs";
import {
  createBubbleController,
  extractProactiveMessage,
  filterPendingTasks,
  shouldResetBubbleOnDataUpdate,
} from "./pet-helpers.mjs";

const DEFAULT_GENOME = {
  species: "fox",
  formStage: 1,
  paletteId: "default",
  rarity: "common",
  traits: {
    headGear: "none",
    tailBack: "tail_1",
    auraWing: "none",
    eyes: "default",
    effect: "none",
  },
  archetype: "companion",
};
const DEFAULT_WEARABLES = { head: null, face: null, back: null };

const petBubbleEl = document.getElementById("pet-bubble");
const petNameEl = document.getElementById("pet-name");
const petLevelEl = document.getElementById("pet-level");
const bubbleMessageEl = document.getElementById("bubble-message");
const taskListEl = document.getElementById("task-list");
const chatFormEl = document.getElementById("chat-form");
const chatInputEl = document.getElementById("chat-input");
const chatSendBtn = document.getElementById("chat-send-btn");
const openMainBtn = document.getElementById("open-main-btn");
const recallBtn = document.getElementById("recall-btn");
const closeBubbleBtn = document.getElementById("close-bubble-btn");
const petHitboxEl = document.getElementById("pet-hitbox");
const celebrateFxEl = document.getElementById("celebrate-fx");
const sleepFxEl = document.getElementById("sleep-fx");
const petCanvas = document.getElementById("pet-canvas");
const petCtx = petCanvas.getContext("2d");

const offscreen = document.createElement("canvas");
offscreen.width = GRID_SIZE;
offscreen.height = GRID_SIZE;
const offCtx = offscreen.getContext("2d");
const offImageData = offCtx.createImageData(GRID_SIZE, GRID_SIZE);

let petData = null;
let tasks = [];
let currentNickname = "";
let fsmState = "IDLE";
let direction = 1;
let frameIdx = 0;
let lastFrameSwitch = 0;
let autoToastTimer = null;
const bubbleCtrl = createBubbleController();

let hoverPet = false;
let hoverBubble = false;
let isDragging = false;
let dragMoved = false;
let dragStartPoint = null;

function mapFsmToAnim(state) {
  switch (state) {
    case "WALK":
      return "walk";
    case "REST":
      return "rest";
    case "DRAG":
      return "walk";
    case "CELEBRATE":
      return "happy";
    case "TALK":
      return "talk";
    case "IDLE":
    default:
      return "idle";
  }
}

function getFrameIntervalMs(state) {
  if (state === "DRAG") return 110;
  if (state === "CELEBRATE") return 160;
  if (state === "WALK") return 200;
  if (state === "TALK") return 220;
  if (state === "REST") return 650;
  return 450;
}

function syncMouseIgnore() {
  if (!window.respecPet) return;
  const { open } = bubbleCtrl.getState();
  const interactive = hoverPet || (open && hoverBubble) || isDragging;
  window.respecPet.setIgnoreMouseEvents(!interactive);
}

function renderSpriteFrame() {
  const genome = (petData && petData.genome) || DEFAULT_GENOME;
  const wearables = (petData && petData.wearables) || DEFAULT_WEARABLES;
  const animState = mapFsmToAnim(fsmState);
  const count = getAnimationFrameCount(animState);
  const idx = frameIdx % Math.max(1, count);
  const facing =
    fsmState === "WALK" && !hoverPet
      ? direction === -1
        ? "left"
        : "right"
      : "front";

  const rgba = composePetFrame(genome, wearables, animState, idx, facing);
  offImageData.data.set(rgba);
  offCtx.putImageData(offImageData, 0, 0);

  petCtx.imageSmoothingEnabled = false;
  petCtx.clearRect(0, 0, petCanvas.width, petCanvas.height);
  petCtx.drawImage(offscreen, 0, 0, petCanvas.width, petCanvas.height);
}

function updateFxClasses() {
  petHitboxEl.classList.toggle("celebrating", fsmState === "CELEBRATE");
  celebrateFxEl.classList.toggle("hidden", fsmState !== "CELEBRATE");
  sleepFxEl.classList.toggle("hidden", fsmState !== "REST");
}

function renderPetDetails() {
  if (petData) {
    petNameEl.textContent = petData.name || "내 펫";
    petLevelEl.textContent = `Lv.${petData.level || 1}`;
  } else {
    petNameEl.textContent = "불러오는 중...";
    petLevelEl.textContent = "Lv.-";
  }

  taskListEl.innerHTML = "";
  const pending = filterPendingTasks(tasks, 3);
  if (pending.length === 0) {
    const empty = document.createElement("li");
    empty.className = "task-empty";
    empty.textContent = petData ? "남은 할 일이 없어요!" : "할 일을 불러오는 중...";
    taskListEl.appendChild(empty);
    return;
  }

  for (const task of pending) {
    const li = document.createElement("li");
    li.className = "task-item";

    const title = document.createElement("span");
    title.className = "task-title";
    title.textContent = task.title;
    title.title = task.title;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "task-done-btn";
    btn.textContent = "완료";
    btn.addEventListener("click", async () => {
      if (!window.respecPet) return;
      btn.disabled = true;
      const res = await window.respecPet.completeTask(task.id);
      if (res && res.ok) {
        bubbleMessageEl.textContent = `멋져요! '${task.title}' 완료! (+${res.rewardXp || 0} XP)`;
        if (res.pet) petData = res.pet;
        await window.respecPet.refresh();
      } else {
        btn.disabled = false;
        bubbleMessageEl.textContent = "완료 처리에 실패했어요. 다시 시도해 주세요.";
      }
    });

    li.appendChild(title);
    li.appendChild(btn);
    taskListEl.appendChild(li);
  }
}

function clearAutoToastTimer() {
  if (autoToastTimer) {
    clearTimeout(autoToastTimer);
    autoToastTimer = null;
  }
}

function applyBubbleUiState({ notifyTalking = true } = {}) {
  const { open, manualOpen } = bubbleCtrl.getState();
  petBubbleEl.classList.toggle("hidden", !open);
  if (!open) {
    hoverBubble = false;
    if (document.activeElement === chatInputEl) {
      chatInputEl.blur();
    }
  }
  if (notifyTalking && window.respecPet) {
    window.respecPet.setTalking(Boolean(open && manualOpen));
  }
  syncMouseIgnore();
  if (open) {
    renderPetDetails();
  }
}

function resetPetBubbleAndInteraction({ notifyTalking = true } = {}) {
  clearAutoToastTimer();
  bubbleCtrl.close();
  bubbleMessageEl.textContent = "안녕! 오늘도 한 걸음씩 같이 해보자.";
  chatInputEl.value = "";
  isDragging = false;
  dragMoved = false;
  dragStartPoint = null;
  applyBubbleUiState({ notifyTalking });
}

function toggleManualBubble() {
  clearAutoToastTimer();
  const next = bubbleCtrl.toggleManual();
  applyBubbleUiState({ notifyTalking: true });
  if (next.open) {
    window.respecPet?.refresh();
  }
}

function closeBubble() {
  clearAutoToastTimer();
  bubbleCtrl.close();
  applyBubbleUiState({ notifyTalking: true });
}

function showTemporaryBubbleMessage(text, durationMs = 6000) {
  bubbleMessageEl.textContent = text;
  const next = bubbleCtrl.openTransientToast();
  applyBubbleUiState({ notifyTalking: next.manualOpen });
  if (!next.shouldScheduleTimer) {
    return;
  }
  clearAutoToastTimer();
  autoToastTimer = setTimeout(() => {
    autoToastTimer = null;
    if (hoverBubble) {
      bubbleCtrl.promoteToManual();
      applyBubbleUiState({ notifyTalking: true });
      return;
    }
    const res = bubbleCtrl.expireTransientToast();
    if (res.closed) {
      applyBubbleUiState({ notifyTalking: true });
    }
  }, durationMs);
}

petHitboxEl.addEventListener("mouseenter", () => {
  hoverPet = true;
  window.respecPet?.setHover(true);
  syncMouseIgnore();
});

petHitboxEl.addEventListener("mouseleave", () => {
  hoverPet = false;
  window.respecPet?.setHover(false);
  syncMouseIgnore();
});

petBubbleEl.addEventListener("mouseenter", () => {
  hoverBubble = true;
  clearAutoToastTimer();
  if (bubbleCtrl.getState().open) {
    bubbleCtrl.promoteToManual();
    applyBubbleUiState({ notifyTalking: true });
  } else {
    syncMouseIgnore();
  }
});

petBubbleEl.addEventListener("mouseleave", () => {
  hoverBubble = false;
  syncMouseIgnore();
});

chatInputEl.addEventListener("focus", () => {
  clearAutoToastTimer();
  bubbleCtrl.setInputFocused(true);
  applyBubbleUiState({ notifyTalking: true });
});

chatInputEl.addEventListener("blur", () => {
  bubbleCtrl.setInputFocused(false);
});

petHitboxEl.addEventListener("mousedown", (e) => {
  if (e.button !== 0) return;
  isDragging = true;
  dragMoved = false;
  dragStartPoint = { x: e.screenX, y: e.screenY };
  syncMouseIgnore();
});

window.addEventListener("mousemove", (e) => {
  if (!isDragging || !dragStartPoint) return;
  const dist = Math.hypot(
    e.screenX - dragStartPoint.x,
    e.screenY - dragStartPoint.y
  );
  if (!dragMoved && dist >= 5) {
    dragMoved = true;
    window.respecPet?.dragStart({
      screenX: dragStartPoint.x,
      screenY: dragStartPoint.y,
    });
  }
  if (dragMoved) {
    window.respecPet?.dragMove({ screenX: e.screenX, screenY: e.screenY });
  }
});

window.addEventListener("mouseup", () => {
  if (!isDragging) return;
  isDragging = false;
  if (dragMoved) {
    window.respecPet?.dragEnd();
  } else {
    toggleManualBubble();
  }
  dragStartPoint = null;
  dragMoved = false;
  syncMouseIgnore();
});

closeBubbleBtn.addEventListener("click", () => {
  closeBubble();
});

openMainBtn.addEventListener("click", () => {
  window.respecPet?.openMain();
});

recallBtn.addEventListener("click", () => {
  window.respecPet?.recallPet();
});

chatFormEl.addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = chatInputEl.value.trim();
  if (!msg || !window.respecPet) return;
  chatInputEl.value = "";
  chatSendBtn.disabled = true;
  bubbleMessageEl.textContent = "생각 중...";

  try {
    const res = await window.respecPet.sendChat(msg);
    if (res && res.reply) {
      bubbleMessageEl.textContent = res.reply;
    } else {
      bubbleMessageEl.textContent = "응답을 받아오지 못했어요.";
    }
    if (res && res.pet) {
      petData = res.pet;
      renderPetDetails();
    }
  } finally {
    chatSendBtn.disabled = false;
    chatInputEl.focus();
  }
});

function animationLoop(ts) {
  const interval = getFrameIntervalMs(fsmState);
  if (ts - lastFrameSwitch >= interval) {
    frameIdx = (frameIdx + 1) % 16;
    lastFrameSwitch = ts;
    renderSpriteFrame();
  }
  requestAnimationFrame(animationLoop);
}

async function init() {
  if (window.respecPet) {
    const initial = await window.respecPet.getInitialState();
    if (initial) {
      petData = initial.pet || null;
      tasks = initial.tasks || [];
      currentNickname =
        typeof initial.nickname === "string" ? initial.nickname.trim() : "";
      fsmState = initial.fsmState || "IDLE";
      direction = initial.direction || 1;
    }

    window.respecPet.onDataUpdate((payload) => {
      if (!payload) return;
      const prevPetId = petData ? petData.id : null;
      const shouldReset = shouldResetBubbleOnDataUpdate(
        prevPetId,
        currentNickname,
        payload
      );
      if (Object.prototype.hasOwnProperty.call(payload, "pet")) {
        petData = payload.pet ?? null;
      }
      if (Array.isArray(payload.tasks)) {
        tasks = payload.tasks;
      }
      if (typeof payload.nickname === "string") {
        currentNickname = payload.nickname.trim();
      }
      if (shouldReset) {
        resetPetBubbleAndInteraction({ notifyTalking: true });
      }
      renderPetDetails();
      renderSpriteFrame();
    });

    window.respecPet.onFsmState((payload) => {
      if (!payload) return;
      fsmState = payload.state || fsmState;
      direction = payload.direction || direction;
      updateFxClasses();
      renderSpriteFrame();
    });

    window.respecPet.onServerEvent((payload) => {
      if (!payload) return;
      if (Object.prototype.hasOwnProperty.call(payload, "pet")) {
        petData = payload.pet ?? null;
      }
      if (Array.isArray(payload.tasks)) tasks = payload.tasks;
      renderPetDetails();

      if (payload.type === "task_completed") {
        showTemporaryBubbleMessage("목표를 완료했구나! 정말 멋져! 🎉");
      } else if (payload.type === "pet_evolved") {
        showTemporaryBubbleMessage("우와! 새로운 모습으로 진화했어! ✨");
      } else if (payload.type === "proactive_message") {
        showTemporaryBubbleMessage(extractProactiveMessage(payload));
      }
      renderSpriteFrame();
    });
  }

  updateFxClasses();
  renderPetDetails();
  renderSpriteFrame();
  syncMouseIgnore();
  requestAnimationFrame(animationLoop);
}

init();
