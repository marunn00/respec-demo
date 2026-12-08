const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("extractSpeciesIds parses the SpeciesId union from types.ts source", async () => {
  const { extractSpeciesIds } = await import("../scripts/species-ids.mjs");
  const v2 = 'export type SpeciesId = "fox" | "cat" | "owl" | "dragon" | "shiba" | "spirit";';
  assert.deepEqual(extractSpeciesIds(v2), ["fox", "cat", "owl", "dragon", "shiba", "spirit"]);
  const v4 = `export type SpeciesId =
  | "panda"
  | "deer"
  | "redpanda" // comment
  | "shiba";
export type FormStage = 1 | 2 | 3;`;
  assert.deepEqual(extractSpeciesIds(v4), ["panda", "deer", "redpanda", "shiba"]);
  assert.deepEqual(extractSpeciesIds("nothing here"), []);
});

test("the current engine source yields a non-empty species list", async () => {
  const { extractSpeciesIds } = await import("../scripts/species-ids.mjs");
  const src = fs.readFileSync(
    path.join(__dirname, "../../../packages/pixel-engine/src/types.ts"),
    "utf8"
  );
  assert.ok(extractSpeciesIds(src).length >= 6);
});

test("bundled engine renders every species listed in the bundle manifest", async (t) => {
  const manifestPath = path.join(__dirname, "../renderer/vendor/pixel-engine-manifest.mjs");
  if (!fs.existsSync(manifestPath)) {
    t.skip("bundle not built yet (npm run bundle:pixels)");
    return;
  }
  const manifest = (await import("../renderer/vendor/pixel-engine-manifest.mjs")).default;
  assert.ok(Array.isArray(manifest.species) && manifest.species.length > 0);
  const engine = await import("../renderer/vendor/pixel-engine.mjs");
  for (const species of manifest.species) {
    const rgba = engine.composePetFrame(
      {
        species,
        formStage: 1,
        paletteId: "default",
        rarity: "common",
        traits: { headGear: "none", tailBack: "tail_1", auraWing: "none", eyes: "default", effect: "none" },
        archetype: "companion",
      },
      { head: null, face: null, back: null },
      "idle",
      0,
      "front"
    );
    assert.equal(rgba.length, engine.GRID_SIZE * engine.GRID_SIZE * 4);
  }
});
