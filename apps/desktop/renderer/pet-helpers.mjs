const DEFAULT_PROACTIVE_GREETING = "잠깐 들렀어! 오늘 목표 진행은 어때?";

/** Proactive (pet-initiated) messages stay on screen for 8 s. */
export const PROACTIVE_BUBBLE_MS = 8000;
export const EVENT_BUBBLE_MS = 6000;

const FALLBACK_SPECIES = "fox";
const BASE_GENOME = {
  species: FALLBACK_SPECIES,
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

/**
 * Makes a server genome safe for the bundled engine: unknown species (e.g. a
 * v4 id while an older engine is bundled, or vice versa) fall back to a
 * supported species instead of crashing the sprite loop.
 */
export function resolveRenderableGenome(genome, supportedSpecies) {
  const src = genome && typeof genome === "object" ? genome : {};
  const list = Array.isArray(supportedSpecies) && supportedSpecies.length > 0 ? supportedSpecies : null;
  let species = typeof src.species === "string" && src.species ? src.species : FALLBACK_SPECIES;
  if (list && !list.includes(species)) {
    species = list.includes(FALLBACK_SPECIES) ? FALLBACK_SPECIES : list[0];
  }
  const form = Number(src.formStage);
  return {
    ...BASE_GENOME,
    ...src,
    traits: { ...BASE_GENOME.traits, ...(src.traits || {}) },
    species,
    formStage: form === 1 || form === 2 || form === 3 ? form : 1,
  };
}

const EVENT_BUBBLE_COPY = {
  task_completed: "목표 하나 끝냈구나! 진짜 멋지다.",
  pet_evolved: "우와, 나 새로운 모습이 됐어!",
  meal_logged: "기록 고마워! 맛있게 먹었어?",
  water_logged: "물 마신 거 봤어. 잘했어!",
  gift_found: "산책하다가 작은 선물을 주워 왔어!",
  collection_unlocked: "새로운 도감 조각을 모았어!",
};

/** Short 반말 bubble line for a server event type (no emoji), or null. */
export function eventBubbleText(type) {
  return Object.prototype.hasOwnProperty.call(EVENT_BUBBLE_COPY, type)
    ? EVENT_BUBBLE_COPY[type]
    : null;
}

/** CSS class for a chat history row in the popover. */
export function chatRoleClass(message) {
  if (!message || message.role === "user") return "me";
  return message.isProactive ? "pet proactive" : "pet";
}

/**
 * Filters task summaries to active pending items (`status === "todo"`).
 */
export function filterPendingTasks(tasks, limit = 3) {
  if (!Array.isArray(tasks)) return [];
  return tasks.filter((task) => task && task.status === "todo").slice(0, limit);
}

/**
 * Extracts proactive greeting text from SSE payloads (`payload.content` first,
 * falling back to `payload.reply` and finally a default greeting).
 */
export function extractProactiveMessage(payload) {
  const eventPayload =
    payload && payload.event && payload.event.payload
      ? payload.event.payload
      : payload && payload.payload
        ? payload.payload
        : null;

  if (
    eventPayload &&
    typeof eventPayload.content === "string" &&
    eventPayload.content.trim()
  ) {
    return eventPayload.content;
  }

  if (
    eventPayload &&
    typeof eventPayload.reply === "string" &&
    eventPayload.reply.trim()
  ) {
    return eventPayload.reply;
  }

  return DEFAULT_PROACTIVE_GREETING;
}

/**
 * Coordinates manual bubble opens vs transient SSE toast popups so auto-dismiss
 * timers never close a manually opened chat window or desync FSM talking state.
 */
export function createBubbleController() {
  let state = {
    open: false,
    manualOpen: false,
    isTransientToast: false,
    inputFocused: false,
  };

  function getState() {
    return { ...state };
  }

  function openManual() {
    state = {
      ...state,
      open: true,
      manualOpen: true,
      isTransientToast: false,
    };
    return getState();
  }

  function close() {
    state = {
      ...state,
      open: false,
      manualOpen: false,
      isTransientToast: false,
      inputFocused: false,
    };
    return getState();
  }

  function toggleManual() {
    if (state.open && state.manualOpen) {
      return close();
    }
    return openManual();
  }

  function openTransientToast() {
    if (state.manualOpen || state.inputFocused) {
      state = {
        ...state,
        open: true,
        manualOpen: true,
        isTransientToast: false,
      };
      return {
        ...getState(),
        shouldScheduleTimer: false,
        shouldAutoDismiss: false,
        notifyTalking: true,
      };
    }
    state = {
      ...state,
      open: true,
      manualOpen: false,
      isTransientToast: true,
    };
    return {
      ...getState(),
      shouldScheduleTimer: true,
      shouldAutoDismiss: true,
      notifyTalking: false,
    };
  }

  function expireTransientToast() {
    if (!state.isTransientToast || state.manualOpen || state.inputFocused) {
      return { ...getState(), closed: false };
    }
    close();
    return { ...getState(), closed: true };
  }

  function setInputFocused(focused) {
    state = {
      ...state,
      inputFocused: Boolean(focused),
    };
    if (state.inputFocused && state.open) {
      state = {
        ...state,
        manualOpen: true,
        isTransientToast: false,
      };
    }
    return getState();
  }

  function promoteToManual() {
    if (!state.open) return getState();
    state = {
      ...state,
      manualOpen: true,
      isTransientToast: false,
    };
    return getState();
  }

  return {
    getState,
    openManual,
    close,
    toggleManual,
    openTransientToast,
    expireTransientToast,
    setInputFocused,
    promoteToManual,
  };
}

/**
 * Returns true when an incoming `pet:data-update` payload indicates the active
 * pet/user was reset or switched so the renderer clears stale bubble/chat state.
 */
export function shouldResetBubbleOnDataUpdate(
  prevPetId,
  prevNickname,
  nextPayload
) {
  if (!nextPayload || typeof nextPayload !== "object") return false;
  if (
    Object.prototype.hasOwnProperty.call(nextPayload, "pet") &&
    nextPayload.pet === null
  ) {
    return true;
  }
  const nextPetId =
    nextPayload.pet && nextPayload.pet.id != null ? nextPayload.pet.id : null;
  if (
    prevPetId != null &&
    nextPetId != null &&
    Number(nextPetId) !== Number(prevPetId)
  ) {
    return true;
  }
  const nextNick =
    typeof nextPayload.nickname === "string"
      ? nextPayload.nickname.trim()
      : null;
  if (prevNickname && nextNick && nextNick !== prevNickname) {
    return true;
  }
  return false;
}

export const QUICK_CHIPS = [
  { id: "water", label: "물 한 잔", message: "물 한 잔 마셨어" },
  { id: "saju", label: "오늘 기운", message: "오늘 기운 어때?" },
];

export function isNightHourKst(now = new Date()) {
  const kstH = (now.getUTCHours() + 9) % 24;
  return kstH >= 19 || kstH < 6;
}

/** One-line agent reason on proactive messages for the desktop popover. */
export function extractAgentReason(message) {
  if (!message || message.role === "user" || !message.isProactive) return null;
  if (typeof message.agentReason === "string" && message.agentReason.trim()) {
    return message.agentReason.trim();
  }
  return null;
}
