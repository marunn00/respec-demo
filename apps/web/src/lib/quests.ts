import { prisma } from "@/lib/db";

export type CreateQuestSuccess = {
  ok: true;
  quest: {
    id: number;
    title: string;
    isCompleted: boolean;
    rewardPoints: number;
    createdAt: string;
  };
};

export type QuestError = {
  ok: false;
  error: string;
  status: number;
};

export type CompleteQuestSuccess = {
  ok: true;
  points: number;
  reward: number;
  alreadyCompleted: boolean;
};

export type CreateQuestResult = CreateQuestSuccess | QuestError;
export type CompleteQuestResult = CompleteQuestSuccess | QuestError;

export async function createQuest(
  nickname: string,
  title: string
): Promise<CreateQuestResult> {
  const trimmedNickname = typeof nickname === "string" ? nickname.trim() : "";
  const trimmedTitle = typeof title === "string" ? title.trim() : "";

  if (!trimmedNickname || !trimmedTitle) {
    return {
      ok: false,
      error: "닉네임과 목표 제목이 필요합니다",
      status: 400,
    };
  }

  const user = await prisma.user.findUnique({
    where: { nickname: trimmedNickname },
  });

  if (!user) {
    return {
      ok: false,
      error: "사용자를 찾을 수 없습니다",
      status: 404,
    };
  }

  const quest = await prisma.quest.create({
    data: {
      userId: user.id,
      title: trimmedTitle,
    },
  });

  return {
    ok: true,
    quest: {
      id: quest.id,
      title: quest.title,
      isCompleted: quest.isCompleted,
      rewardPoints: quest.rewardPoints,
      createdAt: quest.createdAt.toISOString(),
    },
  };
}

export async function completeQuest(
  nickname: string,
  questId?: number
): Promise<CompleteQuestResult> {
  const trimmedNickname = typeof nickname === "string" ? nickname.trim() : "";

  if (!trimmedNickname) {
    return {
      ok: false,
      error: "닉네임이 필요합니다",
      status: 400,
    };
  }

  const user = await prisma.user.findUnique({
    where: { nickname: trimmedNickname },
  });

  if (!user) {
    return {
      ok: false,
      error: "사용자를 찾을 수 없습니다",
      status: 404,
    };
  }

  // questId가 있으면 해당 quest, 없으면 가장 최근 미완료 quest
  let quest;
  if (questId !== undefined && questId !== null) {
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
        return {
          ok: true,
          points: user.points,
          reward: 0,
          alreadyCompleted: true,
        };
      }
    }
  }

  if (!quest) {
    return {
      ok: false,
      error: "완료할 목표를 찾을 수 없습니다",
      status: 404,
    };
  }

  // 이미 완료된 목표면 중복 지급 방지
  if (quest.isCompleted) {
    return {
      ok: true,
      points: user.points,
      reward: 0,
      alreadyCompleted: true,
    };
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

  return {
    ok: true,
    points: updatedUser.points,
    reward: quest.rewardPoints,
    alreadyCompleted: false,
  };
}
