import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { computeStreak } from "@/lib/streak";

export async function GET(
  request: Request,
  context: { params: Promise<{ nickname: string }> }
) {
  try {
    const { nickname } = await context.params;

    const user = await prisma.user.findUnique({
      where: { nickname },
      include: {
        items: {
          include: { catalog: true },
        },
        guestbook: {
          orderBy: { createdAt: "desc" },
        },
        goals: {
          where: { status: { in: ["active", "interview", "planning"] } },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!user) {
      return NextResponse.json(
        { ok: false, error: "사용자를 찾을 수 없습니다" },
        { status: 404 }
      );
    }

    const placed = user.items
      .filter((item) => item.isPlaced)
      .map((item) => ({
        id: item.id,
        itemCode: item.itemCode,
        x: item.x!,
        y: item.y!,
      }));

    const inventory = user.items
      .filter((item) => !item.isPlaced)
      .map((item) => ({
        id: item.id,
        itemCode: item.itemCode,
      }));

    const guestbook = user.guestbook.map((entry) => ({
      id: entry.id,
      authorName: entry.authorName,
      message: entry.message,
      createdAt: entry.createdAt.toISOString(),
    }));

    const zones = [
      { x: 2, y: 3 },
      { x: 5, y: 3 },
      { x: 3, y: 5 },
    ];

    const pets = user.goals.map((g, idx) => ({
      goalId: g.id,
      petSpecies: g.petSpecies,
      petName: g.petName,
      status: g.status,
      zone: zones[idx % zones.length],
    }));

    const now = new Date();
    const streak = await computeStreak(user.id, now);

    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    const activeGoalIds = user.goals
      .filter((g) => g.status === "active")
      .map((g) => g.id);
    const todayTasks =
      activeGoalIds.length > 0
        ? await prisma.task.findMany({
            where: {
              goalId: { in: activeGoalIds },
              dueDate: { gte: startOfDay, lte: endOfDay },
            },
          })
        : [];

    const todayDone = todayTasks.filter((t) => t.status === "done").length;
    const todaySummary = {
      done: todayDone,
      total: todayTasks.length,
    };

    const activeGoal = user.goals.find((g) => g.status === "active") || user.goals[0];
    const effectiveActiveGoalId = user.activeGoalId || (activeGoal ? activeGoal.id : null);

    return NextResponse.json({
      ok: true,
      user: {
        nickname: user.nickname,
        points: user.points,
        petType: user.petType,
        birthYear: user.birthYear,
        activeGoalId: effectiveActiveGoalId,
      },
      placed,
      inventory,
      guestbook,
      pets,
      activeGoalId: effectiveActiveGoalId,
      streak,
      todaySummary,
    });
  } catch (error) {
    console.error("Error in /api/room/[nickname]:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
