import { prisma } from "@/lib/db";

export interface GoalSummary {
  id: number;
  title: string;
  category: string;
  petSpecies: string;
  petName: string;
  status: string;
  progress: {
    done: number;
    total: number;
  };
}

export async function resolveGoalId(
  userId: number,
  goalId?: number
): Promise<number | null> {
  if (goalId !== undefined && goalId !== null) {
    const goal = await prisma.goal.findFirst({
      where: { id: goalId, userId },
      select: { id: true },
    });
    return goal ? goal.id : null;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { activeGoalId: true },
  });

  if (user?.activeGoalId) {
    const activeGoal = await prisma.goal.findFirst({
      where: { id: user.activeGoalId, userId },
      select: { id: true },
    });
    return activeGoal ? activeGoal.id : null;
  }

  return null;
}

export async function listGoals(userId: number): Promise<GoalSummary[]> {
  const goals = await prisma.goal.findMany({
    where: { userId },
    include: {
      tasks: {
        select: { status: true },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  return goals.map((g) => {
    const done = g.tasks.filter((t) => t.status === "done").length;
    const total = g.tasks.length;
    return {
      id: g.id,
      title: g.title,
      category: g.category,
      petSpecies: g.petSpecies,
      petName: g.petName,
      status: g.status,
      progress: {
        done,
        total,
      },
    };
  });
}

export async function createGoal(
  userId: number,
  data: {
    category: string;
    petSpecies: string;
    petName: string;
    title?: string;
  }
) {
  // Max 2 draft goals (interview or planning)
  const draftCount = await prisma.goal.count({
    where: {
      userId,
      status: { in: ["interview", "planning"] },
    },
  });

  if (draftCount >= 2) {
    throw new Error("draft_goal_limit_reached");
  }

  const validCategories = ["diet", "study", "cert", "custom"];
  if (!validCategories.includes(data.category)) {
    throw new Error("invalid_category");
  }

  const validSpecies = ["cat", "dog", "owl", "rabbit"];
  if (!validSpecies.includes(data.petSpecies)) {
    throw new Error("invalid_pet_species");
  }

  const title =
    data.title?.trim() || `${data.petName}의 ${data.category === "diet" ? "다이어트" : data.category === "study" ? "공부" : data.category === "cert" ? "자격증" : "목표"}`;

  const goal = await prisma.goal.create({
    data: {
      userId,
      category: data.category,
      petSpecies: data.petSpecies,
      petName: data.petName.trim(),
      title,
      status: "interview",
    },
  });

  return goal;
}

export async function setActiveGoal(userId: number, goalId: number) {
  const goal = await prisma.goal.findFirst({
    where: { id: goalId, userId },
  });

  if (!goal) {
    return { ok: false, error: "goal_not_found" };
  }

  await prisma.user.update({
    where: { id: userId },
    data: { activeGoalId: goalId },
  });

  return { ok: true, activeGoalId: goalId };
}

export async function deleteGoal(userId: number, goalId: number) {
  const goal = await prisma.goal.findFirst({
    where: { id: goalId, userId },
  });

  if (!goal) {
    return { ok: false, error: "goal_not_found" };
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { activeGoalId: true },
  });

  if (user?.activeGoalId === goalId) {
    // Find next active goal if available, or set to null
    const nextGoal = await prisma.goal.findFirst({
      where: { userId, status: "active", id: { not: goalId } },
      select: { id: true },
    });
    await prisma.user.update({
      where: { id: userId },
      data: { activeGoalId: nextGoal ? nextGoal.id : null },
    });
  }

  await prisma.goal.delete({
    where: { id: goalId },
  });

  return { ok: true };
}
