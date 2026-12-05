const test = require("node:test");
const assert = require("node:assert/strict");
const { computePopoverBounds, shouldTogglePopoverClosed } = require("../popover.js");

const workArea = { x: 0, y: 25, width: 1440, height: 850 };
const size = { width: 300, height: 400 };

test("popover sits to the left of a pet near the right edge, bottom-aligned", () => {
  const pet = { x: 1200, y: 635, width: 220, height: 240 };
  const b = computePopoverBounds(pet, workArea, size);
  assert.equal(b.width, 300);
  assert.equal(b.height, 400);
  assert.ok(b.x + b.width <= pet.x + 40);
  assert.equal(b.y + b.height, pet.y + pet.height);
});

test("popover flips to the right when there is no room on the left", () => {
  const pet = { x: 20, y: 635, width: 220, height: 240 };
  const b = computePopoverBounds(pet, workArea, size);
  assert.ok(b.x >= pet.x + pet.width - 40);
  assert.ok(b.x + b.width <= workArea.x + workArea.width);
});

test("popover is clamped inside the work area vertically", () => {
  const pet = { x: 700, y: 30, width: 220, height: 240 };
  const b = computePopoverBounds(pet, workArea, size);
  assert.ok(b.y >= workArea.y);
  assert.ok(b.y + b.height <= workArea.y + workArea.height);
});

test("clicking the same pet right after blur-hide closes instead of reopening", () => {
  assert.equal(shouldTogglePopoverClosed({ lastPetId: 3, hiddenAt: 1000 }, 3, 1200), true);
  assert.equal(shouldTogglePopoverClosed({ lastPetId: 3, hiddenAt: 1000 }, 4, 1200), false);
  assert.equal(shouldTogglePopoverClosed({ lastPetId: 3, hiddenAt: 1000 }, 3, 2000), false);
  assert.equal(shouldTogglePopoverClosed({ lastPetId: null, hiddenAt: 0 }, 3, 10), false);
});
