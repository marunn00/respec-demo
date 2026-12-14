import { describe, it, expect } from "vitest";
import {
  composePetFrame,
  createPetSpriteDataUrl,
  getAnimationFrameCount,
  GRID_SIZE,
  type AnimState,
  type PetGenome,
  type PetWearables,
} from "../src";

const SPECIES = ["fox", "cat", "owl", "dragon", "shiba", "spirit"] as const;
const FORMS = [1, 2, 3] as const;
const RARITIES = ["common", "rare", "epic", "shiny"] as const;
const ANIM_STATES: Record<AnimState, number> = {
  idle: 2,
  walk: 4,
  talk: 2,
  happy: 4,
  rest: 2,
};

const CATALOG_WEARABLES = {
  head: ["hat_beret", "hat_crown", "hat_headset", "hat_cap", "hat_ribbon"],
  face: ["glasses_round", "glasses_sunglasses", "face_blush", "face_monocle"],
  back: ["cape_star", "back_backpack", "back_book", "back_charm"],
} as const;

const NO_WEARABLES: PetWearables = { head: null, face: null, back: null };

function countByteDiffs(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) diff++;
  }
  return diff;
}

function assertBinaryAlphaAndNonEmpty(buf: Uint8ClampedArray, minPixels = 80): void {
  expect(buf.length).toBe(GRID_SIZE * GRID_SIZE * 4);
  let nonEmpty = 0;
  for (let i = 3; i < buf.length; i += 4) {
    expect(buf[i] === 0 || buf[i] === 255).toBe(true);
    if (buf[i] === 255) nonEmpty++;
  }
  expect(nonEmpty).toBeGreaterThan(minPixels);
}

describe("pixel-engine compositor", () => {
  it("outputs 64x64 RGBA with strictly binary alpha (0 or 255) for all species/forms/rarities/directions", () => {
    expect(GRID_SIZE).toBe(64);
    const dirs = ["front", "back", "left", "right"] as const;
    for (const species of SPECIES) {
      for (const formStage of FORMS) {
        for (const rarity of RARITIES) {
          for (const facing of dirs) {
            const buf = composePetFrame(
              {
                species,
                formStage,
                paletteId: "default",
                rarity,
                traits: {
                  headGear: "horn_1",
                  tailBack: "tail_1",
                  auraWing: "wing_1",
                  eyes: "sharp",
                  effect: "spark",
                },
                archetype: "야행성",
              },
              { head: "hat_beret", face: "glasses_round", back: "cape_star" },
              "idle",
              0,
              facing
            );
            assertBinaryAlphaAndNonEmpty(buf, 120);
          }
        }
      }
    }
  });

  it("changes pixels visibly across formStage 1->2->3, shiny rarity, and wearable slots", () => {
    const baseGenome: PetGenome = {
      species: "fox",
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
      archetype: "기본",
    };
    const f1 = composePetFrame(baseGenome, NO_WEARABLES, "idle", 0);
    const f2 = composePetFrame({ ...baseGenome, formStage: 2 }, NO_WEARABLES, "idle", 0);
    const f3 = composePetFrame(
      { ...baseGenome, formStage: 3, rarity: "shiny" },
      { head: "hat_crown", face: null, back: null },
      "idle",
      0
    );
    expect(countByteDiffs(f1, f2)).toBeGreaterThan(100);
    expect(countByteDiffs(f1, f3)).toBeGreaterThan(100);
    expect(countByteDiffs(f2, f3)).toBeGreaterThan(100);
  });

  it("supports all 5 animation states with expected frame counts and visible motion", () => {
    const genome: PetGenome = {
      species: "cat",
      formStage: 2,
      paletteId: "default",
      rarity: "rare",
      traits: {
        headGear: "band_1",
        tailBack: "tail_2",
        auraWing: "none",
        eyes: "bright",
        effect: "none",
      },
      archetype: "기본",
    };

    const idle0 = composePetFrame(genome, NO_WEARABLES, "idle", 0);

    for (const [state, count] of Object.entries(ANIM_STATES) as [AnimState, number][]) {
      expect(getAnimationFrameCount(state)).toBe(count);
      const frames: Uint8ClampedArray[] = [];
      for (let i = 0; i < count; i++) {
        const frame = composePetFrame(genome, NO_WEARABLES, state, i);
        assertBinaryAlphaAndNonEmpty(frame, 80);
        frames.push(frame);
      }
      // Every animation state should animate between frame 0 and frame 1
      expect(countByteDiffs(frames[0], frames[1])).toBeGreaterThan(10);
      if (state !== "idle") {
        // At least one frame of non-idle animation differs from idle0
        const maxDiffFromIdle = Math.max(...frames.map((f) => countByteDiffs(idle0, f)));
        expect(maxDiffFromIdle).toBeGreaterThan(10);
      }
    }
  });

  it("renders all 13 catalog wearables distinctly across head, face, and back slots", () => {
    const genome: PetGenome = {
      species: "shiba",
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
      archetype: "기본",
    };
    const base = composePetFrame(genome, NO_WEARABLES, "idle", 0);

    const renderedById = new Map<string, Uint8ClampedArray>();
    for (const id of CATALOG_WEARABLES.head) {
      const buf = composePetFrame(genome, { ...NO_WEARABLES, head: id }, "idle", 0);
      assertBinaryAlphaAndNonEmpty(buf);
      expect(countByteDiffs(base, buf)).toBeGreaterThan(20);
      renderedById.set(id, buf);
    }
    // 1단계 알은 얼굴이 없어 얼굴 착용 아이템을 그리지 않으므로, 얼굴 슬롯은 2단계로 확인
    const faceGenome: PetGenome = { ...genome, formStage: 2 };
    const faceBase = composePetFrame(faceGenome, NO_WEARABLES, "idle", 0);
    for (const id of CATALOG_WEARABLES.face) {
      const buf = composePetFrame(faceGenome, { ...NO_WEARABLES, face: id }, "idle", 0);
      assertBinaryAlphaAndNonEmpty(buf);
      expect(countByteDiffs(faceBase, buf)).toBeGreaterThan(8);
      renderedById.set(id, buf);
    }
    // 1단계 알은 등 착용 아이템이 정면에서 알 뒤에 가려지므로 뒷모습에서 확인
    const backBase = composePetFrame(genome, NO_WEARABLES, "idle", 0, "back");
    for (const id of CATALOG_WEARABLES.back) {
      const buf = composePetFrame(genome, { ...NO_WEARABLES, back: id }, "idle", 0, "back");
      assertBinaryAlphaAndNonEmpty(buf);
      expect(countByteDiffs(backBase, buf)).toBeGreaterThan(20);
      renderedById.set(id, buf);
    }

    const entries = [...renderedById.entries()];
    for (let i = 0; i < entries.length; i++) {
      for (let j = i + 1; j < entries.length; j++) {
        expect(countByteDiffs(entries[i][1], entries[j][1])).toBeGreaterThan(8);
      }
    }
  });

  it("renders all evolution trait IDs distinctly with binary alpha", () => {
    const baseGenome: PetGenome = {
      species: "dragon",
      formStage: 2,
      paletteId: "default",
      rarity: "epic",
      traits: {
        headGear: "none",
        tailBack: "tail_1",
        auraWing: "none",
        eyes: "default",
        effect: "none",
      },
      archetype: "기본",
    };
    const base = composePetFrame(baseGenome, NO_WEARABLES, "idle", 0);

    for (const headGear of ["band_1", "crown_band", "horn_1", "horn_2", "halo_crown"]) {
      const buf = composePetFrame(
        { ...baseGenome, traits: { ...baseGenome.traits, headGear } },
        NO_WEARABLES,
        "idle",
        0
      );
      assertBinaryAlphaAndNonEmpty(buf);
      expect(countByteDiffs(base, buf)).toBeGreaterThan(12);
    }

    // v4 chibi bodies fully occlude tail extras from the front; they read from the side.
    const sideBase = composePetFrame(baseGenome, NO_WEARABLES, "idle", 0, "right");
    for (const tailBack of ["tail_2", "tail_3", "ribbon_1", "ribbon_2", "ribbon_3"]) {
      const buf = composePetFrame(
        { ...baseGenome, traits: { ...baseGenome.traits, tailBack } },
        NO_WEARABLES,
        "idle",
        0,
        "right"
      );
      assertBinaryAlphaAndNonEmpty(buf);
      expect(countByteDiffs(sideBase, buf)).toBeGreaterThan(8);
    }

    for (const auraWing of ["wing_1", "wing_2", "wing_3"]) {
      const buf = composePetFrame(
        { ...baseGenome, traits: { ...baseGenome.traits, auraWing } },
        NO_WEARABLES,
        "idle",
        0
      );
      assertBinaryAlphaAndNonEmpty(buf);
      expect(countByteDiffs(base, buf)).toBeGreaterThan(20);
    }

    for (const eyes of ["bright", "mystic", "radiant", "sharp"]) {
      const buf = composePetFrame(
        { ...baseGenome, traits: { ...baseGenome.traits, eyes } },
        NO_WEARABLES,
        "idle",
        0
      );
      assertBinaryAlphaAndNonEmpty(buf);
      expect(countByteDiffs(base, buf)).toBeGreaterThan(4);
    }

    for (const effect of ["ember", "spark", "starlight", "aurora", "constellation"]) {
      const buf = composePetFrame(
        { ...baseGenome, traits: { ...baseGenome.traits, effect } },
        NO_WEARABLES,
        "idle",
        0
      );
      assertBinaryAlphaAndNonEmpty(buf);
      expect(countByteDiffs(base, buf)).toBeGreaterThan(12);
    }
  });

  it("produces distinct silhouettes for all 6 species and valid PNG data URLs", () => {
    const renders = SPECIES.map((species) =>
      composePetFrame(
        {
          species,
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
          archetype: "기본",
        },
        NO_WEARABLES,
        "idle",
        0
      )
    );
    for (let i = 0; i < renders.length; i++) {
      for (let j = i + 1; j < renders.length; j++) {
        expect(countByteDiffs(renders[i], renders[j])).toBeGreaterThan(150);
      }
    }

    const url = createPetSpriteDataUrl(
      {
        species: "owl",
        formStage: 3,
        paletteId: "midnight",
        rarity: "shiny",
        traits: {
          headGear: "halo_crown",
          tailBack: "tail_3",
          auraWing: "wing_3",
          eyes: "mystic",
          effect: "aurora",
        },
        archetype: "별빛 현자",
      },
      NO_WEARABLES,
      "idle",
      0,
      2
    );
    expect(url.startsWith("data:image/png;base64,")).toBe(true);
    const bytes = Buffer.from(url.slice("data:image/png;base64,".length), "base64");
    expect(bytes[0]).toBe(0x89);
    expect(bytes[1]).toBe(0x50);
    expect(bytes[2]).toBe(0x4e);
    expect(bytes[3]).toBe(0x47);
  });

  it("returns byte-for-byte identical data URLs even when document/canvas exists (SSR hydration safety)", () => {
    const ssrGenome = {
      species: "fox" as const,
      formStage: 2 as const,
      paletteId: "ember",
      rarity: "rare" as const,
      traits: {
        headGear: "none",
        tailBack: "tail_2",
        auraWing: "spark",
        eyes: "star",
        effect: "sparkle",
      },
      archetype: "집중 탐구자",
    };

    const ssrUrl = createPetSpriteDataUrl(ssrGenome, NO_WEARABLES, "happy", 0, 1);

    const g = globalThis as { document?: unknown; ImageData?: unknown };
    const hadDoc = "document" in g;
    const prevDoc = g.document;
    const hadImageData = "ImageData" in g;
    const prevImageData = g.ImageData;
    try {
      g.ImageData = class {
        constructor(public data: Uint8ClampedArray, public width: number, public height: number) {}
      };
      g.document = {
        createElement: () => ({
          width: 0,
          height: 0,
          getContext: () => ({
            imageSmoothingEnabled: true,
            putImageData: () => {},
            drawImage: () => {},
            clearRect: () => {},
          }),
          toDataURL: () => "data:image/png;base64,BROWSER_CANVAS_DIFFERS",
        }),
      };
      const clientUrl = createPetSpriteDataUrl(ssrGenome, NO_WEARABLES, "happy", 0, 1);
      expect(clientUrl).toBe(ssrUrl);
    } finally {
      if (hadDoc) {
        g.document = prevDoc;
      } else {
        delete g.document;
      }
      if (hadImageData) {
        g.ImageData = prevImageData;
      } else {
        delete g.ImageData;
      }
    }
  });

  it("renders distinct 4-directional views (front/back/left/right) and hides face wearables on back", () => {
    const foxGenome: PetGenome = {
      species: "fox",
      formStage: 2,
      paletteId: "default",
      rarity: "rare",
      traits: {
        headGear: "none",
        tailBack: "tail_1",
        auraWing: "none",
        eyes: "bright",
        effect: "none",
      },
      archetype: "탐험가",
    };

    const front = composePetFrame(foxGenome, NO_WEARABLES, "walk", 1, "front");
    const back = composePetFrame(foxGenome, NO_WEARABLES, "walk", 1, "back");
    const right = composePetFrame(foxGenome, NO_WEARABLES, "walk", 1, "right");
    const left = composePetFrame(foxGenome, NO_WEARABLES, "walk", 1, "left");

    expect(countByteDiffs(front, back)).toBeGreaterThan(250);
    expect(countByteDiffs(front, right)).toBeGreaterThan(250);
    expect(countByteDiffs(back, right)).toBeGreaterThan(250);
    expect(countByteDiffs(left, right)).toBeGreaterThan(250);

    // Back view hides face wearables while showing back wearables prominently
    const backPlain = composePetFrame(foxGenome, NO_WEARABLES, "idle", 0, "back");
    const backWithGlasses = composePetFrame(
      foxGenome,
      { head: null, face: "glasses_sunglasses", back: null },
      "idle",
      0,
      "back"
    );
    expect(countByteDiffs(backPlain, backWithGlasses)).toBe(0);

    const backWithCape = composePetFrame(
      foxGenome,
      { head: null, face: null, back: "cape_star" },
      "idle",
      0,
      "back"
    );
    expect(countByteDiffs(backPlain, backWithCape)).toBeGreaterThan(150);

    const urlBack = createPetSpriteDataUrl(foxGenome, NO_WEARABLES, "idle", 0, 1, "back");
    const urlLeft = createPetSpriteDataUrl(foxGenome, NO_WEARABLES, "idle", 0, 1, "left");
    expect(urlBack).not.toBe(urlLeft);
  });
});

const ALL_SPECIES = [
  "panda",
  "deer",
  "penguin",
  "koala",
  "axolotl",
  "fox",
  "cat",
  "redpanda",
  "tiger",
  "puppy",
  "spirit",
  "owl",
  "dragon",
  "shiba",
] as const;

describe("pixel-engine v4 species", () => {
  it.each(ALL_SPECIES)("renders %s forms 1-3 in 4 facings with binary alpha", (species) => {
    const facings = ["front", "back", "left", "right"] as const;
    const states: AnimState[] = ["idle", "walk", "talk", "happy", "rest"];
    for (const formStage of FORMS) {
      for (const facing of facings) {
        for (const state of states) {
          const buf = composePetFrame(
            {
              species: species as PetGenome["species"],
              formStage,
              paletteId: "default",
              rarity: "common",
              traits: {
                headGear: "none",
                tailBack: "tail_1",
                auraWing: "none",
                eyes: "default",
                effect: "none",
              },
              archetype: "기본",
            },
            NO_WEARABLES,
            state,
            0,
            facing
          );
          expect(buf.length).toBe(64 * 64 * 4);
          let opaque = 0;
          for (let i = 3; i < buf.length; i += 4) {
            if (buf[i] !== 0 && buf[i] !== 255) throw new Error(`non-binary alpha ${buf[i]}`);
            if (buf[i] === 255) opaque++;
          }
          expect(opaque).toBeGreaterThanOrEqual(300);
        }
      }
    }
  });
});
