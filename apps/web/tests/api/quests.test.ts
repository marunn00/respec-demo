import { describe, it, expect, beforeEach } from "vitest";
import { resetDb, post, prisma } from "../helpers/db";
import { POST } from "@/app/api/quests/complete/route";

describe("POST /api/quests/complete", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("complete_twice_returns_alreadyCompleted", async () => {
    const user = await prisma.user.findUnique({ where: { nickname: "demo" } });
    await prisma.quest.create({
      data: {
        userId: user!.id,
        title: "Test Quest",
        rewardPoints: 100,
      },
    });

    const res1 = await post(POST, { nickname: "demo" });
    expect(res1.status).toBe(200);
    expect(res1.json).toMatchObject({
      ok: true,
      alreadyCompleted: false,
      reward: 100,
      points: 100,
    });

    const res2 = await post(POST, { nickname: "demo" });
    expect(res2.status).toBe(200);
    expect(res2.json).toEqual({
      ok: true,
      alreadyCompleted: true,
      reward: 0,
      points: 100,
    });
  });

  it("complete_without_any_quest_is_404", async () => {
    const res = await post(POST, { nickname: "demo" });
    expect(res.status).toBe(404);
    expect(res.json.ok).toBe(false);
    expect(res.json.error).toContain("목표");
  });

  it("complete_picks_latest_pending_quest", async () => {
    const user = await prisma.user.findUnique({ where: { nickname: "demo" } });
    const questA = await prisma.quest.create({
      data: {
        userId: user!.id,
        title: "Quest A",
        rewardPoints: 100,
        createdAt: new Date(Date.now() - 10000),
      },
    });
    const questB = await prisma.quest.create({
      data: {
        userId: user!.id,
        title: "Quest B",
        rewardPoints: 100,
        createdAt: new Date(),
      },
    });

    const res = await post(POST, { nickname: "demo" });
    expect(res.status).toBe(200);

    const updatedA = await prisma.quest.findUnique({ where: { id: questA.id } });
    const updatedB = await prisma.quest.findUnique({ where: { id: questB.id } });

    expect(updatedB!.isCompleted).toBe(true);
    expect(updatedA!.isCompleted).toBe(false);
  });
});
