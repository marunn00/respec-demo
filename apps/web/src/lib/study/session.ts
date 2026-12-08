import { runSqliteTx } from "../db";
import { kstDateKey, now } from "../life/clock";
import { computeLevelFromXp } from "../pets";
import { ApiError } from "../users";

export const FOCUS_DAILY_CAP = 4;
export const FOCUS_DEDUPE_MIN = 10;
export const FOCUS_MIN_DURATION = 15;
export const FOCUS_MAX_DURATION = 180;
export const FOCUS_WARMUP_POINTS = 5;
export const FOCUS_WARMUP_XP = 5;

export interface FocusReward {
  points: number;
  xp: number;
  warmup: boolean;
  seq: number;
  remainingToday: number;
  level: number;
  leveledUp: boolean;
}

export function focusRewardFor(durationMin: number, first: boolean): { points: number; xp: number } {
  const points = Math.min(20, Math.max(3, Math.round(durationMin / 5))) + (first ? FOCUS_WARMUP_POINTS : 0);
  const xp = Math.min(40, Math.max(5, Math.round(durationMin / 3))) + (first ? FOCUS_WARMUP_XP : 0);
  return { points, xp };
}

export async function completeFocusSession(
  userId: number,
  input: { taskId: unknown; durationMin: unknown },
  at: Date = now()
): Promise<FocusReward> {
  const { taskId, durationMin } = input;
  if (typeof taskId !== "number" || !Number.isInteger(taskId) || taskId <= 0) throw new ApiError(400, "invalid_task_id");
  if (typeof durationMin !== "number" || !Number.isInteger(durationMin) || durationMin < FOCUS_MIN_DURATION || durationMin > FOCUS_MAX_DURATION) {
    throw new ApiError(400, "invalid_duration");
  }
  const date = kstDateKey(at);
  return runSqliteTx(async tx => {
    const task = await tx.task.findFirst({ where: { id: taskId, pet: { userId } }, include: { pet: true } });
    if (!task) throw new ApiError(404, "task_not_found");
    if (task.status !== "todo") throw new ApiError(409, "task_not_open");

    const done = await tx.pointLog.count({ where: { userId, source: "focus", reason: { startsWith: "focus_session:", contains: `:${date}:` } } });
    if (done >= FOCUS_DAILY_CAP) throw new ApiError(429, "focus_daily_cap");
    const recent = await tx.pointLog.count({
      where: { userId, source: "focus", reason: { startsWith: `focus_session:${taskId}:` }, createdAt: { gt: new Date(at.getTime() - FOCUS_DEDUPE_MIN * 60_000) } },
    });
    if (recent > 0) throw new ApiError(429, "focus_duplicate");

    const seq = done + 1;
    const { points, xp } = focusRewardFor(durationMin, seq === 1);
    const nextXp = task.pet.xp + xp;
    const level = computeLevelFromXp(nextXp);
    await tx.user.update({ where: { id: userId }, data: { points: { increment: points } } });
    await tx.pet.update({ where: { id: task.petId }, data: { xp: nextXp, level } });
    await tx.pointLog.create({
      data: {
        userId, petId: task.petId, currency: "points", source: "focus", delta: points, xpDelta: xp, bondDelta: 0,
        reason: `focus_session:${taskId}:${date}:${seq}`, idempotencyKey: `focus:${userId}:${date}:${seq}`, createdAt: at,
      },
    });
    return { points, xp, warmup: seq === 1, seq, remainingToday: FOCUS_DAILY_CAP - seq, level, leveledUp: level > task.pet.level };
  });
}
