import { randomBytes } from "node:crypto";
import { prisma } from "../db";
import { TASK_BLOCK_MIN } from "../meeting/slots";
import { ApiError } from "../users";
import { buildCalendar, deadlineEvent, type ExportEvent } from "./ics";

export function feedUrl(origin: string, token: string): string {
  return `${origin}/api/calendar/${token}.ics`;
}

export async function getExportToken(userId: number): Promise<string | null> {
  return (await prisma.calendarExport.findUnique({ where: { userId } }))?.token ?? null;
}

/** Creates the user's secret token, or replaces it (the old URL stops working). */
export async function rotateExportToken(userId: number): Promise<string> {
  const token = randomBytes(24).toString("base64url");
  await prisma.calendarExport.upsert({ where: { userId }, create: { userId, token }, update: { token, createdAt: new Date() } });
  return token;
}

export async function buildFeedForToken(rawToken: string): Promise<string> {
  const token = rawToken.replace(/\.ics$/i, "");
  const row = token ? await prisma.calendarExport.findUnique({ where: { token } }) : null;
  if (!row) throw new ApiError(404, "calendar_not_found");
  const userId = row.userId;

  const tasks = await prisma.task.findMany({
    where: { pet: { userId }, status: "todo", OR: [{ dueDate: { not: null } }, { startAt: { not: null } }] },
    orderBy: { id: "asc" },
    select: { id: true, title: true, dueDate: true, startAt: true, updatedAt: true },
  });
  const joined = await prisma.meetingResponse.findMany({ where: { userId }, select: { pollId: true } });
  const polls = await prisma.meetingPoll.findMany({
    where: { status: "confirmed", confirmedStart: { not: null }, OR: [{ userId }, { id: { in: joined.map(j => j.pollId) } }] },
    orderBy: { id: "asc" },
  });

  const events: ExportEvent[] = [];
  for (const t of tasks) {
    if (t.dueDate) events.push(deadlineEvent({ id: t.id, title: t.title, dueDate: t.dueDate, updatedAt: t.updatedAt }));
    if (t.startAt) events.push({ uid: `start-${t.id}@respec`, stamp: t.updatedAt, summary: `시작: ${t.title}`, start: t.startAt, end: new Date(t.startAt.getTime() + TASK_BLOCK_MIN * 60_000) });
  }
  for (const p of polls) {
    events.push({ uid: `meeting-${p.id}@respec`, stamp: p.createdAt, summary: `회의: ${p.title}`, start: p.confirmedStart!, end: new Date(p.confirmedStart!.getTime() + p.durationMin * 60_000) });
  }
  return buildCalendar(events);
}
