import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { generatePlan, Category } from "@/lib/planning";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const goalId = Number(id);

    const body = await request.json();
    const { nickname } = body || {};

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

    const currentYear = new Date().getFullYear();
    const ageYears = user.birthYear ? currentYear - user.birthYear : 20;

    let answers: Record<string, string> = {};
    if (goal.interviewJson) {
      try {
        answers = JSON.parse(goal.interviewJson);
      } catch {
        answers = {};
      }
    }

    const { plan, source } = await generatePlan({
      category: goal.category as Category,
      title: goal.title || undefined,
      ageYears,
      answers,
    });

    await prisma.goal.update({
      where: { id: goalId },
      data: {
        status: "planning",
        planJson: JSON.stringify(plan),
      },
    });

    return NextResponse.json({
      ok: true,
      plan,
      source,
    });
  } catch (error) {
    console.error("Error in POST /api/goals/[id]/plan:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
