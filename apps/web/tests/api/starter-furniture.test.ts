import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb } from "../helpers/db";
import { POST as confirmGoal } from "@/app/api/goals/[id]/confirm/route";
import { GET as getRoom } from "@/app/api/room/[nickname]/route";

describe("Starter Furniture Policy on Goal Confirmation", () => {
  beforeEach(async () => {
    await resetDb();
  });

  const dummyPlan = {
    summary: "테스트 계획 요약",
    phases: [
      {
        index: 1,
        title: "1단계",
        weeks: 2,
        tasks: [
          { title: "첫 번째 할 일", difficulty: 1 },
          { title: "두 번째 할 일", difficulty: 2 },
        ],
      },
    ],
  };

  it("first_confirm_grants_desk_and_lamp_for_user_with_no_furniture", async () => {
    // User with 0 points, no starterGranted, no RoomItem
    const user = await prisma.user.create({
      data: { nickname: "starter_user", points: 0, birthYear: 2000 },
    });

    const goal = await prisma.goal.create({
      data: {
        userId: user.id,
        category: "study",
        petSpecies: "cat",
        petName: "모찌",
        title: "코딩 공부",
        status: "planning",
        planJson: JSON.stringify(dummyPlan),
      },
    });

    const req = new Request("http://localhost:3000/api/goals/" + goal.id + "/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname: user.nickname }),
    });

    const res = await confirmGoal(req, {
      params: Promise.resolve({ id: String(goal.id) }),
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.bonusPaid).toBe(50);
    expect(json.starterItems).toEqual([
      { id: expect.any(Number), itemCode: "desk", x: 3, y: 4 },
      { id: expect.any(Number), itemCode: "lamp", x: 4, y: 4 },
    ]);

    // Points invariant: furniture is free! Only the 50P bonus is added, no furniture cost deducted
    const uAfter = await prisma.user.findUnique({
      where: { id: user.id },
      include: { items: true },
    });
    expect(uAfter?.points).toBe(50);
    expect(uAfter?.starterGranted).toBe(true);
    expect(uAfter?.items.length).toBe(2);

    // Verify GET /api/room includes the placed furniture
    const roomReq = new Request("http://localhost:3000/api/room/" + user.nickname);
    const roomRes = await getRoom(roomReq, {
      params: Promise.resolve({ nickname: user.nickname }),
    });
    const roomJson = await roomRes.json();
    expect(roomJson.ok).toBe(true);
    const placedCodes = roomJson.placed.map((p: { itemCode: string; x: number; y: number }) => ({
      itemCode: p.itemCode,
      x: p.x,
      y: p.y,
    }));
    expect(placedCodes).toContainEqual({ itemCode: "desk", x: 3, y: 4 });
    expect(placedCodes).toContainEqual({ itemCode: "lamp", x: 4, y: 4 });
  });

  it("second_goal_confirm_does_not_grant_furniture", async () => {
    const user = await prisma.user.create({
      data: { nickname: "two_goals_user", points: 0, birthYear: 2000 },
    });

    // 1st goal
    const goal1 = await prisma.goal.create({
      data: {
        userId: user.id,
        category: "study",
        petSpecies: "cat",
        petName: "냥1",
        title: "첫 목표",
        status: "planning",
        planJson: JSON.stringify(dummyPlan),
      },
    });

    const req1 = new Request("http://localhost:3000/api/goals/" + goal1.id + "/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname: user.nickname }),
    });
    const res1 = await confirmGoal(req1, {
      params: Promise.resolve({ id: String(goal1.id) }),
    });
    const json1 = await res1.json();
    expect(json1.starterItems).toHaveLength(2);

    // 2nd goal
    const goal2 = await prisma.goal.create({
      data: {
        userId: user.id,
        category: "diet",
        petSpecies: "dog",
        petName: "댕댕",
        title: "두번째 목표",
        status: "planning",
        planJson: JSON.stringify(dummyPlan),
      },
    });

    const req2 = new Request("http://localhost:3000/api/goals/" + goal2.id + "/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname: user.nickname }),
    });
    const res2 = await confirmGoal(req2, {
      params: Promise.resolve({ id: String(goal2.id) }),
    });
    expect(res2.status).toBe(200);
    const json2 = await res2.json();
    expect(json2.ok).toBe(true);
    expect(json2.starterItems).toEqual([]);

    // Total items should still be 2
    const items = await prisma.roomItem.findMany({ where: { userId: user.id } });
    expect(items.length).toBe(2);
  });

  it("existing_furniture_holder_does_not_receive_starter_items", async () => {
    const user = await prisma.user.create({
      data: { nickname: "rich_user", points: 200, birthYear: 2000 },
    });

    // User already owns a plant
    await prisma.roomItem.create({
      data: {
        userId: user.id,
        itemCode: "plant",
        x: 1,
        y: 1,
        isPlaced: true,
      },
    });

    const goal = await prisma.goal.create({
      data: {
        userId: user.id,
        category: "study",
        petSpecies: "owl",
        petName: "올빼미",
        title: "공부 목표",
        status: "planning",
        planJson: JSON.stringify(dummyPlan),
      },
    });

    const req = new Request("http://localhost:3000/api/goals/" + goal.id + "/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname: user.nickname }),
    });
    const res = await confirmGoal(req, {
      params: Promise.resolve({ id: String(goal.id) }),
    });
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.starterItems).toEqual([]);

    const items = await prisma.roomItem.findMany({ where: { userId: user.id } });
    expect(items.length).toBe(1);
    expect(items[0].itemCode).toBe("plant");
  });

  it("double_confirm_idempotency_safe", async () => {
    const user = await prisma.user.create({
      data: { nickname: "double_user", points: 0, birthYear: 2000 },
    });

    const goal = await prisma.goal.create({
      data: {
        userId: user.id,
        category: "study",
        petSpecies: "rabbit",
        petName: "토끼",
        title: "토끼 목표",
        status: "planning",
        planJson: JSON.stringify(dummyPlan),
      },
    });

    const makeReq = () =>
      new Request("http://localhost:3000/api/goals/" + goal.id + "/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname: user.nickname }),
      });

    // Call 1
    const res1 = await confirmGoal(makeReq(), {
      params: Promise.resolve({ id: String(goal.id) }),
    });
    const json1 = await res1.json();
    expect(json1.ok).toBe(true);
    expect(json1.starterItems).toHaveLength(2);
    expect(json1.bonusPaid).toBe(50);

    // Call 2 (duplicate request)
    const res2 = await confirmGoal(makeReq(), {
      params: Promise.resolve({ id: String(goal.id) }),
    });
    const json2 = await res2.json();
    expect(json2.ok).toBe(true);
    expect(json2.starterItems).toEqual([]);
    expect(json2.bonusPaid).toBe(0);

    // Total items should remain 2
    const items = await prisma.roomItem.findMany({ where: { userId: user.id } });
    expect(items.length).toBe(2);

    // Points remain 50
    const u = await prisma.user.findUnique({ where: { id: user.id } });
    expect(u?.points).toBe(50);
  });
});
