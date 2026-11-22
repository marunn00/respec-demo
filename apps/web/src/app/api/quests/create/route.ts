import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { nickname, title } = body;

    if (!nickname || !title) {
      return NextResponse.json(
        { ok: false, error: "닉네임과 목표 제목이 필요합니다" },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { nickname },
    });

    if (!user) {
      return NextResponse.json(
        { ok: false, error: "사용자를 찾을 수 없습니다" },
        { status: 404 }
      );
    }

    const quest = await prisma.quest.create({
      data: {
        userId: user.id,
        title,
      },
    });

    return NextResponse.json({
      ok: true,
      quest: {
        id: quest.id,
        title: quest.title,
        isCompleted: quest.isCompleted,
        rewardPoints: quest.rewardPoints,
        createdAt: quest.createdAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("Error in /api/quests/create:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
