import { prisma } from "../db";
import { kstDateKey, kstInstant, shiftKstDate } from "../life/clock";
import type { Interval } from "../meeting/slots";

const BUSY_WINDOW_BACK_DAYS = 1;
const BUSY_WINDOW_FORWARD_DAYS = 30;

/** The user's weekly class blocks as concrete KST intervals around `at` (free/busy only, no subject). */
export async function classBlockIntervals(userId: number, at: Date): Promise<Interval[]> {
  const blocks = await prisma.classBlock.findMany({ where: { userId }, select: { weekday: true, startMin: true, endMin: true } });
  if (blocks.length === 0) return [];
  const today = kstDateKey(at);
  const out: Interval[] = [];
  for (let d = -BUSY_WINDOW_BACK_DAYS; d <= BUSY_WINDOW_FORWARD_DAYS; d++) {
    const date = shiftKstDate(today, d);
    const weekday = new Date(`${date}T12:00:00+09:00`).getUTCDay();
    const dayStart = kstInstant(date, "00:00").getTime();
    for (const b of blocks) {
      if (b.weekday === weekday) out.push({ start: new Date(dayStart + b.startMin * 60_000), end: new Date(dayStart + b.endMin * 60_000) });
    }
  }
  return out;
}
