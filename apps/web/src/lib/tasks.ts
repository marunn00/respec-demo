import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { kstDateKey, kstInstant, now as clockNow, shiftKstDate } from "./life/clock";
import { publishUserEvent } from "./events";
import { PET_WITH_ROOM_INCLUDE, serializePet, type PetSummary } from "./pets";
import { emitPetProgressed, grantPetProgress, type ProgressSource } from "./progression";
import { emitRitualUpdated, recordRitualLampTx } from "./rituals";
import { ApiError } from "./users";

const DIFFICULTY_REWARDS: Record<1 | 2 | 3, { points: number; xp: number }> = {
  1: { points: 10, xp: 25 },
  2: { points: 20, xp: 40 },
  3: { points: 30, xp: 60 },
};

const EDITABLE_TASK_STATUSES = ["todo", "skipped"] as const;

function validateDifficulty(raw: unknown, defaultValue = 1): 1 | 2 | 3 {
  if (raw === undefined || raw === null) {
    return defaultValue as 1 | 2 | 3;
  }
  if (raw !== 1 && raw !== 2 && raw !== 3) {
    throw new ApiError(400, "invalid_difficulty");
  }
  return raw;
}

function validateTaskTitle(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new ApiError(400, "invalid_task_title");
  }
  const trimmed = raw.trim();
  if (trimmed.length < 1 || trimmed.length > 120) {
    throw new ApiError(400, "invalid_task_title");
  }
  return trimmed;
}

function parseDueDate(raw: unknown): Date | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  if (typeof raw !== "string") {
    throw new ApiError(400, "invalid_due_date");
  }
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    throw new ApiError(400, "invalid_due_date");
  }
  return date;
}

export interface TaskSummary {
  id: number;
  petId: number;
  planId: number | null;
  title: string;
  phase: number;
  dueDate: string | null;
  difficulty: number;
  points: number;
  status: string;
  reflectionText: string | null;
  proofImagePath: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export function serializeTask(task: {
  id: number;
  petId: number;
  planId: number | null;
  title: string;
  phase: number;
  dueDate: Date | null;
  difficulty: number;
  points: number;
  status: string;
  reflectionText: string | null;
  proofImagePath: string | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): TaskSummary {
  return {
    id: task.id,
    petId: task.petId,
    planId: task.planId,
    title: task.title,
    phase: task.phase,
    dueDate: task.dueDate ? task.dueDate.toISOString() : null,
    difficulty: task.difficulty,
    points: task.points,
    status: task.status,
    reflectionText: task.reflectionText,
    proofImagePath: task.proofImagePath,
    completedAt: task.completedAt ? task.completedAt.toISOString() : null,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}

export async function assertUserOwnsTask(
  userId: number,
  taskId: number
): Promise<void> {
  const task = await prisma.task.findFirst({
    where: { id: taskId, pet: { userId } },
    select: { id: true },
  });
  if (!task) {
    throw new ApiError(404, "task_not_found");
  }
}

export async function listPetTasks(
  userId: number,
  petId: number
): Promise<TaskSummary[]> {
  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    select: { id: true },
  });
  if (!pet) {
    throw new ApiError(404, "pet_not_found");
  }
  const tasks = await prisma.task.findMany({
    where: { petId },
    orderBy: [{ phase: "asc" }, { id: "asc" }],
  });
  return tasks.map(serializeTask);
}

export async function createPetTask(
  userId: number,
  petId: number,
  input: {
    title: string;
    difficulty?: number;
    dueDate?: string | null;
    phase?: number;
    sourceKind?: string | null;
    sourceKey?: string | null;
    contactId?: number | null;
  }
): Promise<TaskSummary> {
  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    select: { id: true },
  });
  if (!pet) {
    throw new ApiError(404, "pet_not_found");
  }

  const title = validateTaskTitle(input.title);
  const difficulty = validateDifficulty(input.difficulty, 1);
  const dueDate = parseDueDate(input.dueDate);
  const phase =
    typeof input.phase === "number" && Number.isInteger(input.phase) && input.phase >= 1
      ? input.phase
      : 1;

  const task = await prisma.task.create({
    data: {
      petId,
      title,
      difficulty,
      points: DIFFICULTY_REWARDS[difficulty].points,
      phase,
      dueDate: dueDate ?? null,
      status: "todo",
      sourceKind: input.sourceKind ?? null,
      sourceKey: input.sourceKey ?? null,
      contactId: input.contactId ?? null,
    },
  });
  return serializeTask(task);
}

export async function updateTask(
  userId: number,
  taskId: number,
  input: {
    title?: string;
    difficulty?: number;
    status?: string;
  }
): Promise<TaskSummary> {
  const existing = await prisma.task.findFirst({
    where: { id: taskId, pet: { userId } },
    include: { pointLog: { select: { id: true } } },
  });
  if (!existing) {
    throw new ApiError(404, "task_not_found");
  }

  if (existing.sourceKind === "reading") throw new ApiError(409, "reading_log_required");
  const isCompleted = existing.status === "done" || existing.pointLog !== null;

  const data: {
    title?: string;
    difficulty?: number;
    points?: number;
    status?: string;
  } = {};

  if (input.title !== undefined) {
    data.title = validateTaskTitle(input.title);
  }
  if (input.difficulty !== undefined) {
    if (isCompleted) {
      throw new ApiError(409, "task_already_completed");
    }
    const diff = validateDifficulty(input.difficulty);
    data.difficulty = diff;
    data.points = DIFFICULTY_REWARDS[diff].points;
  }
  if (input.status !== undefined) {
    if (input.status === "done") {
      throw new ApiError(400, "use_complete_endpoint");
    }
    if (
      typeof input.status !== "string" ||
      !(EDITABLE_TASK_STATUSES as readonly string[]).includes(input.status)
    ) {
      throw new ApiError(400, "invalid_task_status");
    }
    if (isCompleted) {
      throw new ApiError(409, "task_already_completed");
    }
    data.status = input.status;
  }

  const updated = await prisma.task.update({
    where: { id: taskId },
    data,
  });
  return serializeTask(updated);
}

export async function deleteTask(userId: number, taskId: number): Promise<void> {
  const existing = await prisma.task.findFirst({
    where: { id: taskId, pet: { userId } },
    select: { id: true, sourceKind: true },
  });
  if (!existing) {
    throw new ApiError(404, "task_not_found");
  }
  if (existing.sourceKind === "reading") throw new ApiError(409, "reading_log_required");
  await prisma.task.delete({ where: { id: taskId } });
}

export interface CompleteTaskResult {
  ok: true;
  alreadyCompleted: boolean;
  points: number;
  xp: number;
  bonusApplied: boolean;
  rewardPoints: number;
  rewardXp: number;
  pet: PetSummary;
  streak: number;
}

function isRetryableSqliteConflict(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const code = "code" in err ? (err as { code?: string }).code : undefined;
  if (code === "P2002" || code === "P2034") return true;
  const message =
    err instanceof Error ? err.message : String(err);
  return (
    message.includes("SQLITE_BUSY") ||
    message.includes("database is locked") ||
    message.includes("Transaction API error") ||
    message.includes("Unique constraint failed")
  );
}

async function readAlreadyCompletedResult(
  userId: number,
  taskId: number
): Promise<CompleteTaskResult> {
  const task = await prisma.task.findFirst({
    where: { id: taskId, pet: { userId } },
    include: {
      pet: {
        include: {
          user: { select: { points: true } },
          room: { include: { furniture: { orderBy: { id: "asc" } } } },
        },
      },
    },
  });
  if (!task) {
    throw new ApiError(404, "task_not_found");
  }
  return {
    ok: true,
    alreadyCompleted: true,
    points: task.pet.user.points,
    xp: task.pet.xp,
    bonusApplied: false,
    rewardPoints: 0,
    rewardXp: 0,
    pet: serializePet(task.pet),
    streak: task.pet.streak,
  };
}

type TaskProof = { reflectionText?: string; proofImagePath?: string };

/** A reading log and its first reward of the day commit together. Emit events only after commit. */
export async function completeTaskTx(
  tx: Prisma.TransactionClient,
  userId: number,
  taskId: number,
  proof?: TaskProof,
  fromReadingLog = false
) {
  const trimmedReflection =
    typeof proof?.reflectionText === "string" && proof.reflectionText.trim().length > 0
      ? proof.reflectionText.trim()
      : undefined;
  const proofImagePath =
    typeof proof?.proofImagePath === "string" && proof.proofImagePath.trim().length > 0
      ? proof.proofImagePath.trim()
      : undefined;

  const task = await tx.task.findFirst({
    where: { id: taskId, pet: { userId } },
    include: {
      pointLog: true,
      pet: {
        include: {
          user: { select: { id: true, nickname: true, points: true } },
          room: { include: { furniture: { orderBy: { id: "asc" } } } },
        },
      },
    },
  });

  if (!task) {
    throw new ApiError(404, "task_not_found");
  }

  const isReading = task.sourceKind === "reading";
  if (isReading !== fromReadingLog) throw new ApiError(409, "reading_log_required");

  if (task.pointLog) {
    return {
      nickname: task.pet.user.nickname,
      result: {
        ok: true as const,
        alreadyCompleted: true,
        points: task.pet.user.points,
        xp: task.pet.xp,
        bonusApplied: false,
        rewardPoints: 0,
        rewardXp: 0,
        pet: serializePet(task.pet),
        streak: task.pet.streak,
      },
    };
  }

  const diff = (
    task.difficulty === 2 || task.difficulty === 3 ? task.difficulty : 1
  ) as 1 | 2 | 3;
  const base = DIFFICULTY_REWARDS[diff];
  const bonusApplied = Boolean(trimmedReflection || proofImagePath);
  const points = isReading ? task.points : base.points;
  const rewardPoints = bonusApplied ? Math.round(points * 1.5) : points;
  const rewardXp = bonusApplied ? Math.round(base.xp * 1.5) : base.xp;
  const rewardBond = bonusApplied ? 15 : 10;
  const isMealTask = task.title.startsWith("식단:");
  const source: ProgressSource = isReading ? "reading" : isMealTask ? "meal" : "task";

  const now = clockNow();
  const todayKey = kstDateKey(now);
  const startOfToday = kstInstant(todayKey, "00:00");
  const startOfYesterday = kstInstant(shiftKstDate(todayKey, -1), "00:00");
  const startOfTomorrow = kstInstant(shiftKstDate(todayKey, 1), "00:00");

  const completedEarlierToday = await tx.task.count({
    where: {
      petId: task.petId,
      id: { not: taskId },
      status: "done",
      completedAt: { gte: startOfToday, lt: startOfTomorrow },
    },
  });

  let nextStreak: number;
  if (completedEarlierToday > 0) {
    nextStreak = Math.max(1, task.pet.streak);
  } else {
    const latestPriorDone = await tx.task.findFirst({
      where: {
        petId: task.petId,
        id: { not: taskId },
        status: "done",
        completedAt: { lt: startOfToday },
      },
      orderBy: { completedAt: "desc" },
      select: { completedAt: true },
    });
    nextStreak =
      latestPriorDone?.completedAt &&
      latestPriorDone.completedAt >= startOfYesterday
        ? task.pet.streak + 1
        : 1;
  }

  const progressed = await grantPetProgress(tx, {
    petId: task.petId,
    source,
    xp: rewardXp,
    bondXp: rewardBond,
    points: rewardPoints,
    label: isMealTask || isReading ? task.title : `task:${taskId}`,
    taskId,
    at: now,
  });

  await tx.task.update({
    where: { id: taskId },
    data: {
      status: "done",
      completedAt: now,
      ...(trimmedReflection ? { reflectionText: trimmedReflection } : {}),
      ...(proofImagePath ? { proofImagePath } : {}),
    },
  });

  const updatedPet = await tx.pet.update({
    where: { id: task.petId },
    data: {
      streak: nextStreak,
      mood: "happy",
    },
    include: PET_WITH_ROOM_INCLUDE,
  });

  const ritualOutcome = isMealTask
    ? await recordRitualLampTx(tx, userId, "meal", task.petId, now)
    : null;

  return {
    nickname: progressed.userNickname,
    source,
    progressed: { ...progressed, pet: serializePet(updatedPet) },
    ritualOutcome,
    result: {
      ok: true as const,
      alreadyCompleted: false,
      points: progressed.points,
      xp: updatedPet.xp,
      bonusApplied,
      rewardPoints,
      rewardXp,
      pet: serializePet(updatedPet),
      streak: updatedPet.streak,
    },
  };
}

export function emitTaskCompletion(taskId: number, outcome: Awaited<ReturnType<typeof completeTaskTx>>) {
  if (!outcome.result.alreadyCompleted) {
    const ts = clockNow().toISOString();
    publishUserEvent({
      type: "task_completed",
      nickname: outcome.nickname,
      petId: outcome.result.pet.id,
      payload: {
        taskId,
        rewardPoints: outcome.result.rewardPoints,
        rewardXp: outcome.result.rewardXp,
        bonusApplied: outcome.result.bonusApplied,
      },
      ts,
    });
    if ("progressed" in outcome && outcome.progressed && "source" in outcome && outcome.source) {
      emitPetProgressed(outcome.progressed, outcome.source);
    }
    if ("ritualOutcome" in outcome && outcome.ritualOutcome && (outcome.ritualOutcome.litTransition || outcome.ritualOutcome.welcomeBackGranted)) {
      emitRitualUpdated(outcome.ritualOutcome.nickname, outcome.ritualOutcome.dto);
    }
  }
}

export async function completeTaskWithProof(
  userId: number,
  taskId: number,
  proof?: TaskProof
): Promise<CompleteTaskResult> {
  const maxAttempts = 6;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const outcome = await prisma.$transaction(tx => completeTaskTx(tx, userId, taskId, proof));
      emitTaskCompletion(taskId, outcome);
      return outcome.result;
    } catch (err) {
      if (err instanceof ApiError) {
        throw err;
      }
      if (isRetryableSqliteConflict(err)) {
        // Check if another concurrent request already wrote the PointLog
        const existingLog = await prisma.pointLog.findUnique({
          where: { taskId },
          select: { id: true },
        });
        if (existingLog) {
          return readAlreadyCompletedResult(userId, taskId);
        }
        if (attempt < maxAttempts - 1) {
          await new Promise((r) => setTimeout(r, 15 + attempt * 15));
          continue;
        }
      }
      throw err;
    }
  }

  return readAlreadyCompletedResult(userId, taskId);
}
