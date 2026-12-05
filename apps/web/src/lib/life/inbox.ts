import type { InboxThreadDto } from "../contracts";
import { prisma } from "../db";
import { publishUserEvent } from "../events";
import type { PetCategory } from "../types";
import { ApiError } from "../users";
import { now } from "./clock";

/** Per-pet threads (latest message + unread proactive count), newest first. */
export async function listInbox(userId: number): Promise<{ threads: InboxThreadDto[]; unreadTotal: number }> {
  const pets = await prisma.pet.findMany({
    where: { userId },
    select: { id: true, name: true, species: true, formStage: true, category: true },
    orderBy: { id: "asc" },
  });
  const threads: InboxThreadDto[] = await Promise.all(
    pets.map(async (p) => {
      const [last, unread] = await Promise.all([
        prisma.chatMessage.findFirst({ where: { petId: p.id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }),
        prisma.chatMessage.count({ where: { petId: p.id, isProactive: true, readAt: null } }),
      ]);
      return {
        petId: p.id,
        petName: p.name,
        species: p.species,
        formStage: p.formStage,
        category: p.category as PetCategory,
        lastMessage: last
          ? {
              id: last.id,
              content: last.content,
              isProactive: last.isProactive,
              createdAt: last.createdAt.toISOString(),
              reason: last.agentReason ?? null,
            }
          : null,
        unread,
      };
    })
  );
  threads.sort((a, b) => {
    const ta = a.lastMessage ? Date.parse(a.lastMessage.createdAt) : -Infinity;
    const tb = b.lastMessage ? Date.parse(b.lastMessage.createdAt) : -Infinity;
    if (tb !== ta) return tb - ta;
    return a.petId - b.petId;
  });
  return { threads, unreadTotal: threads.reduce((a, t) => a + t.unread, 0) };
}

/** Marks every unread message of a pet's thread as read (404 for someone else's pet). */
export async function markThreadRead(userId: number, nickname: string, petId: number): Promise<number> {
  const pet = await prisma.pet.findFirst({ where: { id: petId, userId }, select: { id: true } });
  if (!pet) throw new ApiError(404, "pet_not_found");
  const at = now();
  const res = await prisma.chatMessage.updateMany({ where: { petId, readAt: null }, data: { readAt: at } });
  publishUserEvent({ type: "inbox_updated", nickname, petId, payload: { unread: 0 }, ts: at.toISOString() });
  return res.count;
}
