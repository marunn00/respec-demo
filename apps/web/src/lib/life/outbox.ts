import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { publishUserEvent } from "../events";
import { sendPushToUser, type PushPayload } from "../push/send";
import type { UserEvent } from "../types";
import { now } from "./clock";

export async function queueDelivery(tx: Prisma.TransactionClient, input: { userId: number; petId: number; key: string; kind: "sse" | "push"; payload: UserEvent | PushPayload; at: Date }) {
  await tx.agentOutbox.create({ data: { userId: input.userId, petId: input.petId, key: input.key, kind: input.kind, payloadJson: JSON.stringify(input.payload), createdAt: input.at } });
}

let chain: Promise<unknown> = Promise.resolve();
/** Durable after-commit delivery. Failed rows stay pending; repeated push uses the same tag. */
export function flushOutbox(petId?: number): Promise<number> {
  const work = chain.catch(() => undefined).then(async () => {
    const rows = await prisma.agentOutbox.findMany({ where: { deliveredAt: null, ...(petId ? { petId } : {}) }, orderBy: { id: "asc" }, take: 100 });
    let pushed = 0;
    for (const row of rows) {
      try {
        if (row.kind === "push") {
          const result = await sendPushToUser(row.userId, JSON.parse(row.payloadJson) as PushPayload);
          pushed += result.sent;
          if (result.failed) throw new Error("push_temporarily_unavailable");
        } else publishUserEvent(JSON.parse(row.payloadJson) as UserEvent);
        await prisma.agentOutbox.update({ where: { id: row.id }, data: { deliveredAt: now(), attempts: { increment: 1 }, lastError: null } });
      } catch (error) {
        await prisma.agentOutbox.update({ where: { id: row.id }, data: { attempts: { increment: 1 }, lastError: error instanceof Error ? error.message : String(error) } });
      }
    }
    return pushed;
  });
  chain = work;
  return work;
}
