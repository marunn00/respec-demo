const MAX_STEP_PX = 40;
const DEFAULT_WALK_SPEED_PX_PER_SEC = 36;
const DEFAULT_CELEBRATE_MS = 2800;

function clamp(value, min, max) {
  if (max < min) return min;
  return Math.max(min, Math.min(max, value));
}

function normalizeBounds(raw = {}) {
  const x = Number.isFinite(raw.x) ? raw.x : 0;
  const y = Number.isFinite(raw.y) ? raw.y : 0;
  const width = Number.isFinite(raw.width) ? Math.max(1, raw.width) : 1440;
  const height = Number.isFinite(raw.height) ? Math.max(1, raw.height) : 900;
  const petWidth = Number.isFinite(raw.petWidth)
    ? Math.max(1, raw.petWidth)
    : Number.isFinite(raw.petSize)
      ? Math.max(1, raw.petSize)
      : 128;
  const petHeight = Number.isFinite(raw.petHeight)
    ? Math.max(1, raw.petHeight)
    : Number.isFinite(raw.petSize)
      ? Math.max(1, raw.petSize)
      : 128;

  return { x, y, width, height, petWidth, petHeight };
}

function isNightHour(date = new Date()) {
  const hour = date.getHours();
  return hour >= 22 || hour < 6;
}

const DROWSY_ROUTINE_SLOTS = new Set(["sleep"]);
const DROWSY_ACTIVITIES = new Set(["sleep", "nap"]);
const KNOWN_ROUTINE_SLOTS = new Set(["sleep", "wake", "morning", "meal", "rest", "evening"]);

/**
 * The life engine's routineSlot (sleep/rest) decides drowsiness when known;
 * without a life state we fall back to the local night-hour heuristic.
 */
function isDrowsy(routineSlot, date = new Date(), activityKind = null) {
  // The pet's actual activity wins: reading in the "rest" slot is awake, a nap at noon is asleep.
  if (typeof activityKind === "string" && activityKind) return DROWSY_ACTIVITIES.has(activityKind);
  if (typeof routineSlot === "string" && KNOWN_ROUTINE_SLOTS.has(routineSlot)) {
    return DROWSY_ROUTINE_SLOTS.has(routineSlot);
  }
  return isNightHour(date);
}

/**
 * Creates a finite-state machine governing autonomous desktop pet movement,
 * hover/talk pausing, night drowsiness, drag clamping, and celebration jumps.
 */
function createDesktopPetFsm(initialBounds) {
  let bounds = normalizeBounds(initialBounds);

  const minX = () => bounds.x;
  const maxX = () => bounds.x + Math.max(0, bounds.width - bounds.petWidth);
  const minY = () => bounds.y;
  const maxY = () => bounds.y + Math.max(0, bounds.height - bounds.petHeight);

  // Each extra desktop pet starts one body-width further left so they don't stack.
  const slotIndex =
    initialBounds && Number.isInteger(initialBounds.slotIndex) ? initialBounds.slotIndex : 0;
  let posX = clamp(
    maxX() - 24 - slotIndex * Math.round(bounds.petWidth * 0.9),
    minX(),
    maxX()
  );
  let posY = maxY();
  let state = "IDLE";
  let direction = 1;
  let stateRemainingMs = 8000;
  let hovered = false;
  let talking = false;

  function clampCurrentPos() {
    posX = clamp(posX, minX(), maxX());
    posY = clamp(posY, minY(), maxY());
  }

  function setBounds(nextBounds) {
    bounds = normalizeBounds({ ...bounds, ...nextBounds });
    clampCurrentPos();
  }

  function getBounds() {
    return { ...bounds };
  }

  function setPos(x, y) {
    posX = clamp(Number(x) || 0, minX(), maxX());
    posY = clamp(Number(y) || 0, minY(), maxY());
    return getPos();
  }

  function getPos() {
    return { x: posX, y: posY };
  }

  function getState() {
    return state;
  }

  function getDirection() {
    return direction;
  }

  function setState(nextState, opts = {}) {
    state = nextState;
    if (opts.direction === 1 || opts.direction === -1) {
      direction = opts.direction;
    }
    if (Number.isFinite(opts.durationMs)) {
      stateRemainingMs = Math.max(0, opts.durationMs);
    } else if (nextState === "WALK") {
      stateRemainingMs = 3500;
    } else if (nextState === "CELEBRATE") {
      stateRemainingMs = DEFAULT_CELEBRATE_MS;
    } else {
      stateRemainingMs = 8000;
    }
  }

  function setHover(nextHover) {
    hovered = Boolean(nextHover);
  }

  function setTalking(nextTalking) {
    talking = Boolean(nextTalking);
    if (talking) {
      if (state !== "DRAG" && state !== "CELEBRATE") {
        state = "TALK";
      }
    } else if (state === "TALK") {
      state = "IDLE";
      stateRemainingMs = 7000;
    }
  }

  function triggerCelebrate(durationMs = DEFAULT_CELEBRATE_MS) {
    state = "CELEBRATE";
    stateRemainingMs = Math.max(500, Number(durationMs) || DEFAULT_CELEBRATE_MS);
  }

  function startDrag() {
    state = "DRAG";
  }

  function dragTo(x, y) {
    if (state !== "DRAG") {
      state = "DRAG";
    }
    return setPos(x, y);
  }

  function endDrag() {
    if (state === "DRAG") {
      state = talking ? "TALK" : "IDLE";
      stateRemainingMs = 6000;
    }
  }

  /**
   * Clears transient interaction flags (hover, talking, drag) when the pet
   * window closes so reopening starts in a clean autonomous state.
   */
  function resetInteraction() {
    hovered = false;
    talking = false;
    if (state === "DRAG" || state === "TALK" || state === "CELEBRATE") {
      state = "IDLE";
      stateRemainingMs = 7000;
    }
  }

  function pickNextIdleOrWalk() {
    if (Math.random() < 0.35) {
      state = "WALK";
      direction = Math.random() < 0.5 ? -1 : 1;
      stateRemainingMs = 2500 + Math.floor(Math.random() * 2500);
    } else {
      state = "IDLE";
      stateRemainingMs = 7000 + Math.floor(Math.random() * 5000);
    }
  }

  function step(dtMs, opts = {}) {
    const dt = Math.max(0, Math.min(Number(dtMs) || 0, 2000));
    const isNight =
      typeof opts.isNight === "boolean" ? opts.isNight : isNightHour();
    const prevX = posX;
    const prevY = posY;

    if (state === "DRAG") {
      clampCurrentPos();
      return {
        state,
        x: posX,
        y: posY,
        dx: posX - prevX,
        dy: posY - prevY,
        direction,
        isNight,
      };
    }

    if (state === "CELEBRATE") {
      stateRemainingMs -= dt;
      if (stateRemainingMs <= 0) {
        state = talking ? "TALK" : isNight ? "REST" : "IDLE";
        stateRemainingMs = 7000;
      }
      return {
        state,
        x: posX,
        y: posY,
        dx: 0,
        dy: 0,
        direction,
        isNight,
      };
    }

    if (talking) {
      state = "TALK";
      return {
        state,
        x: posX,
        y: posY,
        dx: 0,
        dy: 0,
        direction,
        isNight,
      };
    }

    if (hovered) {
      return {
        state,
        x: posX,
        y: posY,
        dx: 0,
        dy: 0,
        direction,
        isNight,
      };
    }

    if (isNight) {
      state = "REST";
      return {
        state,
        x: posX,
        y: posY,
        dx: 0,
        dy: 0,
        direction,
        isNight,
      };
    }

    if (state === "REST") {
      state = "IDLE";
      stateRemainingMs = 7000;
    }

    if (state === "WALK") {
      const rawMove =
        direction * DEFAULT_WALK_SPEED_PX_PER_SEC * (dt / 1000);
      const cappedStep = clamp(rawMove, -MAX_STEP_PX, MAX_STEP_PX);
      const nextX = posX + cappedStep;
      const lo = minX();
      const hi = maxX();

      if (nextX <= lo) {
        posX = lo;
        direction = 1;
      } else if (nextX >= hi) {
        posX = hi;
        direction = -1;
      } else {
        posX = nextX;
      }

      stateRemainingMs -= dt;
      if (stateRemainingMs <= 0) {
        state = "IDLE";
        stateRemainingMs = 7000 + Math.floor(Math.random() * 5000);
      }
    } else {
      // IDLE
      state = "IDLE";
      stateRemainingMs -= dt;
      if (stateRemainingMs <= 0) {
        pickNextIdleOrWalk();
      }
    }

    return {
      state,
      x: posX,
      y: posY,
      dx: posX - prevX,
      dy: posY - prevY,
      direction,
      isNight,
    };
  }

  return {
    setBounds,
    getBounds,
    setPos,
    getPos,
    getState,
    setState,
    getDirection,
    setHover,
    setTalking,
    triggerCelebrate,
    startDrag,
    dragTo,
    endDrag,
    resetInteraction,
    step,
  };
}

module.exports = {
  MAX_STEP_PX,
  createDesktopPetFsm,
  isNightHour,
  isDrowsy,
};
