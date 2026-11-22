import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { nextQuestion } from "@/lib/planning/stub";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const goalId = Number(id);

    const body = await request.json();
    const { nickname, key, answer } = body || {};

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

    let answers: Record<string, string> = {};
    if (goal.interviewJson) {
      try {
        answers = JSON.parse(goal.interviewJson);
      } catch {
        answers = {};
      }
    }

    if (key && answer !== undefined) {
      answers[key] = String(answer);
      await prisma.goal.update({
        where: { id: goalId },
        data: { interviewJson: JSON.stringify(answers) },
      });
    }

    const nextQ = nextQuestion(goal.category, answers);

    return NextResponse.json({
      ok: true,
      next: nextQ,
      done: nextQ === null,
    });
  } catch (error) {
    console.error("Error in POST /api/goals/[id]/interview:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
