import { describe, it, expect, beforeEach } from "vitest";
import { resetDb, post, prisma } from "../helpers/db";
import { POST } from "@/app/api/users/enter/route";

describe("Age Gate & Enter API", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("new_user_requires_birth_year", async () => {
    const res = await post(POST, { nickname: "newbie" });
    expect(res.status).toBe(400);
    expect(res.json.ok).toBe(false);
    expect(res.json.error).toBe("birthyear_required");
  });

  it("under_14_is_rejected", async () => {
    const currentYear = new Date().getFullYear();
    const res = await post(POST, {
      nickname: "youngster",
      birthYear: currentYear - 13, // 13 years old -> under 14
    });
    expect(res.status).toBe(403);
    expect(res.json.ok).toBe(false);
    expect(res.json.error).toBe("under_age");
  });

  it("existing_user_without_birth_year_still_enters", async () => {
    await prisma.user.create({
      data: { nickname: "grandfather", points: 100 },
    });

    const res = await post(POST, { nickname: "grandfather" });
    expect(res.status).toBe(200);
    expect(res.json.ok).toBe(true);
    expect(res.json.user.nickname).toBe("grandfather");
    expect(res.json.user.points).toBe(100);
  });

  it("seeded_users_have_birth_year", async () => {
    const demo = await prisma.user.findUnique({
      where: { nickname: "demo" },
    });
    expect(demo).not.toBeNull();
    expect(demo?.birthYear).toBeDefined();
    expect(typeof demo?.birthYear).toBe("number");
    const currentYear = new Date().getFullYear();
    expect(currentYear - (demo!.birthYear as number)).toBeGreaterThanOrEqual(14);
  });
});
