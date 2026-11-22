import { prisma } from "@/lib/db";

function toLocalDateStr(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export async function computeStreak(userId: number, now: Date): Promise<number> {
  const logs = await prisma.pointLog.findMany({
    where: { userId, reason: "task_complete" },
    select: { createdAt: true },
    orderBy: { createdAt: "desc" },
  });

  if (logs.length === 0) {
    return 0;
  }

  const dateSet = new Set<string>();
  for (const log of logs) {
    dateSet.add(toLocalDateStr(log.createdAt));
  }

  const todayStr = toLocalDateStr(now);
  const checkDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  let streak = 0;
  if (dateSet.has(todayStr)) {
    while (dateSet.has(toLocalDateStr(checkDate))) {
      streak++;
      checkDate.setDate(checkDate.getDate() - 1);
    }
    return streak;
  }

  // If today has no completion yet, check if yesterday was completed
  checkDate.setDate(checkDate.getDate() - 1);
  if (dateSet.has(toLocalDateStr(checkDate))) {
    while (dateSet.has(toLocalDateStr(checkDate))) {
      streak++;
      checkDate.setDate(checkDate.getDate() - 1);
    }
    return streak;
  }

  return 0;
}
