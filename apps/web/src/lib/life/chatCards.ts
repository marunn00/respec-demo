/**
 * Persists card moments as real pet messages so a reload keeps them (QA P1-1/P1-2).
 */
import { prisma } from "../db";
import { serializeChatMessage, type ChatMessageSummary } from "../llm/agent";
import type { LifeReadingOutcome } from "../life";
import type { SaveMealResult } from "../meal/service";
import { kstTime, now } from "./clock";
import { sajuCard, type ChatCard } from "./sajuVoice";
import { buildReplySurface } from "../chat/surfaces/reply";
import { ageFromBirthYear, isMealMinor } from "../meal/targets";

const SLOT_KO: Record<string, string> = { breakfast: "아침", lunch: "점심", dinner: "저녁", snack: "간식" };

/** "오늘 기운 가져왔어" + saju card, after a user-requested saju reading. */
export async function recordSajuCardMessage(petId: number, outcome: LifeReadingOutcome): Promise<ChatMessageSummary | null> {
  if (outcome.reading.kind !== "saju") return null;
  const card = sajuCard({ report: outcome.report, summaryText: outcome.reading.summaryText, fortune: outcome.dailyFortune });
  const pet = await prisma.pet.findUniqueOrThrow({ where: { id: petId } });
  const stored = await buildReplySurface(pet.userId, petId, { intent: "generate_reading", card });
  const row = await prisma.chatMessage.create({
    data: {
      petId,
      role: "assistant",
      content: "오늘 기운 가져왔어.",
      factBadge: outcome.rewarded && outcome.rewardPoints ? `+${outcome.rewardPoints}P` : null,
      isProactive: false,
      cardJson: JSON.stringify(card),
      surfaceJson: JSON.stringify(stored),
    },
  });
  return serializeChatMessage(row);
}

/** The pet's post-save reply + a "meal saved" card (no numbers in the bubble; kcal only on the card). */
export async function recordMealSavedMessage(petId: number, result: SaveMealResult): Promise<ChatMessageSummary> {
  const pet = await prisma.pet.findUniqueOrThrow({ where: { id: petId }, include: { user: true, mealProfile: true } });
  const kcal = result.log.items.reduce((a, i) => a + (typeof i.kcal === "number" ? i.kcal : 0), 0);
  const card: ChatCard = {
    kind: "meal_saved",
    slot: result.log.slot,
    items: result.log.items.map((i) => ({ name: i.name, portion: i.portion })),
    ...(pet.mealProfile?.showKcal && !isMealMinor(ageFromBirthYear(pet.user.birthYear, now())) ? { kcal: Math.round(kcal) } : {}),
  };
  const slot = SLOT_KO[result.log.slot] ?? "식사";
  const text =
    kstTime(now()).hour < 15 ? `${slot} 잘 먹었네. 오후엔 물도 한 잔 하자.` : `${slot} 잘 먹었네. 오늘도 고마워.`;
  const stored = await buildReplySurface(pet.userId, petId, { intent: "meal_saved", card });
  const row = await prisma.chatMessage.create({
    data: {
      petId,
      role: "assistant",
      content: text,
      factBadge: result.reward?.rewardPoints ? `+${result.reward.rewardPoints}P` : null,
      isProactive: false,
      cardJson: JSON.stringify(card),
      surfaceJson: JSON.stringify(stored),
    },
  });
  return serializeChatMessage(row);
}
