import { daysBetween } from "./dates";

/** Weekday: 0 = Sunday .. 6 = Saturday. Times are minutes since midnight, Asia/Seoul. */
export interface TimeBlock {
  day: number;
  startMin: number;
  endMin: number;
}

export interface AcademyBlock extends TimeBlock {
  travelMin: number;
}

export interface FixedBlock extends TimeBlock {
  kind: "sleep" | "meal";
}

export interface SolverInput {
  school: TimeBlock[];
  academy: AcademyBlock[];
  fixed: FixedBlock[];
  examDates?: string[];
  today?: string;
  /** Study window inside the day; defaults to the whole day. */
  windowStartMin?: number;
  windowEndMin?: number;
}

export interface Slot {
  startMin: number;
  endMin: number;
}

export interface SolverOutput {
  freeSlots: Record<number, Slot[]>;
  examCountdown: { date: string; daysLeft: number }[];
}

const DAY_MIN = 1440;

function clampBlock(b: Slot): Slot | null {
  const startMin = Math.max(0, b.startMin);
  const endMin = Math.min(DAY_MIN, b.endMin);
  return endMin > startMin ? { startMin, endMin } : null;
}

/** A block whose end <= start wraps past midnight (e.g. sleep 23:00-07:00). */
function occupiedByDay(input: SolverInput): Record<number, Slot[]> {
  const occ: Record<number, Slot[]> = {};
  for (let d = 0; d < 7; d++) occ[d] = [];
  const add = (day: number, s: Slot) => {
    const c = clampBlock(s);
    if (c) occ[((day % 7) + 7) % 7].push(c);
  };
  const addWrapped = (b: TimeBlock, padBefore = 0, padAfter = 0) => {
    const start = b.startMin - padBefore;
    const end = b.endMin + padAfter;
    if (b.endMin > b.startMin) {
      add(b.day, { startMin: start, endMin: end });
      if (start < 0) add(b.day - 1, { startMin: DAY_MIN + start, endMin: DAY_MIN });
      if (end > DAY_MIN) add(b.day + 1, { startMin: 0, endMin: end - DAY_MIN });
    } else {
      add(b.day, { startMin: start, endMin: DAY_MIN });
      add(b.day + 1, { startMin: 0, endMin: end });
    }
  };
  for (const b of input.school) addWrapped(b);
  for (const b of input.academy) addWrapped(b, b.travelMin, b.travelMin);
  for (const b of input.fixed) addWrapped(b);
  return occ;
}

function subtract(window: Slot, occupied: Slot[]): Slot[] {
  const sorted = [...occupied].sort((a, b) => a.startMin - b.startMin);
  const free: Slot[] = [];
  let cursor = window.startMin;
  for (const o of sorted) {
    if (o.startMin > cursor) {
      free.push({ startMin: cursor, endMin: Math.min(o.startMin, window.endMin) });
    }
    cursor = Math.max(cursor, o.endMin);
    if (cursor >= window.endMin) break;
  }
  if (cursor < window.endMin) free.push({ startMin: cursor, endMin: window.endMin });
  return free.filter((s) => s.endMin > s.startMin);
}

export function solveFreeSlots(input: SolverInput): SolverOutput {
  const window: Slot = {
    startMin: input.windowStartMin ?? 0,
    endMin: input.windowEndMin ?? DAY_MIN,
  };
  const occ = occupiedByDay(input);
  const freeSlots: Record<number, Slot[]> = {};
  for (let d = 0; d < 7; d++) freeSlots[d] = subtract(window, occ[d]);

  const today = input.today;
  const examCountdown = today
    ? (input.examDates ?? [])
        .map((date) => ({ date, daysLeft: daysBetween(today, date) }))
        .filter((e) => e.daysLeft >= 0)
        .sort((a, b) => a.daysLeft - b.daysLeft)
    : [];
  return { freeSlots, examCountdown };
}

export type StudyType = "cram" | "planner" | "deep-focus-by-subject";

export interface AllocationRequest {
  subject: string;
  blockMin: number;
  count: number;
  /** Restrict to these weekdays; default all. */
  days?: number[];
}

export interface AllocateOptions {
  studyType?: StudyType;
  bufferRatio?: number;
  maxBlocksPerDay?: number;
}

export interface PlacedBlock {
  subject: string;
  day: number;
  startMin: number;
  endMin: number;
}

export interface AllocationResult {
  placed: PlacedBlock[];
  unplaced: { subject: string; blockMin: number; count: number }[];
}

export const BUFFER_RATIO = 0.2;
export const CRAM_MAX_BLOCKS_PER_DAY = 3;

export function allocate(
  freeSlots: Record<number, Slot[]>,
  requests: AllocationRequest[],
  options: AllocateOptions = {},
): AllocationResult {
  const buffer = options.bufferRatio ?? BUFFER_RATIO;
  const maxBlocks =
    options.maxBlocksPerDay ??
    (options.studyType === "cram" ? CRAM_MAX_BLOCKS_PER_DAY : Infinity);

  const days = [0, 1, 2, 3, 4, 5, 6].map((day) => {
    const slots = (freeSlots[day] ?? []).map((s) => ({ ...s }));
    const total = slots.reduce((n, s) => n + (s.endMin - s.startMin), 0);
    return { day, slots, budget: Math.floor(total * (1 - buffer)), used: 0, count: 0 };
  });

  const placed: PlacedBlock[] = [];
  const unplaced: AllocationResult["unplaced"] = [];

  for (const req of requests) {
    let remaining = req.count;
    while (remaining > 0 && req.blockMin > 0) {
      const candidates = days
        .filter((d) => (req.days ? req.days.includes(d.day) : true))
        .filter((d) => d.count < maxBlocks && d.used + req.blockMin <= d.budget)
        .sort((a, b) => a.used - b.used || a.day - b.day);
      let done = false;
      for (const d of candidates) {
        const slot = d.slots.find((s) => s.endMin - s.startMin >= req.blockMin);
        if (!slot) continue;
        placed.push({
          subject: req.subject,
          day: d.day,
          startMin: slot.startMin,
          endMin: slot.startMin + req.blockMin,
        });
        slot.startMin += req.blockMin;
        d.used += req.blockMin;
        d.count += 1;
        remaining -= 1;
        done = true;
        break;
      }
      if (!done) break;
    }
    if (remaining > 0) {
      unplaced.push({ subject: req.subject, blockMin: req.blockMin, count: remaining });
    }
  }
  return { placed, unplaced };
}
