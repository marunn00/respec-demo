import {
  composePetFrame,
  getAnimationFrameCount,
  GRID_SIZE,
} from "./vendor/pixel-engine.mjs";
import engineManifest from "./vendor/pixel-engine-manifest.mjs";
import {
  EVENT_BUBBLE_MS,
  PROACTIVE_BUBBLE_MS,
  eventBubbleText,
  extractProactiveMessage,
  resolveRenderableGenome,
} from "./pet-helpers.mjs";

const SUPPORTED_SPECIES =
  engineManifest && Array.isArray(engineManifest.species) ? engineManifest.species : null;
const DEFAULT_WEARABLES = { head: null, face: null, back: null };

const bubbleEl = document.getElementById("pet-bubble");
const bubbleNameEl = document.getElementById("bubble-name");
const bubbleMessageEl = document.getElementById("bubble-message");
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
let fsmState = "IDLE";
let direction = 1;
let isNight = false;
let frameIdx = 0;
let lastFrameSwitch = 0;
let bubbleTimer = null;

let hoverPet = false;
let hoverBubble = false;
let isDragging = false;
let dragMoved = false;
let dragStartPoint = null;

function mapFsmToAnim(state) {
  switch (state) {
    case "WALK":
    case "DRAG":
      return "walk";
    case "REST":
      return "rest";
    case "CELEBRATE":
      return "happy";
    case "TALK":
      return "talk";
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

function isBubbleOpen() {
  return !bubbleEl.classList.contains("hidden");
}

function syncMouseIgnore() {
  if (!window.respecPet) return;
  const interactive = hoverPet || (isBubbleOpen() && hoverBubble) || isDragging;
  window.respecPet.setIgnoreMouseEvents(!interactive);
}

function composeSafely(animState, idx, facing) {
  const wearables = (petData && petData.wearables) || DEFAULT_WEARABLES;
  const genome = resolveRenderableGenome(petData && petData.genome, SUPPORTED_SPECIES);
  try {
    return composePetFrame(genome, wearables, animState, idx, facing);
  } catch (err) {
    // Unknown wearable/trait from a newer server: draw the bare species.
    console.warn("[pet] compose failed, retrying without wearables", err);
    try {
      return composePetFrame(
        resolveRenderableGenome({ species: genome.species, formStage: genome.formStage }, SUPPORTED_SPECIES),
        DEFAULT_WEARABLES,
        animState,
        idx,
        facing
      );
    } catch {
      return null;
    }
  }
}

function renderSpriteFrame() {
  const animState = mapFsmToAnim(fsmState);
  const count = getAnimationFrameCount(animState);
  const idx = frameIdx % Math.max(1, count);
  const facing =
    (fsmState === "WALK" || fsmState === "DRAG") && !hoverPet
      ? direction === -1
        ? "left"
        : "right"
      : "front";

  const rgba = composeSafely(animState, idx, facing);
  if (!rgba) return;
  offImageData.data.set(rgba);
  offCtx.putImageData(offImageData, 0, 0);
  petCtx.imageSmoothingEnabled = false;
  petCtx.clearRect(0, 0, petCanvas.width, petCanvas.height);
  petCtx.drawImage(offscreen, 0, 0, petCanvas.width, petCanvas.height);
}

function updateFxClasses() {
  petHitboxEl.classList.toggle("celebrating", fsmState === "CELEBRATE");
  petHitboxEl.classList.toggle("drowsy", fsmState === "REST");
  celebrateFxEl.classList.toggle("hidden", fsmState !== "CELEBRATE");
  sleepFxEl.classList.toggle("hidden", fsmState !== "REST");
}

function hideBubble() {
  if (bubbleTimer) {
    clearTimeout(bubbleTimer);
    bubbleTimer = null;
  }
  bubbleEl.classList.add("hidden");
  hoverBubble = false;
  syncMouseIgnore();
}

function scheduleHide(durationMs) {
  if (bubbleTimer) clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => {
    bubbleTimer = null;
    // Keep the bubble while the cursor rests on it; hide once it leaves.
    if (hoverBubble) return;
    hideBubble();
  }, durationMs);
}

function showBubble(text, { durationMs = EVENT_BUBBLE_MS, proactive = false } = {}) {
  if (!text) return;
  bubbleNameEl.textContent = petData && petData.name ? petData.name : "";
  bubbleMessageEl.textContent = text;
  bubbleEl.classList.toggle("proactive", proactive);
  // Restart the pop animation for back-to-back messages.
  bubbleEl.classList.add("hidden");
  void bubbleEl.offsetWidth;
  bubbleEl.classList.remove("hidden");
  syncMouseIgnore();
  scheduleHide(durationMs);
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

bubbleEl.addEventListener("mouseenter", () => {
  hoverBubble = true;
  syncMouseIgnore();
});

bubbleEl.addEventListener("mouseleave", () => {
  hoverBubble = false;
  syncMouseIgnore();
  if (!bubbleTimer && isBubbleOpen()) scheduleHide(1500);
});

bubbleEl.addEventListener("click", () => {
  hideBubble();
  window.respecPet?.openChat();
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
  const dist = Math.hypot(e.screenX - dragStartPoint.x, e.screenY - dragStartPoint.y);
  if (!dragMoved && dist >= 5) {
    dragMoved = true;
    window.respecPet?.dragStart({ screenX: dragStartPoint.x, screenY: dragStartPoint.y });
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
    hideBubble();
    window.respecPet?.openChat();
  }
  dragStartPoint = null;
  dragMoved = false;
  syncMouseIgnore();
});

function animationLoop(ts) {
  if (ts - lastFrameSwitch >= getFrameIntervalMs(fsmState)) {
    frameIdx = (frameIdx + 1) % 16;
    lastFrameSwitch = ts;
    renderSpriteFrame();
  }
  requestAnimationFrame(animationLoop);
}

function applyFsm(payload) {
  if (!payload) return;
  const wasNight = isNight;
  fsmState = payload.state || fsmState;
  direction = payload.direction || direction;
  isNight = Boolean(payload.isNight);
  updateFxClasses();
  renderSpriteFrame();
  if (isNight && !wasNight && fsmState === "REST") {
    showBubble("하암... 졸려. 조금만 쉴게.", { durationMs: 4000 });
  }
}

async function init() {
  if (window.respecPet) {
    const initial = await window.respecPet.getInitialState();
    if (initial) {
      petData = initial.pet || null;
      fsmState = initial.fsmState || "IDLE";
      direction = initial.direction || 1;
      isNight = Boolean(initial.isNight);
    }

    window.respecPet.onDataUpdate((payload) => {
      if (!payload) return;
      if (Object.prototype.hasOwnProperty.call(payload, "pet") && payload.pet) {
        petData = payload.pet;
      }
      renderSpriteFrame();
    });

    window.respecPet.onFsmState(applyFsm);

    window.respecPet.onServerEvent((payload) => {
      if (!payload) return;
      if (payload.pet) petData = payload.pet;
      if (payload.type === "proactive_message") {
        showBubble(extractProactiveMessage(payload), {
          durationMs: PROACTIVE_BUBBLE_MS,
          proactive: true,
        });
      } else {
        showBubble(eventBubbleText(payload.type));
      }
      renderSpriteFrame();
    });
  }

  updateFxClasses();
  renderSpriteFrame();
  syncMouseIgnore();
  requestAnimationFrame(animationLoop);
}

init();
