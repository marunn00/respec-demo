const test = require("node:test");
const assert = require("node:assert/strict");
const { createDesktopPetFsm } = require("../fsm.js");

test("clamps movement inside workArea excluding Dock and caps per-tick step", () => {
  const fsm = createDesktopPetFsm({ x: 0, y: 0, width: 1440, height: 860, petSize: 128 });
  fsm.setPos(1400, 900);
  const pos = fsm.getPos();
  assert.ok(pos.x <= 1440 - 128);
  assert.ok(pos.y <= 860 - 128);

  fsm.setPos(-40, -20);
  const clampedMin = fsm.getPos();
  assert.equal(clampedMin.x, 0);
  assert.equal(clampedMin.y, 0);

  const moved = fsm.step(1000, { isNight: false });
  assert.ok(Math.abs(moved.dx) <= 40);
  assert.ok(Math.abs(moved.dy) <= 40);
});

test("respects non-zero workArea origin (e.g. left Dock / top menu bar) and reverses at edge", () => {
  const fsm = createDesktopPetFsm({ x: 80, y: 25, width: 1360, height: 835, petSize: 128 });
  fsm.setPos(0, 0);
  assert.deepEqual(fsm.getPos(), { x: 80, y: 25 });

  // Force WALK toward right boundary and verify clamping + direction flip
  fsm.setState("WALK", { direction: 1, durationMs: 5000 });
  fsm.setPos(80 + 1360 - 128 - 2, 25 + 400);
  const res = fsm.step(1000, { isNight: false });
  const after = fsm.getPos();
  assert.ok(after.x <= 80 + 1360 - 128);
  assert.ok(res.dx <= 40);
  assert.equal(fsm.getDirection(), -1);
});

test("pauses movement when hovered or talking, and jumps into CELEBRATE cleanly", () => {
  const fsm = createDesktopPetFsm({ x: 0, y: 0, width: 1200, height: 800, petSize: 128 });
  fsm.setState("WALK", { direction: 1, durationMs: 5000 });
  fsm.setHover(true);
  const before = fsm.getPos();
  const hoverStep = fsm.step(2000, { isNight: false });
  assert.deepEqual(fsm.getPos(), before);
  assert.equal(hoverStep.dx, 0);

  fsm.setHover(false);
  fsm.setTalking(true);
  assert.equal(fsm.getState(), "TALK");
  const talkStep = fsm.step(2000, { isNight: false });
  assert.deepEqual(fsm.getPos(), before);
  assert.equal(talkStep.dx, 0);

  fsm.setTalking(false);
  fsm.triggerCelebrate();
  assert.equal(fsm.getState(), "CELEBRATE");

  // Stays in CELEBRATE briefly, then returns to IDLE after duration elapses
  fsm.step(1000, { isNight: false });
  assert.equal(fsm.getState(), "CELEBRATE");
  fsm.step(2500, { isNight: false });
  assert.equal(fsm.getState(), "IDLE");
});

test("enters REST during night drowsiness and supports DRAG lifecycle", () => {
  const fsm = createDesktopPetFsm({ x: 0, y: 0, width: 1200, height: 800, petSize: 128 });
  fsm.setState("WALK", { direction: 1, durationMs: 5000 });
  const nightStep = fsm.step(500, { isNight: true });
  assert.equal(fsm.getState(), "REST");
  assert.equal(nightStep.dx, 0);

  fsm.startDrag();
  assert.equal(fsm.getState(), "DRAG");
  fsm.dragTo(2000, 2000);
  assert.deepEqual(fsm.getPos(), { x: 1200 - 128, y: 800 - 128 });
  fsm.endDrag();
  assert.equal(fsm.getState(), "IDLE");
});

test("resetInteraction clears hover, talking, and drag states so re-opened pet moves normally", () => {
  const fsm = createDesktopPetFsm({ x: 0, y: 0, width: 1200, height: 800, petSize: 128 });
  fsm.setHover(true);
  fsm.setTalking(true);
  assert.equal(fsm.getState(), "TALK");

  fsm.resetInteraction();
  assert.equal(fsm.getState(), "IDLE");

  fsm.setState("WALK", { direction: 1, durationMs: 4000 });
  const before = fsm.getPos();
  const moved = fsm.step(1000, { isNight: false });
  assert.ok(moved.dx > 0);
  assert.notDeepEqual(fsm.getPos(), before);
});
