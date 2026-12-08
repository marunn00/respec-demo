import type { PetCommitment } from "@prisma/client";
import type { CommitmentDto, CommitmentStatus } from "../contracts";
import { prisma } from "../db";
import { publishUserEvent } from "../events";
import { resolveKoreanDate } from "../llm/judge";
import { checkRisk } from "../safety";
import { ApiError } from "../users";
import { kstDateKey, kstHHMM, kstInstant, now, shiftKstDate } from "./clock";
import type { AgendaItem } from "./agent/observe";

const ACTIVE = ["accepted", "running", "waiting"];
const CLOSED = ["succeeded", "cancelled", "skipped", "expired", "failed"];

export async function requirePet(userId: number, petId: number) {
  const pet = await prisma.pet.findFirst({ where: { id: petId, userId } });
  if (!pet) throw new ApiError(404, "pet_not_found");
  return pet;
}

export function commitmentDto(c: PetCommitment): CommitmentDto {
  return {
    id: c.id, petId: c.petId, title: c.title, goal: c.goal,
    windowStart: c.windowStart.toISOString(), windowEnd: c.windowEnd.toISOString(),
    status: c.status as CommitmentStatus, progress: { done: c.progress, target: c.target },
    nextCheckAt: c.nextCheckAt?.toISOString() ?? null,
    evidence: c.status === "succeeded" ? c.evidence : null,
    createdAt: c.createdAt.toISOString(), acceptedAt: c.acceptedAt?.toISOString() ?? null,
  };
}

async function announce(c: PetCommitment, at: Date) {
  const user = await prisma.user.findUnique({ where: { id: c.userId } });
  if (user) publishUserEvent({ type: "commitment_updated", nickname: user.nickname, petId: c.petId, payload: { commitment: commitmentDto(c) }, ts: at.toISOString() });
}

/** Only concrete owner intentions become proposals; saying an action happened never proves one. */
export async function extractCommitment(userId: number, petId: number, text: string, sourceMessageId: number, at: Date = now()): Promise<CommitmentDto | null> {
  if (checkRisk(text).risk || !/(할게|할래|해볼|싶어|거야|이번\s*주|내일|매일)/.test(text) || /(안\s*할|하지\s*마|취소)/.test(text)) return null;
  await requirePet(userId, petId);
  const meal = /(아침|점심|저녁)/.exec(text);
  const kind = meal && /(사진|기록|남기)/.test(text) ? "meal" : /물.*(마시|기록)/.test(text) ? "water" : /(걷기|산책|발표|연습|독서|공부|운동)/.test(text) ? "task" : null;
  if (!kind) return null;
  const slot = meal ? ({ 아침: "breakfast", 점심: "lunch", 저녁: "dinner" }[meal[1]] ?? null) : null;
  const count = /(\d+|한|두|세|네|다섯)\s*번/.exec(text)?.[1];
  const target = Math.min(7, Math.max(1, count ? ({ 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5 }[count] ?? Number(count)) : /매일/.test(text) ? 3 : 1));
  const date = resolveKoreanDate(text, at) ?? kstDateKey(at);
  const title = kind === "meal" ? `${meal![1]} 기록 남기기` : kind === "water" ? "물 마시고 기록하기" : (/걷기|산책/.test(text) ? "걷기" : /발표/.test(text) ? "발표 연습" : /독서/.test(text) ? "독서" : /공부/.test(text) ? "공부" : "운동");
  const days = target > 1 || /이번\s*주|매일/.test(text) ? 7 : 1;
  const windowStart = kstInstant(date, "00:00");
  const windowEnd = kstInstant(shiftKstDate(date, days), "00:00");
  const row = await prisma.petCommitment.upsert({
    where: { sourceKey: `chat:${petId}:${sourceMessageId}` }, update: {},
    create: { petId, userId, title, goal: target > 1 ? `${title} ${target}번` : null, kind, slot, target, windowStart, windowEnd,
      nextCheckAt: kstInstant(date, slot === "breakfast" ? "09:00" : slot === "dinner" ? "19:30" : "13:30"),
      sourceMessageId, sourceKey: `chat:${petId}:${sourceMessageId}`, createdAt: at },
  });
  await announce(row, at);
  return commitmentDto(row);
}

export async function changeCommitment(userId: number, petId: number, id: number, action: string, at: Date = now()): Promise<CommitmentDto> {
  await requirePet(userId, petId);
  const row = await prisma.petCommitment.findFirst({ where: { id, userId, petId } });
  if (!row) throw new ApiError(404, "commitment_not_found");
  if (!["accept", "snooze", "cancel"].includes(action)) throw new ApiError(400, "invalid_action");
  if (CLOSED.includes(row.status)) return commitmentDto(row);
  const updated = await prisma.petCommitment.update({ where: { id }, data: action === "cancel" ? { status: "cancelled", nextCheckAt: null } : action === "accept" ? {
    status: "accepted", acceptedAt: row.acceptedAt ?? at,
    nextCheckAt: row.nextCheckAt && row.nextCheckAt > at ? row.nextCheckAt : new Date(at.getTime() + 10 * 60_000),
  } : {
    nextCheckAt: new Date(Math.max(at.getTime(), row.nextCheckAt?.getTime() ?? at.getTime()) + 86400_000),
    windowEnd: new Date(row.windowEnd.getTime() + 86400_000),
  } });
  await announce(updated, at);
  return commitmentDto(updated);
}

/** Progress is a projection of immutable records, not messages sent, time, or model assertions. */
export async function refreshCommitments(petId: number, at: Date = now()): Promise<CommitmentDto[]> {
  const rows = await prisma.petCommitment.findMany({ where: { petId }, orderBy: { id: "asc" } });
  for (const row of rows) {
    if (!ACTIVE.includes(row.status) || !row.acceptedAt || at < row.windowStart) continue;
    const from = new Date(Math.max(row.windowStart.getTime(), row.acceptedAt.getTime()));
    const range = { gte: from, lt: new Date(Math.min(row.windowEnd.getTime(), at.getTime() + 1)) };
    let done = 0;
    let evidence: string | null = null;
    if (row.kind === "meal") {
      const logs = await prisma.mealLog.findMany({ where: { petId, slot: row.slot ?? undefined, createdAt: range }, orderBy: { createdAt: "asc" } });
      done = new Set(logs.map(l => l.date)).size;
      if (logs.length) evidence = `${kstHHMM(logs[logs.length - 1].createdAt)} ${row.slot === "breakfast" ? "아침" : row.slot === "dinner" ? "저녁" : "점심"} 기록`;
    } else if (row.kind === "water") {
      const logs = await prisma.waterLog.findMany({ where: { petId, createdAt: range }, orderBy: { createdAt: "asc" } });
      done = new Set(logs.map(l => l.date)).size;
      if (logs.length) evidence = `${kstHHMM(logs[logs.length - 1].createdAt)} 물 기록`;
    } else {
      const tasks = await prisma.task.findMany({ where: { petId, status: "done", completedAt: range, title: { contains: row.title } } });
      done = tasks.length;
      if (tasks.length) evidence = `${row.title} 완료 기록`;
    }
    const status = done >= row.target ? "succeeded" : at >= row.windowEnd ? "expired" : "waiting";
    if (row.progress !== Math.min(row.target, done) || row.status !== status) {
      const next = done > row.progress ? kstInstant(shiftKstDate(kstDateKey(at), 1), row.slot === "breakfast" ? "09:00" : row.slot === "dinner" ? "19:30" : "13:30") : row.nextCheckAt;
      const updated = await prisma.petCommitment.update({ where: { id: row.id }, data: { progress: Math.min(row.target, done), status, evidence: status === "succeeded" ? evidence : null, nextCheckAt: CLOSED.includes(status) ? null : next } });
      Object.assign(row, updated);
      await announce(updated, at);
    }
  }
  return rows.map(commitmentDto);
}

export async function listCommitments(userId: number, petId: number, at: Date = now()): Promise<CommitmentDto[]> {
  await requirePet(userId, petId);
  return refreshCommitments(petId, at);
}

export function commitmentAgenda(rows: CommitmentDto[], at: Date): AgendaItem[] {
  return rows.filter(c => c.status !== "proposed" && c.status !== "cancelled" && c.windowStart <= at.toISOString() && c.windowEnd >= kstInstant(kstDateKey(at), "00:00").toISOString()).map(c => ({
    at: kstHHMM(new Date(c.nextCheckAt ?? c.windowStart)), intent: c.title, why: "같이 하기로 약속했으니까", rule: null,
    commitmentId: c.id, dueAt: c.nextCheckAt, status: c.status === "succeeded" ? "done" : c.status === "expired" || c.status === "failed" ? "missed" : c.status === "skipped" ? "skipped" : "waiting", done: c.status === "succeeded",
  }));
}
