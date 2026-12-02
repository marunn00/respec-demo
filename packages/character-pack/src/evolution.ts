import type { FormStage, LumiBehaviorStats, LumiEvolutionDecision, Rarity } from "./types";

export function computeLumiArchetype(stats: LumiBehaviorStats): {
  archetype: string;
  rarityHint: Rarity;
} {
  const petScore = stats.petObservationLogs * 2 + stats.trainingCompleted * 2;
  const studyScore = stats.studyImmersionSessions * 2 + stats.cramRescueCompletions * 2;

  if (petScore >= 10 && studyScore >= 10) {
    return { archetype: "별빛 라이프 아키텍트", rarityHint: "shiny" };
  }
  if (stats.trainingCompleted >= 6 && stats.trainingCompleted >= stats.petObservationLogs) {
    return { archetype: "다정한 행동 트레이너", rarityHint: "epic" };
  }
  if (stats.petObservationLogs >= 5 && petScore > studyScore) {
    return { archetype: "섬세한 관찰 집사", rarityHint: "rare" };
  }
  if (stats.studyImmersionSessions >= 6 && stats.studyImmersionSessions >= stats.cramRescueCompletions) {
    return { archetype: "깊은 몰입 탐구자", rarityHint: "epic" };
  }
  if (stats.cramRescueCompletions >= 4) {
    return { archetype: "불꽃 마감 전략가", rarityHint: "rare" };
  }
  return { archetype: "균형 잡힌 동반자", rarityHint: "common" };
}

export function evaluateLumiEvolution(
  currentStage: FormStage,
  xp: number,
  stats: LumiBehaviorStats
): LumiEvolutionDecision {
  const { archetype, rarityHint } = computeLumiArchetype(stats);
  const level = Math.floor(Math.max(0, xp) / 50) + 1;

  if (currentStage >= 3) {
    return {
      eligible: false,
      archetype,
      rarityHint,
      reasonKo: "이미 최고 단계(Form III)에 도달했어요.",
    };
  }

  if (currentStage === 1) {
    if (level >= 5 || stats.activeDays >= 7) {
      return {
        eligible: true,
        nextStage: 2,
        archetype,
        rarityHint,
        reasonKo:
          level >= 5
            ? "Lv.5 달성으로 Form II(성숙한 조력자) 진화 조건을 채웠어요."
            : "누적 활동 7일 달성으로 Form II 진화 조건을 채웠어요.",
      };
    }
    return {
      eligible: false,
      archetype,
      rarityHint,
      reasonKo: `Form II까지 Lv.${Math.max(0, 5 - level)} 또는 누적 ${Math.max(0, 7 - stats.activeDays)}일이 더 필요해요.`,
    };
  }

  if (level >= 10 || stats.activeDays >= 21) {
    return {
      eligible: true,
      nextStage: 3,
      archetype,
      rarityHint,
      reasonKo:
        level >= 10
          ? "Lv.10 달성으로 Form III(완성형 수호수) 진화 조건을 채웠어요."
          : "누적 활동 21일 달성으로 Form III 진화 조건을 채웠어요.",
    };
  }

  return {
    eligible: false,
    archetype,
    rarityHint,
    reasonKo: `Form III까지 Lv.${Math.max(0, 10 - level)} 또는 누적 ${Math.max(0, 21 - stats.activeDays)}일이 더 필요해요.`,
  };
}
