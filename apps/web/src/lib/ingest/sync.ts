import { createContact, findContactByLabel } from "../contacts";
import { prisma } from "../db";
import { kstDateKey, kstHHMM, now } from "../life/clock";
import { queueDelivery, flushOutbox } from "../life/outbox";
import { createPetTask } from "../tasks";
import { ApiError } from "../users";
import { courseOf, parseIcs } from "./ics";

export type SyncResult = {
  created: number;
  updated: number;
  unchanged: number;
  contactsCreated: number;
  changes: { taskId: number; title: string; kind: "new" | "moved"; dueAt: string }[];
};

export async function requireOwnedPet(userId: number, petId: unknown): Promise<number> {
  if (typeof petId !== "number" || !Number.isInteger(petId) || petId <= 0) {
    throw new ApiError(400, "invalid_pet_id");
  }
  const pet = await prisma.pet.findFirst({ where: { id: petId, userId }, select: { id: true } });
  if (!pet) throw new ApiError(404, "pet_not_found");
  return petId;
}

function formatKst(d: Date): string {
  const [, m, day] = kstDateKey(d).split("-");
  return `${Number(m)}월 ${Number(day)}일 ${kstHHMM(d)}`;
}

async function notifyMoved(input: {
  userId: number;
  nickname: string;
  petId: number;
  taskId: number;
  title: string;
  from: Date | null;
  to: Date;
}): Promise<void> {
  const at = now();
  const content = input.from
    ? `「${input.title}」 마감이 ${formatKst(input.from)}에서 ${formatKst(input.to)}로 바뀌었어요.`
    : `「${input.title}」 마감이 ${formatKst(input.to)}로 정해졌어요.`;
  await prisma.$transaction(async (tx) => {
    await tx.chatMessage.create({
      data: {
        petId: input.petId,
        role: "assistant",
        content,
        isProactive: true,
        agentReason: "캘린더 마감 변경",
        agentSource: "rules",
        agentIntent: "deadline_moved",
        createdAt: at,
      },
    });
    await queueDelivery(tx, {
      userId: input.userId,
      petId: input.petId,
      key: `deadline_moved:${input.taskId}:${input.to.getTime()}`,
      kind: "sse",
      payload: { type: "inbox_updated", nickname: input.nickname, petId: input.petId, payload: { reason: "deadline_moved", taskId: input.taskId }, ts: at.toISOString() },
      at,
    });
  });
  await flushOutbox(input.petId);
}

/** Applies calendar text to the user's tasks: one Task per UID, moved deadlines reported and announced. */
export async function syncIcsText(input: {
  userId: number;
  nickname: string;
  petId: number;
  text: string;
  kind: "ics_feed" | "ics_file";
}): Promise<SyncResult> {
  const result: SyncResult = { created: 0, updated: 0, unchanged: 0, contactsCreated: 0, changes: [] };
  const events = parseIcs(input.text);
  const contacts: { id: number; name: string; role: string; cluesJson: string; linkedUserId: number | null }[] =
    await prisma.contact.findMany({ where: { userId: input.userId } });
  const nowAt = now();

  async function contactFor(course: string | null): Promise<number | null> {
    if (!course) return null;
    const found = findContactByLabel(contacts, course, "professor");
    if (found) return found.id;
    const dto = await createContact(input.userId, { name: course, role: "professor", clues: [course] });
    contacts.push({ id: dto.id, name: dto.name, role: dto.role, cluesJson: JSON.stringify(dto.clues), linkedUserId: null });
    result.contactsCreated++;
    return dto.id;
  }

  for (const ev of events) {
    const sourceKey = `ics:${input.userId}:${ev.uid}${ev.recurrenceId ? `#${ev.recurrenceId}` : ""}`;
    const existing = await prisma.task.findUnique({
      where: { sourceKey },
      select: { id: true, title: true, dueDate: true, status: true, petId: true },
    });
    const title = ev.summary.slice(0, 120);

    if (existing) {
      const moved = existing.dueDate?.getTime() !== ev.dueAt.getTime();
      if (!moved && existing.title === title) {
        result.unchanged++;
        continue;
      }
      await prisma.task.update({ where: { id: existing.id }, data: { title, dueDate: ev.dueAt } });
      result.updated++;
      if (moved && existing.status !== "done") {
        result.changes.push({ taskId: existing.id, title, kind: "moved", dueAt: ev.dueAt.toISOString() });
        await notifyMoved({ userId: input.userId, nickname: input.nickname, petId: existing.petId, taskId: existing.id, title, from: existing.dueDate, to: ev.dueAt });
      }
      continue;
    }

    if (ev.dueAt.getTime() < nowAt.getTime()) continue;
    const contactId = await contactFor(courseOf(ev));
    const task = await createPetTask(input.userId, input.petId, {
      title,
      dueDate: ev.dueAt.toISOString(),
      sourceKind: input.kind,
      sourceKey,
      contactId,
    });
    result.created++;
    result.changes.push({ taskId: task.id, title: task.title, kind: "new", dueAt: ev.dueAt.toISOString() });
  }
  return result;
}
