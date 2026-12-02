import fs from "fs";
import path from "path";
import { describe, it, expect } from "vitest";
import {
  checkEvolutionEligible,
  computeBehaviorWeights,
  computeLevelFromXp,
  rollEvolutionOutcome,
} from "@/lib/evolution";
import type { PetGenome } from "@/lib/types";

describe("evolution engine", () => {
  it("blocks_evolution_before_threshold_and_unlocks_at_lv5_and_lv10", () => {
    expect(computeLevelFromXp(0)).toBe(1);
    expect(computeLevelFromXp(195)).toBe(4);
    expect(computeLevelFromXp(200)).toBe(5);
    expect(computeLevelFromXp(450)).toBe(10);

    // Stage 1 below Lv.5 (even with 3 completed tasks and streak < 7) -> blocked
    const blocked1 = checkEvolutionEligible({
      xp: 195,
      level: 4,
      formStage: 1,
    });
    expect(blocked1.eligible).toBe(false);

    const blockedLowTasks = checkEvolutionEligible({
      xp: 75,
      level: 2,
      formStage: 1,
      streak: 3,
      completedTasksCount: 3,
    });
    expect(blockedLowTasks.eligible).toBe(false);

    // Stage 1 with streak >= 7 milestone -> unlocks Stage 2
    const unlockByStreak = checkEvolutionEligible({
      xp: 75,
      level: 2,
      formStage: 1,
      streak: 7,
    });
    expect(unlockByStreak.eligible).toBe(true);
    expect(unlockByStreak.nextStage).toBe(2);

    // Stage 1 at Lv.5 -> unlocks Stage 2
    const unlock2 = checkEvolutionEligible({
      xp: 200,
      level: 5,
      formStage: 1,
    });
    expect(unlock2.eligible).toBe(true);
    expect(unlock2.nextStage).toBe(2);

    // Stage 2 below Lv.10 -> blocked
    const blocked2 = checkEvolutionEligible({
      xp: 449,
      level: 9,
      formStage: 2,
    });
    expect(blocked2.eligible).toBe(false);

    // Stage 2 at Lv.10 -> unlocks Stage 3
    const unlock3 = checkEvolutionEligible({
      xp: 450,
      level: 10,
      formStage: 2,
    });
    expect(unlock3.eligible).toBe(true);
    expect(unlock3.nextStage).toBe(3);

    // Stage 3 -> max stage reached, blocked
    const maxed = checkEvolutionEligible({
      xp: 900,
      level: 19,
      formStage: 3,
    });
    expect(maxed.eligible).toBe(false);
  });

  it("night_activity_weights_shift_toward_epic_or_shiny_variants", () => {
    const baseGenome: PetGenome = {
      species: "fox",
      formStage: 1,
      paletteId: "default",
      rarity: "common",
      traits: {
        headGear: "none",
        tailBack: "tail_1",
        auraWing: "none",
        eyes: "sharp",
        effect: "spark",
      },
      archetype: "집중 탐구자",
    };

    const daytimeWeights = computeBehaviorWeights({
      nightCompletions: 0,
      streakDays: 1,
      proofCount: 0,
      dominantElement: "wood",
    });
    const nocturnalWeights = computeBehaviorWeights({
      nightCompletions: 8,
      streakDays: 6,
      proofCount: 4,
      dominantElement: "water",
    });

    const daytimeHighRate =
      daytimeWeights.rarityWeights.epic + daytimeWeights.rarityWeights.shiny;
    const nocturnalHighRate =
      nocturnalWeights.rarityWeights.epic +
      nocturnalWeights.rarityWeights.shiny;
    expect(nocturnalHighRate).toBeGreaterThan(daytimeHighRate);

    // Fixed RNG sequence (0.72): daytime rolls common/rare while nocturnal shifts to epic/shiny
    const fixedRng = () => 0.72;
    const dayOutcome = rollEvolutionOutcome(
      baseGenome,
      2,
      daytimeWeights,
      fixedRng
    );
    const nightOutcome = rollEvolutionOutcome(
      baseGenome,
      2,
      nocturnalWeights,
      fixedRng
    );

    expect(["common", "rare"]).toContain(dayOutcome.rarity);
    expect(["epic", "shiny"]).toContain(nightOutcome.rarity);
    expect(nightOutcome.nextGenome.formStage).toBe(2);
    expect(nightOutcome.nextGenome.rarity).toBe(nightOutcome.rarity);
    expect(nightOutcome.nextGenome.archetype).toBe(nightOutcome.archetype);
  });

  it("never_produces_childish_stage_names", () => {
    const forbidden =
      /(?:유년기|아기|\b(?:egg|baby|master)\b|(?:^|[\s·(])알(?=$|[\s·),!]))/i;

    const evolutionSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/evolution.ts"),
      "utf-8"
    );
    expect(evolutionSource).not.toMatch(forbidden);

    const componentDirs = ["src/components", "src/app"];
    const filesToCheck: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".tsx") || entry.name.endsWith(".ts")) {
          filesToCheck.push(full);
        }
      }
    };
    for (const rel of componentDirs) {
      walk(path.resolve(process.cwd(), rel));
    }
    for (const file of filesToCheck) {
      const content = fs.readFileSync(file, "utf-8");
      expect(content, `Forbidden childish stage term in ${file}`).not.toMatch(
        forbidden
      );
    }

    const genome: PetGenome = {
      species: "spirit",
      formStage: 1,
      paletteId: "starlight",
      rarity: "common",
      traits: {
        headGear: "halo_1",
        tailBack: "ribbon_1",
        auraWing: "orb_1",
        eyes: "mystic",
        effect: "starlight",
      },
      archetype: "별빛 관찰자",
    };

    const weights = computeBehaviorWeights({
      nightCompletions: 5,
      streakDays: 7,
      proofCount: 3,
      dominantElement: "fire",
    });

    for (const nextStage of [2, 3] as const) {
      for (const roll of [0.05, 0.35, 0.75, 0.99]) {
        const outcome = rollEvolutionOutcome(
          genome,
          nextStage,
          weights,
          () => roll
        );
        expect(outcome.archetype).not.toMatch(forbidden);
        expect(outcome.nextGenome.archetype).not.toMatch(forbidden);
      }
    }

    const eligible2 = checkEvolutionEligible({
      xp: 200,
      level: 5,
      formStage: 1,
    });
    expect(eligible2.reason ?? "").not.toMatch(forbidden);
  });
});
