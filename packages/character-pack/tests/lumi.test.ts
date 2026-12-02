import { describe, expect, it } from "vitest";
import {
  composeLumiFrame,
  evaluateLumiEvolution,
  GRID_SIZE,
  LUMI_MODE_META,
  type AnimState,
  type CharacterMode,
  type FacingDirection,
  type FormStage,
} from "../src";

const MODES: readonly CharacterMode[] = [
  "pet_care",
  "health_watch",
  "training",
  "study_focus",
];
const DIRS: readonly FacingDirection[] = ["front", "back", "left", "right"];
const STATES: readonly AnimState[] = ["idle", "walk", "talk", "happy", "rest"];
const FORMS: readonly FormStage[] = [1, 2, 3];

function countDiffs(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
  return n;
}

describe("character-pack Lumi compositor", () => {
  it("renders crisp 64x64 strictly binary-alpha frames across variants, modes, forms, and directions", () => {
    for (const mode of MODES) {
      for (const formStage of FORMS) {
        for (const facing of DIRS) {
          const buf = composeLumiFrame({ mode, formStage, rarity: "common" }, "idle", 0, facing);
          expect(buf.length).toBe(GRID_SIZE * GRID_SIZE * 4);
          let opaque = 0;
          for (let i = 3; i < buf.length; i += 4) {
            expect(buf[i] === 0 || buf[i] === 255).toBe(true);
            if (buf[i] === 255) opaque++;
          }
          expect(opaque).toBeGreaterThan(140);
        }
      }
    }
  });

  it("is one character: every mode shares the same base body and only props change", () => {
    const bufs = MODES.map((mode) =>
      composeLumiFrame({ mode, formStage: 2, rarity: "rare" }, "talk", 0, "front")
    );
    for (let i = 0; i < bufs.length; i++) {
      for (let j = i + 1; j < bufs.length; j++) {
        const diffs = countDiffs(bufs[i], bufs[j]);
        expect(diffs).toBeGreaterThan(40);
        expect(diffs).toBeLessThan(900);
      }
    }
  });

  it("animates cleanly across all 5 states and enforces calm tone in health_watch", () => {
    expect(LUMI_MODE_META.health_watch.calmToneRequired).toBe(true);
    for (const state of STATES) {
      const f0 = composeLumiFrame(
        { mode: "training", formStage: 1, rarity: "common" },
        state,
        0,
        "front"
      );
      const f1 = composeLumiFrame(
        { mode: "training", formStage: 1, rarity: "common" },
        state,
        1,
        "front"
      );
      expect(countDiffs(f0, f1)).toBeGreaterThan(0);
    }
  });
});

describe("character-pack Lumi evolution", () => {
  it("unlocks Form II on Lv.5 or 7 active days and assigns domain archetype", () => {
    const res = evaluateLumiEvolution(1, 210, {
      petObservationLogs: 6,
      trainingCompleted: 2,
      studyImmersionSessions: 1,
      cramRescueCompletions: 0,
      activeDays: 5,
    });
    expect(res.eligible).toBe(true);
    expect(res.nextStage).toBe(2);
    expect(res.archetype).toBe("섬세한 관찰 집사");
  });

  it("assigns shiny hybrid archetype when both pet and study stats are high", () => {
    const res = evaluateLumiEvolution(2, 500, {
      petObservationLogs: 4,
      trainingCompleted: 4,
      studyImmersionSessions: 5,
      cramRescueCompletions: 2,
      activeDays: 22,
    });
    expect(res.eligible).toBe(true);
    expect(res.nextStage).toBe(3);
    expect(res.rarityHint).toBe("shiny");
    expect(res.archetype).toBe("별빛 라이프 아키텍트");
  });
});
