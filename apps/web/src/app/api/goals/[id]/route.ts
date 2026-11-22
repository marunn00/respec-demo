import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const goalId = Number(id);

    const { searchParams } = new URL(request.url);
    const nickname = searchParams.get("nickname");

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
      include: {
        tasks: {
          orderBy: [{ dueDate: "asc" }, { id: "asc" }],
        },
      },
    });

    if (!goal) {
      return NextResponse.json(
        { ok: false, error: "goal_not_found" },
        { status: 404 }
      );
    }

    let interviewObj: Record<string, string> = {};
    if (goal.interviewJson) {
      try {
        interviewObj = JSON.parse(goal.interviewJson);
      } catch {
        interviewObj = {};
      }
    }

    return NextResponse.json({
      ok: true,
      goal: {
        ...goal,
        interviewJson: goal.interviewJson,
        interview: interviewObj,
        plan: goal.planJson ? JSON.parse(goal.planJson) : null,
      },
    });
  } catch (error) {
    console.error("Error in GET /api/goals/[id]:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
