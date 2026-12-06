import type { Prisma } from "@prisma/client";
import type { RewardDto, RitualLampId, RitualTodayDto } from "./contracts";
import { prisma, runSqliteTx } from "./db";
import { publishUserEvent } from "./events";
import { kstDateKey, now as clockNow, shiftKstDate } from "./life/clock";
import { ApiError } from "./users";

const MAX_SHIELDS = 2;
const WEEKLY_ACTIVE_DAYS_TARGET = 5;
const WEEKLY_REWARD_POINTS = 50;
const WEEKLY_REWARD_CLOVERS = 3;
const WELCOME_BACK_POINTS = 10;
const WELCOME_BACK_CLOVERS = 1;

interface RitualRowLike {
  date: string;
  energyDone: boolean;
  energyPetId: number | null;
  mealDone: boolean;
  mealPetId: number | null;
  talkDone: boolean;
  talkPetId: number | null;
  shielded: boolean;
  weeklyClaimed: boolean;
}

export function countLitLamps(row: Pick<RitualRowLike, "energyDone" | "mealDone" | "talkDone"> | null | undefined): number {
  if (!row) return 0;
  return (row.energyDone ? 1 : 0) + (row.mealDone ? 1 : 0) + (row.talkDone ? 1 : 0);
}

/** Monday ("YYYY-MM-DD" KST) of the week containing `dateKey`. */
export function kstWeekStart(dateKey: string): string {
  const noon = new Date(`${dateKey}T12:00:00+09:00`);
  const dow = noon.getUTCDay(); // 0=Sun, 1=Mon..6=Sat
  const daysSinceMonday = (dow + 6) % 7;
  return shiftKstDate(dateKey, -daysSinceMonday);
}

function daysBetween(fromDate: string, toDate: string): number {
  const a = Date.parse(`${fromDate}T12:00:00+09:00`);
  const b = Date.parse(`${toDate}T12:00:00+09:00`);
  return Math.round((b - a) / 86_400_000);
}

/**
 * Reconciles weekly shield refills and any missed days between `warmthLastDate` and yesterday.
 * Missed days consume available `streakShields` (0..2) so warmth is preserved; only uncovered gaps reset warmth.
 */
export async function reconcileWarmthTx(
  tx: Prisma.TransactionClient,
  userId: number,
  todayDate: string
): Promise<{
  warmth: number;
  warmthLastDate: string;
  streakShields: number;
  shieldRefillWeek: string;
  welcomeBackDate: string;
  nickname: string;
  activePetId: number | null;
}> {
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: {
      nickname: true,
      activePetId: true,
      warmth: true,
      warmthLastDate: true,
      streakShields: true,
      shieldRefillWeek: true,
      welcomeBackDate: true,
    },
  });
  if (!user) throw new ApiError(404, "user_not_found");

  const weekStart = kstWeekStart(todayDate);
  let { warmth, warmthLastDate, streakShields, shieldRefillWeek, welcomeBackDate } = user;
  let dirty = false;

  const refillForNewWeekIfNeeded = () => {
    if (shieldRefillWeek !== weekStart) {
      const refilled = Math.min(MAX_SHIELDS, Math.max(1, streakShields));
      if (refilled !== streakShields) {
        streakShields = refilled;
      }
      shieldRefillWeek = weekStart;
      dirty = true;
    }
  };

  const yesterday = shiftKstDate(todayDate, -1);
  if (warmthLastDate && warmthLastDate < yesterday) {
    const gap = daysBetween(warmthLastDate, yesterday);
    if (warmth > 0) {
      const checkDays = Math.min(gap, MAX_SHIELDS + 2);
      const startCheck = shiftKstDate(warmthLastDate, 1);
      const endCheck = shiftKstDate(warmthLastDate, checkDays);
      const existingRows = await tx.dailyRitualProgress.findMany({
        where: { userId, date: { gte: startCheck, lte: endCheck } },
      });
      const byDate = new Map(existingRows.map((r) => [r.date, r]));

      for (let i = 1; i <= gap; i++) {
        const d = shiftKstDate(warmthLastDate, 1);
        // Once we enter the current week, grant the weekly shield refill before checking in-week missed days.
        if (d >= weekStart) {
          refillForNewWeekIfNeeded();
        }
        const existing = byDate.get(d);
        if (existing && (countLitLamps(existing) > 0 || existing.shielded)) {
          warmthLastDate = d;
          dirty = true;
          continue;
        }
        if (streakShields > 0) {
          streakShields -= 1;
          await tx.dailyRitualProgress.upsert({
            where: { userId_date: { userId, date: d } },
            create: { userId, date: d, shielded: true },
            update: { shielded: true },
          });
          warmthLastDate = d;
          dirty = true;
        } else {
          warmth = 0;
          if (gap >= 1) welcomeBackDate = todayDate;
          dirty = true;
          break;
        }
      }
    } else if (gap >= 2 && welcomeBackDate !== todayDate) {
      welcomeBackDate = todayDate;
      dirty = true;
    }
  }

  refillForNewWeekIfNeeded();

  if (dirty) {
    await tx.user.update({
      where: { id: userId },
      data: { warmth, warmthLastDate, streakShields, shieldRefillWeek, welcomeBackDate },
    });
  }

  return {
    warmth,
    warmthLastDate,
    streakShields,
    shieldRefillWeek,
    welcomeBackDate,
    nickname: user.nickname,
    activePetId: user.activePetId,
  };
}

async function buildRitualDtoTx(
  tx: Prisma.TransactionClient,
  userId: number,
  todayDate: string,
  state: {
    warmth: number;
    streakShields: number;
    welcomeBackDate: string;
    activePetId: number | null;
  }
): Promise<RitualTodayDto> {
  const weekStart = kstWeekStart(todayDate);
  const weekEnd = shiftKstDate(weekStart, 6);

  const [weekRows, pets] = await Promise.all([
    tx.dailyRitualProgress.findMany({
      where: { userId, date: { gte: weekStart, lte: weekEnd } },
    }),
    tx.pet.findMany({
      where: { userId },
      select: { id: true, category: true },
      orderBy: { id: "asc" },
    }),
  ]);

  const byDate = new Map(weekRows.map((r) => [r.date, r]));
  const todayRow = byDate.get(todayDate);

  const energyDefaultPet =
    pets.find((p) => p.category === "saju" || p.category === "weather" || p.category === "compat" || p.category === "love")?.id ??
    state.activePetId ??
    pets[0]?.id ??
    null;
  const mealDefaultPet =
    pets.find((p) => p.category === "meal" || p.category === "diet")?.id ??
    state.activePetId ??
    pets[0]?.id ??
    null;
  const talkDefaultPet = state.activePetId ?? pets[0]?.id ?? null;

  const week: RitualTodayDto["week"] = [];
  let activeDays = 0;
  let claimedThisWeek = false;
  for (let i = 0; i < 7; i++) {
    const d = shiftKstDate(weekStart, i);
    const row = byDate.get(d);
    const lit = countLitLamps(row);
    if (lit > 0) activeDays += 1;
    if (row?.weeklyClaimed) claimedThisWeek = true;
    week.push({ date: d, lit, shielded: Boolean(row?.shielded) });
  }

  return {
    date: todayDate,
    lamps: [
      {
        id: "energy",
        label: "오늘 기운 · 날씨",
        done: Boolean(todayRow?.energyDone),
        petId: todayRow?.energyPetId ?? energyDefaultPet,
        hint: "사주 기운이나 오늘 날씨를 확인해 봐요",
      },
      {
        id: "meal",
        label: "끼니 · 물 한 잔",
        done: Boolean(todayRow?.mealDone),
        petId: todayRow?.mealPetId ?? mealDefaultPet,
        hint: "식사나 물 마시기를 기록해 봐요",
      },
      {
        id: "talk",
        label: "펫과 한마디",
        done: Boolean(todayRow?.talkDone),
        petId: todayRow?.talkPetId ?? talkDefaultPet,
        hint: "펫에게 먼저 말을 걸어 보세요",
      },
    ],
    warmth: state.warmth,
    shields: state.streakShields,
    week,
    weeklyClaimable: activeDays >= WEEKLY_ACTIVE_DAYS_TARGET && !claimedThisWeek,
    welcomeBack: state.welcomeBackDate === todayDate,
  };
}

/** Records that `lamp` was completed today inside an active Prisma transaction. */
export async function recordRitualLampTx(
  tx: Prisma.TransactionClient,
  userId: number,
  lamp: RitualLampId,
  petId: number | null,
  at: Date = clockNow()
): Promise<{ litTransition: boolean; welcomeBackGranted: boolean; nickname: string; dto: RitualTodayDto }> {
  const todayDate = kstDateKey(at);
  const state = await reconcileWarmthTx(tx, userId, todayDate);

  const existing = await tx.dailyRitualProgress.findUnique({
    where: { userId_date: { userId, date: todayDate } },
  });
  const prevLit = countLitLamps(existing);
  const wasLampDone =
    lamp === "energy"
      ? Boolean(existing?.energyDone)
      : lamp === "meal"
        ? Boolean(existing?.mealDone)
        : Boolean(existing?.talkDone);

  const patch =
    lamp === "energy"
      ? { energyDone: true, ...(petId && !existing?.energyPetId ? { energyPetId: petId } : {}) }
      : lamp === "meal"
        ? { mealDone: true, ...(petId && !existing?.mealPetId ? { mealPetId: petId } : {}) }
        : { talkDone: true, ...(petId && !existing?.talkPetId ? { talkPetId: petId } : {}) };

  await tx.dailyRitualProgress.upsert({
    where: { userId_date: { userId, date: todayDate } },
    create: { userId, date: todayDate, ...patch },
    update: patch,
  });

  let nextWarmth = state.warmth;
  let welcomeBackGranted = false;

  if (prevLit === 0) {
    const yesterday = shiftKstDate(todayDate, -1);
    if (state.warmth === 0 || state.warmthLastDate === yesterday || state.warmthLastDate === todayDate) {
      nextWarmth = state.warmthLastDate === todayDate ? Math.max(1, state.warmth) : state.warmth + 1;
    } else {
      nextWarmth = 1;
    }
    await tx.user.update({
      where: { id: userId },
      data: { warmth: nextWarmth, warmthLastDate: todayDate },
    });

    if (state.welcomeBackDate === todayDate) {
      const wbKey = `welcome_back:${userId}:${todayDate}`;
      const already = await tx.pointLog.findUnique({ where: { idempotencyKey: wbKey }, select: { id: true } });
      if (!already) {
        await tx.user.update({
          where: { id: userId },
          data: {
            points: { increment: WELCOME_BACK_POINTS },
            clovers: { increment: WELCOME_BACK_CLOVERS },
          },
        });
        await tx.pointLog.create({
          data: {
            userId,
            petId,
            currency: "points",
            source: "ritual",
            delta: WELCOME_BACK_POINTS,
            reason: "반가운 복귀 보너스",
            idempotencyKey: wbKey,
            createdAt: at,
          },
        });
        await tx.pointLog.create({
          data: {
            userId,
            petId,
            currency: "clovers",
            source: "ritual",
            delta: WELCOME_BACK_CLOVERS,
            reason: "반가운 복귀 보너스",
            idempotencyKey: `${wbKey}:clover`,
            createdAt: at,
          },
        });
        welcomeBackGranted = true;
      }
    }
  }

  const dto = await buildRitualDtoTx(tx, userId, todayDate, {
    warmth: nextWarmth,
    streakShields: state.streakShields,
    welcomeBackDate: state.welcomeBackDate,
    activePetId: state.activePetId,
  });

  return {
    litTransition: !wasLampDone,
    welcomeBackGranted,
    nickname: state.nickname,
    dto,
  };
}

export function emitRitualUpdated(nickname: string, dto: RitualTodayDto, at: Date = clockNow()): void {
  publishUserEvent({
    type: "ritual_updated",
    nickname,
    payload: {
      date: dto.date,
      warmth: dto.warmth,
      shields: dto.shields,
      litCount: dto.lamps.filter((l) => l.done).length,
      weeklyClaimable: dto.weeklyClaimable,
    },
    ts: at.toISOString(),
  });
}

export async function getRitualToday(userId: number, at: Date = clockNow()): Promise<RitualTodayDto> {
  const todayDate = kstDateKey(at);
  return runSqliteTx(async (tx) => {
    const state = await reconcileWarmthTx(tx, userId, todayDate);
    return buildRitualDtoTx(tx, userId, todayDate, state);
  });
}

export async function claimWeeklyRitual(
  userId: number,
  at: Date = clockNow()
): Promise<{ alreadyClaimed: boolean; reward: RewardDto; ritual: RitualTodayDto }> {
  const todayDate = kstDateKey(at);
  const weekStart = kstWeekStart(todayDate);
  const weekEnd = shiftKstDate(weekStart, 6);

  const outcome = await runSqliteTx(async (tx) => {
    const state = await reconcileWarmthTx(tx, userId, todayDate);
    const weekRows = await tx.dailyRitualProgress.findMany({
      where: { userId, date: { gte: weekStart, lte: weekEnd } },
    });

    const weeklyKey = `ritual_weekly:${userId}:${weekStart}`;
    const existingLog = await tx.pointLog.findUnique({ where: { idempotencyKey: weeklyKey }, select: { id: true } });
    const alreadyClaimed = weekRows.some((r) => r.weeklyClaimed) || Boolean(existingLog);

    if (alreadyClaimed) {
      const ritual = await buildRitualDtoTx(tx, userId, todayDate, state);
      return {
        nickname: state.nickname,
        alreadyClaimed: true,
        reward: { points: 0, clovers: 0 } satisfies RewardDto,
        ritual,
      };
    }

    const activeDays = weekRows.filter((r) => countLitLamps(r) > 0).length;
    if (activeDays < WEEKLY_ACTIVE_DAYS_TARGET) {
      throw new ApiError(400, "weekly_ritual_incomplete");
    }

    await tx.dailyRitualProgress.upsert({
      where: { userId_date: { userId, date: todayDate } },
      create: { userId, date: todayDate, weeklyClaimed: true },
      update: { weeklyClaimed: true },
    });

    await tx.user.update({
      where: { id: userId },
      data: {
        points: { increment: WEEKLY_REWARD_POINTS },
        clovers: { increment: WEEKLY_REWARD_CLOVERS },
      },
    });

    await tx.pointLog.create({
      data: {
        userId,
        currency: "points",
        source: "ritual",
        delta: WEEKLY_REWARD_POINTS,
        reason: `주간 일과 보너스 (${weekStart})`,
        idempotencyKey: weeklyKey,
        createdAt: at,
      },
    });
    await tx.pointLog.create({
      data: {
        userId,
        currency: "clovers",
        source: "ritual",
        delta: WEEKLY_REWARD_CLOVERS,
        reason: `주간 일과 보너스 (${weekStart})`,
        idempotencyKey: `${weeklyKey}:clover`,
        createdAt: at,
      },
    });

    const ritual = await buildRitualDtoTx(tx, userId, todayDate, state);
    return {
      nickname: state.nickname,
      alreadyClaimed: false,
      reward: { points: WEEKLY_REWARD_POINTS, clovers: WEEKLY_REWARD_CLOVERS } satisfies RewardDto,
      ritual,
    };
  });

  if (!outcome.alreadyClaimed) {
    emitRitualUpdated(outcome.nickname, outcome.ritual, at);
  }

  return {
    alreadyClaimed: outcome.alreadyClaimed,
    reward: outcome.reward,
    ritual: outcome.ritual,
  };
}
