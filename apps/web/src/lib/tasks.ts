import { prisma } from "@/lib/db";
import { resolveGoalId } from "@/lib/goals";
import { computeStreak } from "@/lib/streak";

export function difficultyToPoints(difficulty: number): number {
  if (difficulty === 3) return 30;
  if (difficulty === 2) return 20;
  return 10;
}

export async function completeTask(
  userId: number,
  taskId: number
): Promise<{
  ok: boolean;
  points: number;
  reward: number;
  alreadyCompleted: boolean;
  streak: number;
  error?: string;
}> {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    include: { goal: true },
  });

  if (!task || task.goal.userId !== userId) {
    return {
      ok: false,
      error: "task_not_found",
      points: 0,
      reward: 0,
      alreadyCompleted: false,
      streak: 0,
    };
  }

  const now = new Date();

  if (task.status === "done") {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    const streak = await computeStreak(userId, now);
    return {
      ok: true,
      points: user?.points ?? 0,
      reward: 0,
      alreadyCompleted: true,
      streak,
    };
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const currentTask = await tx.task.findUnique({ where: { id: taskId } });
      if (!currentTask || currentTask.status === "done") {
        return { alreadyCompleted: true, points: 0, reward: 0 };
      }

      const existingLog = await tx.pointLog.findUnique({
        where: { taskId },
      });
      if (existingLog) {
        return { alreadyCompleted: true, points: 0, reward: 0 };
      }

      await tx.task.update({
        where: { id: taskId },
        data: { status: "done", completedAt: now },
      });

      await tx.pointLog.create({
        data: {
          userId,
          delta: currentTask.points,
          reason: "task_complete",
          taskId: currentTask.id,
          createdAt: now,
        },
      });

      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: { points: { increment: currentTask.points } },
      });

      return {
        alreadyCompleted: false,
        points: updatedUser.points,
        reward: currentTask.points,
      };
    });

    const streak = await computeStreak(userId, now);
    if (result.alreadyCompleted) {
      const user = await prisma.user.findUnique({ where: { id: userId } });
      return {
        ok: true,
        points: user?.points ?? 0,
        reward: 0,
        alreadyCompleted: true,
        streak,
      };
    }

    return {
      ok: true,
      points: result.points,
      reward: result.reward,
      alreadyCompleted: false,
      streak,
    };
  } catch (err: unknown) {
    // Unique constraint violation (P2002) when concurrent transactions attempt to insert same taskId
    const errorObj = err as { code?: string };
    if (errorObj?.code === "P2002") {
      const user = await prisma.user.findUnique({ where: { id: userId } });
      const streak = await computeStreak(userId, now);
      return {
        ok: true,
        points: user?.points ?? 0,
        reward: 0,
        alreadyCompleted: true,
        streak,
      };
    }
    throw err;
  }
}

export async function addTask(
  userId: number,
  data: {
    goalId?: number;
    title: string;
    difficulty?: number;
    dueDate?: string | Date;
    phase?: number;
  }
) {
  const goalId = await resolveGoalId(userId, data.goalId);
  if (!goalId) {
    return { ok: false, error: "goal_not_found" };
  }

  const difficulty = data.difficulty === 2 ? 2 : data.difficulty === 3 ? 3 : 1;
  const points = difficultyToPoints(difficulty);
  const dueDate = data.dueDate ? new Date(data.dueDate) : new Date();

  const task = await prisma.task.create({
    data: {
      goalId,
      title: data.title.trim(),
      phase: data.phase || 1,
      dueDate,
      difficulty,
      points,
      status: "todo",
    },
  });

  return { ok: true, task };
}

export async function updateTask(
  userId: number,
  data: {
    taskId: number;
    title?: string;
    difficulty?: number;
    status?: string;
  }
) {
  const task = await prisma.task.findUnique({
    where: { id: data.taskId },
    include: { goal: true },
  });

  if (!task || task.goal.userId !== userId) {
    return { ok: false, error: "task_not_found" };
  }

  const updateData: {
    title?: string;
    difficulty?: number;
    points?: number;
    status?: string;
    completedAt?: Date | null;
  } = {};

  if (data.title !== undefined) {
    updateData.title = data.title.trim();
  }
  if (data.difficulty !== undefined) {
    const diff = data.difficulty === 2 ? 2 : data.difficulty === 3 ? 3 : 1;
    updateData.difficulty = diff;
    updateData.points = difficultyToPoints(diff);
  }
  if (data.status !== undefined) {
    updateData.status = data.status;
    if (data.status === "done" && !task.completedAt) {
      updateData.completedAt = new Date();
    }
  }

  const updated = await prisma.task.update({
    where: { id: data.taskId },
    data: updateData,
  });

  return { ok: true, task: updated };
}

export async function getTasks(
  userId: number,
  goalIdParam?: number,
  dateStr?: string
) {
  const goalId = await resolveGoalId(userId, goalIdParam);
  if (!goalId) {
    return { tasks: [], summary: { done: 0, total: 0 } };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: any = { goalId };

  if (dateStr) {
    const parts = dateStr.split("-").map(Number);
    if (parts.length === 3) {
      const [year, month, day] = parts;
      const startOfDay = new Date(year, month - 1, day, 0, 0, 0, 0);
      const endOfDay = new Date(year, month - 1, day, 23, 59, 59, 999);
      where.dueDate = {
        gte: startOfDay,
        lte: endOfDay,
      };
    }
  }

  const tasks = await prisma.task.findMany({
    where,
    orderBy: [{ dueDate: "asc" }, { id: "asc" }],
  });

  const done = tasks.filter((t) => t.status === "done").length;
  const total = tasks.length;

  return {
    tasks,
    summary: { done, total },
  };
}
