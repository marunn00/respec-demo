import { prisma, runSqliteTx } from "./db";
import { publishUserEvent } from "./events";
import { kstTime } from "./life/clock";
import {
  computeLevelFromXp,
  PET_WITH_ROOM_INCLUDE,
  serializePet,
  type PetSummary,
} from "./pets";
import { computeFourPillars, FIVE_ELEMENTS, type FiveElement } from "./saju";
import type { FormStage, PetGenome, PetTraits, Rarity } from "./types";
import { ApiError } from "./users";

export { computeLevelFromXp };

export function xpForLevel(level: number): number {
  return 50 * Math.max(0, Math.floor(level) - 1);
}

export interface EvolutionEligibility {
  eligible: boolean;
  nextStage?: FormStage;
  reason?: string;
}

export interface BehaviorStats {
  nightCompletions: number;
  streakDays: number;
  proofCount: number;
  dominantElement?: string;
  mealCount?: number;
  sajuCount?: number;
  diaryCount?: number;
}

export interface BehaviorWeights {
  rarityWeights: Record<Rarity, number>;
  palettePool: string[];
  archetypePool: string[];
  traitBias: {
    nocturnal: boolean;
    disciplined: boolean;
    scholarly: boolean;
    element?: FiveElement;
  };
}

export interface EvolutionOutcome {
  nextGenome: PetGenome;
  rarity: Rarity;
  archetype: string;
}

export interface EvolutionLogSummary {
  id: number;
  petId: number;
  fromStage: number;
  toStage: number;
  rarity: Rarity;
  archetype: string;
  genome: PetGenome;
  reason: string | null;
  createdAt: string;
}

export interface ApplyEvolutionResult {
  pet: PetSummary;
  evolutionLog: EvolutionLogSummary;
  evolutionHistory: EvolutionLogSummary[];
}

const RARITY_ORDER: readonly Rarity[] = ["common", "rare", "epic", "shiny"];

const ELEMENT_PALETTES: Record<FiveElement, string[]> = {
  wood: ["emerald", "jade", "forest"],
  fire: ["ember", "crimson", "amber"],
  earth: ["ochre", "cream", "sand"],
  metal: ["silver", "starlight", "platinum"],
  water: ["midnight", "cobalt", "aurora"],
};

const ELEMENT_ARCHETYPES: Record<FiveElement, string[]> = {
  wood: ["성장의 개척자", "푸른 숲의 전략가"],
  fire: ["불꽃의 실행가", "열정의 선구자"],
  earth: ["단단한 수호자", "균형 잡힌 설계자"],
  metal: ["명석한 분석가", "정밀한 완수자"],
  water: ["고요한 사색가", "별빛 탐구자"],
};

function isFiveElement(value: unknown): value is FiveElement {
  return (
    typeof value === "string" &&
    (FIVE_ELEMENTS as readonly string[]).includes(value)
  );
}

/** Checks if a pet qualifies to advance from Form I -> Form II or Form II -> Form III. */
export function checkEvolutionEligible(pet: {
  xp: number;
  level: number;
  formStage: number;
  streak?: number;
  completedTasksCount?: number;
  /** True once the pet adopted 이수용's study plan (has a StudyProfile). */
  studyLedger?: boolean;
}): EvolutionEligibility {
  // Study pets on 이수용's plan grow only from the study ledger (돌아온 횟수 + 이룬 목표,
  // src/lib/study/rules.ts computeStage): no level/streak evolution for them. Goal-track study pets
  // without a study plan keep the usual evolution.
  if (pet.studyLedger) {
    return { eligible: false, reason: "study_ledger_stage" };
  }
  const effectiveLevel = Math.max(pet.level, computeLevelFromXp(pet.xp));

  if (pet.formStage >= 3) {
    return { eligible: false, reason: "already_max_stage" };
  }

  if (pet.formStage === 1) {
    if (effectiveLevel >= 5) {
      return {
        eligible: true,
        nextStage: 2,
        reason: "Lv.5 달성으로 Form II 진화 조건 충족",
      };
    }
    if ((pet.streak ?? 0) >= 7) {
      return {
        eligible: true,
        nextStage: 2,
        reason: "7일 연속 루틴 마일스톤 달성으로 Form II 진화 조건 충족",
      };
    }
    return { eligible: false, reason: "level_too_low" };
  }

  if (pet.formStage === 2) {
    if (effectiveLevel >= 10) {
      return {
        eligible: true,
        nextStage: 3,
        reason: "Lv.10 달성으로 Form III 최종 진화 조건 충족",
      };
    }
    return { eligible: false, reason: "level_too_low" };
  }

  return { eligible: false, reason: "invalid_form_stage" };
}

/** Computes weighted rarity, palette, and archetype pools from user behavior and Saju element. */
export function computeBehaviorWeights(stats: BehaviorStats): BehaviorWeights {
  const nightBoost = Math.max(0, Math.min(stats.nightCompletions, 10));
  const streakBoost = Math.max(0, Math.min(stats.streakDays, 14));
  const proofBoost = Math.max(0, Math.min(stats.proofCount, 10));
  const lifeBonus = Math.min(
    6,
    Math.floor(((stats.mealCount ?? 0) + (stats.sajuCount ?? 0) + (stats.diaryCount ?? 0)) / 3)
  );

  const commonWeight = Math.max(
    12,
    62 - nightBoost * 4 - streakBoost * 1 - proofBoost * 2 - lifeBonus
  );
  const rareWeight =
    26 + Math.floor(streakBoost * 1.5) + Math.floor(proofBoost * 1.5) + lifeBonus;
  const epicWeight =
    10 + nightBoost * 3 + Math.floor(streakBoost * 0.8) + proofBoost + Math.floor(lifeBonus / 2);
  const shinyWeight = 2 + nightBoost * 2 + Math.floor(proofBoost * 0.8);

  const element = isFiveElement(stats.dominantElement)
    ? stats.dominantElement
    : undefined;

  const paletteSet = new Set<string>();
  if (nightBoost >= 2) {
    paletteSet.add("midnight");
    paletteSet.add("starlight");
    paletteSet.add("aurora");
  }
  if (proofBoost >= 2) {
    paletteSet.add("amber");
    paletteSet.add("platinum");
  }
  if (element) {
    for (const pal of ELEMENT_PALETTES[element]) {
      paletteSet.add(pal);
    }
  }
  if (paletteSet.size === 0) {
    paletteSet.add("amber");
    paletteSet.add("teal");
    paletteSet.add("starlight");
  }

  const archetypePool: string[] = [];
  if (nightBoost >= 2) {
    archetypePool.push("야행성 집중가", "별빛 현자");
  }
  if (streakBoost >= 5) {
    archetypePool.push("꾸준한 러너", "강철 루틴러");
  }
  if (proofBoost >= 2) {
    archetypePool.push("꼼꼼 인증가", "성실한 기록자");
  }
  if (element) {
    archetypePool.push(...ELEMENT_ARCHETYPES[element]);
  }
  if (archetypePool.length === 0) {
    archetypePool.push("균형 잡힌 동반자", "지평선 개척자", "집중 탐구자");
  }

  return {
    rarityWeights: {
      common: commonWeight,
      rare: rareWeight,
      epic: epicWeight,
      shiny: shinyWeight,
    },
    palettePool: [...paletteSet],
    archetypePool: [...new Set(archetypePool)],
    traitBias: {
      nocturnal: nightBoost >= 2,
      disciplined: streakBoost >= 5,
      scholarly: proofBoost >= 2,
      element,
    },
  };
}

function pickWeightedRarity(
  weights: Record<Rarity, number>,
  rollValue: number
): Rarity {
  const total = RARITY_ORDER.reduce(
    (sum, key) => sum + Math.max(0, weights[key]),
    0
  );
  if (total <= 0) return "common";

  const clamped = Math.max(0, Math.min(0.9999999, rollValue));
  let cursor = clamped * total;
  for (const rarity of RARITY_ORDER) {
    const w = Math.max(0, weights[rarity]);
    if (cursor < w) {
      return rarity;
    }
    cursor -= w;
  }
  return RARITY_ORDER[RARITY_ORDER.length - 1];
}

function pickFromPool(pool: string[], rollValue: number, fallback: string): string {
  if (pool.length === 0) return fallback;
  const clamped = Math.max(0, Math.min(0.9999999, rollValue));
  const index = Math.floor(clamped * pool.length);
  return pool[index] ?? fallback;
}

function evolveTraitsForStage(
  current: PetTraits,
  nextStage: FormStage,
  rarity: Rarity,
  weights: BehaviorWeights
): PetTraits {
  const isHighTier = rarity === "epic" || rarity === "shiny";
  if (nextStage === 2) {
    return {
      headGear: weights.traitBias.scholarly ? "crown_band" : "band_1",
      tailBack: current.tailBack === "ribbon_1" ? "ribbon_2" : "tail_2",
      auraWing: isHighTier || weights.traitBias.nocturnal ? "wing_1" : current.auraWing,
      eyes: weights.traitBias.nocturnal ? "mystic" : "bright",
      effect: rarity === "shiny" ? "starlight" : isHighTier ? "spark" : "ember",
    };
  }

  // Form III
  return {
    headGear: rarity === "shiny" ? "halo_crown" : "horn_2",
    tailBack: current.tailBack.startsWith("ribbon") ? "ribbon_3" : "tail_3",
    auraWing: isHighTier || weights.traitBias.nocturnal ? "wing_3" : "wing_2",
    eyes: weights.traitBias.nocturnal ? "mystic" : "radiant",
    effect: rarity === "shiny" ? "aurora" : "constellation",
  };
}

/** Rolls a deterministic-friendly weighted evolution genome for Form II or Form III. */
export function rollEvolutionOutcome(
  current: PetGenome,
  nextStage: FormStage,
  weights: BehaviorWeights,
  rng: () => number = Math.random
): EvolutionOutcome {
  const rarity = pickWeightedRarity(weights.rarityWeights, rng());
  const paletteId = pickFromPool(weights.palettePool, rng(), current.paletteId);
  const archetype = pickFromPool(weights.archetypePool, rng(), current.archetype);
  const traits = evolveTraitsForStage(current.traits, nextStage, rarity, weights);

  const nextGenome: PetGenome = {
    species: current.species,
    formStage: nextStage,
    paletteId,
    rarity,
    traits,
    archetype,
  };

  return { nextGenome, rarity, archetype };
}

function serializeEvolutionLog(row: {
  id: number;
  petId: number;
  fromStage: number;
  toStage: number;
  rarity: string;
  archetype: string;
  genomeJson: string;
  reason: string | null;
  createdAt: Date;
}): EvolutionLogSummary {
  return {
    id: row.id,
    petId: row.petId,
    fromStage: row.fromStage,
    toStage: row.toStage,
    rarity: row.rarity as Rarity,
    archetype: row.archetype,
    genome: JSON.parse(row.genomeJson) as PetGenome,
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Returns current evolution eligibility and past EvolutionLog history for a pet. */
export async function getPetEvolutionStatus(
  userId: number,
  petId: number
): Promise<{
  pet: PetSummary;
  eligibility: EvolutionEligibility;
  evolutionHistory: EvolutionLogSummary[];
}> {
  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    include: PET_WITH_ROOM_INCLUDE,
  });
  if (!pet) {
    throw new ApiError(404, "pet_not_found");
  }
  const [completedTasksCount, logs] = await Promise.all([
    prisma.task.count({ where: { petId, status: "done" } }),
    prisma.evolutionLog.findMany({
      where: { petId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    }),
  ]);

  const eligibility = checkEvolutionEligible({
    xp: pet.xp,
    level: pet.level,
    formStage: pet.formStage,
    streak: pet.streak,
    completedTasksCount,
    studyLedger: (await prisma.studyProfile.count({ where: { petId } })) > 0,
  });

  return {
    pet: serializePet(pet),
    eligibility,
    evolutionHistory: logs.map(serializeEvolutionLog),
  };
}

/**
 * Verifies evolution eligibility, computes behavior weights from task history and Saju,
 * persists the evolved Pet + EvolutionLog in a transaction, and publishes a `pet_evolved` event.
 */
export async function applyPetEvolution(
  userId: number,
  petId: number,
  rng: () => number = Math.random
): Promise<ApplyEvolutionResult> {
  const outcome = await runSqliteTx(async (tx) => {
    const pet = await tx.pet.findFirst({
      where: { id: petId, userId },
      include: {
        user: {
          select: {
            nickname: true,
            birthDate: true,
            birthHour: true,
            birthMinute: true,
            birthCalendar: true,
            birthIsLeapMonth: true,
          },
        },
        ...PET_WITH_ROOM_INCLUDE,
      },
    });
    if (!pet) {
      throw new ApiError(404, "pet_not_found");
    }

    const [doneTasks, mealLogs, readingLogs, diaryCount] = await Promise.all([
      tx.task.findMany({
        where: { petId, status: "done" },
        select: {
          completedAt: true,
          reflectionText: true,
          proofImagePath: true,
        },
      }),
      tx.mealLog.findMany({
        where: { petId },
        select: { createdAt: true, photoPath: true },
      }),
      tx.lifeReading.findMany({
        where: { petId },
        select: { createdAt: true },
      }),
      tx.petDiaryEntry.count({ where: { petId } }),
    ]);

    const eligibility = checkEvolutionEligible({
      xp: pet.xp,
      level: pet.level,
      formStage: pet.formStage,
      streak: pet.streak,
      completedTasksCount: doneTasks.length,
      studyLedger: (await tx.studyProfile.count({ where: { petId } })) > 0,
    });

    if (!eligibility.eligible || !eligibility.nextStage) {
      throw new ApiError(400, "not_eligible");
    }

    let nightCompletions = 0;
    let proofCount = 0;
    for (const task of doneTasks) {
      if (task.completedAt) {
        const hour = kstTime(task.completedAt).hour;
        if (hour >= 21 || hour < 5) {
          nightCompletions += 1;
        }
      }
      if (task.reflectionText || task.proofImagePath) {
        proofCount += 1;
      }
    }
    for (const meal of mealLogs) {
      const hour = kstTime(meal.createdAt).hour;
      if (hour >= 21 || hour < 5) {
        nightCompletions += 1;
      }
      if (meal.photoPath) {
        proofCount += 1;
      }
    }
    for (const reading of readingLogs) {
      const hour = kstTime(reading.createdAt).hour;
      if (hour >= 21 || hour < 5) {
        nightCompletions += 1;
      }
    }

    let dominantElement: string | undefined;
    if (pet.user.birthDate) {
      try {
        dominantElement = computeFourPillars(
          pet.user.birthDate,
          pet.user.birthHour,
          {
            birthMinute: pet.user.birthMinute,
            calendarType: pet.user.birthCalendar === "lunar" ? "lunar" : "solar",
            isLeapMonth: pet.user.birthIsLeapMonth,
          }
        ).dominant;
      } catch {
        dominantElement = undefined;
      }
    }

    const currentPet = serializePet(pet);
    const weights = computeBehaviorWeights({
      nightCompletions,
      streakDays: pet.streak,
      proofCount,
      dominantElement,
      mealCount: mealLogs.length,
      sajuCount: readingLogs.length,
      diaryCount,
    });
    const rolled = rollEvolutionOutcome(
      currentPet.genome,
      eligibility.nextStage,
      weights,
      rng
    );

    const updatedPet = await tx.pet.update({
      where: { id: petId },
      data: {
        formStage: eligibility.nextStage,
        rarity: rolled.rarity,
        archetype: rolled.archetype,
        genomeJson: JSON.stringify(rolled.nextGenome),
        mood: "proud",
      },
      include: PET_WITH_ROOM_INCLUDE,
    });

    const createdLog = await tx.evolutionLog.create({
      data: {
        petId,
        fromStage: pet.formStage,
        toStage: eligibility.nextStage,
        rarity: rolled.rarity,
        archetype: rolled.archetype,
        genomeJson: JSON.stringify(rolled.nextGenome),
        reason: eligibility.reason ?? null,
      },
    });

    const historyRows = await tx.evolutionLog.findMany({
      where: { petId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });

    return {
      nickname: pet.user.nickname,
      fromStage: pet.formStage,
      toStage: eligibility.nextStage,
      pet: serializePet(updatedPet),
      evolutionLog: serializeEvolutionLog(createdLog),
      evolutionHistory: historyRows.map(serializeEvolutionLog),
    };
  });

  publishUserEvent({
    type: "pet_evolved",
    nickname: outcome.nickname,
    petId: outcome.pet.id,
    payload: {
      fromStage: outcome.fromStage,
      toStage: outcome.toStage,
      rarity: outcome.evolutionLog.rarity,
      archetype: outcome.evolutionLog.archetype,
    },
    ts: new Date().toISOString(),
  });

  return {
    pet: outcome.pet,
    evolutionLog: outcome.evolutionLog,
    evolutionHistory: outcome.evolutionHistory,
  };
}
