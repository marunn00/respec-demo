import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { PlanDraft, schedulePlan } from "@/lib/planning";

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

    if (goal.status === "active") {
      return NextResponse.json({
        ok: true,
        goal,
        bonusPaid: 0,
        starterItems: [],
      });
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
      const currentGoal = await tx.goal.findUnique({ where: { id: goalId } });
      if (!currentGoal || (currentGoal.status !== "planning" && currentGoal.status !== "active")) {
        throw new Error("goal_not_in_planning");
      }
      if (currentGoal.status === "active") {
        return { goal: currentGoal, bonusPaid: 0, starterItems: [] };
      }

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

      // 3. Create the first two weeks of tasks using schedulePlan
      const scheduled = schedulePlan(planObj, today, { maxWeeks: 2 });
      const tasksToCreate = scheduled.map((st) => ({
        goalId,
        title: st.title,
        phase: st.phase,
        dueDate: new Date(st.dueDate),
        difficulty: st.difficulty,
        points: st.points,
        status: "todo",
      }));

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

      // 5. Starter furniture policy:
      // If user has not received starter items before and has 0 RoomItems:
      // Grant desk at (3,4) and lamp at (4,4) for free (no points deducted)
      let starterItems: { id: number; itemCode: string; x: number; y: number }[] = [];
      const currentUser = await tx.user.findUnique({
        where: { id: user.id },
        include: { items: true },
      });

      if (currentUser && !currentUser.starterGranted && currentUser.items.length === 0) {
        const desk = await tx.roomItem.create({
          data: {
            userId: user.id,
            itemCode: "desk",
            x: 3,
            y: 4,
            isPlaced: true,
          },
        });
        const lamp = await tx.roomItem.create({
          data: {
            userId: user.id,
            itemCode: "lamp",
            x: 4,
            y: 4,
            isPlaced: true,
          },
        });
        await tx.user.update({
          where: { id: user.id },
          data: { starterGranted: true },
        });
        starterItems = [
          { id: desk.id, itemCode: "desk", x: 3, y: 4 },
          { id: lamp.id, itemCode: "lamp", x: 4, y: 4 },
        ];
      } else if (currentUser && !currentUser.starterGranted) {
        await tx.user.update({
          where: { id: user.id },
          data: { starterGranted: true },
        });
      }

      return { goal: updatedGoal, bonusPaid, starterItems };
    });

    return NextResponse.json({
      ok: true,
      goal: result.goal,
      bonusPaid: result.bonusPaid,
      starterItems: result.starterItems,
    });
  } catch (error) {
    console.error("Error in POST /api/goals/[id]/confirm:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
