import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { updateTask } from "@/lib/tasks";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { nickname, taskId, title, difficulty, status } = body || {};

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

    const res = await updateTask(user.id, {
      taskId: Number(taskId),
      title,
      difficulty: difficulty !== undefined ? Number(difficulty) : undefined,
      status,
    });

    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: res.error },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, task: res.task });
  } catch (error) {
    console.error("Error in POST /api/tasks/update:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
