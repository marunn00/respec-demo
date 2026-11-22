import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { setActiveGoal } from "@/lib/goals";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { nickname, goalId } = body || {};

    if (!nickname || goalId === undefined) {
      return NextResponse.json(
        { ok: false, error: "nickname and goalId are required" },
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

    const res = await setActiveGoal(user.id, Number(goalId));
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: res.error },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, activeGoalId: res.activeGoalId });
  } catch (error) {
    console.error("Error in POST /api/goals/active:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
