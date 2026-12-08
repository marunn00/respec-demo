/**
 * Meeting slot grid and candidate selection. Pure and KST-based; only free/busy names flow
 * through here, never task titles.
 */
import { kstDateKey, kstTime } from "../life/clock";

export const SLOT_MIN = 30;
export const DEFAULT_DAYS = 3;
export const DEFAULT_DAY_START_HOUR = 9;
export const DEFAULT_DAY_END_HOUR = 22;
export const TASK_BLOCK_MIN = 60;

export interface Interval {
  start: Date;
  end: Date;
}

export function ceilToSlot(d: Date): Date {
  const ms = SLOT_MIN * 60_000;
  return new Date(Math.ceil(d.getTime() / ms) * ms);
}

/** 30-minute-aligned starts in [rangeStart, rangeEnd) whose whole meeting fits inside the KST day window. */
export function gridSlots(opts: {
  rangeStart: Date;
  rangeEnd: Date;
  durationMin: number;
  dayStartHour?: number;
  dayEndHour?: number;
}): Date[] {
  const dayStart = opts.dayStartHour ?? DEFAULT_DAY_START_HOUR;
  const dayEnd = opts.dayEndHour ?? DEFAULT_DAY_END_HOUR;
  const out: Date[] = [];
  const stepMs = SLOT_MIN * 60_000;
  for (let t = ceilToSlot(opts.rangeStart).getTime(); t < opts.rangeEnd.getTime(); t += stepMs) {
    const s = new Date(t);
    const e = new Date(t + opts.durationMin * 60_000);
    if (e.getTime() > opts.rangeEnd.getTime()) break;
    const startMin = kstTime(s).minutes;
    if (startMin < dayStart * 60 || kstDateKey(s) !== kstDateKey(new Date(e.getTime() - 1))) continue;
    if (kstTime(new Date(e.getTime() - 1)).minutes >= dayEnd * 60) continue;
    out.push(s);
  }
  return out;
}

export function overlaps(slotStart: Date, durationMin: number, busy: Interval[]): boolean {
  const s = slotStart.getTime();
  const e = s + durationMin * 60_000;
  return busy.some(b => b.start.getTime() < e && b.end.getTime() > s);
}

export function freeSlotsOf(slots: Date[], durationMin: number, busy: Interval[]): string[] {
  return slots.filter(s => !overlaps(s, durationMin, busy)).map(s => s.toISOString());
}

export interface Responder {
  name: string;
  freeSlots: ReadonlySet<string>;
}

export interface Candidate {
  start: string;
  free: string[];
  busy: string[];
}

/** All-free slots first, otherwise the most-free; ties by earlier start; max `limit`; zero-free slots never qualify. */
export function pickCandidates(slots: string[], responders: Responder[], limit = 3): Candidate[] {
  const scored = slots
    .map(start => {
      const free = responders.filter(r => r.freeSlots.has(start)).map(r => r.name);
      const busy = responders.filter(r => !r.freeSlots.has(start)).map(r => r.name);
      return { start, free, busy };
    })
    .filter(c => c.free.length > 0);
  scored.sort((a, b) => b.free.length - a.free.length || a.start.localeCompare(b.start));
  return scored.slice(0, limit);
}

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];

function whenKo(startIso: string): string {
  const d = new Date(startIso);
  const wd = WEEKDAY[new Date(`${kstDateKey(d)}T12:00:00+09:00`).getUTCDay()];
  const { hour, minute } = kstTime(d);
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const part = hour < 12 ? "오전" : "오후";
  return `${wd}요일 ${part} ${h12}시${minute ? ` ${minute}분` : ""}`;
}

/** The pet's one-line summary of a candidate. */
export function candidateLine(c: Candidate): string {
  const when = whenKo(c.start);
  if (c.busy.length === 0) return `${when}에 다 같이 비어 있대.`;
  return `${when}에 ${c.free.join(", ")} 쪽은 비어 있고 ${c.busy.join(", ")} 쪽은 바쁘대.`;
}

export function pollRange(from: Date, days: number): { rangeStart: Date; rangeEnd: Date } {
  const rangeStart = ceilToSlot(from);
  return { rangeStart, rangeEnd: new Date(rangeStart.getTime() + days * 24 * 3600_000) };
}
