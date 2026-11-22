import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { PlanDraft } from "@/lib/planning/stub";
import { difficultyToPoints } from "@/lib/tasks";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const goalId = Number(id);

    const body = await request.json();
    const { nickname, plan } = body || {};

    if (!nickname) {
      return NextResponse.json(
        { ok: false, error: "nickname is required" },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { nickname: nickname.trim() },
    });

    if (!user) {
      return NextResponse.json(
        { ok: false, error: "user_not_found" },
        { status: 404 }
      );
    }

    const goal = await prisma.goal.findFirst({
      where: { id: goalId, userId: user.id },
    });

    if (!goal) {
      return NextResponse.json(
        { ok: false, error: "goal_not_found" },
        { status: 404 }
      );
    }

    if (goal.status !== "planning") {
      return NextResponse.json(
        { ok: false, error: "goal_not_in_planning" },
        { status: 400 }
      );
    }

    // Check active goal limit: at most 3 active goals per user
    const activeGoalCount = await prisma.goal.count({
      where: {
        userId: user.id,
        status: "active",
      },
    });

    if (activeGoalCount >= 3) {
      return NextResponse.json(
        { ok: false, error: "active_goal_limit_reached" },
        { status: 400 }
      );
    }

    let planObj: PlanDraft | null = plan || null;
    if (!planObj && goal.planJson) {
      try {
        planObj = JSON.parse(goal.planJson);
      } catch {
        planObj = null;
      }
    }

    if (!planObj) {
      return NextResponse.json(
        { ok: false, error: "plan_is_required" },
        { status: 400 }
      );
    }

    const today = new Date();

    const result = await prisma.$transaction(async (tx) => {
      // 1. Update goal status to active and save planJson
      const updatedGoal = await tx.goal.update({
        where: { id: goalId },
        data: {
          status: "active",
          planJson: JSON.stringify(planObj),
        },
      });

      // 2. Set activeGoalId if user currently has none
      if (!user.activeGoalId) {
        await tx.user.update({
          where: { id: user.id },
          data: { activeGoalId: goalId },
        });
      }

      // 3. Create the first two weeks of tasks (phase 1)
      const tasksToCreate: {
        goalId: number;
        title: string;
        phase: number;
        dueDate: Date;
        difficulty: number;
        points: number;
        status: string;
      }[] = [];

      for (const phase of planObj.phases) {
        if (phase.index === 1 || phase.weeks <= 2) {
          for (const t of phase.tasks) {
            const diff = t.difficulty === 2 ? 2 : t.difficulty === 3 ? 3 : 1;
            tasksToCreate.push({
              goalId,
              title: t.title,
              phase: phase.index,
              dueDate: today,
              difficulty: diff,
              points: difficultyToPoints(diff),
              status: "todo",
            });
          }
        }
      }

      if (tasksToCreate.length > 0) {
        await tx.task.createMany({
          data: tasksToCreate,
        });
      }

      // 4. Grant one-time 50 point confirmation bonus
      const confirmReason = `goal_confirm:${goalId}`;
      const existingBonus = await tx.pointLog.findFirst({
        where: {
          userId: user.id,
          reason: confirmReason,
        },
      });

      let bonusPaid = 0;
      if (!existingBonus) {
        await tx.pointLog.create({
          data: {
            userId: user.id,
            delta: 50,
            reason: confirmReason,
            createdAt: today,
          },
        });
        await tx.user.update({
          where: { id: user.id },
          data: { points: { increment: 50 } },
        });
        bonusPaid = 50;
      }

      return { goal: updatedGoal, bonusPaid };
    });

    return NextResponse.json({
      ok: true,
      goal: result.goal,
      bonusPaid: result.bonusPaid,
    });
  } catch (error) {
    console.error("Error in POST /api/goals/[id]/confirm:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
