import type { Task } from "@prisma/client";
import { prisma, runSqliteTx } from "../db";
import { kstDateKey, kstHHMM, kstInstant, kstTime, now, shiftKstDate } from "../life/clock";
import { loadStudyProfile, SLOT_HOURS, summarizeStudyProfile } from "../study/profile";
import { ensureLifeState, parseFired, pruneFired } from "../life/state";
import { busyIntervalsOf } from "../meeting/service";
import { freeSlotsOf, gridSlots, TASK_BLOCK_MIN } from "../meeting/slots";
import { ApiError } from "../users";

export interface DeadlineDto {
  taskId: number;
  petId: number;
  title: string;
  dueAt: string;
  startAt: string | null;
  contact: { id: number; name: string; role: string } | null;
  sourceKind: string | null;
  hoursLeft: number;
}
export interface BriefDto {
  date: string;
  lines: string[];
  deadlines: DeadlineDto[];
  meetings: { id: number; title: string; start: string }[];
}

export const SNOOZE_MINUTES = 30;
export const SNOOZE_PER_DAY = 2;
const START_SLOT_COUNT = 3;
const START_SLOT_HORIZON_DAYS = 3;

export function serializeDeadlineTask(t: Task) {
  return {
    id: t.id, petId: t.petId, planId: t.planId, title: t.title, phase: t.phase,
    dueDate: t.dueDate?.toISOString() ?? null, startAt: t.startAt?.toISOString() ?? null, contactId: t.contactId,
    sourceKind: t.sourceKind, difficulty: t.difficulty, points: t.points, status: t.status,
    completedAt: t.completedAt?.toISOString() ?? null, createdAt: t.createdAt.toISOString(), updatedAt: t.updatedAt.toISOString(),
  };
}

async function toDtos(tasks: Task[], userId: number, at: Date): Promise<DeadlineDto[]> {
  const ids = [...new Set(tasks.map(t => t.contactId).filter((id): id is number => id !== null))];
  const contacts = ids.length ? await prisma.contact.findMany({ where: { id: { in: ids }, userId } }) : [];
  return tasks.map(t => {
    const c = contacts.find(x => x.id === t.contactId);
    return {
      taskId: t.id, petId: t.petId, title: t.title, dueAt: t.dueDate!.toISOString(), startAt: t.startAt?.toISOString() ?? null,
      contact: c ? { id: c.id, name: c.name, role: c.role } : null, sourceKind: t.sourceKind,
      hoursLeft: Math.round(((t.dueDate!.getTime() - at.getTime()) / 3600_000) * 10) / 10,
    };
  });
}

/** Open tasks due within `days` days (overdue ones included), earliest first. */
export async function listDeadlines(userId: number, days: number, at: Date = now()): Promise<DeadlineDto[]> {
  const tasks = await prisma.task.findMany({
    where: { pet: { userId }, status: "todo", dueDate: { not: null, lte: new Date(at.getTime() + days * 86400_000) } },
    orderBy: [{ dueDate: "asc" }, { id: "asc" }],
  });
  return toDtos(tasks, userId, at);
}

export async function buildBrief(userId: number, at: Date = now()): Promise<BriefDto> {
  const date = kstDateKey(at);
  const dayStart = kstInstant(date, "00:00");
  const dayEnd = kstInstant(shiftKstDate(date, 2), "00:00");
  const tasks = await prisma.task.findMany({ where: { pet: { userId }, status: "todo", dueDate: { gte: dayStart, lt: dayEnd } }, orderBy: [{ dueDate: "asc" }, { id: "asc" }] });
  const deadlines = await toDtos(tasks, userId, at);
  const polls = await prisma.meetingPoll.findMany({ where: { userId, status: "confirmed", confirmedStart: { gte: dayStart, lt: dayEnd } }, orderBy: { confirmedStart: "asc" } });
  const meetings = polls.map(p => ({ id: p.id, title: p.title, start: p.confirmedStart!.toISOString() }));
  const dayWord = (d: Date) => (kstDateKey(d) === date ? "오늘" : "내일");
  const lines = [
    ...deadlines.map(d => `${dayWord(new Date(d.dueAt))} ${kstHHMM(new Date(d.dueAt))}까지: ${d.title}${d.contact ? ` (${d.contact.name})` : ""}`),
    ...meetings.map(m => `${dayWord(new Date(m.start))} ${kstHHMM(new Date(m.start))} 회의: ${m.title}`),
  ];
  if (lines.length === 0) lines.push("오늘과 내일은 급한 마감이 없어. 여유 있을 때 하나만 먼저 시작해 보자.");
  return { date, lines, deadlines, meetings };
}

async function requireOpenTask(userId: number, taskId: number): Promise<Task> {
  const task = await prisma.task.findFirst({ where: { id: taskId, pet: { userId } } });
  if (!task) throw new ApiError(404, "task_not_found");
  if (task.status !== "todo") throw new ApiError(409, "task_not_open");
  return task;
}

export async function setStartAt(userId: number, taskId: number, raw: unknown): Promise<Task> {
  const task = await requireOpenTask(userId, taskId);
  if (raw === null) return prisma.task.update({ where: { id: taskId }, data: { startAt: null } });
  const startAt = typeof raw === "string" ? new Date(raw) : null;
  if (!startAt || Number.isNaN(startAt.getTime())) throw new ApiError(400, "invalid_start_at");
  if (task.dueDate && startAt.getTime() >= task.dueDate.getTime()) throw new ApiError(400, "start_after_due");
  return prisma.task.update({ where: { id: taskId }, data: { startAt } });
}

/** Pushes the start 30 minutes out; at most twice per task per KST day. */
export async function snoozeTask(userId: number, taskId: number, at: Date = now()): Promise<{ task: Task; remainingToday: number }> {
  const task = await requireOpenTask(userId, taskId);
  const date = kstDateKey(at);
  await ensureLifeState(task.petId);
  return runSqliteTx(async tx => {
    const state = await tx.petLifeState.findUniqueOrThrow({ where: { petId: task.petId } });
    const fired = pruneFired(parseFired(state.firedRulesJson), at);
    const used = Object.keys(fired).filter(k => k.startsWith(`snooze:${taskId}:`) && k.endsWith(date)).length;
    if (used >= SNOOZE_PER_DAY) throw new ApiError(429, "snooze_limit");
    fired[`snooze:${taskId}:${used + 1}:${date}`] = at.toISOString();
    await tx.petLifeState.update({ where: { petId: task.petId }, data: { firedRulesJson: JSON.stringify(fired) } });
    const updated = await tx.task.update({ where: { id: taskId }, data: { startAt: new Date(at.getTime() + SNOOZE_MINUTES * 60_000) } });
    return { task: updated, remainingToday: SNOOZE_PER_DAY - used - 1 };
  });
}

/** Three free 60-minute starts spread across the window before the deadline (first, one third, two thirds). */
export async function suggestStartSlots(userId: number, taskId: number, at: Date = now()): Promise<string[]> {
  const task = await requireOpenTask(userId, taskId);
  const horizon = new Date(at.getTime() + START_SLOT_HORIZON_DAYS * 86400_000);
  const rangeEnd = task.dueDate && task.dueDate.getTime() < horizon.getTime() ? task.dueDate : horizon;
  const profile = await loadStudyProfile(task.petId);
  const blockMin = profile ? Math.min(90, Math.max(30, summarizeStudyProfile(profile, at).recommendedMinutes)) : TASK_BLOCK_MIN;
  const grid = gridSlots({
    rangeStart: new Date(at.getTime() + 30 * 60_000),
    rangeEnd,
    durationMin: blockMin,
    ...(profile ? { dayEndHour: 23 } : {}),
  });
  let free = freeSlotsOf(grid, blockMin, await busyIntervalsOf(userId, { excludeTaskId: taskId }));
  if (profile) {
    const [from, to] = SLOT_HOURS[profile.preferredSlot];
    const preferred = free.filter(s => {
      const h = kstTime(new Date(s)).hour;
      return h >= from && h < to;
    });
    if (preferred.length > 0) free = preferred;
  }
  const idx = [...new Set([0, Math.floor(free.length / 3), Math.floor((2 * free.length) / 3)])].filter(i => i < free.length);
  return idx.slice(0, START_SLOT_COUNT).map(i => free[i]);
}
