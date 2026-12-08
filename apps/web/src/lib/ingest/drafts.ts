import { createHash } from "crypto";
import { createContact, findContactByLabel } from "../contacts";
import { prisma } from "../db";
import { now } from "../life/clock";
import { createPetTask, type TaskSummary } from "../tasks";
import { ApiError } from "../users";
import { extractCandidates, normalizeSource, type Candidate } from "./extract";
import { parseKakao } from "./kakao";

export type DraftDto = {
  id: number;
  petId: number;
  source: "kakao" | "mail";
  title: string;
  dueAt: string | null;
  quote: string;
  contactName: string | null;
  contactId: number | null;
  status: "pending" | "accepted" | "dismissed";
  taskId: number | null;
};

type DraftRow = {
  id: number;
  petId: number;
  source: string;
  title: string;
  dueAt: Date | null;
  quote: string;
  contactName: string | null;
  contactId: number | null;
  status: string;
  taskId: number | null;
};

export function serializeDraft(d: DraftRow): DraftDto {
  return {
    id: d.id,
    petId: d.petId,
    source: d.source as DraftDto["source"],
    title: d.title,
    dueAt: d.dueAt?.toISOString() ?? null,
    quote: d.quote,
    contactName: d.contactName,
    contactId: d.contactId,
    status: d.status as DraftDto["status"],
    taskId: d.taskId,
  };
}

async function storeCandidates(userId: number, petId: number, source: "kakao" | "mail", candidates: Candidate[]): Promise<DraftDto[]> {
  const contacts = await prisma.contact.findMany({ where: { userId } });
  const drafts: DraftDto[] = [];
  for (const c of candidates) {
    const sourceKey = `${source}:${userId}:${createHash("sha1").update(`${c.sender ?? ""}|${c.messageAt.toISOString()}|${c.quote}`).digest("hex").slice(0, 24)}`;
    const existing = await prisma.ingestionDraft.findUnique({ where: { sourceKey } });
    if (existing) {
      if (existing.status === "pending") drafts.push(serializeDraft(existing));
      continue;
    }
    const known = c.sender ? findContactByLabel(contacts, c.sender) : undefined;
    const row = await prisma.ingestionDraft.create({
      data: { userId, petId, source, sourceKey, title: c.title, dueAt: c.dueAt, quote: c.quote, contactName: c.sender, contactId: known?.id ?? null },
    });
    drafts.push(serializeDraft(row));
  }
  return drafts;
}

export function ingestKakao(userId: number, petId: number, text: string): Promise<DraftDto[]> {
  const source = normalizeSource(text);
  const candidates = extractCandidates(parseKakao(source, now()), source);
  return storeCandidates(userId, petId, "kakao", candidates);
}

export function ingestMail(userId: number, petId: number, text: string, from?: string): Promise<DraftDto[]> {
  const source = normalizeSource(text);
  const sender = from?.replace(/<[^>]*>/g, "").replace(/["']/g, "").trim() || from?.trim() || "";
  const candidates = extractCandidates([{ at: now(), sender, text: source }], source);
  return storeCandidates(userId, petId, "mail", candidates);
}

export async function listDrafts(userId: number, status: string): Promise<DraftDto[]> {
  if (status !== "pending" && status !== "accepted" && status !== "dismissed") {
    throw new ApiError(400, "invalid_status");
  }
  const rows = await prisma.ingestionDraft.findMany({ where: { userId, status }, orderBy: { id: "asc" } });
  return rows.map(serializeDraft);
}

async function requireDraft(userId: number, id: number) {
  const draft = await prisma.ingestionDraft.findFirst({ where: { id, userId } });
  if (!draft) throw new ApiError(404, "draft_not_found");
  return draft;
}

export async function dismissDraft(userId: number, id: number): Promise<DraftDto> {
  await requireDraft(userId, id);
  const claimed = await prisma.ingestionDraft.updateMany({ where: { id, userId, status: "pending" }, data: { status: "dismissed" } });
  if (claimed.count === 0) throw new ApiError(409, "draft_not_pending");
  return serializeDraft(await requireDraft(userId, id));
}

export async function acceptDraft(
  userId: number,
  id: number,
  input: { title?: unknown; dueAt?: unknown; contactId?: unknown }
): Promise<{ draft: DraftDto; task: TaskSummary }> {
  const draft = await requireDraft(userId, id);
  if (input.title !== undefined && typeof input.title !== "string") throw new ApiError(400, "invalid_task_title");
  if (input.dueAt !== undefined && input.dueAt !== null && typeof input.dueAt !== "string") throw new ApiError(400, "invalid_due_date");
  const title = (input.title as string | undefined)?.trim().slice(0, 120) || draft.title;
  const dueAt = input.dueAt === undefined ? (draft.dueAt?.toISOString() ?? null) : (input.dueAt as string | null);

  let contactId = draft.contactId;
  if (input.contactId !== undefined && input.contactId !== null) {
    if (typeof input.contactId !== "number") throw new ApiError(400, "invalid_contact_id");
    const owned = await prisma.contact.findFirst({ where: { id: input.contactId, userId }, select: { id: true } });
    if (!owned) throw new ApiError(404, "contact_not_found");
    contactId = owned.id;
  }
  if (contactId === null && draft.contactName) {
    const contacts = await prisma.contact.findMany({ where: { userId } });
    const known = findContactByLabel(contacts, draft.contactName);
    contactId = known ? known.id : (await createContact(userId, { name: draft.contactName.slice(0, 40), role: "other", clues: [draft.contactName] })).id;
  }

  const claimed = await prisma.ingestionDraft.updateMany({ where: { id, userId, status: "pending" }, data: { status: "accepted", contactId } });
  if (claimed.count === 0) throw new ApiError(409, "draft_not_pending");
  try {
    const task = await createPetTask(userId, draft.petId, {
      title,
      dueDate: dueAt,
      sourceKind: draft.source,
      sourceKey: draft.sourceKey,
      contactId,
    });
    const updated = await prisma.ingestionDraft.update({ where: { id }, data: { taskId: task.id } });
    return { draft: serializeDraft(updated), task };
  } catch (err) {
    await prisma.ingestionDraft.update({ where: { id }, data: { status: "pending" } });
    throw err;
  }
}
