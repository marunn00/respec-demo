import { prisma } from "../db";
import { findContactByLabel } from "../contacts";
import { ApiError } from "../users";
import { validateBlock, type TimetableBlock } from "./parse";

export type ClassBlockDto = TimetableBlock & { id: number; source: string };

const SOURCES = ["ics", "text", "image", "manual"] as const;
const MAX_BLOCKS = 80;

function toDto(r: { id: number; weekday: number; startMin: number; endMin: number; subject: string; location: string | null; source: string }): ClassBlockDto {
  return { id: r.id, weekday: r.weekday, startMin: r.startMin, endMin: r.endMin, subject: r.subject, location: r.location, source: r.source };
}

function checkedBlock(raw: unknown): TimetableBlock {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const block = typeof o.subject === "string" && (o.location === undefined || o.location === null || typeof o.location === "string")
    ? validateBlock({ weekday: o.weekday as number, startMin: o.startMin as number, endMin: o.endMin as number, subject: o.subject, location: o.location as string | null | undefined })
    : null;
  if (!block) throw new ApiError(400, "invalid_class_block");
  return block;
}

export async function listClassBlocks(userId: number): Promise<ClassBlockDto[]> {
  const rows = await prisma.classBlock.findMany({ where: { userId }, orderBy: [{ weekday: "asc" }, { startMin: "asc" }, { id: "asc" }] });
  return rows.map(toDto);
}

/** Each distinct subject links to a professor contact (clue = subject), creating one if none matches. */
export async function ensureSubjectContacts(userId: number, subjects: string[]): Promise<void> {
  const contacts = await prisma.contact.findMany({ where: { userId } });
  for (const subject of new Set(subjects)) {
    if (findContactByLabel(contacts, subject)) continue;
    const created = await prisma.contact.create({
      data: { userId, name: `${subject.slice(0, 30)} 교수님`, role: "professor", cluesJson: JSON.stringify([subject]) },
    });
    contacts.push(created);
  }
}

/** Replaces all of the user's class blocks with the confirmed list. */
export async function replaceClassBlocks(userId: number, rawBlocks: unknown, rawSource: unknown): Promise<ClassBlockDto[]> {
  if (!Array.isArray(rawBlocks) || rawBlocks.length > MAX_BLOCKS) throw new ApiError(400, "invalid_class_block");
  if (typeof rawSource !== "string" || !(SOURCES as readonly string[]).includes(rawSource)) throw new ApiError(400, "invalid_class_source");
  const blocks = rawBlocks.map(checkedBlock);
  await prisma.$transaction([
    prisma.classBlock.deleteMany({ where: { userId } }),
    prisma.classBlock.createMany({ data: blocks.map(b => ({ ...b, userId, source: rawSource })) }),
  ]);
  await ensureSubjectContacts(userId, blocks.map(b => b.subject));
  return listClassBlocks(userId);
}

export async function addClassBlock(userId: number, raw: unknown): Promise<ClassBlockDto> {
  const block = checkedBlock(raw);
  if ((await prisma.classBlock.count({ where: { userId } })) >= MAX_BLOCKS) throw new ApiError(400, "too_many_class_blocks");
  const row = await prisma.classBlock.create({ data: { ...block, userId, source: "manual" } });
  await ensureSubjectContacts(userId, [block.subject]);
  return toDto(row);
}

export async function deleteClassBlock(userId: number, id: number): Promise<void> {
  const removed = await prisma.classBlock.deleteMany({ where: { id, userId } });
  if (removed.count === 0) throw new ApiError(404, "class_block_not_found");
}
