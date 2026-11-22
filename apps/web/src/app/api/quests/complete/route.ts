import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { nickname, questId } = body;

    if (!nickname) {
      return NextResponse.json(
        { ok: false, error: "닉네임이 필요합니다" },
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

    // questId가 있으면 해당 quest, 없으면 가장 최근 미완료 quest
    let quest;
    if (questId) {
      quest = await prisma.quest.findFirst({
        where: { id: questId, userId: user.id },
      });
    } else {
      quest = await prisma.quest.findFirst({
        where: { userId: user.id, isCompleted: false },
        orderBy: { createdAt: "desc" },
      });
      if (!quest) {
        // 미완료 목표가 없으면 가장 최근 완료된 목표 확인
        const latestCompleted = await prisma.quest.findFirst({
          where: { userId: user.id, isCompleted: true },
          orderBy: { createdAt: "desc" },
        });
        if (latestCompleted) {
          return NextResponse.json({
            ok: true,
            points: user.points,
            reward: 0,
            alreadyCompleted: true,
          });
        }
      }
    }

    if (!quest) {
      return NextResponse.json(
        { ok: false, error: "완료할 목표를 찾을 수 없습니다" },
        { status: 404 }
      );
    }

    // 이미 완료된 목표면 중복 지급 방지
    if (quest.isCompleted) {
      return NextResponse.json({
        ok: true,
        points: user.points,
        reward: 0,
        alreadyCompleted: true,
      });
    }

    // 목표 완료 처리 및 포인트 지급
    await prisma.quest.update({
      where: { id: quest.id },
      data: { isCompleted: true },
    });

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: { points: { increment: quest.rewardPoints } },
    });

    return NextResponse.json({
      ok: true,
      points: updatedUser.points,
      reward: quest.rewardPoints,
      alreadyCompleted: false,
    });
  } catch (error) {
    console.error("Error in /api/quests/complete:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
