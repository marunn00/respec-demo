import {
  composePetFrame,
  getAnimationFrameCount,
} from "./vendor/pixel-engine.mjs";

const GRID_SIZE = 48;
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
let fsmState = "IDLE";
let direction = 1;
let frameIdx = 0;
let lastFrameSwitch = 0;
let bubbleOpen = false;
let autoToastTimer = null;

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
  const interactive = hoverPet || (bubbleOpen && hoverBubble) || isDragging;
  window.respecPet.setIgnoreMouseEvents(!interactive);
}

function renderSpriteFrame() {
  const genome = (petData && petData.genome) || DEFAULT_GENOME;
  const wearables = (petData && petData.wearables) || DEFAULT_WEARABLES;
  const animState = mapFsmToAnim(fsmState);
  const count = getAnimationFrameCount(animState);
  const idx = frameIdx % Math.max(1, count);

  const rgba = composePetFrame(genome, wearables, animState, idx);
  offImageData.data.set(rgba);
  offCtx.putImageData(offImageData, 0, 0);

  petCtx.imageSmoothingEnabled = false;
  petCtx.clearRect(0, 0, petCanvas.width, petCanvas.height);
  petCtx.drawImage(offscreen, 0, 0, petCanvas.width, petCanvas.height);
}

function updateFxClasses() {
  petHitboxEl.classList.toggle("facing-left", direction === -1);
  petHitboxEl.classList.toggle("celebrating", fsmState === "CELEBRATE");
  celebrateFxEl.classList.toggle("hidden", fsmState !== "CELEBRATE");
  sleepFxEl.classList.toggle("hidden", fsmState !== "REST");
}

function renderPetDetails() {
  if (petData) {
    petNameEl.textContent = petData.name || "내 펫";
    petLevelEl.textContent = `Lv.${petData.level || 1}`;
  } else {
    petNameEl.textContent = "re:spec 펫";
    petLevelEl.textContent = "Lv.1";
  }

  taskListEl.innerHTML = "";
  const pending = (tasks || []).filter((t) => t.status !== "completed").slice(0, 3);
  if (pending.length === 0) {
    const empty = document.createElement("li");
    empty.className = "task-empty";
    empty.textContent = "남은 할 일이 없어요!";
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

function setBubbleOpen(open, { notifyTalking = true } = {}) {
  if (autoToastTimer) {
    clearTimeout(autoToastTimer);
    autoToastTimer = null;
  }
  bubbleOpen = Boolean(open);
  petBubbleEl.classList.toggle("hidden", !bubbleOpen);
  if (!bubbleOpen) {
    hoverBubble = false;
  }
  if (notifyTalking && window.respecPet) {
    window.respecPet.setTalking(bubbleOpen);
  }
  syncMouseIgnore();
  if (bubbleOpen) {
    renderPetDetails();
  }
}

function showTemporaryBubbleMessage(text, durationMs = 6000) {
  bubbleMessageEl.textContent = text;
  setBubbleOpen(true, { notifyTalking: false });
  autoToastTimer = setTimeout(() => {
    if (!hoverBubble) {
      setBubbleOpen(false, { notifyTalking: false });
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
  if (autoToastTimer) {
    clearTimeout(autoToastTimer);
    autoToastTimer = null;
  }
  syncMouseIgnore();
});

petBubbleEl.addEventListener("mouseleave", () => {
  hoverBubble = false;
  syncMouseIgnore();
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
    setBubbleOpen(!bubbleOpen, { notifyTalking: true });
    if (bubbleOpen) {
      window.respecPet?.refresh();
    }
  }
  dragStartPoint = null;
  dragMoved = false;
  syncMouseIgnore();
});

closeBubbleBtn.addEventListener("click", () => {
  setBubbleOpen(false, { notifyTalking: true });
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
      fsmState = initial.fsmState || "IDLE";
      direction = initial.direction || 1;
    }

    window.respecPet.onDataUpdate((payload) => {
      if (!payload) return;
      if (payload.pet) petData = payload.pet;
      if (Array.isArray(payload.tasks)) tasks = payload.tasks;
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
      if (payload.pet) petData = payload.pet;
      if (Array.isArray(payload.tasks)) tasks = payload.tasks;
      renderPetDetails();

      if (payload.type === "task_completed") {
        showTemporaryBubbleMessage("목표를 완료했구나! 정말 멋져! 🎉");
      } else if (payload.type === "pet_evolved") {
        showTemporaryBubbleMessage("우와! 새로운 모습으로 진화했어! ✨");
      } else if (payload.type === "proactive_message") {
        const msg =
          payload.event &&
          payload.event.payload &&
          typeof payload.event.payload.reply === "string"
            ? payload.event.payload.reply
            : "잠깐 들렀어! 오늘 목표 진행은 어때?";
        showTemporaryBubbleMessage(msg);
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
