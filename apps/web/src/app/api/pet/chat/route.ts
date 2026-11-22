import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { callPet } from "@/lib/pet-chat";
import { splitReply } from "@/lib/pet-goal-chat";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { nickname, message, goalId } = body;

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

    // 펫 백엔드 호출 (Goal-aware / Ollama Structured / OpenClaw, 실패 시 폴백)
    const petResponse = await callPet(nickname, message, goalId);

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

    const effectiveGoalId = goalId ?? currentUser.activeGoalId ?? undefined;
    const tasks = effectiveGoalId
      ? await prisma.task.findMany({
          where: { goalId: effectiveGoalId },
          orderBy: { id: "asc" },
        })
      : undefined;

    const replyParts =
      petResponse.replyParts || splitReply(petResponse.reply);

    return NextResponse.json({
      ok: true,
      reply: petResponse.reply,
      replyParts,
      points: currentUser.points,
      quests: currentUser.quests.map((q) => ({
        id: q.id,
        title: q.title,
        isCompleted: q.isCompleted,
        rewardPoints: q.rewardPoints,
        createdAt: q.createdAt.toISOString(),
      })),
      tasks: tasks
        ? tasks.map((t) => ({
            id: t.id,
            goalId: t.goalId,
            title: t.title,
            phase: t.phase,
            dueDate: t.dueDate.toISOString(),
            difficulty: t.difficulty,
            points: t.points,
            status: t.status,
            completedAt: t.completedAt ? t.completedAt.toISOString() : null,
          }))
        : undefined,
      intent: petResponse.intent,
      action: petResponse.action ?? null,
      source: petResponse.source,
    });
  } catch (error) {
    console.error("Error in /api/pet/chat:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
