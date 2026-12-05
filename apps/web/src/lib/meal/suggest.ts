/**
 * 다음 끼니/간식 제안 — 패널 버튼과 대화("달달한 거 먹고 싶어")가 같이 쓴다.
 * 서버: 원하는 맛·장소·시간대·오늘 먹은 것으로 후보 6개 → 로컬 LLM: 3개 고르고 맛 위주 이유.
 */
import { prisma } from "../db";
import type { LlmCallConfig, LlmSource } from "../llm/client";
import { buildSuggestOptions, isNutritionLed, suggestNextMeal, type PlanMode, type SuggestAngle, type SuggestContext } from "./ai";
import { guessSlot, kstDateKey, remainingKcalFor } from "./service";
import type { Taste } from "./taste";

export interface SuggestResult {
  context: SuggestContext;
  tastes: Taste[];
  mode: PlanMode;
  /** 감량·증량이면 영양 위주 (그래도 맛 후보 하나는 섞음) */
  nutritionLed: boolean;
  source: LlmSource;
  picks: { codes: string[]; names: string[]; tastes: Taste[]; angle: SuggestAngle; reason: string }[];
}

export async function suggestForPet(
  userId: number,
  petId: number,
  opts: { context?: SuggestContext; tastes?: Taste[]; userText?: string; config?: LlmCallConfig }
): Promise<SuggestResult> {
  const remainingDay = await remainingKcalFor(userId, petId);
  // 하루 남은 양을 남은 끼니 수로 나눠 "이번 한 끼" 기준으로 (아침 3끼, 점심 2끼, 저녁 1끼)
  const slot = guessSlot();
  const mealsLeft = slot === "breakfast" ? 3 : slot === "lunch" ? 2 : slot === "dinner" ? 1 : 1;
  const remaining = slot === "snack" ? Math.min(300, remainingDay) : Math.max(250, Math.min(900, remainingDay / mealsLeft));
  const eaten = await prisma.mealItem.findMany({ where: { meal: { petId, date: kstDateKey() } }, select: { foodCode: true } });
  const profile = await prisma.mealProfile.findUnique({ where: { petId } });
  const mode = (["balance", "maintain", "lose", "gain"].includes(profile?.mode ?? "") ? profile!.mode : "balance") as PlanMode;
  const showKcal = profile?.showKcal ?? false;
  const memories = await prisma.petMemory.findMany({ where: { petId }, orderBy: { updatedAt: "desc" }, take: 8 });
  const context = opts.context ?? "any";
  const tastes = opts.tastes ?? [];
  const options = buildSuggestOptions({
    context,
    remainingKcal: remaining,
    eatenCodes: new Set(eaten.map((e) => e.foodCode)),
    tastes,
    mode,
    snack: slot === "snack",
    seed: `${kstDateKey()}:${slot}`,
  });
  const r = await suggestNextMeal({
    context,
    options,
    tastes,
    mode,
    showKcal,
    userText: opts.userText,
    memories: memories.map((m) => m.content),
    config: opts.config,
  });
  return {
    context,
    tastes,
    mode,
    nutritionLed: isNutritionLed(mode),
    source: r.source,
    picks: r.picks.map((p) => ({ codes: p.option.codes, names: p.option.names, tastes: p.option.tastes, angle: p.option.angle, reason: p.reason })),
  };
}
