import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  generatePlan,
  checkRisk,
  fixedSafetyMessage,
  getTemplatePlan,
  Category,
  PlanDraft,
} from "@/lib/planning";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const goalId = Number(id);

    const body = await request.json();
    const { nickname, instruction } = body || {};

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

    // Safety check on instruction
    if (instruction && typeof instruction === "string" && instruction.trim()) {
      const riskCheck = checkRisk(instruction);
      if (riskCheck.risk && riskCheck.kind) {
        return NextResponse.json({
          ok: true,
          safety: {
            kind: riskCheck.kind,
            message: fixedSafetyMessage(riskCheck.kind),
          },
        });
      }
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

    let existingPlan: PlanDraft | null = null;
    if (goal.planJson) {
      try {
        existingPlan = JSON.parse(goal.planJson);
      } catch {
        existingPlan = null;
      }
    }

    let resultPlan: PlanDraft;
    let resultSource: "llm" | "template" = "template";

    try {
      const genResult = await generatePlan(
        {
          category: goal.category as Category,
          title: goal.title || undefined,
          ageYears,
          answers,
          instruction: typeof instruction === "string" ? instruction : undefined,
        },
        { timeoutMs: 30000 }
      );
      resultPlan = genResult.plan;
      resultSource = genResult.source;
    } catch {
      // LLM failure/timeout: keep previous plan if exists, else template
      resultPlan =
        existingPlan ||
        getTemplatePlan(goal.category as Category, {
          title: goal.title || undefined,
        });
      resultSource = "template";
    }

    await prisma.goal.update({
      where: { id: goalId },
      data: {
        planJson: JSON.stringify(resultPlan),
      },
    });

    return NextResponse.json({
      ok: true,
      plan: resultPlan,
      source: resultSource,
    });
  } catch (error) {
    console.error("Error in POST /api/goals/[id]/plan/adjust:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
