import { describe, it, expect, beforeEach } from "vitest";
import { resetDb, prisma } from "../helpers/db";
import { computeStreak } from "@/lib/streak";

describe("computeStreak service", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("streak: none gives 0", async () => {
    const user = await prisma.user.create({
      data: { nickname: "streak_user_none", birthYear: 2000 },
    });
    const streak = await computeStreak(user.id, new Date());
    expect(streak).toBe(0);
  });

  it("streak: 3 consecutive days of completions give 3", async () => {
    const user = await prisma.user.create({
      data: { nickname: "streak_user_3", birthYear: 2000 },
    });

    const now = new Date(2026, 10, 22, 14, 0, 0); // Nov 22, 2026, 14:00
    const day1 = new Date(2026, 10, 20, 10, 0, 0); // 2 days ago
    const day2 = new Date(2026, 10, 21, 15, 0, 0); // 1 day ago
    const day3 = new Date(2026, 10, 22, 9, 0, 0);  // today

    await prisma.pointLog.createMany({
      data: [
        { userId: user.id, delta: 10, reason: "task_complete", createdAt: day1 },
        { userId: user.id, delta: 10, reason: "task_complete", createdAt: day2 },
        { userId: user.id, delta: 10, reason: "task_complete", createdAt: day3 },
      ],
    });

    const streak = await computeStreak(user.id, now);
    expect(streak).toBe(3);
  });

  it("streak: a gap resets to 1", async () => {
    const user = await prisma.user.create({
      data: { nickname: "streak_user_gap", birthYear: 2000 },
    });

    const now = new Date(2026, 10, 22, 14, 0, 0); // Nov 22, 2026
    const dayOld = new Date(2026, 10, 19, 10, 0, 0); // 3 days ago
    const dayToday = new Date(2026, 10, 22, 9, 0, 0); // today (gap on Nov 20, 21)

    await prisma.pointLog.createMany({
      data: [
        { userId: user.id, delta: 10, reason: "task_complete", createdAt: dayOld },
        { userId: user.id, delta: 10, reason: "task_complete", createdAt: dayToday },
      ],
    });

    const streak = await computeStreak(user.id, now);
    expect(streak).toBe(1);
  });

  it("streak: timezone-safe at midnight", async () => {
    const user = await prisma.user.create({
      data: { nickname: "streak_user_midnight", birthYear: 2000 },
    });

    // 23:59:59 on Nov 21 and 00:01:00 on Nov 22
    const lateNight = new Date(2026, 10, 21, 23, 59, 50);
    const earlyMorning = new Date(2026, 10, 22, 0, 1, 10);
    const now = new Date(2026, 10, 22, 0, 5, 0);

    await prisma.pointLog.createMany({
      data: [
        { userId: user.id, delta: 10, reason: "task_complete", createdAt: lateNight },
        { userId: user.id, delta: 10, reason: "task_complete", createdAt: earlyMorning },
      ],
    });

    const streak = await computeStreak(user.id, now);
    expect(streak).toBe(2);
  });
});
