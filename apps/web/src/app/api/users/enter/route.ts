import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const rawNickname = body?.nickname;

    if (!rawNickname || typeof rawNickname !== "string") {
      return NextResponse.json(
        { ok: false, error: "닉네임이 필요합니다" },
        { status: 400 }
      );
    }

    const nickname = rawNickname.trim().slice(0, 20);

    if (!nickname) {
      return NextResponse.json(
        { ok: false, error: "닉네임이 필요합니다" },
        { status: 400 }
      );
    }

    // 사용자 조회 또는 생성
    let user = await prisma.user.findUnique({
      where: { nickname },
      include: { quests: true },
    });

    if (!user) {
      user = await prisma.user.create({
        data: { nickname },
        include: { quests: true },
      });
    }

    return NextResponse.json({
      ok: true,
      user: {
        nickname: user.nickname,
        points: user.points,
        petType: user.petType,
      },
      quests: user.quests.map((q) => ({
        id: q.id,
        title: q.title,
        isCompleted: q.isCompleted,
        rewardPoints: q.rewardPoints,
        createdAt: q.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("Error in /api/users/enter:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
