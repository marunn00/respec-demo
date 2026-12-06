import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createJsonRequest, prisma, resetDb } from "../helpers/db";
import { subscribeUserEvents } from "@/lib/events";
import type { UserEvent } from "@/lib/types";
import { setDevClock } from "@/lib/life/clock";
import { seedDatabase } from "../../prisma/seed";
import {
  grantPetProgress,
  recordChatProgressTx,
  recordMealLoggedProgressTx,
} from "@/lib/progression";
import { computeBehaviorWeights } from "@/lib/evolution";
import { POST as enterPost } from "@/app/api/users/enter/route";
import { POST as petsPost } from "@/app/api/pets/route";
import { GET as progressionGet } from "@/app/api/pets/[id]/progression/route";
import { POST as weatherCheckinPost } from "@/app/api/pets/[id]/weather-checkin/route";
import { POST as readingPost } from "@/app/api/pets/[id]/life/reading/route";
import { GET as ritualTodayGet } from "@/app/api/rituals/today/route";
import { POST as ritualWeeklyClaimPost } from "@/app/api/rituals/weekly-claim/route";

const ctx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });

async function setupUserAndPets() {
  const uRes = await enterPost(
    createJsonRequest("http://localhost/api/users/enter", {
      nickname: "prog",
      birthYear: 1999,
      birthDate: "1999-05-10",
    })
  );
  const { user } = await uRes.json();

  const wRes = await petsPost(
    createJsonRequest("http://localhost/api/pets", {
      nickname: "prog",
      track: "life",
      category: "weather",
      name: "구름이",
      species: "penguin",
    })
  );
  const weatherPet = (await wRes.json()).pet;

  const sRes = await petsPost(
    createJsonRequest("http://localhost/api/pets", {
      nickname: "prog",
      track: "life",
      category: "saju",
      name: "별이",
      species: "spirit",
    })
  );
  const sajuPet = (await sRes.json()).pet;

  return { user, weatherPet, sajuPet };
}

beforeEach(async () => {
  await resetDb();
});

afterEach(() => {
  setDevClock(null);
});

describe("v4 progression & rituals", () => {
  it("weather check-in grants progression once/day, lights energy lamp, and emits SSE", async () => {
    setDevClock(new Date("2026-12-07T09:00:00+09:00")); // Monday
    const { weatherPet, sajuPet } = await setupUserAndPets();

    const events: UserEvent[] = [];
    const unsub = subscribeUserEvents("prog", (e) => events.push(e));
    try {
      const res1 = await weatherCheckinPost(
        createJsonRequest(`http://localhost/api/pets/${weatherPet.id}/weather-checkin`, {
          nickname: "prog",
        }),
        ctx(weatherPet.id)
      );
      expect(res1.status).toBe(200);
      const b1 = await res1.json();
      expect(b1.rewarded).toBe(true);
      expect(b1.reward).toEqual({ points: 10, clovers: 0, xp: 20, bondXp: 10 });
      expect(b1.progression.xp).toBe(20);
      expect(b1.progression.bondXp).toBe(10);
      expect(b1.ritual.warmth).toBe(1);
      expect(b1.ritual.lamps.find((l: { id: string }) => l.id === "energy")?.done).toBe(true);

      // Same day 2nd check-in is idempotent (no duplicate reward)
      const res2 = await weatherCheckinPost(
        createJsonRequest(`http://localhost/api/pets/${weatherPet.id}/weather-checkin`, {
          nickname: "prog",
        }),
        ctx(weatherPet.id)
      );
      const b2 = await res2.json();
      expect(b2.rewarded).toBe(false);
      expect(b2.reward.points).toBe(0);
      expect(b2.progression.xp).toBe(20);

      // Non-weather pet rejected
      const badRes = await weatherCheckinPost(
        createJsonRequest(`http://localhost/api/pets/${sajuPet.id}/weather-checkin`, {
          nickname: "prog",
        }),
        ctx(sajuPet.id)
      );
      expect(badRes.status).toBe(400);
      expect((await badRes.json()).error).toBe("not_weather_pet");
    } finally {
      unsub();
    }

    expect(events.some((e) => e.type === "pet_progressed" && e.petId === weatherPet.id)).toBe(true);
    expect(events.some((e) => e.type === "ritual_updated")).toBe(true);

    // Progression GET returns DTO with recent logs and nextFormHint
    const progRes = await progressionGet(
      new Request(`http://localhost/api/pets/${weatherPet.id}/progression?nickname=prog`),
      ctx(weatherPet.id)
    );
    expect(progRes.status).toBe(200);
    const progJson = await progRes.json();
    expect(progJson.progression.level).toBe(1);
    expect(progJson.progression.xpToNext).toBe(30);
    expect(progJson.progression.bondLevel).toBe(1);
    expect(progJson.progression.bondToNext).toBe(20);
    expect(progJson.progression.recent.length).toBeGreaterThanOrEqual(1);
  });

  it("ritual warmth uses shields across missed days, resets after uncovered gap, and claims weekly reward idempotently", async () => {
    setDevClock(new Date("2026-12-07T09:00:00+09:00")); // Mon
    const { user, sajuPet, weatherPet } = await setupUserAndPets();

    // Mon: light energy via saju reading
    const rMon = await readingPost(
      createJsonRequest(`http://localhost/api/pets/${sajuPet.id}/life/reading`, {
        nickname: "prog",
        kind: "saju",
      }),
      ctx(sajuPet.id)
    );
    expect(rMon.status).toBe(201);

    // Tue: light meal & talk via progress helpers
    setDevClock(new Date("2026-12-08T12:00:00+09:00"));
    await prisma.$transaction(async (tx) => {
      await recordMealLoggedProgressTx(tx, user.id, weatherPet.id, "meal", 101, new Date("2026-12-08T12:00:00+09:00"));
      await recordChatProgressTx(tx, user.id, sajuPet.id, new Date("2026-12-08T12:00:00+09:00"));
    });

    // Skip Wed -> check Thu: 1 shield should cover Wed, warmth stays 2 -> becomes 3 on Thu!
    setDevClock(new Date("2026-12-10T10:00:00+09:00"));
    const thuCheck = await weatherCheckinPost(
      createJsonRequest(`http://localhost/api/pets/${weatherPet.id}/weather-checkin`, { nickname: "prog" }),
      ctx(weatherPet.id)
    );
    const thuJson = await thuCheck.json();
    expect(thuJson.ritual.warmth).toBe(3);
    expect(thuJson.ritual.shields).toBe(0);
    expect(thuJson.ritual.week.find((d: { date: string }) => d.date === "2026-12-09")?.shielded).toBe(true);

    // Fri & Sat: active days = Mon, Tue, Thu, Fri, Sat = 5 days -> weeklyClaimable!
    for (const day of ["2026-12-11T10:00:00+09:00", "2026-12-12T10:00:00+09:00"]) {
      setDevClock(new Date(day));
      await weatherCheckinPost(
        createJsonRequest(`http://localhost/api/pets/${weatherPet.id}/weather-checkin`, { nickname: "prog" }),
        ctx(weatherPet.id)
      );
    }

    const satRes = await ritualTodayGet(new Request("http://localhost/api/rituals/today?nickname=prog"));
    const satRitual = await satRes.json();
    expect(satRitual.ritual.weeklyClaimable).toBe(true);

    const claim1 = await ritualWeeklyClaimPost(
      createJsonRequest("http://localhost/api/rituals/weekly-claim", { nickname: "prog" })
    );
    const c1 = await claim1.json();
    expect(c1.alreadyClaimed).toBe(false);
    expect(c1.reward).toEqual({ points: 50, clovers: 3 });

    const claim2 = await ritualWeeklyClaimPost(
      createJsonRequest("http://localhost/api/rituals/weekly-claim", { nickname: "prog" })
    );
    const c2 = await claim2.json();
    expect(c2.alreadyClaimed).toBe(true);
    expect(c2.reward).toEqual({ points: 0, clovers: 0 });

    // Next Monday refills shield back to 1, and skipping 3 days triggers welcomeBack
    setDevClock(new Date("2026-12-14T09:00:00+09:00")); // next Mon (shields refills to 1)
    const monNext = await (await ritualTodayGet(new Request("http://localhost/api/rituals/today?nickname=prog"))).json();
    expect(monNext.ritual.shields).toBe(1);

    setDevClock(new Date("2026-12-18T09:00:00+09:00")); // gap > 1 shield -> warmth resets, welcomeBack = true
    const friReturn = await (await ritualTodayGet(new Request("http://localhost/api/rituals/today?nickname=prog"))).json();
    expect(friReturn.ritual.warmth).toBe(0);
    expect(friReturn.ritual.welcomeBack).toBe(true);
  });

  it("seedLivingDemo keeps xp/level and evolution log consistent and evolution weights factor meal/saju/diary", async () => {
    await seedDatabase({ variant: "v3" });
    const demo = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" }, include: { pets: true } });
    const byeol = demo.pets.find((p) => p.name === "별이")!;
    const kong = demo.pets.find((p) => p.name === "콩이")!;
    const gureum = demo.pets.find((p) => p.name === "구름이")!;
    expect(byeol.xp).toBe(220);
    expect(byeol.level).toBe(5);
    expect(byeol.bondLevel).toBe(4);
    expect(kong.xp).toBe(110);
    expect(kong.level).toBe(3);
    expect(kong.bondLevel).toBe(3);
    expect(gureum.xp).toBe(55);
    expect(gureum.level).toBe(2);
    expect(gureum.bondLevel).toBe(2);
    expect(await prisma.evolutionLog.count({ where: { petId: byeol.id } })).toBe(1);

    const baseW = computeBehaviorWeights({ nightCompletions: 0, streakDays: 0, proofCount: 0 });
    const richW = computeBehaviorWeights({ nightCompletions: 0, streakDays: 0, proofCount: 0, mealCount: 6, sajuCount: 6, diaryCount: 6 });
    expect(richW.rarityWeights.rare + richW.rarityWeights.epic).toBeGreaterThan(
      baseW.rarityWeights.rare + baseW.rarityWeights.epic
    );

    // grantPetProgress idempotency check
    await prisma.$transaction(async (tx) => {
      const a = await grantPetProgress(tx, { petId: kong.id, source: "task", xp: 10, bondXp: 5, points: 5, idempotencyKey: "k1" });
      const b = await grantPetProgress(tx, { petId: kong.id, source: "task", xp: 10, bondXp: 5, points: 5, idempotencyKey: "k1" });
      expect(a.applied).toBe(true);
      expect(b.applied).toBe(false);
    });
  });
});
