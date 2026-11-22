import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { callOpenClaw } from "@/lib/openclaw";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { nickname, message } = body;

    if (!nickname || !message) {
      return NextResponse.json(
        { ok: false, error: "닉네임과 메시지가 필요합니다" },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { nickname },
      include: { quests: { where: { isCompleted: false } } },
    });

    if (!user) {
      return NextResponse.json(
        { ok: false, error: "사용자를 찾을 수 없습니다" },
        { status: 404 }
      );
    }

    // OpenClaw 호출 (8초 타임아웃, 실패 시 폴백)
    const openclawResponse = await callOpenClaw(nickname, message);

    return NextResponse.json({
      ok: true,
      reply: openclawResponse.reply,
      points: user.points,
      quests: user.quests.map((q) => ({
        id: q.id,
        title: q.title,
        isCompleted: q.isCompleted,
        rewardPoints: q.rewardPoints,
        createdAt: q.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("Error in /api/pet/chat:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
