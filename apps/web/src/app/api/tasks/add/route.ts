import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { addTask } from "@/lib/tasks";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { nickname, goalId, title, difficulty, dueDate } = body || {};

    if (!nickname || !title) {
      return NextResponse.json(
        { ok: false, error: "nickname and title are required" },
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

    const res = await addTask(user.id, {
      goalId: goalId !== undefined ? Number(goalId) : undefined,
      title,
      difficulty: difficulty !== undefined ? Number(difficulty) : 1,
      dueDate,
    });

    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: res.error },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, task: res.task });
  } catch (error) {
    console.error("Error in POST /api/tasks/add:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
