const test = require("node:test");
const assert = require("node:assert/strict");
const {
  MAX_DESKTOP_PETS,
  createDesktopPetSet,
  applySummon,
  normalizeSummonEvent,
  buildSummonMenuItems,
} = require("../desktopPetSet.js");

test("MAX_DESKTOP_PETS matches the shared contract (2)", () => {
  assert.equal(MAX_DESKTOP_PETS, 2);
});

test("applySummon adds a pet and removes it again", () => {
  let state = createDesktopPetSet();
  let res = applySummon(state, { petId: 7, isOnDesktop: true });
  assert.deepEqual(res.pets, [7]);
  assert.deepEqual(res.evicted, []);

  state = res;
  res = applySummon(state, { petId: 7, isOnDesktop: false });
  assert.deepEqual(res.pets, []);
  assert.deepEqual(res.evicted, []);
});

test("applySummon evicts the oldest pet when a 3rd is summoned", () => {
  let state = createDesktopPetSet();
  state = applySummon(state, { petId: 1, isOnDesktop: true });
  state = applySummon(state, { petId: 2, isOnDesktop: true });
  const res = applySummon(state, { petId: 3, isOnDesktop: true });
  assert.deepEqual(res.pets, [2, 3]);
  assert.deepEqual(res.evicted, [1]);
});

test("applySummon ignores duplicate summon and keeps order", () => {
  let state = createDesktopPetSet();
  state = applySummon(state, { petId: 1, isOnDesktop: true });
  state = applySummon(state, { petId: 2, isOnDesktop: true });
  const res = applySummon(state, { petId: 1, isOnDesktop: true });
  assert.deepEqual(res.pets, [1, 2]);
  assert.deepEqual(res.evicted, []);
});

test("applySummon does not mutate the previous state", () => {
  const state = applySummon(createDesktopPetSet(), { petId: 1, isOnDesktop: true });
  const before = [...state.pets];
  applySummon(state, { petId: 2, isOnDesktop: true });
  applySummon(state, { petId: 1, isOnDesktop: false });
  assert.deepEqual(state.pets, before);
});

test("applySummon accepts raw SSE desktop_toggled events", () => {
  const res = applySummon(createDesktopPetSet(), {
    type: "desktop_toggled",
    nickname: "tester",
    petId: 5,
    payload: { isOnDesktop: true },
    ts: "2026-12-05T00:00:00.000Z",
  });
  assert.deepEqual(res.pets, [5]);
});

test("applySummon ignores invalid events and unknown removals", () => {
  const state = applySummon(createDesktopPetSet(), { petId: 1, isOnDesktop: true });
  assert.deepEqual(applySummon(state, null).pets, [1]);
  assert.deepEqual(applySummon(state, { petId: "x", isOnDesktop: true }).pets, [1]);
  assert.deepEqual(applySummon(state, { petId: 9 }).pets, [1]);
  assert.deepEqual(applySummon(state, { petId: 9, isOnDesktop: false }).pets, [1]);
});

test("applySummon honours a custom max and repairs oversized input", () => {
  let state = createDesktopPetSet();
  state = applySummon(state, { petId: 1, isOnDesktop: true }, 1);
  const res = applySummon(state, { petId: 2, isOnDesktop: true }, 1);
  assert.deepEqual(res.pets, [2]);
  assert.deepEqual(res.evicted, [1]);

  const repaired = applySummon({ pets: [1, 2, 3] }, { petId: 4, isOnDesktop: true }, 2);
  assert.deepEqual(repaired.pets, [3, 4]);
  assert.deepEqual(repaired.evicted, [1, 2]);
});

test("normalizeSummonEvent handles flat and payload shapes", () => {
  assert.deepEqual(normalizeSummonEvent({ petId: "3", isOnDesktop: false }), {
    petId: 3,
    isOnDesktop: false,
  });
  assert.deepEqual(
    normalizeSummonEvent({ petId: 4, payload: { isOnDesktop: true } }),
    { petId: 4, isOnDesktop: true }
  );
  assert.equal(normalizeSummonEvent({ petId: 0, isOnDesktop: true }), null);
});

test("buildSummonMenuItems marks summoned pets and labels them", () => {
  const items = buildSummonMenuItems(
    [
      { id: 1, name: "모찌", level: 3 },
      { id: 2, name: "", level: 1 },
    ],
    [2]
  );
  assert.deepEqual(items, [
    { petId: 1, label: "모찌 (Lv.3)", checked: false },
    { petId: 2, label: "펫 #2 (Lv.1)", checked: true },
  ]);
  assert.deepEqual(buildSummonMenuItems(null, []), []);
});
