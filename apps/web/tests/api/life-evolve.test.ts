import { describe, it, expect, beforeEach } from "vitest";
import { resetDb, createJsonRequest, prisma } from "../helpers/db";
import { seedDatabase } from "../../prisma/seed";
import { subscribeUserEvents } from "@/lib/events";
import type { UserEvent } from "@/lib/types";

import { POST as taskCompletePost } from "@/app/api/tasks/[id]/complete/route";
import {
  GET as evolveGet,
  POST as evolvePost,
} from "@/app/api/pets/[id]/evolve/route";
import {
  GET as readingGet,
  POST as readingPost,
} from "@/app/api/pets/[id]/life/reading/route";
import { POST as friendCompatPost } from "@/app/api/friends/[nickname]/compat/route";
import { POST as enterPost } from "@/app/api/users/enter/route";

describe("life reading, friend compat, and pet evolution API", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("completing_one_task_on_seeded_demo_study_pet_unlocks_and_applies_evolution_with_log", async () => {
    await seedDatabase();

    const demo = await prisma.user.findUniqueOrThrow({
      where: { nickname: "demo" },
    });
    const lumi = await prisma.pet.findFirstOrThrow({
      where: { userId: demo.id, category: "study" },
    });
    expect(lumi.xp).toBe(195);
    expect(lumi.formStage).toBe(1);

    // Before completing task: ineligible -> 400 not_eligible
    const earlyEvolveRes = await evolvePost(
      createJsonRequest(`http://localhost/api/pets/${lumi.id}/evolve`, {
        nickname: "demo",
      }),
      { params: Promise.resolve({ id: String(lumi.id) }) }
    );
    expect(earlyEvolveRes.status).toBe(400);
    const earlyJson = await earlyEvolveRes.json();
    expect(earlyJson.error).toBe("not_eligible");

    // Complete 1 todo task on 루미 -> pushes XP >= 200 (Lv.5)
    const todoTask = await prisma.task.findFirstOrThrow({
      where: { petId: lumi.id, status: "todo" },
    });
    const completeRes = await taskCompletePost(
      createJsonRequest(`http://localhost/api/tasks/${todoTask.id}/complete`, {
        nickname: "demo",
      }),
      { params: Promise.resolve({ id: String(todoTask.id) }) }
    );
    expect(completeRes.status).toBe(200);
    const completeJson = await completeRes.json();
    expect(completeJson.xp).toBeGreaterThanOrEqual(200);
    expect(completeJson.pet.level).toBeGreaterThanOrEqual(5);

    // GET eligibility confirms ready for Form II
    const statusRes = await evolveGet(
      new Request(`http://localhost/api/pets/${lumi.id}/evolve?nickname=demo`),
      { params: Promise.resolve({ id: String(lumi.id) }) }
    );
    expect(statusRes.status).toBe(200);
    const statusJson = await statusRes.json();
    expect(statusJson.eligibility.eligible).toBe(true);
    expect(statusJson.eligibility.nextStage).toBe(2);

    // POST evolve applies Form II evolution, inserts EvolutionLog, and publishes SSE event
    const events: UserEvent[] = [];
    const unsubscribe = subscribeUserEvents("demo", (ev) => events.push(ev));
    let evolveRes: Response;
    try {
      evolveRes = await evolvePost(
        createJsonRequest(`http://localhost/api/pets/${lumi.id}/evolve`, {
          nickname: "demo",
        }),
        { params: Promise.resolve({ id: String(lumi.id) }) }
      );
    } finally {
      unsubscribe();
    }
    expect(evolveRes.status).toBe(200);
    const evolveJson = await evolveRes.json();
    expect(evolveJson.ok).toBe(true);
    expect(evolveJson.pet.formStage).toBe(2);
    expect(evolveJson.pet.genome.formStage).toBe(2);
    expect(evolveJson.evolutionLog.fromStage).toBe(1);
    expect(evolveJson.evolutionLog.toStage).toBe(2);
    expect(evolveJson.evolutionHistory).toHaveLength(1);
    expect(events.some((e) => e.type === "pet_evolved" && e.petId === lumi.id)).toBe(true);

    // Immediate second evolve without Lv.10 -> 400 not_eligible
    const secondEvolveRes = await evolvePost(
      createJsonRequest(`http://localhost/api/pets/${lumi.id}/evolve`, {
        nickname: "demo",
      }),
      { params: Promise.resolve({ id: String(lumi.id) }) }
    );
    expect(secondEvolveRes.status).toBe(400);

    // Cross-user evolve attempt -> 404
    const crossEvolveRes = await evolvePost(
      createJsonRequest(`http://localhost/api/pets/${lumi.id}/evolve`, {
        nickname: "jisu",
      }),
      { params: Promise.resolve({ id: String(lumi.id) }) }
    );
    expect(crossEvolveRes.status).toBe(404);

    const logs = await prisma.evolutionLog.findMany({
      where: { petId: lumi.id },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0].toStage).toBe(2);
  });

  it("life_reading_caps_daily_rewards_at_2_per_pet_per_day", async () => {
    await seedDatabase();

    const demo = await prisma.user.findUniqueOrThrow({
      where: { nickname: "demo" },
    });
    const ara = await prisma.pet.findFirstOrThrow({
      where: { userId: demo.id, track: "life" },
    });
    const initialPoints = demo.points;
    const initialXp = ara.xp;

    const results = [];
    for (let i = 0; i < 5; i++) {
      const kind = i % 2 === 0 ? "saju" : "love";
      const res = await readingPost(
        createJsonRequest(`http://localhost/api/pets/${ara.id}/life/reading`, {
          nickname: "demo",
          kind,
          topic: i % 2 === 0 ? "오늘의 집중운" : "연애 리듬",
        }),
        { params: Promise.resolve({ id: String(ara.id) }) }
      );
      expect(res.status).toBe(201);
      results.push(await res.json());
    }

    // Calls 1 & 2 grant 15P / 30XP each
    for (const paid of results.slice(0, 2)) {
      expect(paid.ok).toBe(true);
      expect(paid.rewarded).toBe(true);
      expect(paid.rewardPoints).toBe(15);
      expect(paid.rewardXp).toBe(30);
      expect(paid.reading.rewarded).toBe(true);
      expect(paid.saju.dayPillar).toHaveLength(2);
    }

    // Calls 3-5 return valid reading with 0 rewards
    for (const uncapped of results.slice(2)) {
      expect(uncapped.ok).toBe(true);
      expect(uncapped.rewarded).toBe(false);
      expect(uncapped.rewardPoints).toBe(0);
      expect(uncapped.rewardXp).toBe(0);
      expect(uncapped.reading.rewarded).toBe(false);
      expect(uncapped.reading.summaryText.length).toBeGreaterThan(5);
    }

    const updatedUser = await prisma.user.findUniqueOrThrow({
      where: { id: demo.id },
    });
    const updatedAra = await prisma.pet.findUniqueOrThrow({
      where: { id: ara.id },
    });
    expect(updatedUser.points).toBe(initialPoints + 30);
    expect(updatedAra.xp).toBe(initialXp + 60);

    // GET recent readings includes all 5 new readings (+ 1 seeded)
    const listRes = await readingGet(
      new Request(
        `http://localhost/api/pets/${ara.id}/life/reading?nickname=demo`
      ),
      { params: Promise.resolve({ id: String(ara.id) }) }
    );
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.readings.length).toBeGreaterThanOrEqual(5);

    // Invalid targetBirthDate on compat -> 400 invalid_birthdate
    const badDateRes = await readingPost(
      createJsonRequest(`http://localhost/api/pets/${ara.id}/life/reading`, {
        nickname: "demo",
        kind: "compat",
        targetName: "상대방",
        targetBirthDate: "2001-02-29",
      }),
      { params: Promise.resolve({ id: String(ara.id) }) }
    );
    expect(badDateRes.status).toBe(400);
    const badDateJson = await badDateRes.json();
    expect(badDateJson.error).toBe("invalid_birthdate");

    // Cross-user life reading -> 404
    const crossReadingRes = await readingPost(
      createJsonRequest(`http://localhost/api/pets/${ara.id}/life/reading`, {
        nickname: "jisu",
        kind: "saju",
      }),
      { params: Promise.resolve({ id: String(ara.id) }) }
    );
    expect(crossReadingRes.status).toBe(404);

    // Goal-track pet cannot be used for life/reading -> 400 invalid_pet_track
    const lumi = await prisma.pet.findFirstOrThrow({
      where: { userId: demo.id, track: "goal" },
    });
    const goalReadingRes = await readingPost(
      createJsonRequest(`http://localhost/api/pets/${lumi.id}/life/reading`, {
        nickname: "demo",
        kind: "saju",
      }),
      { params: Promise.resolve({ id: String(lumi.id) }) }
    );
    expect(goalReadingRes.status).toBe(400);
    const goalReadingJson = await goalReadingRes.json();
    expect(goalReadingJson.error).toBe("invalid_pet_track");
  });

  it("friend_compat_endpoint_computes_deterministic_score_using_friend_birth_profile", async () => {
    await seedDatabase();

    const demo = await prisma.user.findUniqueOrThrow({
      where: { nickname: "demo" },
    });
    const ara = await prisma.pet.findFirstOrThrow({
      where: { userId: demo.id, track: "life" },
    });

    const res1 = await friendCompatPost(
      createJsonRequest("http://localhost/api/friends/jisu/compat", {
        nickname: "demo",
        petId: ara.id,
      }),
      { params: Promise.resolve({ nickname: "jisu" }) }
    );
    expect(res1.status).toBe(200);
    const data1 = await res1.json();

    const res2 = await friendCompatPost(
      createJsonRequest("http://localhost/api/friends/jisu/compat", {
        nickname: "demo",
        petId: ara.id,
      }),
      { params: Promise.resolve({ nickname: "jisu" }) }
    );
    expect(res2.status).toBe(200);
    const data2 = await res2.json();

    // 3rd call on the same petId should respect the 2/day cap!
    const res3 = await friendCompatPost(
      createJsonRequest("http://localhost/api/friends/minsu/compat", {
        nickname: "demo",
        petId: ara.id,
      }),
      { params: Promise.resolve({ nickname: "minsu" }) }
    );
    expect(res3.status).toBe(200);
    const data3 = await res3.json();

    expect(data1.ok).toBe(true);
    expect(data1.compatibility.score).toBe(data2.compatibility.score);
    expect(data1.compatibility.score).toBeGreaterThanOrEqual(0);
    expect(data1.compatibility.score).toBeLessThanOrEqual(100);
    expect(data1.friend.nickname).toBe("jisu");
    expect(data1.rewarded).toBe(true);
    expect(data1.rewardPoints).toBe(15);
    expect(data2.rewarded).toBe(true);
    expect(data3.rewarded).toBe(false);
    expect(data3.rewardPoints).toBe(0);

    // Unknown or non-friend user returns 404
    await enterPost(
      createJsonRequest("http://localhost/api/users/enter", {
        nickname: "stranger",
        birthYear: 1995,
        birthDate: "1995-07-07",
      })
    );
    const strangerRes = await friendCompatPost(
      createJsonRequest("http://localhost/api/friends/stranger/compat", {
        nickname: "demo",
        petId: ara.id,
      }),
      { params: Promise.resolve({ nickname: "stranger" }) }
    );
    expect(strangerRes.status).toBe(404);

    // Explicit goal-track petId on compat -> 400 invalid_pet_track
    const lumi = await prisma.pet.findFirstOrThrow({
      where: { userId: demo.id, track: "goal" },
    });
    const goalCompatRes = await friendCompatPost(
      createJsonRequest("http://localhost/api/friends/jisu/compat", {
        nickname: "demo",
        petId: lumi.id,
      }),
      { params: Promise.resolve({ nickname: "jisu" }) }
    );
    expect(goalCompatRes.status).toBe(400);
    const goalCompatJson = await goalCompatRes.json();
    expect(goalCompatJson.error).toBe("invalid_pet_track");

    // Omitting petId when activePetId is a goal-track pet (lumi) computes score without awarding XP/points
    const lumiBefore = await prisma.pet.findUniqueOrThrow({ where: { id: lumi.id } });
    const demoBefore = await prisma.user.findUniqueOrThrow({ where: { id: demo.id } });
    expect(demoBefore.activePetId).toBe(lumi.id);

    const noPetCompatRes = await friendCompatPost(
      createJsonRequest("http://localhost/api/friends/jisu/compat", {
        nickname: "demo",
      }),
      { params: Promise.resolve({ nickname: "jisu" }) }
    );
    expect(noPetCompatRes.status).toBe(200);
    const noPetCompatJson = await noPetCompatRes.json();
    expect(noPetCompatJson.compatibility.score).toBe(data1.compatibility.score);
    expect(noPetCompatJson.rewarded).toBe(false);
    expect(noPetCompatJson.rewardPoints).toBe(0);
    expect(noPetCompatJson.rewardXp).toBe(0);
    expect(noPetCompatJson.reading).toBeNull();

    const lumiAfter = await prisma.pet.findUniqueOrThrow({ where: { id: lumi.id } });
    const demoAfter = await prisma.user.findUniqueOrThrow({ where: { id: demo.id } });
    expect(lumiAfter.xp).toBe(lumiBefore.xp);
    expect(demoAfter.points).toBe(demoBefore.points);
  });

  it("persists_lunar_birth_profile_and_computes_full_wonguk_reading_via_api", async () => {
    await seedDatabase();

    const demo = await prisma.user.findUniqueOrThrow({
      where: { nickname: "demo" },
    });
    const ara = await prisma.pet.findFirstOrThrow({
      where: { userId: demo.id, track: "life" },
    });

    const readingRes = await readingPost(
      createJsonRequest(`http://localhost/api/pets/${ara.id}/life/reading`, {
        nickname: "demo",
        kind: "saju",
        birthDate: "1990-07-11",
        birthHour: 21,
        birthMinute: 0,
        birthCalendar: "lunar",
        birthIsLeapMonth: false,
        saveBirthProfile: true,
        topic: "만세력 정확도 확인",
      }),
      { params: Promise.resolve({ id: String(ara.id) }) }
    );
    expect(readingRes.status).toBe(201);
    const data = await readingRes.json();
    expect(data.saju.solarDate).toBe("1990-08-30");
    expect(data.saju.yearPillar).toBe("경오");
    expect(data.saju.monthPillar).toBe("갑신");
    expect(data.saju.dayPillar).toBe("정묘");
    expect(data.saju.hourPillar).toBe("경술");
    expect(data.saju.elements).toEqual({
      wood: 2,
      fire: 2,
      earth: 1,
      metal: 3,
      water: 0,
    });
    expect(data.report.sections.length).toBeGreaterThanOrEqual(3);
    expect(data.dailyFortune.dayPillar).toHaveLength(2);
    expect(data.reading.summaryText).not.toMatch(/실령|득지|억부|용신/);
    expect(data.report.sections[0].body).not.toMatch(/실령·득지·실세|억부/);

    const updatedDemo = await prisma.user.findUniqueOrThrow({
      where: { id: demo.id },
    });
    expect(updatedDemo.birthDate).toBe("1990-07-11");
    expect(updatedDemo.birthHour).toBe(21);
    expect(updatedDemo.birthMinute).toBe(0);
    expect(updatedDemo.birthCalendar).toBe("lunar");
    expect(updatedDemo.birthIsLeapMonth).toBe(false);

    // Invalid lunar leap month returns 400 invalid_lunar_leap_month
    const badLeapRes = await readingPost(
      createJsonRequest(`http://localhost/api/pets/${ara.id}/life/reading`, {
        nickname: "demo",
        kind: "saju",
        birthDate: "1990-08-30",
        birthCalendar: "lunar",
        birthIsLeapMonth: true,
      }),
      { params: Promise.resolve({ id: String(ara.id) }) }
    );
    expect(badLeapRes.status).toBe(400);
    const badLeapJson = await badLeapRes.json();
    expect(badLeapJson.error).toBe("invalid_lunar_leap_month");
  });
});
