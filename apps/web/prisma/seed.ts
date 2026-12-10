import path from "path";
import { listDailyWorldCollectibles } from "../src/lib/collectibles";
import { giftNoteFor } from "../src/lib/gifts";
import { prisma } from "../src/lib/db";
import { kstDateKey, now as clockNow, shiftKstDate } from "../src/lib/life/clock";
import { kstWeekStart } from "../src/lib/rituals";
import {
  computeDailyFortune,
  computeFourPillars,
  ELEMENT_ACTION_TIPS,
  ELEMENT_EASY_LABELS,
  ELEMENT_TRAIT_HINTS,
  STRENGTH_EASY_LABELS,
} from "../src/lib/saju";
import type { PetGenome, PetWearables } from "../src/lib/types";

function makeGenome(
  overrides: Partial<PetGenome> & Pick<PetGenome, "species" | "formStage">
): string {
  const genome: PetGenome = {
    species: overrides.species,
    formStage: overrides.formStage,
    paletteId: overrides.paletteId ?? "default",
    rarity: overrides.rarity ?? "common",
    traits: overrides.traits ?? {
      headGear: "none",
      tailBack: "tail_1",
      auraWing: "none",
      eyes: "default",
      effect: "none",
    },
    archetype: overrides.archetype ?? "균형 잡힌 동반자",
  };
  return JSON.stringify(genome);
}

function makeWearables(wearables?: Partial<PetWearables>): string {
  const full: PetWearables = {
    head: wearables?.head ?? null,
    face: wearables?.face ?? null,
    back: wearables?.back ?? null,
  };
  return JSON.stringify(full);
}

export interface SeedOptions {
  /**
   * "legacy" (default for the function, used by older tests): demo owns the v2 study/diet/saju/travel pets.
   * "v3" (default for `prisma db seed`): demo owns saju pet 별이 + meal pet 콩이 with today's agenda (spec §10.1).
   */
  variant?: "legacy" | "v3";
}

export async function seedDatabase(opts: SeedOptions = {}): Promise<void> {
  await seedLegacy();
  if (opts.variant === "v3") await seedLivingDemo();
}

/** KST "YYYY-MM-DD" for an instant. */
function kstDate(): string {
  return kstDateKey(clockNow());
}

/**
 * v3/v4 demo account (spec §10): demo (born 2004-03-15 09시) with
 * saju pet 별이 (spirit, form 2, bond 4), meal pet 콩이 (panda, form 1, bond 3),
 * and weather pet 구름이 (penguin, form 1, bond 2), plus lived-in v4 collections,
 * unclaimed gifts, daily world collectibles, house skin/yard props, and ritual history.
 */
export async function seedLivingDemo(): Promise<void> {
  const today = kstDate();
  const yesterday = shiftKstDate(today, -1);
  const weekStart = kstWeekStart(today);

  const demo = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
  await prisma.cardMatch.deleteMany({ where: { userId: demo.id } });
  await prisma.worldCollectible.deleteMany({ where: { userId: demo.id } });
  await prisma.petGift.deleteMany({ where: { userId: demo.id } });
  await prisma.collectionEntry.deleteMany({ where: { userId: demo.id } });
  await prisma.dailyRitualProgress.deleteMany({ where: { userId: demo.id } });
  await prisma.pointLog.deleteMany({ where: { userId: demo.id } });
  await prisma.pet.deleteMany({ where: { userId: demo.id } });
  await prisma.user.update({
    where: { id: demo.id },
    data: {
      birthYear: 2004,
      birthDate: "2004-03-15",
      birthHour: 9,
      birthMinute: 0,
      points: 650,
      clovers: 5,
      warmth: 6,
      warmthLastDate: yesterday,
      streakShields: 1,
      shieldRefillWeek: weekStart,
      welcomeBackDate: "",
      activePetId: null,
      // Weather pet: Seoul cell (rounded to 0.1°), leaves home at 08:30 (umbrella alerts).
      locationName: "서울",
      locationLat: 37.6,
      locationLon: 127.0,
      locationSource: "city",
      outingTime: "08:30",
    },
  });

  const byeol = await prisma.pet.create({
    data: {
      userId: demo.id,
      track: "life",
      category: "saju",
      name: "별이",
      species: "spirit",
      formStage: 2,
      rarity: "rare",
      archetype: "별을 읽는 다정한 정령",
      genomeJson: makeGenome({ species: "spirit", formStage: 2, rarity: "rare", archetype: "별을 읽는 다정한 정령" }),
      wearablesJson: makeWearables(),
      xp: 220,
      level: 5,
      bondXp: 90,
      bondLevel: 4,
      streak: 6,
      mood: "calm",
      room: {
        create: {
          themeId: "theme_observatory",
          houseSkinId: "skin_starlight_roof",
          yardItems: {
            create: [
              { itemId: "yard_bench", x: 0, z: 0, rotation: 0 },
              { itemId: "yard_lantern", x: 2, z: 0, rotation: 0 },
              { itemId: "yard_mailbox", x: 2, z: 1, rotation: 0 },
            ],
          },
        },
      },
    },
  });

  const beforeDawn = new Date(`${today}T06:30:00+09:00`);
  await prisma.evolutionLog.create({
    data: {
      petId: byeol.id,
      fromStage: 1,
      toStage: 2,
      rarity: "rare",
      archetype: "별을 읽는 다정한 정령",
      genomeJson: byeol.genomeJson,
      reason: "Lv.5 달성으로 Form II 진화 조건 충족",
      createdAt: beforeDawn,
    },
  });

  const kong = await prisma.pet.create({
    data: {
      userId: demo.id,
      track: "goal",
      category: "meal",
      name: "콩이",
      species: "panda",
      formStage: 1,
      rarity: "common",
      archetype: "밥 잘 챙기는 친구",
      // "panda" joins SpeciesId with the designer v4 engine (W1); widen until then.
      genomeJson: makeGenome({ species: "panda" as string as PetGenome["species"], formStage: 1, archetype: "밥 잘 챙기는 친구" }),
      wearablesJson: makeWearables(),
      xp: 110,
      level: 3,
      bondXp: 65,
      bondLevel: 3,
      streak: 3,
      mood: "calm",
      room: {
        create: {
          themeId: "theme_kitchen",
          houseSkinId: "skin_herb_cottage",
          yardItems: {
            create: [{ itemId: "yard_pinwheel", x: 0, z: 1, rotation: 0 }],
          },
        },
      },
      mealProfile: {
        create: { sex: "F", heightCm: 163, weightKg: 54, activity: 2, mode: "balance", showKcal: true, cupMl: 250 },
      },
    },
  });

  const gureum = await prisma.pet.create({
    data: {
      userId: demo.id,
      track: "life",
      category: "weather",
      name: "구름이",
      species: "penguin",
      formStage: 1,
      rarity: "common",
      archetype: "하늘을 읽는 꼬마 기상캐스터",
      genomeJson: makeGenome({ species: "penguin" as string as PetGenome["species"], formStage: 1, archetype: "하늘을 읽는 꼬마 기상캐스터" }),
      wearablesJson: makeWearables(),
      xp: 55,
      level: 2,
      bondXp: 35,
      bondLevel: 2,
      streak: 1,
      mood: "calm",
      room: {
        create: {
          themeId: "theme_greenhouse",
          houseSkinId: "skin_default",
          furniture: {
            create: [
              { itemId: "camp_chair", x: 3, y: 1, rotation: 0 },
              { itemId: "globe_antique", x: 1, y: 1, rotation: 0 },
              { itemId: "plant_monstera", x: 6, y: 1, rotation: 0 },
              { itemId: "rug_woven", x: 3, y: 5, rotation: 0 },
            ],
          },
        },
      },
    },
  });

  const demoStarterInventory = [
    { itemId: "theme_kitchen", type: "room_theme" },
    { itemId: "theme_greenhouse", type: "room_theme" },
    { itemId: "skin_starlight_roof", type: "room_theme" },
    { itemId: "skin_herb_cottage", type: "room_theme" },
    { itemId: "plant_monstera", type: "furniture" },
    { itemId: "rug_woven", type: "furniture" },
    { itemId: "yard_bench", type: "furniture" },
    { itemId: "yard_lantern", type: "furniture" },
    { itemId: "yard_mailbox", type: "furniture" },
    { itemId: "yard_pinwheel", type: "furniture" },
  ];
  for (const inv of demoStarterInventory) {
    await prisma.inventoryItem.upsert({
      where: { userId_itemId: { userId: demo.id, itemId: inv.itemId } },
      create: { userId: demo.id, itemId: inv.itemId, type: inv.type, quantity: 1, starterQty: 1, purchasedQty: 0 },
      update: { type: inv.type, starterQty: 1 },
    });
  }

  await prisma.user.update({ where: { id: demo.id }, data: { activePetId: byeol.id } });

  await prisma.petMemory.createMany({
    data: [
      { petId: byeol.id, key: "sleep_time", content: "매일 23:30 취침", importance: 2 },
      { petId: byeol.id, key: "likes", content: "아침에 짧은 응원 한마디를 좋아함", importance: 2 },
      { petId: kong.id, key: "food_note", content: "우유 마시면 배가 아픔", importance: 3 },
    ],
  });

  await prisma.petAgenda.createMany({
    data: [
      {
        petId: byeol.id,
        date: today,
        source: "seed",
        itemsJson: JSON.stringify([
          { at: "08:00", intent: "오늘의 기운 전하기", why: "아침에 하루 흐름을 알면 마음이 가벼워져", rule: "saju_morning_reading", done: false },
          { at: "18:00", intent: "별 보러 관측대 가기", why: "저녁 하늘이 맑으면 기분이 좋아져", rule: null, done: false },
          { at: "21:30", intent: "하루 돌아보기 질문", why: "잠들기 전에 오늘을 정리하면 좋아", rule: "saju_evening_review", done: false },
        ]),
      },
      {
        petId: kong.id,
        date: today,
        source: "seed",
        itemsJson: JSON.stringify([
          { at: "13:30", intent: "점심 기록 챙기기", why: "점심을 거르면 오후가 힘들어", rule: "meal_lunch_nudge", done: false },
          { at: "15:00", intent: "물 한 잔 권하기", why: "오후엔 물을 자주 잊어", rule: "water_nudge", done: false },
          { at: "20:00", intent: "오늘 식사 돌아보기", why: "하루를 가볍게 정리하려고", rule: null, done: false },
        ]),
      },
    ],
  });
  await prisma.petLifeState.createMany({
    data: [
      { petId: byeol.id, mood: 74 },
      { petId: kong.id, mood: 68 },
      { petId: gureum.id, mood: 72 },
    ],
  });

  // Life-sim: both pets are mid-activity, with a few things already done today.
  // One clock (QA P0-3): everything seeded sits at or before 07:00 KST today, so whatever time
  // the demo clock is set to (08:00, 13:30 …) nothing appears "in the future".
  const morning = new Date(`${today}T07:00:00+09:00`).getTime();
  const evening = new Date(`${today}T07:00:00+09:00`).getTime() - 9 * 3600_000; // yesterday 22:00
  const ago = (min: number) => new Date(evening - min * 60_000);
  const at0655 = new Date(morning - 5 * 60_000);
  const until = (hhmm: string) => new Date(`${today}T${hhmm}:00+09:00`);
  await prisma.petActivity.createMany({
    data: [
      {
        petId: kong.id, kind: "garden", spot: "garden_bed", emote: "leaf", thought: "상추가 쑥쑥 컸네",
        startedAt: at0655, endsAt: until("08:12"), needsAt: at0655, eventsCheckedAt: at0655,
        hunger: 58, energy: 74, fun: 62, social: 45, historyJson: JSON.stringify(["garden", "cook", "water_plants"]),
      },
      {
        petId: byeol.id, kind: "read", spot: "bench", emote: "book", thought: "별자리 이야기 재밌어",
        startedAt: at0655, endsAt: until("08:14"), needsAt: at0655, eventsCheckedAt: at0655,
        hunger: 66, energy: 70, fun: 55, social: 40, historyJson: JSON.stringify(["read", "stroll", "daydream"]),
      },
    ],
  });
  await prisma.petAgenda.create({
    data: {
      petId: gureum.id,
      date: today,
      source: "seed",
      itemsJson: JSON.stringify([
        { at: "07:30", intent: "오늘 날씨 알려 주기", why: "나가기 전에 알면 든든하니까", rule: "weather_morning_brief", done: false },
        { at: "16:00", intent: "구름 구경하기", why: "하늘 보는 게 제일 좋아", rule: null, done: false },
        { at: "20:30", intent: "내일 날씨 알려 주기", why: "내일 옷 고를 때 편하게", rule: "weather_evening_preview", done: false },
      ]),
    },
  });
  await prisma.petActivity.create({
    data: {
      petId: gureum.id, kind: "daydream", spot: "flower_field", emote: "sparkle", thought: "구름이 토끼 같아",
      startedAt: at0655, endsAt: until("08:10"), needsAt: at0655, eventsCheckedAt: at0655,
      hunger: 64, energy: 78, fun: 58, social: 50, historyJson: JSON.stringify(["daydream", "read"]),
    },
  });
  await prisma.petDiaryEntry.createMany({
    data: [
      { petId: kong.id, at: ago(190), kind: "water_plants", text: "콩이가 꽃과 텃밭에 물을 줬어" },
      { petId: kong.id, at: ago(150), kind: "cook", text: "콩이가 보글보글 요리를 했어" },
      { petId: kong.id, at: ago(120), kind: "eat", text: "콩이가 든든하게 밥을 먹었어" },
      { petId: kong.id, at: ago(70), kind: "chat_friend", text: "콩이가 광장 분수에서 별이랑 수다를 떨었어" },
      { petId: kong.id, at: ago(35), kind: "fish", text: "콩이가 부두에서 낚시를 했어" },
      { petId: byeol.id, at: ago(200), kind: "daydream", text: "별이가 꽃밭에서 멍하니 쉬었어" },
      { petId: byeol.id, at: ago(140), kind: "tidy_home", text: "별이가 집을 깨끗이 정리했어" },
      { petId: byeol.id, at: ago(70), kind: "chat_friend", text: "별이가 광장 분수에서 콩이랑 수다를 떨었어" },
      { petId: byeol.id, at: ago(40), kind: "stroll", text: "별이가 동네를 한 바퀴 산책했어" },
      { petId: gureum.id, at: ago(180), kind: "stroll", text: "구름이가 동네를 한 바퀴 산책했어" },
      { petId: gureum.id, at: ago(120), kind: "read", text: "구름이가 책을 읽었어" },
      { petId: gureum.id, at: ago(60), kind: "daydream", text: "구름이가 꽃밭에서 멍하니 쉬었어" },
      { petId: gureum.id, at: ago(20), kind: "tidy_home", text: "구름이가 집을 깨끗이 정리했어" },
    ],
  });

  // v4 lived-in world: collection entries with pet notes, 1 unclaimed gift per pet type,
  // today's deterministic world collectibles, and a 7-day ritual history with 1 shielded day
  // while leaving today at 0 lamps lit so the user can light all 3 live.
  await prisma.collectionEntry.createMany({
    data: [
      {
        userId: demo.id,
        petId: byeol.id,
        kind: "constellation",
        itemKey: "star_dipper",
        rarity: 1,
        count: 2,
        note: "관측대 망원경으로 같이 찾은 첫 별자리야",
        discoveredAt: ago(1600),
      },
      {
        userId: demo.id,
        petId: byeol.id,
        kind: "saju_card",
        itemKey: "element_wood",
        rarity: 1,
        count: 1,
        note: "아침 기운을 읽고 남긴 청목 부적이야",
        discoveredAt: ago(900),
      },
      {
        userId: demo.id,
        petId: kong.id,
        kind: "keepsake",
        itemKey: "shell_chime",
        rarity: 1,
        count: 1,
        note: "해변 산책길에서 콩이가 고운 조개를 골랐어",
        discoveredAt: ago(700),
      },
      {
        userId: demo.id,
        petId: gureum.id,
        kind: "keepsake",
        itemKey: "weather_prism",
        rarity: 2,
        count: 1,
        note: "비 온 뒤 하늘에서 무지개 빛을 유리병에 담아 왔어",
        discoveredAt: ago(300),
      },
    ],
  });

  const yesterdayFoundAt = new Date(`${yesterday}T19:00:00+09:00`);
  const giftExpiresAt = new Date(at0655.getTime() + 2 * 86_400_000);
  await prisma.petGift.createMany({
    data: [
      {
        userId: demo.id,
        petId: byeol.id,
        kind: "constellation",
        itemKey: "star_aurora",
        name: "별숲 오로라 리본",
        note: giftNoteFor("별이", "stargaze", "별숲 오로라 리본"),
        foundDate: yesterday,
        foundAt: yesterdayFoundAt,
        expiresAt: giftExpiresAt,
        claimed: false,
      },
      {
        userId: demo.id,
        petId: kong.id,
        kind: "food",
        itemKey: "herb_basil",
        name: "향긋한 바질 잎",
        note: giftNoteFor("콩이", "garden", "향긋한 바질 잎"),
        foundDate: yesterday,
        foundAt: yesterdayFoundAt,
        expiresAt: giftExpiresAt,
        claimed: false,
      },
      {
        userId: demo.id,
        petId: gureum.id,
        kind: "keepsake",
        itemKey: "starwood_pinecone",
        name: "별숲 황금 솔방울",
        note: giftNoteFor("구름이", "stroll", "별숲 황금 솔방울"),
        foundDate: yesterday,
        foundAt: yesterdayFoundAt,
        expiresAt: giftExpiresAt,
        claimed: false,
      },
    ],
  });

  await listDailyWorldCollectibles(demo.id, at0655);

  await prisma.dailyRitualProgress.createMany({
    data: [
      {
        userId: demo.id,
        date: shiftKstDate(today, -7),
        energyDone: true,
        energyPetId: byeol.id,
        mealDone: true,
        mealPetId: kong.id,
        talkDone: false,
        shielded: false,
      },
      {
        userId: demo.id,
        date: shiftKstDate(today, -6),
        energyDone: true,
        energyPetId: byeol.id,
        mealDone: true,
        mealPetId: kong.id,
        talkDone: true,
        talkPetId: byeol.id,
        shielded: false,
      },
      {
        userId: demo.id,
        date: shiftKstDate(today, -5),
        energyDone: true,
        energyPetId: gureum.id,
        mealDone: true,
        mealPetId: kong.id,
        talkDone: false,
        shielded: false,
      },
      {
        userId: demo.id,
        date: shiftKstDate(today, -4),
        energyDone: false,
        mealDone: false,
        talkDone: false,
        shielded: true,
      },
      {
        userId: demo.id,
        date: shiftKstDate(today, -3),
        energyDone: true,
        energyPetId: byeol.id,
        mealDone: true,
        mealPetId: kong.id,
        talkDone: true,
        talkPetId: gureum.id,
        shielded: false,
      },
      {
        userId: demo.id,
        date: shiftKstDate(today, -2),
        energyDone: true,
        energyPetId: gureum.id,
        mealDone: false,
        talkDone: true,
        talkPetId: kong.id,
        shielded: false,
      },
      {
        userId: demo.id,
        date: shiftKstDate(today, -1),
        energyDone: true,
        energyPetId: byeol.id,
        mealDone: true,
        mealPetId: kong.id,
        talkDone: true,
        talkPetId: byeol.id,
        shielded: false,
      },
    ],
  });
}

async function seedLegacy(): Promise<void> {
  // Clean existing records idempotently in reverse dependency order
  await prisma.cardMatch.deleteMany();
  await prisma.worldCollectible.deleteMany();
  await prisma.petGift.deleteMany();
  await prisma.collectionEntry.deleteMany();
  await prisma.dailyRitualProgress.deleteMany();
  await prisma.guestbookEntry.deleteMany();
  await prisma.chatMessage.deleteMany();
  await prisma.evolutionLog.deleteMany();
  await prisma.pointLog.deleteMany();
  await prisma.placedYardItem.deleteMany();
  await prisma.placedFurniture.deleteMany();
  await prisma.petRoom.deleteMany();
  await prisma.inventoryItem.deleteMany();
  await prisma.lifeReading.deleteMany();
  await prisma.task.deleteMany();
  await prisma.goalPlan.deleteMany();
  await prisma.petMemory.deleteMany();
  await prisma.pet.deleteMany();
  await prisma.friendship.deleteMany();
  await prisma.user.deleteMany();

  // 1. Create Users
  const demo = await prisma.user.create({
    data: {
      nickname: "demo",
      birthYear: 1998,
      birthDate: "1998-05-14",
      birthHour: 10,
      points: 500,
      clovers: 3,
      villageName: "별숲",
      // joined 10 days ago: the growing village (villageGrowth.ts) opens at level 3 with level 4 still to reach
      createdAt: new Date(Date.now() - 10 * 86_400_000),
    },
  });

  const jisu = await prisma.user.create({
    data: {
      nickname: "jisu",
      birthYear: 1999,
      birthDate: "1999-09-21",
      birthHour: 14,
      points: 350,
    },
  });

  const minsu = await prisma.user.create({
    data: {
      nickname: "minsu",
      birthYear: 1997,
      birthDate: "1997-03-08",
      birthHour: 22,
      points: 420,
    },
  });

  // 2. Demo Pet 1: 공부 여우 루미 (XP 195 / Lv.4 — 1 task triggers Form II evolution at 200 XP!)
  const lumi = await prisma.pet.create({
    data: {
      userId: demo.id,
      track: "goal",
      category: "study",
      name: "공부 여우 루미",
      species: "fox",
      formStage: 1,
      rarity: "common",
      archetype: "집중 탐구자",
      genomeJson: makeGenome({
        species: "fox",
        formStage: 1,
        rarity: "common",
        archetype: "집중 탐구자",
        traits: {
          headGear: "none",
          tailBack: "tail_1",
          auraWing: "none",
          eyes: "sharp",
          effect: "spark",
        },
      }),
      wearablesJson: makeWearables({ head: null, face: null, back: null }),
      xp: 195,
      level: 4,
      streak: 4,
      mood: "focused",
      room: {
        create: {
          themeId: "theme_study",
          furniture: {
            create: [
              { itemId: "desk_oak", x: 2, y: 1, rotation: 0 },
              { itemId: "lamp_desk", x: 1, y: 1, rotation: 0 },
              { itemId: "bookshelf_tall", x: 5, y: 1, rotation: 0 },
            ],
          },
        },
      },
    },
  });

  const lumiPlan = await prisma.goalPlan.create({
    data: {
      petId: lumi.id,
      goalTitle: "토익 900 달성 스터디 플랜",
      status: "active",
      answersJson: JSON.stringify({
        duration: "8주",
        currentLevel: "780점대",
        weeklyHours: "주 10시간",
      }),
      planJson: JSON.stringify({
        phases: [
          { phase: 1, title: "핵심 문법 & 파트5 속도전" },
          { phase: 2, title: "실전 모의고사 & 오답 루프" },
        ],
      }),
    },
  });

  const now = new Date();
  const yesterday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 1,
    20,
    0,
    0
  );
  await prisma.task.createMany({
    data: [
      {
        petId: lumi.id,
        planId: lumiPlan.id,
        title: "문법 핵심 포인트 20개 복습하기",
        phase: 1,
        dueDate: yesterday,
        difficulty: 1,
        points: 10,
        status: "done",
        completedAt: yesterday,
      },
      {
        petId: lumi.id,
        planId: lumiPlan.id,
        title: "파트5 실전 문제 30문항 풀고 오답 정리하기",
        phase: 1,
        dueDate: now,
        difficulty: 2,
        points: 20,
        status: "todo",
      },
      {
        petId: lumi.id,
        planId: lumiPlan.id,
        title: "핵심 빈출 어휘 40단어 회독하기",
        phase: 1,
        dueDate: now,
        difficulty: 1,
        points: 10,
        status: "todo",
      },
      {
        petId: lumi.id,
        planId: lumiPlan.id,
        title: "리스닝 파트3 쉐도잉 2세트 연습",
        phase: 2,
        dueDate: new Date(now.getTime() + 86400000),
        difficulty: 1,
        points: 10,
        status: "todo",
      },
    ],
  });

  await prisma.petMemory.create({
    data: {
      petId: lumi.id,
      key: "study_rhythm",
      content: "저녁 9시 이후 조용한 스터디에서 어휘 집중력이 가장 높음",
      importance: 2,
    },
  });

  // 3. Demo Pet 2: 다이어트 시바 탄이 (Form II, rare)
  const tani = await prisma.pet.create({
    data: {
      userId: demo.id,
      track: "goal",
      category: "diet",
      name: "다이어트 시바 탄이",
      species: "shiba",
      formStage: 2,
      rarity: "rare",
      archetype: "꾸준한 러너",
      genomeJson: makeGenome({
        species: "shiba",
        formStage: 2,
        rarity: "rare",
        paletteId: "amber",
        archetype: "꾸준한 러너",
        traits: {
          headGear: "band_1",
          tailBack: "tail_2",
          auraWing: "none",
          eyes: "bright",
          effect: "ember",
        },
      }),
      wearablesJson: makeWearables(),
      xp: 260,
      level: 6,
      streak: 6,
      mood: "energetic",
      room: {
        create: {
          themeId: "theme_gym",
          furniture: {
            create: [
              { itemId: "dumbbell_rack", x: 1, y: 1, rotation: 0 },
              { itemId: "yoga_mat", x: 3, y: 3, rotation: 0 },
              { itemId: "water_station", x: 6, y: 1, rotation: 0 },
            ],
          },
        },
      },
    },
  });

  const taniPlan = await prisma.goalPlan.create({
    data: {
      petId: tani.id,
      goalTitle: "건강한 체력 루틴 & 수분 습관",
      status: "active",
    },
  });

  await prisma.task.createMany({
    data: [
      {
        petId: tani.id,
        planId: taniPlan.id,
        title: "아침 가벼운 스트레칭 15분 완료하기",
        phase: 1,
        dueDate: yesterday,
        difficulty: 1,
        points: 10,
        status: "done",
        completedAt: yesterday,
      },
      {
        petId: tani.id,
        planId: taniPlan.id,
        title: "저녁 식사 후 30분 빠르게 걷기",
        phase: 1,
        dueDate: now,
        difficulty: 2,
        points: 20,
        status: "todo",
      },
      {
        petId: tani.id,
        planId: taniPlan.id,
        title: "물 1.5L 이상 마시고 컨디션 체크하기",
        phase: 1,
        dueDate: now,
        difficulty: 1,
        points: 10,
        status: "todo",
      },
    ],
  });

  await prisma.evolutionLog.create({
    data: {
      petId: tani.id,
      fromStage: 1,
      toStage: 2,
      rarity: "rare",
      archetype: "꾸준한 러너",
      genomeJson: tani.genomeJson,
      reason: "Lv.5 달성 및 6일 연속 루틴 스트릭",
    },
  });

  // 4. Demo Pet 3: 사주 별정령 아라 (Life Track)
  const ara = await prisma.pet.create({
    data: {
      userId: demo.id,
      track: "life",
      category: "saju",
      name: "사주 별정령 아라",
      species: "spirit",
      formStage: 1,
      rarity: "common",
      archetype: "별빛 관찰자",
      genomeJson: makeGenome({
        species: "spirit",
        formStage: 1,
        rarity: "common",
        paletteId: "starlight",
        archetype: "별빛 관찰자",
        traits: {
          headGear: "halo_1",
          tailBack: "ribbon_1",
          auraWing: "orb_1",
          eyes: "mystic",
          effect: "starlight",
        },
      }),
      wearablesJson: makeWearables(),
      xp: 60,
      level: 2,
      mood: "serene",
      room: {
        create: {
          themeId: "theme_observatory",
          furniture: {
            create: [
              { itemId: "crystal_orb", x: 3, y: 1, rotation: 0 },
              { itemId: "lantern_paper", x: 1, y: 1, rotation: 0 },
            ],
          },
        },
      },
    },
  });

  const demoSaju = computeFourPillars("1998-05-14", 10);
  const demoDailyFortune = computeDailyFortune(demoSaju);

  await prisma.lifeReading.create({
    data: {
      petId: ara.id,
      kind: "saju",
      sajuJson: JSON.stringify({
        saju: demoSaju,
        targetSaju: null,
        compatibility: null,
        dailyFortune: demoDailyFortune,
        report: {
          headline: `${demoSaju.dayMasterProfile.title} · ${STRENGTH_EASY_LABELS[demoSaju.strength.band]}`,
          sections: [
            {
              title: "타고난 성향 · 에너지 스타일",
              badge: `${demoSaju.dayPillar} · ${STRENGTH_EASY_LABELS[demoSaju.strength.band]}`,
              body: `${demoSaju.dayMasterProfile.description} ${demoSaju.strength.summary}`,
            },
            {
              title: "오늘의 운세 · 추천 행동",
              badge: demoDailyFortune.theme,
              body: demoDailyFortune.advice,
            },
          ],
        },
      }),
      summaryText:
        `${demoSaju.dayPillar} 기운을 지닌 '${demoSaju.dayMasterProfile.title}' 타입으로, ${ELEMENT_TRAIT_HINTS[demoSaju.dominant]}(${ELEMENT_EASY_LABELS[demoSaju.dominant]}) 강점이 돋보여요. ${ELEMENT_ACTION_TIPS[demoSaju.yongshin]} 같은 루틴을 더하면 균형이 살아납니다.`,
      rewarded: false,
    },
  });

  // 5. Demo Pet 4: 여행 드래곤 카이 (Goal Track, travel)
  const kai = await prisma.pet.create({
    data: {
      userId: demo.id,
      track: "goal",
      category: "travel",
      name: "여행 드래곤 카이",
      species: "dragon",
      formStage: 1,
      rarity: "common",
      archetype: "지평선 개척자",
      genomeJson: makeGenome({
        species: "dragon",
        formStage: 1,
        rarity: "common",
        paletteId: "teal",
        archetype: "지평선 개척자",
        traits: {
          headGear: "horn_1",
          tailBack: "tail_1",
          auraWing: "wing_1",
          eyes: "bright",
          effect: "breeze",
        },
      }),
      wearablesJson: makeWearables(),
      xp: 90,
      level: 2,
      streak: 2,
      mood: "curious",
      room: {
        create: {
          themeId: "theme_rooftop",
          furniture: {
            create: [
              { itemId: "camp_chair", x: 2, y: 2, rotation: 90 },
              { itemId: "globe_antique", x: 5, y: 1, rotation: 0 },
              { itemId: "coffee_machine", x: 1, y: 1, rotation: 0 },
            ],
          },
        },
      },
    },
  });

  const kaiPlan = await prisma.goalPlan.create({
    data: {
      petId: kai.id,
      goalTitle: "가을 제주 도보 여행 루트 완성하기",
      status: "active",
    },
  });

  await prisma.task.createMany({
    data: [
      {
        petId: kai.id,
        planId: kaiPlan.id,
        title: "제주 도보 코스 지도 북마크 정리하기",
        phase: 1,
        dueDate: yesterday,
        difficulty: 1,
        points: 10,
        status: "done",
        completedAt: yesterday,
      },
      {
        petId: kai.id,
        planId: kaiPlan.id,
        title: "방문하고 싶은 로컬 서점 & 카페 3곳 리스트업",
        phase: 1,
        dueDate: now,
        difficulty: 1,
        points: 10,
        status: "todo",
      },
      {
        petId: kai.id,
        planId: kaiPlan.id,
        title: "2박 3일 교통편 및 숙소 후보 비교표 만들기",
        phase: 1,
        dueDate: new Date(now.getTime() + 86400000),
        difficulty: 2,
        points: 20,
        status: "todo",
      },
    ],
  });

  await prisma.user.update({
    where: { id: demo.id },
    data: { activePetId: lumi.id },
  });

  // Demo inventory (4 unlocked themes + placed starter furniture + 1 spare wearable)
  await prisma.inventoryItem.createMany({
    data: [
      { userId: demo.id, itemId: "theme_study", type: "room_theme", quantity: 1 },
      { userId: demo.id, itemId: "theme_gym", type: "room_theme", quantity: 1 },
      { userId: demo.id, itemId: "theme_observatory", type: "room_theme", quantity: 1 },
      { userId: demo.id, itemId: "theme_rooftop", type: "room_theme", quantity: 1 },
      { userId: demo.id, itemId: "desk_oak", type: "furniture", quantity: 1 },
      { userId: demo.id, itemId: "lamp_desk", type: "furniture", quantity: 1 },
      { userId: demo.id, itemId: "bookshelf_tall", type: "furniture", quantity: 1 },
      { userId: demo.id, itemId: "dumbbell_rack", type: "furniture", quantity: 1 },
      { userId: demo.id, itemId: "yoga_mat", type: "furniture", quantity: 1 },
      { userId: demo.id, itemId: "water_station", type: "furniture", quantity: 1 },
      { userId: demo.id, itemId: "crystal_orb", type: "furniture", quantity: 1 },
      { userId: demo.id, itemId: "lantern_paper", type: "furniture", quantity: 1 },
      { userId: demo.id, itemId: "camp_chair", type: "furniture", quantity: 1 },
      { userId: demo.id, itemId: "globe_antique", type: "furniture", quantity: 1 },
      { userId: demo.id, itemId: "coffee_machine", type: "furniture", quantity: 1 },
      { userId: demo.id, itemId: "hat_beret", type: "wearable", quantity: 1 },
    ],
  });

  // 6. Friend 1: jisu
  const mocha = await prisma.pet.create({
    data: {
      userId: jisu.id,
      track: "goal",
      category: "cert",
      name: "자격증 고양이 모카",
      species: "cat",
      formStage: 2,
      rarity: "rare",
      archetype: "꼼꼼 인증러",
      genomeJson: makeGenome({
        species: "cat",
        formStage: 2,
        rarity: "rare",
        paletteId: "cream",
        archetype: "꼼꼼 인증러",
        traits: {
          headGear: "ear_tuft",
          tailBack: "tail_2",
          auraWing: "none",
          eyes: "gentle",
          effect: "spark",
        },
      }),
      wearablesJson: makeWearables({
        head: "hat_beret",
        face: "glasses_round",
        back: null,
      }),
      xp: 240,
      level: 5,
      streak: 5,
      mood: "happy",
      room: {
        create: {
          themeId: "theme_teahouse",
          furniture: {
            create: [
              { itemId: "tea_table", x: 3, y: 3, rotation: 0 },
              { itemId: "folding_screen", x: 2, y: 0, rotation: 0 },
              { itemId: "lantern_paper", x: 1, y: 1, rotation: 0 },
              { itemId: "plant_monstera", x: 6, y: 2, rotation: 0 },
            ],
          },
        },
      },
    },
  });

  await prisma.user.update({
    where: { id: jisu.id },
    data: { activePetId: mocha.id },
  });

  await prisma.task.create({
    data: {
      petId: mocha.id,
      title: "자격증 핵심 기출 1회분 복습하기",
      phase: 1,
      dueDate: yesterday,
      difficulty: 1,
      points: 10,
      status: "done",
      completedAt: yesterday,
    },
  });

  await prisma.inventoryItem.createMany({
    data: [
      { userId: jisu.id, itemId: "theme_teahouse", type: "room_theme", quantity: 1 },
      { userId: jisu.id, itemId: "tea_table", type: "furniture", quantity: 1 },
      { userId: jisu.id, itemId: "folding_screen", type: "furniture", quantity: 1 },
      { userId: jisu.id, itemId: "lantern_paper", type: "furniture", quantity: 1 },
      { userId: jisu.id, itemId: "plant_monstera", type: "furniture", quantity: 1 },
      { userId: jisu.id, itemId: "hat_beret", type: "wearable", quantity: 1 },
      { userId: jisu.id, itemId: "glasses_round", type: "wearable", quantity: 1 },
    ],
  });

  // 7. Friend 2: minsu
  const noah = await prisma.pet.create({
    data: {
      userId: minsu.id,
      track: "life",
      category: "compat",
      name: "밤부엉이 노아",
      species: "owl",
      formStage: 3,
      rarity: "epic",
      archetype: "야행성 집중가",
      genomeJson: makeGenome({
        species: "owl",
        formStage: 3,
        rarity: "epic",
        paletteId: "midnight",
        archetype: "야행성 집중가",
        traits: {
          headGear: "horn_2",
          tailBack: "tail_3",
          auraWing: "wing_3",
          eyes: "mystic",
          effect: "constellation",
        },
      }),
      wearablesJson: makeWearables({
        head: "hat_crown",
        face: null,
        back: "cape_star",
      }),
      xp: 480,
      level: 10,
      streak: 12,
      mood: "calm",
      room: {
        create: {
          themeId: "theme_observatory",
          furniture: {
            create: [
              { itemId: "desk_oak", x: 2, y: 1, rotation: 0 },
              { itemId: "bookshelf_tall", x: 5, y: 1, rotation: 0 },
              { itemId: "crystal_orb", x: 4, y: 4, rotation: 0 },
              { itemId: "neon_sign", x: 1, y: 0, rotation: 0 },
            ],
          },
        },
      },
    },
  });

  await prisma.user.update({
    where: { id: minsu.id },
    data: { activePetId: noah.id },
  });

  await prisma.inventoryItem.createMany({
    data: [
      { userId: minsu.id, itemId: "theme_observatory", type: "room_theme", quantity: 1 },
      { userId: minsu.id, itemId: "desk_oak", type: "furniture", quantity: 1 },
      { userId: minsu.id, itemId: "bookshelf_tall", type: "furniture", quantity: 1 },
      { userId: minsu.id, itemId: "crystal_orb", type: "furniture", quantity: 1 },
      { userId: minsu.id, itemId: "neon_sign", type: "furniture", quantity: 1 },
      { userId: minsu.id, itemId: "hat_crown", type: "wearable", quantity: 1 },
      { userId: minsu.id, itemId: "cape_star", type: "wearable", quantity: 1 },
    ],
  });

  // 8. Mutual friendships
  await prisma.friendship.createMany({
    data: [
      { userId: demo.id, friendId: jisu.id },
      { userId: jisu.id, friendId: demo.id },
      { userId: demo.id, friendId: minsu.id },
      { userId: minsu.id, friendId: demo.id },
      { userId: jisu.id, friendId: minsu.id },
      { userId: minsu.id, friendId: jisu.id },
    ],
  });

  // 9. Sample Guestbook entries
  await prisma.guestbookEntry.createMany({
    data: [
      {
        targetUserId: demo.id,
        petId: lumi.id,
        authorNickname: "jisu",
        content: "루미 서재 조명 분위기 너무 따뜻하다! 곧 Form II 진화 기대할게!",
      },
      {
        targetUserId: jisu.id,
        petId: mocha.id,
        authorNickname: "demo",
        content: "모카 베레모랑 동글이 안경 찰떡이야! 다실 인테리어도 멋져.",
      },
      {
        targetUserId: minsu.id,
        petId: noah.id,
        authorNickname: "demo",
        content: "노아 3단계 에픽 날개랑 별자리 망토 부럽다... 천문대 야경 최고!",
      },
    ],
  });
}

const isDirectRun =
  !process.env.VITEST &&
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]).endsWith(`${path.sep}seed.ts`);

if (isDirectRun) {
  seedDatabase({ variant: process.env.SEED_VARIANT === "legacy" ? "legacy" : "v3" })
    .then(async () => {
      await prisma.$disconnect();
      console.log("Seed completed: demo, jisu, minsu");
    })
    .catch(async (err) => {
      console.error("Seed failed:", err);
      await prisma.$disconnect();
      process.exit(1);
    });
}
