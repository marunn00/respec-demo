const test = require("node:test");
const assert = require("node:assert/strict");

test("resolveRenderableGenome falls back for species the bundled engine lacks", async () => {
  const { resolveRenderableGenome } = await import("../renderer/pet-helpers.mjs");
  const supported = ["fox", "cat", "panda"];
  const g = resolveRenderableGenome({ species: "panda", formStage: 2, paletteId: "x" }, supported);
  assert.equal(g.species, "panda");
  assert.equal(g.formStage, 2);
  assert.equal(g.paletteId, "x");
  const unknown = resolveRenderableGenome({ species: "unicorn", formStage: 3 }, supported);
  assert.equal(unknown.species, "fox");
  assert.equal(unknown.formStage, 3);
  assert.equal(resolveRenderableGenome(null, supported).species, "fox");
  assert.equal(resolveRenderableGenome({ species: "cat", formStage: 9 }, supported).formStage, 1);
  // Fallback picks the first supported species when "fox" is gone (v4 engine).
  assert.equal(resolveRenderableGenome({ species: "x" }, ["panda", "deer"]).species, "panda");
  // Without a species list, trust the genome's species.
  assert.equal(resolveRenderableGenome({ species: "owl", formStage: 1 }, null).species, "owl");
});

test("event bubble copy has no emoji and proactive messages last 8 s", async () => {
  const { eventBubbleText, PROACTIVE_BUBBLE_MS } = await import("../renderer/pet-helpers.mjs");
  assert.equal(PROACTIVE_BUBBLE_MS, 8000);
  for (const type of ["task_completed", "pet_evolved", "meal_logged"]) {
    const text = eventBubbleText(type);
    assert.ok(text && text.length > 0);
    assert.doesNotMatch(text, /\p{Extended_Pictographic}/u);
  }
  assert.equal(eventBubbleText("unknown"), null);
});

test("chatRoleClass maps server roles to bubble sides", async () => {
  const { chatRoleClass } = await import("../renderer/pet-helpers.mjs");
  assert.equal(chatRoleClass({ role: "user" }), "me");
  assert.equal(chatRoleClass({ role: "assistant" }), "pet");
  assert.equal(chatRoleClass({ role: "assistant", isProactive: true }), "pet proactive");
});
