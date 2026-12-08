import { beforeEach, describe, expect, it } from "vitest";
import { createJsonRequest, prisma, resetDb } from "../helpers/db";
import { seedDatabase } from "../../prisma/seed";
import { GET as readingGet, POST as readingPost } from "@/app/api/pets/[id]/life/reading/route";
import { POST as friendCompatPost } from "@/app/api/friends/[nickname]/compat/route";

async function lifePet() {
  const demo = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
  const pet = await prisma.pet.findFirstOrThrow({ where: { userId: demo.id, track: "life" } });
  return { demo, pet };
}

function ctx(id: number) {
  return { params: Promise.resolve({ id: String(id) }) };
}

describe("saju v3 reading kinds", () => {
  beforeEach(async () => {
    await resetDb();
    await seedDatabase();
  });

  it("GET ?kind= returns read-only views without persisting or rewarding", async () => {
    const { pet } = await lifePet();
    const before = await prisma.lifeReading.count({ where: { petId: pet.id } });
    for (const kind of ["chart", "today", "week", "month", "newyear"]) {
      const res = await readingGet(
        new Request(`http://localhost/api/pets/${pet.id}/life/reading?nickname=demo&kind=${kind}&date=2026-12-05&year=2027&month=1`),
        ctx(pet.id)
      );
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.view.kind).toBe(kind);
      expect(json.view.chart.columns).toHaveLength(4);
      expect(json.view.narrative.source).toBe("template");
      expect(json.view.narrative.text.length).toBeGreaterThan(5);
    }
    const today = await (
      await readingGet(new Request(`http://localhost/api/pets/${pet.id}/life/reading?nickname=demo&kind=today&date=2026-12-05`), ctx(pet.id))
    ).json();
    expect(Object.keys(today.view.today.scores).sort()).toEqual(["health", "love", "social", "study", "wealth"]);
    expect(today.view.today.date).toBe("2026-12-05");

    const noGender = await readingGet(
      new Request(`http://localhost/api/pets/${pet.id}/life/reading?nickname=demo&kind=daewoon`),
      ctx(pet.id)
    );
    expect(noGender.status).toBe(400);
    expect((await noGender.json()).error).toBe("gender_required");
    const dw = await readingGet(
      new Request(`http://localhost/api/pets/${pet.id}/life/reading?nickname=demo&kind=daewoon&gender=F`),
      ctx(pet.id)
    );
    expect(dw.status).toBe(200);
    expect((await dw.json()).view.daewoon.pillars).toHaveLength(10);

    const bad = await readingGet(
      new Request(`http://localhost/api/pets/${pet.id}/life/reading?nickname=demo&kind=nope`),
      ctx(pet.id)
    );
    expect(bad.status).toBe(400);
    expect(await prisma.lifeReading.count({ where: { petId: pet.id } })).toBe(before);

    // list (no kind) keeps the old shape
    const list = await (await readingGet(new Request(`http://localhost/api/pets/${pet.id}/life/reading?nickname=demo`), ctx(pet.id))).json();
    expect(Array.isArray(list.readings)).toBe(true);
  });

  it("POST new kinds persist v2 payload; compat gets compatibilityV2; legacy kinds unchanged", async () => {
    const { pet } = await lifePet();
    const res = await readingPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/life/reading`, {
        nickname: "demo",
        kind: "today",
        date: "2026-12-05",
      }),
      ctx(pet.id)
    );
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.v2.today.date).toBe("2026-12-05");
    expect(json.report.headline).toContain("오늘의 운세");
    expect(json.reading.kind).toBe("today");
    expect(json.reading.sajuData.v2.kind).toBe("today");

    const dw = await readingPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/life/reading`, { nickname: "demo", kind: "daewoon", gender: "M" }),
      ctx(pet.id)
    );
    expect(dw.status).toBe(201);
    expect((await dw.json()).v2.daewoon.gender).toBe("M");

    const badGender = await readingPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/life/reading`, { nickname: "demo", kind: "daewoon", gender: "X" }),
      ctx(pet.id)
    );
    expect(badGender.status).toBe(400);

    const compat = await readingPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/life/reading`, {
        nickname: "demo",
        kind: "compat",
        targetName: "지수",
        targetBirthDate: "1999-09-21",
        targetBirthHour: 14,
      }),
      ctx(pet.id)
    );
    expect(compat.status).toBe(201);
    const cj = await compat.json();
    expect(typeof cj.compatibility.score).toBe("number"); // legacy shape kept
    expect(cj.v2.compat.breakdown).toHaveLength(4);
    expect(cj.v2.compat.total).toBe(
      cj.v2.compat.breakdown.reduce((s: number, x: { score: number }) => s + x.score, 0)
    );

    const legacy = await readingPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/life/reading`, { nickname: "demo", kind: "saju" }),
      ctx(pet.id)
    );
    expect(legacy.status).toBe(201);
    const lj = await legacy.json();
    expect(lj.dailyFortune).toBeTruthy();
    expect(lj.v2).toBeNull();
  });

  it("friend compat includes compatibilityV2", async () => {
    const res = await friendCompatPost(
      createJsonRequest("http://localhost/api/friends/jisu/compat", { nickname: "demo" }),
      { params: Promise.resolve({ nickname: "jisu" }) }
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.compatibilityV2.breakdown).toHaveLength(4);
  });
});
