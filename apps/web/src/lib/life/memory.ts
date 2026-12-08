import { randomUUID } from "node:crypto";
import type { PetMemoryDto } from "../contracts";
import { prisma, runSqliteTx } from "../db";
import { ApiError } from "../users";
import { checkRisk } from "../safety";
import { requirePet } from "./commitments";
import { now } from "./clock";

function kindOf(key: string): PetMemoryDto["kind"] { return /^(reflect_|reflection_)/.test(key) ? "reflection" : "fact"; }
function clean(content: unknown): string {
  if (typeof content !== "string" || !content.trim() || content.length > 400) throw new ApiError(400, "invalid_memory");
  if (checkRisk(content).risk) throw new ApiError(400, "risky_memory");
  return content.trim();
}
const SYSTEM_MEMORY_KEYS = ["study_profile"];

export async function listMemories(userId: number, petId: number): Promise<PetMemoryDto[]> {
  await requirePet(userId, petId);
  const [rows, details] = await Promise.all([
    prisma.petMemory.findMany({ where: { petId, key: { notIn: SYSTEM_MEMORY_KEYS } }, orderBy: { updatedAt: "desc" } }),
    prisma.petMemoryDetail.findMany({ where: { petId } }),
  ]);
  const meta = new Map(details.map(m => [m.memoryId, m]));
  return rows.map(row => ({ id: row.id, content: row.content, kind: meta.get(row.id)?.kind as PetMemoryDto["kind"] ?? kindOf(row.key), source: meta.get(row.id)?.source === "owner" ? "owner" : "pet", createdAt: row.createdAt.toISOString(), editable: true }));
}
export async function writeMemory(userId: number, petId: number, input: { content: unknown; kind?: unknown }): Promise<PetMemoryDto> {
  await requirePet(userId, petId);
  const content = clean(input.content);
  const kind = input.kind === "preference" ? "preference" : "fact";
  const row = await runSqliteTx(async tx => {
    const row = await tx.petMemory.create({ data: { petId, key: `owner_${randomUUID()}`, content, importance: 3, createdAt: now() } });
    await tx.petMemoryDetail.create({ data: { petId, memoryId: row.id, kind, source: "owner" } });
    return row;
  });
  return { id: row.id, content, kind, source: "owner", createdAt: row.createdAt.toISOString(), editable: true };
}
export async function editMemory(userId: number, petId: number, id: number, content: unknown): Promise<void> {
  await requirePet(userId, petId);
  const row = await prisma.petMemory.findFirst({ where: { id, petId } });
  if (!row || SYSTEM_MEMORY_KEYS.includes(row.key)) throw new ApiError(404, "memory_not_found");
  await runSqliteTx(async tx => {
    await tx.petMemory.update({ where: { id }, data: { content: clean(content) } });
    await tx.petMemoryDetail.upsert({ where: { memoryId: id }, create: { petId, memoryId: id, kind: "fact", source: "owner" }, update: { source: "owner" } });
  });
}
export async function deleteMemory(userId: number, petId: number, id: number): Promise<void> {
  await requirePet(userId, petId);
  const row = await prisma.petMemory.findFirst({ where: { id, petId } });
  if (!row || SYSTEM_MEMORY_KEYS.includes(row.key)) return;
  await runSqliteTx(async tx => {
    await tx.petMemoryDetail.deleteMany({ where: { memoryId: id, petId } });
    await tx.petMemory.deleteMany({ where: { id, petId } });
  });
}
/** Separate reflection retrieval prevents importance-ranked facts from evicting yesterday. */
export async function recallMemories(petId: number, query: string, at: Date, limit = 5) {
  const [rows, details] = await Promise.all([
    prisma.petMemory.findMany({ where: { petId, NOT: [{ key: { startsWith: "reflect_" } }, { key: { startsWith: "reflection_" } }] }, orderBy: { updatedAt: "desc" }, take: 1000 }),
    prisma.petMemoryDetail.findMany({ where: { petId } }),
  ]);
  const meta = new Map(details.map(m => [m.memoryId, m.kind]));
  const words = [...new Set(query.split(/[\s,.!?]+/).filter(w => w.length >= 2))];
  const score = (m: typeof rows[number]) => {
    const ageDays = Math.max(0, (at.getTime() - m.updatedAt.getTime()) / 86400_000);
    const relevant = words.filter(w => m.content.includes(w) || m.content.includes(w.slice(0, 2))).length;
    return relevant * 12 + m.importance * 2 + (meta.get(m.id) === "preference" ? 4 : 0) + 3 / (1 + ageDays / 7) + (/알레르기|못 먹/.test(m.content) ? 100 : 0);
  };
  return rows.sort((a, b) => score(b) - score(a) || b.id - a.id).slice(0, limit).map(m => meta.get(m.id) === "hypothesis" ? { ...m, content: `추정(확인 필요): ${m.content}` } : m);
}
