const test = require("node:test");
const assert = require("node:assert/strict");
const { createDesktopPetFsm, isDrowsy } = require("../fsm.js");

test("isDrowsy follows the real activity, then the sleep slot, then night hours", () => {
  const noon = new Date(2026, 11, 5, 12, 0, 0);
  const lateNight = new Date(2026, 11, 5, 23, 30, 0);
  assert.equal(isDrowsy("sleep", noon), true);
  // "rest" is a quiet slot, not sleep: a pet reading a book stays awake.
  assert.equal(isDrowsy("rest", noon), false);
  assert.equal(isDrowsy("rest", noon, "read"), false);
  assert.equal(isDrowsy("rest", noon, "nap"), true);
  assert.equal(isDrowsy("sleep", noon, "stroll"), false);
  assert.equal(isDrowsy("morning", lateNight), false);
  assert.equal(isDrowsy(null, lateNight), true);
  assert.equal(isDrowsy(undefined, noon), false);
});

test("drowsy step puts pet into REST and wakes back to IDLE", () => {
  const fsm = createDesktopPetFsm({ x: 0, y: 0, width: 1440, height: 860, petSize: 128 });
  const r1 = fsm.step(100, { isNight: true });
  assert.equal(r1.state, "REST");
  assert.equal(r1.dx, 0);
  const r2 = fsm.step(100, { isNight: false });
  assert.equal(r2.state, "IDLE");
});

test("a second desktop pet starts at a different x slot inside the work area", () => {
  const bounds = { x: 0, y: 0, width: 1440, height: 860, petSize: 128 };
  const a = createDesktopPetFsm(bounds);
  const b = createDesktopPetFsm({ ...bounds, slotIndex: 1 });
  assert.notEqual(a.getPos().x, b.getPos().x);
  assert.ok(b.getPos().x >= 0);
  assert.ok(b.getPos().x <= 1440 - 128);
});
