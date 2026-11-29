import { describe, it, expect, beforeEach } from "vitest";
import { resetDb } from "./helpers/db";
import { prisma } from "@/lib/db";
import { CATALOG_ITEMS, getCatalogItem } from "@/lib/catalog";
import { publishUserEvent, subscribeUserEvents } from "@/lib/events";

describe("v2 foundation", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("catalog has room themes, furniture, and wearables with valid prices", () => {
    expect(CATALOG_ITEMS.filter((i) => i.type === "room_theme").length).toBeGreaterThanOrEqual(6);
    expect(CATALOG_ITEMS.filter((i) => i.type === "furniture").length).toBeGreaterThanOrEqual(18);
    expect(CATALOG_ITEMS.filter((i) => i.type === "wearable").length).toBeGreaterThanOrEqual(12);
    expect(getCatalogItem("desk_oak")?.price).toBeGreaterThan(0);
    expect(getCatalogItem("hat_beret")?.slot).toBe("head");
    expect(getCatalogItem("glasses_round")?.slot).toBe("face");
    expect(getCatalogItem("cape_star")?.slot).toBe("back");
    expect(getCatalogItem("hat_crown")?.slot).toBe("head");
  });

  it("event bus delivers only to matching nickname subscriber", () => {
    const received: string[] = [];
    const unsub = subscribeUserEvents("demo", (ev) => received.push(ev.type));
    publishUserEvent({
      type: "pet_evolved",
      nickname: "other",
      ts: new Date().toISOString(),
    });
    publishUserEvent({
      type: "task_completed",
      nickname: "demo",
      petId: 1,
      ts: new Date().toISOString(),
    });
    unsub();
    expect(received).toEqual(["task_completed"]);
  });

  it("seed populates demo (with 95% XP pet), jisu, and minsu", async () => {
    const { seedDatabase } = await import("../prisma/seed");
    await seedDatabase();
    const demo = await prisma.user.findUnique({
      where: { nickname: "demo" },
      include: { pets: { include: { room: true } } },
    });
    expect(demo?.pets.length).toBe(4);
    expect(
      demo?.pets.some((p) => p.track === "goal" && p.xp >= 190 && p.formStage === 1)
    ).toBe(true);
    expect(demo?.pets.every((p) => p.room !== null)).toBe(true);
    const friends = await prisma.user.findMany({
      where: { nickname: { in: ["jisu", "minsu"] } },
    });
    expect(friends.length).toBe(2);
  });
});
