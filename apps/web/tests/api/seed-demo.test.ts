import { beforeAll, describe, expect, it } from "vitest";
import { prisma, resetDb } from "../helpers/db";
import { seedDatabase } from "../../prisma/seed";
import { kstDateKey } from "@/lib/life/clock";
import { getLifeStateDto } from "@/lib/life/engine";

describe("v3 demo seed", () => {
  beforeAll(async () => {
    await resetDb();
    await seedDatabase({ variant: "v3" });
  });

  it("demo owns saju 별이 (spirit, form 2) and meal 콩이 (panda, form 1) with an adult balance profile", async () => {
    const demo = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" }, include: { pets: { include: { mealProfile: true } } } });
    expect(demo.birthYear).toBe(2004);
    expect(demo.birthDate).toBe("2004-03-15");
    expect(demo.birthHour).toBe(9);
    expect(demo.pets).toHaveLength(3);
    expect(demo.pets.find((p) => p.name === "구름이")).toMatchObject({ category: "weather", species: "penguin" });
    const loc = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
    expect(loc).toMatchObject({ locationName: "서울", locationLat: 37.6, locationLon: 127.0, outingTime: "08:30" });
    const byeol = demo.pets.find((p) => p.name === "별이")!;
    const kong = demo.pets.find((p) => p.name === "콩이")!;
    expect(byeol).toMatchObject({ category: "saju", species: "spirit", formStage: 2, track: "life" });
    expect(kong).toMatchObject({ category: "meal", species: "panda", formStage: 1 });
    expect(kong.mealProfile?.mode).toBe("balance");
    expect(await prisma.mealLog.count({ where: { petId: kong.id, date: kstDateKey(new Date()) } })).toBe(0);
  });

  it("keeps jisu and minsu", async () => {
    expect(await prisma.user.count({ where: { nickname: { in: ["jisu", "minsu"] } } })).toBe(2);
  });

  it("pets start mid-activity (콩이 gardening, 별이 reading on the bench) with 4–6 diary entries", async () => {
    const demo = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" }, include: { pets: true } });
    const kong = demo.pets.find((p) => p.name === "콩이")!;
    const byeol = demo.pets.find((p) => p.name === "별이")!;
    const kongActivity = await prisma.petActivity.findUniqueOrThrow({ where: { petId: kong.id } });
    const byeolActivity = await prisma.petActivity.findUniqueOrThrow({ where: { petId: byeol.id } });
    const ka = await getLifeStateDto(demo.id, kong.id, new Date(kongActivity.startedAt.getTime() + 1000));
    const ba = await getLifeStateDto(demo.id, byeol.id, new Date(byeolActivity.startedAt.getTime() + 1000));
    expect(ka.activity).toMatchObject({ kind: "garden", spot: "garden_bed" });
    expect(ba.activity).toMatchObject({ kind: "read", spot: "bench" });
    for (const p of [kong, byeol]) {
      const n = await prisma.petDiaryEntry.count({ where: { petId: p.id } });
      expect(n).toBeGreaterThanOrEqual(4);
      expect(n).toBeLessThanOrEqual(6);
    }
  });

  it("leaves nothing after 07:00 KST today, so no demo clock sees rows from the future (QA P0-3)", async () => {
    const demo = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" }, include: { pets: true } });
    const ids = demo.pets.map((p) => p.id);
    const cutoff = new Date(`${kstDateKey(new Date())}T07:00:00+09:00`);
    expect(await prisma.chatMessage.count({ where: { petId: { in: ids }, createdAt: { gt: cutoff } } })).toBe(0);
    expect(await prisma.petDiaryEntry.count({ where: { petId: { in: ids }, at: { gt: cutoff } } })).toBe(0);
    expect(await prisma.petActivity.count({ where: { petId: { in: ids }, startedAt: { gt: cutoff } } })).toBe(0);
  });

  it("seeds today's agenda, visible through the life-state DTO", async () => {
    const demo = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" }, include: { pets: true } });
    for (const pet of demo.pets) {
      const dto = await getLifeStateDto(demo.id, pet.id, new Date());
      expect(dto.agenda?.length).toBeGreaterThanOrEqual(3);
    }
  });
});
