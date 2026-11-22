'use strict';

// re:spec 데스크톱 펫 — 유한 상태 머신 (FSM)
// 7대 상태: IDLE, WALK, REST, STUDY, DRAGGED, DIALOG, CELEBRATE
// 이벤트: mouseenter, mouseleave, dragstart, dragend, dialogopen, dialogclose, taskcompleted, userinput

const STATES = Object.freeze({
  IDLE: 'IDLE',
  WALK: 'WALK',
  REST: 'REST',
  STUDY: 'STUDY',
  DRAGGED: 'DRAGGED',
  DIALOG: 'DIALOG',
  CELEBRATE: 'CELEBRATE',
});

const INACTIVITY_TIMEOUT_MS = 3 * 60 * 1000; // 3분 후 REST
const CELEBRATE_DURATION_MS = 3000; // 3초간 축하
const MAX_MOVES_PER_MINUTE = 3; // 1분에 최대 3회 이동
const MAX_MOVE_DISTANCE_PX = 200; // 1회 이동 최대 200px
const MIN_WALK_SPEED_PX = 30; // 30px/s
const MAX_WALK_SPEED_PX = 50; // 50px/s
const MIN_WALK_DURATION_MS = 2000; // 2초
const MAX_WALK_DURATION_MS = 5000; // 5초
const MIN_IDLE_DURATION_MS = 8000; // 8초
const MAX_IDLE_DURATION_MS = 15000; // 15초
const WALK_PROBABILITY = 0.3; // IDLE 후 30% 확률로 WALK

function createFsm({ now = () => Date.now(), random = Math.random, bounds = {}, initialIdleMs, forceFirstWalk = false } = {}) {
  let minX = Number.isFinite(bounds.minX) ? bounds.minX : 0;
  let maxX = Number.isFinite(bounds.maxX) ? bounds.maxX : 1000;
  let x = Number.isFinite(bounds.x) ? Math.max(minX, Math.min(maxX, bounds.x)) : Math.round((minX + maxX) / 2);

  let state = STATES.IDLE;
  let flip = false; // false: 오른쪽(+1), true: 왼쪽(-1)
  let isHovered = false;
  let hasForcedWalk = !forceFirstWalk;

  let lastActivityTime = now();
  let lastTickTime = now();
  let idleDuration = Number.isFinite(initialIdleMs)
    ? initialIdleMs
    : MIN_IDLE_DURATION_MS + random() * (MAX_IDLE_DURATION_MS - MIN_IDLE_DURATION_MS);
  let stateTimer = 0;

  let walkSpeed = 30;
  let walkDuration = 2000;
  let walkDirection = 1; // +1 or -1
  let moveHistory = []; // 최근 이동 시작 타임스탬프 (최근 60초)

  function recordActivity() {
    lastActivityTime = now();
    if (state === STATES.REST) {
      state = STATES.IDLE;
      stateTimer = 0;
      idleDuration = MIN_IDLE_DURATION_MS + random() * (MAX_IDLE_DURATION_MS - MIN_IDLE_DURATION_MS);
    }
  }

  function startWalk() {
    const rawSpeed = MIN_WALK_SPEED_PX + random() * (MAX_WALK_SPEED_PX - MIN_WALK_SPEED_PX);
    walkSpeed = Math.round(rawSpeed * 10) / 10;
    const rawDuration = MIN_WALK_DURATION_MS + random() * (MAX_WALK_DURATION_MS - MIN_WALK_DURATION_MS);
    // 1회 최대 이동 거리 200px 제한 적용
    const maxAllowedDuration = (MAX_MOVE_DISTANCE_PX / walkSpeed) * 1000;
    walkDuration = Math.min(rawDuration, maxAllowedDuration);

    walkDirection = random() < 0.5 ? -1 : 1;
    flip = walkDirection === -1;
    state = STATES.WALK;
    stateTimer = 0;
    moveHistory.push(now());
  }

  function on(event) {
    recordActivity();
    switch (event) {
      case 'mouseenter':
        isHovered = true;
        break;
      case 'mouseleave':
        isHovered = false;
        break;
      case 'dragstart':
        state = STATES.DRAGGED;
        stateTimer = 0;
        break;
      case 'dragend':
        if (state === STATES.DRAGGED) {
          state = STATES.IDLE;
          stateTimer = 0;
          idleDuration = MIN_IDLE_DURATION_MS + random() * (MAX_IDLE_DURATION_MS - MIN_IDLE_DURATION_MS);
        }
        break;
      case 'dialogopen':
        state = STATES.DIALOG;
        stateTimer = 0;
        break;
      case 'dialogclose':
        if (state === STATES.DIALOG) {
          state = STATES.IDLE;
          stateTimer = 0;
          idleDuration = MIN_IDLE_DURATION_MS + random() * (MAX_IDLE_DURATION_MS - MIN_IDLE_DURATION_MS);
        }
        break;
      case 'taskcompleted':
        state = STATES.CELEBRATE;
        stateTimer = 0;
        break;
      case 'userinput':
        // Activity already recorded
        break;
      default:
        break;
    }
  }

  function tick(dtMs) {
    const currentNow = now();
    const elapsed = currentNow - lastTickTime;
    const dt = elapsed > 0 ? elapsed : 0;
    lastTickTime = currentNow;

    // 1. 3분 비활동 시 REST 전이 검사 (DIALOG, DRAGGED, CELEBRATE 제외)
    if (
      state !== STATES.REST &&
      state !== STATES.DIALOG &&
      state !== STATES.DRAGGED &&
      state !== STATES.CELEBRATE &&
      currentNow - lastActivityTime >= INACTIVITY_TIMEOUT_MS
    ) {
      state = STATES.REST;
      stateTimer = 0;
      return { state, dx: 0, flip, x };
    }

    // 2. CELEBRATE 상태 처리
    if (state === STATES.CELEBRATE) {
      stateTimer += dt;
      if (stateTimer >= CELEBRATE_DURATION_MS) {
        state = STATES.IDLE;
        stateTimer = 0;
        idleDuration = MIN_IDLE_DURATION_MS + random() * (MAX_IDLE_DURATION_MS - MIN_IDLE_DURATION_MS);
      }
      return { state, dx: 0, flip, x };
    }

    // 3. 정지 상태 처리
    if (state === STATES.DIALOG || state === STATES.DRAGGED || state === STATES.REST || state === STATES.STUDY) {
      return { state, dx: 0, flip, x };
    }

    // 4. IDLE 상태 처리 (마우스 오버 중이 아니면 타이머 진행)
    if (state === STATES.IDLE) {
      if (!isHovered) {
        stateTimer += dt;
        if (stateTimer >= idleDuration) {
          stateTimer = 0;
          moveHistory = moveHistory.filter((t) => currentNow - t < 60000);
          const roll = !hasForcedWalk ? 0.1 : random();
          hasForcedWalk = true;
          if (roll < WALK_PROBABILITY && moveHistory.length < MAX_MOVES_PER_MINUTE) {
            startWalk();
            // 첫 걸음 계산
            const stepDt = Math.min(walkDuration, Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 100);
            stateTimer = stepDt;
            const plannedDx = walkDirection * walkSpeed * (stepDt / 1000);
            const targetX = x + plannedDx;
            let dx = 0;
            if (targetX >= maxX) {
              const overshoot = targetX - maxX;
              walkDirection = -1;
              flip = true;
              const newX = Math.max(minX, Math.min(maxX, maxX - overshoot));
              dx = newX - x;
              x = newX;
            } else if (targetX <= minX) {
              const overshoot = minX - targetX;
              walkDirection = 1;
              flip = false;
              const newX = Math.max(minX, Math.min(maxX, minX + overshoot));
              dx = newX - x;
              x = newX;
            } else {
              dx = plannedDx;
              x = targetX;
            }
            x = Math.max(minX, Math.min(maxX, x));
            return { state, dx, flip, x };
          } else {
            idleDuration = MIN_IDLE_DURATION_MS + random() * (MAX_IDLE_DURATION_MS - MIN_IDLE_DURATION_MS);
          }
        }
      }
      return { state, dx: 0, flip, x };
    }

    // 5. WALK 상태 처리
    let dx = 0;
    if (state === STATES.WALK) {
      if (isHovered) {
        return { state, dx: 0, flip, x };
      }

      stateTimer += dt;
      const plannedDx = walkDirection * walkSpeed * (dt / 1000);
      const targetX = x + plannedDx;

      if (targetX >= maxX) {
        const overshoot = targetX - maxX;
        walkDirection = -1;
        flip = true;
        const newX = Math.max(minX, Math.min(maxX, maxX - overshoot));
        dx = newX - x;
        x = newX;
      } else if (targetX <= minX) {
        const overshoot = minX - targetX;
        walkDirection = 1;
        flip = false;
        const newX = Math.max(minX, Math.min(maxX, minX + overshoot));
        dx = newX - x;
        x = newX;
      } else {
        dx = plannedDx;
        x = targetX;
      }

      if (stateTimer >= walkDuration) {
        state = STATES.IDLE;
        stateTimer = 0;
        idleDuration = MIN_IDLE_DURATION_MS + random() * (MAX_IDLE_DURATION_MS - MIN_IDLE_DURATION_MS);
      }
    }

    x = Math.max(minX, Math.min(maxX, x));
    return { state, dx, flip, x };
  }

  function setBounds(newBounds = {}) {
    if (Number.isFinite(newBounds.minX)) minX = newBounds.minX;
    if (Number.isFinite(newBounds.maxX)) maxX = newBounds.maxX;
    x = Math.max(minX, Math.min(maxX, x));
  }

  function setX(newX) {
    if (Number.isFinite(newX)) {
      x = Math.max(minX, Math.min(maxX, newX));
    }
  }

  return {
    tick,
    on,
    getState: () => state,
    getX: () => x,
    getFacing: () => (flip ? 'left' : 'right'),
    setBounds,
    setX,
  };
}

module.exports = {
  createFsm,
  STATES,
};
