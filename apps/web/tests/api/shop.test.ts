import { describe, it, expect, beforeEach } from "vitest";
import { resetDb, post, prisma } from "../helpers/db";
import { POST } from "@/app/api/shop/buy/route";

describe("POST /api/shop/buy", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("concurrent_buys_with_one_price_of_balance_only_one_succeeds", async () => {
    await prisma.user.update({
      where: { nickname: "demo" },
      data: { points: 100 },
    });

    const [res1, res2] = await Promise.all([
      post(POST, { nickname: "demo", itemCode: "desk" }),
      post(POST, { nickname: "demo", itemCode: "desk" }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([200, 400]);

    const user = await prisma.user.findUnique({
      where: { nickname: "demo" },
    });
    expect(user!.points).toBe(0);

    const roomItems = await prisma.roomItem.findMany({
      where: { userId: user!.id },
    });
    expect(roomItems).toHaveLength(1);
  });
});
