import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { callPet } from "@/lib/pet-chat";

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
      include: {
        quests: {
          where: { isCompleted: false },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!user) {
      return NextResponse.json(
        { ok: false, error: "사용자를 찾을 수 없습니다" },
        { status: 404 }
      );
    }

    // 펫 백엔드 호출 (Ollama / OpenClaw, 실패 시 폴백)
    const petResponse = await callPet(nickname, message);

    // 퀘스트 생성/완료로 변경된 유저 최신 상태 조회
    const currentUser =
      (await prisma.user.findUnique({
        where: { nickname },
        include: {
          quests: {
            where: { isCompleted: false },
            orderBy: { createdAt: "desc" },
          },
        },
      })) ?? user;

    return NextResponse.json({
      ok: true,
      reply: petResponse.reply,
      points: currentUser.points,
      quests: currentUser.quests.map((q) => ({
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
