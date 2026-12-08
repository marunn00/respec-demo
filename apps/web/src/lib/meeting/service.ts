/**
 * Meeting polls. Free/busy only: an app user's busy time comes from startAt blocks and
 * confirmed meetings, and no task title ever leaves this module.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { MeetingPoll, MeetingResponse } from "@prisma/client";
import { prisma } from "../db";
import { now } from "../life/clock";
import { classBlockIntervals } from "../timetable/busy";
import { ApiError } from "../users";
import {
  candidateLine,
  freeSlotsOf,
  gridSlots,
  pickCandidates,
  pollRange,
  DEFAULT_DAYS,
  DEFAULT_DAY_END_HOUR,
  DEFAULT_DAY_START_HOUR,
  TASK_BLOCK_MIN,
  type Interval,
} from "./slots";

export interface PollDto {
  id: number;
  title: string;
  token: string;
  shareUrl: string;
  durationMin: number;
  status: "open" | "confirmed";
  confirmedStart: string | null;
  responders: string[];
}
export interface CandidateDto { start: string; free: string[]; busy: string[]; line: string }
export interface PublicPollDto { title: string; slots: string[]; durationMin: number; responders: string[]; appUsers: number; status: "open" | "confirmed" }

const PENDING = "null";
const MAX_PARTICIPANTS = 20;
const MAX_RESPONDERS = 30;

/** Busy time of an app user: class blocks, startAt blocks of open tasks and confirmed meetings (never titles). */
export async function busyIntervalsOf(userId: number, opts: { excludeTaskId?: number } = {}): Promise<Interval[]> {
  const [tasks, owned, joined] = await Promise.all([
    prisma.task.findMany({ where: { pet: { userId }, status: "todo", startAt: { not: null }, ...(opts.excludeTaskId ? { id: { not: opts.excludeTaskId } } : {}) }, select: { startAt: true } }),
    prisma.meetingPoll.findMany({ where: { userId, status: "confirmed", confirmedStart: { not: null } } }),
    prisma.meetingResponse.findMany({ where: { userId }, select: { pollId: true } }),
  ]);
  const joinedIds = joined.map(j => j.pollId);
  const others = joinedIds.length ? await prisma.meetingPoll.findMany({ where: { id: { in: joinedIds }, status: "confirmed", confirmedStart: { not: null }, NOT: { userId } } }) : [];
  const out: Interval[] = tasks.map(t => ({ start: t.startAt!, end: new Date(t.startAt!.getTime() + TASK_BLOCK_MIN * 60_000) }));
  out.push(...(await classBlockIntervals(userId, now())));
  for (const p of [...owned, ...others]) out.push({ start: p.confirmedStart!, end: new Date(p.confirmedStart!.getTime() + p.durationMin * 60_000) });
  return out;
}

function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

/** Link responders store `{s: slots, h: secretHash}`; owner-made placeholders store "null". */
function parseStored(raw: string): { slots: string[]; hash: string | null } | null {
  if (raw === PENDING) return null;
  try {
    const v = JSON.parse(raw) as unknown;
    const strings = (a: unknown) => (Array.isArray(a) ? a.filter((x): x is string => typeof x === "string") : null);
    if (Array.isArray(v)) return { slots: strings(v)!, hash: null };
    if (v && typeof v === "object") {
      const o = v as { s?: unknown; h?: unknown };
      return { slots: strings(o.s) ?? [], hash: typeof o.h === "string" ? o.h : null };
    }
    return null;
  } catch {
    return null;
  }
}

function parseSlots(raw: string): string[] | null {
  return parseStored(raw)?.slots ?? null;
}

function gridOf(poll: MeetingPoll): Date[] {
  return gridSlots({ rangeStart: poll.rangeStart, rangeEnd: poll.rangeEnd, durationMin: poll.durationMin, dayStartHour: poll.dayStartHour, dayEndHour: poll.dayEndHour });
}

function futureGrid(poll: MeetingPoll): Date[] {
  const t = now().getTime();
  return gridOf(poll).filter(s => s.getTime() >= t);
}

/** Free slots (ISO) per response: live for app users, stored for link responders; null while pending. */
async function resolveFree(poll: MeetingPoll, rows: MeetingResponse[]): Promise<{ name: string; free: string[] | null }[]> {
  const grid = gridOf(poll);
  const out: { name: string; free: string[] | null }[] = [];
  for (const r of rows) {
    if (r.userId) out.push({ name: r.name, free: freeSlotsOf(grid, poll.durationMin, await busyIntervalsOf(r.userId)) });
    else out.push({ name: r.name, free: parseSlots(r.freeSlotsJson) });
  }
  return out;
}

export function toPollDto(poll: MeetingPoll, rows: MeetingResponse[], origin: string): PollDto {
  return {
    id: poll.id,
    title: poll.title,
    token: poll.token,
    shareUrl: `${origin}/meet/${poll.token}`,
    durationMin: poll.durationMin,
    status: poll.status === "confirmed" ? "confirmed" : "open",
    confirmedStart: poll.confirmedStart?.toISOString() ?? null,
    responders: rows.filter(r => r.userId || parseSlots(r.freeSlotsJson) !== null).map(r => r.name),
  };
}

async function rowsOf(pollId: number): Promise<MeetingResponse[]> {
  return prisma.meetingResponse.findMany({ where: { pollId }, orderBy: { id: "asc" } });
}

export async function createPoll(
  user: { id: number; nickname: string },
  input: { title: string; taskId?: number | null; durationMin?: number; days?: number; participants: string[] },
  origin: string
): Promise<PollDto> {
  const title = input.title.trim().slice(0, 60);
  if (!title) throw new ApiError(400, "invalid_title");
  const durationMin = input.durationMin ?? 60;
  if (!Number.isInteger(durationMin) || durationMin < 30 || durationMin > 240 || durationMin % 30 !== 0) throw new ApiError(400, "invalid_duration");
  const days = input.days ?? DEFAULT_DAYS;
  if (!Number.isInteger(days) || days < 1 || days > 14) throw new ApiError(400, "invalid_days");
  const seen = new Set<string>([user.nickname]);
  const names: string[] = [];
  for (const raw of input.participants) {
    const n = raw.trim().slice(0, 20);
    if (n && !seen.has(n)) { seen.add(n); names.push(n); }
  }
  if (names.length > MAX_PARTICIPANTS) throw new ApiError(400, "too_many_participants");
  if (input.taskId) {
    const owned = await prisma.task.findFirst({ where: { id: input.taskId, pet: { userId: user.id } }, select: { id: true } });
    if (!owned) throw new ApiError(404, "task_not_found");
  }
  const { rangeStart, rangeEnd } = pollRange(now(), days);
  const contacts = await prisma.contact.findMany({ where: { userId: user.id, name: { in: names } } });
  const poll = await prisma.meetingPoll.create({
    data: {
      userId: user.id, taskId: input.taskId ?? null, title, token: randomBytes(16).toString("base64url"), durationMin,
      rangeStart, rangeEnd, dayStartHour: DEFAULT_DAY_START_HOUR, dayEndHour: DEFAULT_DAY_END_HOUR,
    },
  });
  await prisma.meetingResponse.create({ data: { pollId: poll.id, name: user.nickname, userId: user.id } });
  for (const name of names) {
    const c = contacts.find(x => x.name === name);
    await prisma.meetingResponse.create({ data: { pollId: poll.id, name, contactId: c?.id ?? null, userId: c?.linkedUserId ?? null, freeSlotsJson: PENDING } });
  }
  return toPollDto(poll, await rowsOf(poll.id), origin);
}

export async function requireOwnedPoll(userId: number, id: number): Promise<MeetingPoll> {
  const poll = await prisma.meetingPoll.findFirst({ where: { id, userId } });
  if (!poll) throw new ApiError(404, "poll_not_found");
  return poll;
}

export async function getPollWithCandidates(poll: MeetingPoll, origin: string): Promise<{ poll: PollDto; candidates: CandidateDto[] }> {
  const rows = await rowsOf(poll.id);
  const resolved = (await resolveFree(poll, rows)).filter((r): r is { name: string; free: string[] } => r.free !== null);
  const slots = futureGrid(poll).map(s => s.toISOString());
  const candidates = pickCandidates(slots, resolved.map(r => ({ name: r.name, freeSlots: new Set(r.free) }))).map(c => ({ ...c, line: candidateLine(c) }));
  return { poll: toPollDto(poll, rows, origin), candidates };
}

export async function confirmPoll(poll: MeetingPoll, startIso: string, origin: string): Promise<{ poll: PollDto; ics: string }> {
  if (poll.status === "confirmed") throw new ApiError(409, "already_confirmed");
  const start = new Date(startIso);
  if (Number.isNaN(start.getTime()) || start.getTime() < now().getTime() || !gridOf(poll).some(s => s.getTime() === start.getTime())) throw new ApiError(400, "invalid_start");
  const startKey = start.toISOString();
  const resolved = await resolveFree(poll, await rowsOf(poll.id));
  if (!resolved.some(r => r.free?.includes(startKey))) throw new ApiError(400, "nobody_free");
  const claimed = await prisma.meetingPoll.updateMany({ where: { id: poll.id, status: "open" }, data: { status: "confirmed", confirmedStart: start } });
  if (claimed.count === 0) throw new ApiError(409, "already_confirmed");
  const updated = await prisma.meetingPoll.findUniqueOrThrow({ where: { id: poll.id } });
  return { poll: toPollDto(updated, await rowsOf(poll.id), origin), ics: buildIcs(updated) };
}

function icsText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}
function icsStamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export function buildIcs(poll: MeetingPoll): string {
  if (!poll.confirmedStart) throw new ApiError(409, "not_confirmed");
  const end = new Date(poll.confirmedStart.getTime() + poll.durationMin * 60_000);
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//respec//meeting//KO", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:meeting-${poll.id}-${poll.token}@respec`,
    `DTSTAMP:${icsStamp(poll.createdAt)}`,
    `DTSTART:${icsStamp(poll.confirmedStart)}`,
    `DTEND:${icsStamp(end)}`,
    `SUMMARY:${icsText(poll.title)}`,
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n") + "\r\n";
}

async function pollByToken(token: string): Promise<MeetingPoll> {
  const poll = await prisma.meetingPoll.findUnique({ where: { token } });
  if (!poll) throw new ApiError(404, "poll_not_found");
  return poll;
}

export async function getPublicPoll(token: string): Promise<PublicPollDto> {
  const poll = await pollByToken(token);
  const rows = await rowsOf(poll.id);
  return {
    title: poll.title,
    slots: futureGrid(poll).map(s => s.toISOString()),
    durationMin: poll.durationMin,
    responders: rows.filter(r => !r.userId && parseSlots(r.freeSlotsJson) !== null).map(r => r.name),
    appUsers: rows.filter(r => r.userId).length,
    status: poll.status === "confirmed" ? "confirmed" : "open",
  };
}

/** A new (or unclaimed) name gets a generated edit secret; an existing link name must present its own. */
export async function submitPublicResponse(token: string, rawName: unknown, rawSlots: unknown, editSecret?: unknown): Promise<{ editSecret: string }> {
  const poll = await pollByToken(token);
  if (poll.status !== "open") throw new ApiError(409, "poll_closed");
  const name = typeof rawName === "string" ? rawName.trim() : "";
  if (name.length < 1 || name.length > 20) throw new ApiError(400, "invalid_name");
  if (!Array.isArray(rawSlots) || rawSlots.some(s => typeof s !== "string")) throw new ApiError(400, "invalid_slots");
  const valid = new Set(gridOf(poll).map(s => s.toISOString()));
  const free = [...new Set((rawSlots as string[]).map(s => new Date(s)).filter(d => !Number.isNaN(d.getTime())).map(d => d.toISOString()))].filter(s => valid.has(s));
  const existing = await prisma.meetingResponse.findUnique({ where: { pollId_name: { pollId: poll.id, name } } });
  if (existing?.userId) throw new ApiError(403, "name_reserved");
  const stored = existing ? parseStored(existing.freeSlotsJson) : null;
  if (stored?.hash) {
    const given = typeof editSecret === "string" ? hashSecret(editSecret) : "";
    if (given.length !== stored.hash.length || !timingSafeEqual(Buffer.from(given), Buffer.from(stored.hash))) throw new ApiError(403, "responder_locked");
    await prisma.meetingResponse.update({ where: { id: existing!.id }, data: { freeSlotsJson: JSON.stringify({ s: free, h: stored.hash }) } });
    return { editSecret: editSecret as string };
  }
  const newSecret = randomBytes(18).toString("base64url");
  const data = JSON.stringify({ s: free, h: hashSecret(newSecret) });
  if (existing) {
    const claimed = await prisma.meetingResponse.updateMany({ where: { id: existing.id, freeSlotsJson: existing.freeSlotsJson }, data: { freeSlotsJson: data } });
    if (claimed.count === 0) throw new ApiError(403, "responder_locked");
  } else {
    if (await prisma.meetingResponse.count({ where: { pollId: poll.id } }) >= MAX_RESPONDERS) throw new ApiError(409, "poll_full");
    try {
      await prisma.meetingResponse.create({ data: { pollId: poll.id, name, freeSlotsJson: data } });
    } catch (err) {
      if ((err as { code?: string }).code === "P2002") throw new ApiError(403, "responder_locked");
      throw err;
    }
  }
  return { editSecret: newSecret };
}
