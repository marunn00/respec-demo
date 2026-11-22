import { describe, it, expect, beforeEach } from "vitest";
import { resetDb, post, prisma } from "../helpers/db";
import { POST } from "@/app/api/users/enter/route";

describe("POST /api/users/enter", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("enter_trims_nickname", async () => {
    await prisma.user.create({
      data: { nickname: "jisu", points: 250 },
    });

    const res = await post(POST, { nickname: "  jisu " });
    expect(res.status).toBe(200);
    expect(res.json.ok).toBe(true);
    expect(res.json.user.nickname).toBe("jisu");
    expect(res.json.user.points).toBe(250);
  });

  it("enter_rejects_empty_nickname", async () => {
    const resEmpty = await post(POST, { nickname: "" });
    expect(resEmpty.status).toBe(400);
    expect(resEmpty.json.ok).toBe(false);

    const resSpaces = await post(POST, { nickname: "   " });
    expect(resSpaces.status).toBe(400);
    expect(resSpaces.json.ok).toBe(false);
  });

  it("enter_caps_nickname_at_20", async () => {
    const longName = "a".repeat(100);
    const expectedName = "a".repeat(20);

    const res = await post(POST, { nickname: longName, birthYear: 2000 });
    expect(res.status).toBe(200);
    expect(res.json.ok).toBe(true);
    expect(res.json.user.nickname).toBe(expectedName);

    const user = await prisma.user.findUnique({
      where: { nickname: expectedName },
    });
    expect(user).not.toBeNull();
    expect(user!.nickname).toBe(expectedName);
  });
});
