import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { listGoals, createGoal } from "@/lib/goals";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const nickname = searchParams.get("nickname");

    if (!nickname) {
      return NextResponse.json(
        { ok: false, error: "닉네임이 필요합니다" },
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

    const goals = await listGoals(user.id);
    return NextResponse.json({ ok: true, goals });
  } catch (error) {
    console.error("Error in GET /api/goals:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { nickname, category, petSpecies, petName, title } = body || {};

    if (!nickname || typeof nickname !== "string") {
      return NextResponse.json(
        { ok: false, error: "닉네임이 필요합니다" },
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

    if (!category || !petSpecies || !petName) {
      return NextResponse.json(
        { ok: false, error: "카테고리, 펫 종, 펫 이름이 필요합니다" },
        { status: 400 }
      );
    }

    const goal = await createGoal(user.id, {
      category,
      petSpecies,
      petName,
      title,
    });

    return NextResponse.json({ ok: true, goal });
  } catch (error: unknown) {
    console.error("Error in POST /api/goals:", error);
    const err = error as Error;
    return NextResponse.json(
      { ok: false, error: err?.message || "서버 오류가 발생했습니다" },
      { status: 400 }
    );
  }
}
