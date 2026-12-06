import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma, resetDb } from "../helpers/db";
import { setDevClock } from "@/lib/life/clock";
import { GET as weeklyRecapGet } from "@/app/api/recap/weekly/route";

describe("GET /api/recap/weekly", () => {
  beforeEach(async () => {
    setDevClock(new Date("2026-12-06T20:00:00+09:00")); // Sunday; KST week Mon 2026-11-30 .. Sun 2026-12-06
    await resetDb();
  });

  afterEach(() => {
    setDevClock(null);
  });

  it("aggregates lamps, warmth trend, adult meals/water, saju/weather, gifts/collectibles, clash, commitments, diary moments, and least-lamp suggestion", async () => {
    const user = await prisma.user.create({
      data: {
        nickname: "recap_adult",
        birthYear: 1998,
        birthDate: "1998-05-14",
        warmth: 5,
        warmthLastDate: "2026-12-05",
      },
    });

    const byeol = await prisma.pet.create({
      data: {
        userId: user.id,
        track: "life",
        category: "saju",
        name: "별이",
        species: "spirit",
        level: 4,
        bondLevel: 3,
        genomeJson: "{}",
      },
    });
    const kong = await prisma.pet.create({
      data: {
        userId: user.id,
        track: "goal",
        category: "meal",
        name: "콩이",
        species: "panda",
        level: 3,
        bondLevel: 2,
        genomeJson: "{}",
      },
    });
    const gureum = await prisma.pet.create({
      data: {
        userId: user.id,
        track: "life",
        category: "weather",
        name: "구름이",
        species: "penguin",
        level: 2,
        bondLevel: 2,
        genomeJson: "{}",
      },
    });

    // Ritual history for week 2026-11-30 .. 2026-12-06:
    // energy: 5 days, meal: 4 days, talk: 2 days (least!), 1 shielded day
    await prisma.dailyRitualProgress.createMany({
      data: [
        { userId: user.id, date: "2026-11-30", energyDone: true, mealDone: true, talkDone: true },
        { userId: user.id, date: "2026-12-01", energyDone: true, mealDone: true, talkDone: false },
        { userId: user.id, date: "2026-12-02", shielded: true },
        { userId: user.id, date: "2026-12-03", energyDone: true, mealDone: true, talkDone: true },
        { userId: user.id, date: "2026-12-04", energyDone: true, mealDone: true, talkDone: false },
        { userId: user.id, date: "2026-12-05", energyDone: true, mealDone: false, talkDone: false },
      ],
    });

    // Meals & water across 2 days (600 + 400 kcal on day 1, 500 kcal on day 2 -> avg 750 kcal/day; 750ml water)
    await prisma.mealLog.create({
      data: {
        petId: kong.id,
        date: "2026-12-01",
        slot: "lunch",
        items: {
          create: [
            { foodCode: "F01", name: "현미밥", portion: 1, grams: 200, kcal: 600, carbG: 70, proteinG: 15, fatG: 10 },
            { foodCode: "F02", name: "된장국", portion: 1, grams: 200, kcal: 400, carbG: 20, proteinG: 20, fatG: 15 },
          ],
        },
      },
    });
    await prisma.mealLog.create({
      data: {
        petId: kong.id,
        date: "2026-12-03",
        slot: "dinner",
        items: {
          create: [
            { foodCode: "F03", name: "연어샐러드", portion: 1, grams: 250, kcal: 500, carbG: 30, proteinG: 35, fatG: 20 },
          ],
        },
      },
    });
    await prisma.waterLog.createMany({
      data: [
        { petId: kong.id, date: "2026-12-01", ml: 500, source: "tap" },
        { petId: kong.id, date: "2026-12-03", ml: 250, source: "tap" },
      ],
    });

    // Saju readings & weather check-ins
    await prisma.lifeReading.create({
      data: {
        petId: byeol.id,
        kind: "saju",
        sajuJson: "{}",
        summaryText: "맑은 나무 기운",
        createdAt: new Date("2026-12-02T09:00:00+09:00"),
      },
    });
    await prisma.pointLog.createMany({
      data: [
        {
          userId: user.id,
          petId: gureum.id,
          currency: "points",
          source: "weather",
          delta: 10,
          reason: "날씨 확인",
          createdAt: new Date("2026-12-02T08:00:00+09:00"),
        },
        {
          userId: user.id,
          petId: gureum.id,
          currency: "points",
          source: "weather",
          delta: 10,
          reason: "날씨 확인",
          createdAt: new Date("2026-12-03T08:00:00+09:00"),
        },
      ],
    });

    // Gifts, world collectibles, collections
    await prisma.petGift.createMany({
      data: [
        {
          userId: user.id,
          petId: byeol.id,
          kind: "constellation",
          itemKey: "star_dipper",
          name: "북두칠성 조각",
          note: "밤하늘에서 가져왔어",
          foundDate: "2026-12-03",
          foundAt: new Date("2026-12-03T21:00:00+09:00"),
          expiresAt: new Date("2026-12-08T21:00:00+09:00"),
          claimed: true,
          claimedAt: new Date("2026-12-04T09:00:00+09:00"),
        },
        {
          userId: user.id,
          petId: kong.id,
          kind: "food",
          itemKey: "herb_basil",
          name: "향긋한 바질 잎",
          note: "텃밭에서 찾았어",
          foundDate: "2026-12-05",
          foundAt: new Date("2026-12-05T14:00:00+09:00"),
          expiresAt: new Date("2026-12-08T14:00:00+09:00"),
          claimed: false,
        },
      ],
    });
    await prisma.worldCollectible.createMany({
      data: [
        {
          userId: user.id,
          date: "2026-12-04",
          slotIndex: 0,
          itemKey: "shell_chime",
          kind: "keepsake",
          name: "조개껍질 풍경",
          rarity: 1,
          tileX: 9,
          tileZ: 20,
          collected: true,
          collectedAt: new Date("2026-12-04T15:00:00+09:00"),
        },
        {
          userId: user.id,
          date: "2026-12-04",
          slotIndex: 1,
          itemKey: "crucian_carp",
          kind: "creature",
          name: "은빛 붕어",
          rarity: 1,
          tileX: 13,
          tileZ: 20,
          collected: false,
        },
      ],
    });
    await prisma.collectionEntry.create({
      data: {
        userId: user.id,
        petId: byeol.id,
        kind: "constellation",
        itemKey: "star_dipper",
        rarity: 1,
        note: "별이 선물",
        discoveredAt: new Date("2026-12-04T09:00:00+09:00"),
      },
    });

    // 별숲 한판 matches
    await prisma.cardMatch.createMany({
      data: [
        {
          userId: user.id,
          date: "2026-12-01",
          seed: "s1",
          challengerPillar: "갑자",
          ownerTotal: 14,
          challengerTotal: 11,
          outcome: "ahead",
          resultJson: "{}",
        },
        {
          userId: user.id,
          date: "2026-12-04",
          seed: "s2",
          challengerPillar: "병인",
          ownerTotal: 12,
          challengerTotal: 12,
          outcome: "tied",
          resultJson: "{}",
        },
      ],
    });

    // Commitments kept vs missed (read-only BE-1 PetCommitment)
    await prisma.petCommitment.createMany({
      data: [
        {
          petId: kong.id,
          userId: user.id,
          title: "점심 기록 남기기",
          kind: "meal",
          status: "succeeded",
          windowStart: new Date("2026-12-01T00:00:00+09:00"),
          windowEnd: new Date("2026-12-02T00:00:00+09:00"),
          sourceKey: "recap:c1",
        },
        {
          petId: kong.id,
          userId: user.id,
          title: "저녁 기록 남기기",
          kind: "meal",
          status: "succeeded",
          windowStart: new Date("2026-12-02T00:00:00+09:00"),
          windowEnd: new Date("2026-12-03T00:00:00+09:00"),
          sourceKey: "recap:c2",
        },
        {
          petId: byeol.id,
          userId: user.id,
          title: "산책",
          kind: "task",
          status: "expired",
          windowStart: new Date("2026-12-03T00:00:00+09:00"),
          windowEnd: new Date("2026-12-04T00:00:00+09:00"),
          sourceKey: "recap:c3",
        },
        {
          petId: gureum.id,
          userId: user.id,
          title: "물 마시기",
          kind: "water",
          status: "accepted",
          windowStart: new Date("2026-12-05T00:00:00+09:00"),
          windowEnd: new Date("2026-12-07T00:00:00+09:00"),
          sourceKey: "recap:c4",
        },
      ],
    });

    // Pet diary entries across all 3 pets
    await prisma.petDiaryEntry.createMany({
      data: [
        { petId: byeol.id, kind: "stargaze", text: "별이가 관측대에서 별을 바라봤어", at: new Date("2026-12-03T21:00:00+09:00") },
        { petId: kong.id, kind: "garden", text: "콩이가 텃밭에서 상추를 키웠어", at: new Date("2026-12-04T10:00:00+09:00") },
        { petId: gureum.id, kind: "stroll", text: "구름이가 동네 산책을 다녀왔어", at: new Date("2026-12-05T15:00:00+09:00") },
        { petId: gureum.id, kind: "sleep", text: "구름이가 쿨쿨 잠을 잤어", at: new Date("2026-12-05T23:00:00+09:00") },
      ],
    });

    const res = await weeklyRecapGet(
      new Request("http://localhost/api/recap/weekly?nickname=recap_adult")
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    const recap = body.recap;

    expect(recap.weekStart).toBe("2026-11-30");
    expect(recap.weekEnd).toBe("2026-12-06");
    expect(recap.isMinor).toBe(false);
    expect(recap.lamps).toEqual({
      energyDays: 5,
      mealDays: 4,
      talkDays: 2,
      activeDays: 5,
      shieldedDays: 1,
    });
    expect(recap.warmth.current).toBe(5);
    expect(recap.warmth.trend).toHaveLength(7);
    expect(recap.warmth.trend.find((d: { date: string }) => d.date === "2026-12-05")?.warmth).toBe(5);
    expect(recap.warmth.trend.find((d: { date: string }) => d.date === "2026-12-02")).toMatchObject({
      shielded: true,
      warmth: 2,
    });

    expect(recap.meals).toEqual({
      mealCount: 2,
      waterCount: 2,
      totalWaterMl: 750,
      avgDailyKcal: 750,
    });
    expect(recap.sajuReadings).toBe(1);
    expect(recap.weatherCheckins).toBe(2);
    expect(recap.giftsFound).toBe(2);
    expect(recap.giftsClaimed).toBe(1);
    expect(recap.collectiblesFound).toBe(1);
    expect(recap.collectionsUnlocked).toBe(1);
    expect(recap.clash).toEqual({ plays: 2, aheadCount: 1, tiedCount: 1, behindCount: 0 });
    expect(recap.commitments).toEqual({ kept: 2, missed: 1, active: 1, skipped: 0, total: 4 });

    expect(recap.diaryMoments).toHaveLength(3);
    expect(new Set(recap.diaryMoments.map((m: { petId: number }) => m.petId)).size).toBe(3);

    expect(recap.petSummaries).toHaveLength(3);
    for (const s of recap.petSummaries) {
      expect(s.line).not.toMatch(/kg|cm|kcal|칼로리|체중|몸무게/i);
    }

    // Least-lit lamp is talk (2 < meal 4 < energy 5)
    expect(recap.suggestionKey).toBe("talk");
    expect(recap.suggestion.length).toBeGreaterThan(10);

    // Explicit ?week=Monday parameter selects prior week cleanly (zeros without crashing)
    const prevRes = await weeklyRecapGet(
      new Request("http://localhost/api/recap/weekly?nickname=recap_adult&week=2026-11-23")
    );
    expect(prevRes.status).toBe(200);
    const prevRecap = (await prevRes.json()).recap;
    expect(prevRecap.weekStart).toBe("2026-11-23");
    expect(prevRecap.lamps.activeDays).toBe(0);

    // Invalid week rejected with 400
    const badRes = await weeklyRecapGet(
      new Request("http://localhost/api/recap/weekly?nickname=recap_adult&week=2026-02-30")
    );
    expect(badRes.status).toBe(400);
  });

  it("hides calorie and water volume amounts completely for under-19 users", async () => {
    const minor = await prisma.user.create({
      data: {
        nickname: "recap_minor",
        birthYear: 2011, // age 15 in 2026
        birthDate: "2011-04-10",
      },
    });
    const kong = await prisma.pet.create({
      data: {
        userId: minor.id,
        track: "goal",
        category: "meal",
        name: "콩이",
        species: "panda",
        genomeJson: "{}",
      },
    });
    await prisma.mealProfile.create({
      data: { petId: kong.id, sex: "F", heightCm: 158, weightKg: 49, activity: 2 },
    });
    await prisma.weightLog.create({
      data: { petId: kong.id, date: "2026-12-03", kg: 49.2 },
    });
    await prisma.mealLog.create({
      data: {
        petId: kong.id,
        date: "2026-12-03",
        slot: "lunch",
        items: {
          create: [{ foodCode: "F01", name: "현미밥", portion: 1, grams: 200, kcal: 540, carbG: 70, proteinG: 12, fatG: 8 }],
        },
      },
    });
    await prisma.waterLog.create({
      data: { petId: kong.id, date: "2026-12-03", ml: 300, source: "tap" },
    });

    const res = await weeklyRecapGet(
      new Request("http://localhost/api/recap/weekly?nickname=recap_minor")
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    const recap = body.recap;

    expect(recap.isMinor).toBe(true);
    expect(recap.meals).toEqual({
      mealCount: 1,
      waterCount: 1,
      totalWaterMl: null,
      avgDailyKcal: null,
    });

    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain("540");
    expect(serialized).not.toContain("300");
    expect(serialized).not.toContain("49.2");
    expect(serialized).not.toContain("49");
    expect(serialized).not.toContain("158");
  });
});
