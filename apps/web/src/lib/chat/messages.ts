import { prisma, runSqliteTx } from "../db";
import { now } from "../life/clock";
import { emitPetProgressed, recordChatProgressTx } from "../progression";
import { emitRitualUpdated } from "../rituals";
import { extractCommitment } from "../life/commitments";
import type { ChatCard } from "../life/sajuVoice";
import type { MealDraft } from "../meal/ai";
import { buildReplySurface } from "./surfaces/reply";
import { surfaceFields } from "./surfaces/store";

export async function persistDialogue(userId: number, petId: number, message: string, reply: string, factBadge: string | null, card: ChatCard | null = null, input: { intent?: string; draft?: MealDraft | null; photoPath?: string } = {}) {
  const at = now();
  let stored = await buildReplySurface(userId, petId, { question: message, intent: input.intent ?? "chat", card, draft: input.draft, at });
  if (stored.payload?.kind === "meal_draft" && input.photoPath) stored.payload.photoPath = input.photoPath;
  const outcome = await runSqliteTx(async tx => {
    const owner = await tx.chatMessage.create({ data: { petId, role: "user", content: message, isProactive: false, createdAt: at } });
    const answer = await tx.chatMessage.create({ data: { petId, role: "assistant", content: reply, factBadge, isProactive: false, cardJson: card ? JSON.stringify(card) : null, surfaceJson: JSON.stringify(stored), createdAt: at } });
    return { owner, answer, ...await recordChatProgressTx(tx, userId, petId, at) };
  });
  if (outcome.progress) emitPetProgressed(outcome.progress, "chat", at);
  if (outcome.ritual.litTransition || outcome.ritual.welcomeBackGranted) emitRitualUpdated(outcome.ritual.nickname, outcome.ritual.dto, at);
  const commitment = await extractCommitment(userId, petId, message, outcome.owner.id, at);
  if (commitment?.status === "proposed") {
    stored = await buildReplySurface(userId, petId, { intent: "commitment_offer", commitment, at });
    await prisma.chatMessage.update({ where: { id: outcome.answer.id }, data: { surfaceJson: JSON.stringify(stored) } });
  }
  return { messageId: outcome.answer.id, userMessageId: outcome.owner.id, ...surfaceFields(stored) };
}
