import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { completeTask } from "@/lib/tasks";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { nickname, taskId } = body || {};

    if (!nickname || taskId === undefined) {
      return NextResponse.json(
        { ok: false, error: "nickname and taskId are required" },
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

    const result = await completeTask(user.id, Number(taskId));

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      points: result.points,
      reward: result.reward,
      alreadyCompleted: result.alreadyCompleted,
      streak: result.streak,
    });
  } catch (error) {
    console.error("Error in POST /api/tasks/complete:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
