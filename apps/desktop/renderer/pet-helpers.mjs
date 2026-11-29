const DEFAULT_PROACTIVE_GREETING = "잠깐 들렀어! 오늘 목표 진행은 어때?";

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
