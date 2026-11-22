import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getTasks } from "@/lib/tasks";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const nickname = searchParams.get("nickname");
    const goalIdParam = searchParams.get("goalId");
    const dateStr = searchParams.get("date") || undefined;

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

    const goalId = goalIdParam ? Number(goalIdParam) : undefined;
    if (goalId !== undefined) {
      const goal = await prisma.goal.findFirst({
        where: { id: goalId, userId: user.id },
      });
      if (!goal) {
        return NextResponse.json(
          { ok: false, error: "goal_not_found" },
          { status: 404 }
        );
      }
    }

    const result = await getTasks(user.id, goalId, dateStr);

    return NextResponse.json({
      ok: true,
      tasks: result.tasks,
      summary: result.summary,
    });
  } catch (error) {
    console.error("Error in GET /api/tasks:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
