import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const pushCalls: { userId: number; payload: { url: string; title: string; body: string; tag: string } }[] = [];
vi.mock("@/lib/push/send", () => ({
  sendPushToUser: vi.fn(async (userId: number, payload: { url: string; title: string; body: string; tag: string }) => {
    pushCalls.push({ userId, payload });
    return { sent: 1, removed: 0 };
  }),
}));

import { prisma, resetDb } from "../helpers/db";
import { evaluatePet, runLifeTick, updateLifeState } from "@/lib/life/engine";
import { kstDateKey, setDevClock, now } from "@/lib/life/clock";
import { nextMood } from "@/lib/life/state";
import { routineSlotAt, locationFor } from "@/lib/life/routine";
import { SAFETY_CHECKIN_COPY } from "@/lib/life/rules";

const RULES_ONLY = { useLlm: false } as const;
const DAY = "2026-12-05";
const at = (hhmm: string, date = DAY) => new Date(`${date}T${hhmm}:00+09:00`);

const GENOME = JSON.stringify({
  species: "spirit",
  formStage: 1,
  paletteId: "default",
  rarity: "common",
  traits: { headGear: "none", tailBack: "tail_1", auraWing: "none", eyes: "default", effect: "none" },
  archetype: "균형 잡힌 동반자",
});

let seq = 0;
async function makeUser(opts: { createdAt?: Date; birthYear?: number } = {}) {
  seq += 1;
  return prisma.user.create({
    data: {
      nickname: `life${seq}`,
      birthYear: opts.birthYear ?? 2000,
      birthDate: "2000-03-15",
      birthHour: 9,
      createdAt: opts.createdAt ?? at("00:01"),
    },
  });
}

async function makePet(userId: number, category: "saju" | "meal" | "study", name = "펫") {
  const pet = await prisma.pet.create({
    data: {
      userId,
      track: category === "saju" ? "life" : "goal",
      category,
      name,
      species: category === "meal" ? "panda" : "spirit",
      genomeJson: GENOME,
      createdAt: at("00:01"),
    },
  });
  if (category === "meal") {
    await prisma.mealProfile.create({
      data: { petId: pet.id, sex: "F", heightCm: 165, weightKg: 55, activity: 2, mode: "balance" },
    });
  }
  return pet;
}

async function proactive(petId: number) {
  return prisma.chatMessage.findMany({ where: { petId, isProactive: true }, orderBy: { id: "asc" } });
}

beforeAll(async () => {
  await resetDb();
});

beforeEach(async () => {
  await resetDb();
  pushCalls.length = 0;
  setDevClock(null);
});

describe("routine", () => {
  it("maps KST slots to village locations", () => {
    expect(routineSlotAt("saju", at("22:00"))).toBe("evening");
    expect(locationFor("saju", "evening")).toBe("observatory");
    expect(routineSlotAt("meal", at("12:30"))).toBe("meal");
    expect(locationFor("meal", "meal")).toBe("kitchen");
    expect(routineSlotAt("meal", at("03:00"))).toBe("sleep");
    expect(locationFor("meal", "morning")).toBe("garden");
    expect(locationFor("saju", "rest")).toBe("plaza");
  });
});

describe("life engine rules (LLM off)", () => {
  it("saju_morning_reading_fires_once_between_7_and_10", async () => {
    const user = await makeUser();
    const pet = await makePet(user.id, "saju", "별이");
    expect((await evaluatePet(pet.id, at("06:50"), RULES_ONLY))?.messageId ?? null).toBeNull();
    const d = await evaluatePet(pet.id, at("07:30"), RULES_ONLY);
    expect(d?.tool).toBe("send_saju_card");
    expect(d?.source).toBe("rules");
    await evaluatePet(pet.id, at("08:15"), RULES_ONLY);
    await evaluatePet(pet.id, at("09:59"), RULES_ONLY);
    const msgs = await proactive(pet.id);
    expect(msgs).toHaveLength(1);
    expect(msgs[0].agentReason).toBeTruthy();
    expect(msgs[0].factBadge).toBe("오늘의 기운");
  });

  it("meal_lunch_nudge_at_1330_without_lunch_log and not when lunch exists", async () => {
    const user = await makeUser();
    const pet = await makePet(user.id, "meal", "콩이");
    expect((await evaluatePet(pet.id, at("13:20"), RULES_ONLY))?.messageId ?? null).toBeNull();
    const d = await evaluatePet(pet.id, at("13:40"), RULES_ONLY);
    expect(d?.tool).toBe("request_photo");
    const msgs = await proactive(pet.id);
    expect(msgs).toHaveLength(1);
    expect(msgs[0].content).toContain("점심");

    const user2 = await makeUser();
    const pet2 = await makePet(user2.id, "meal", "밥이");
    await prisma.mealLog.create({ data: { petId: pet2.id, date: DAY, slot: "lunch", createdAt: at("12:30") } });
    await evaluatePet(pet2.id, at("13:40"), RULES_ONLY);
    expect(await proactive(pet2.id)).toHaveLength(0);
  });

  it("water_nudge_at_15_under_30_percent", async () => {
    const user = await makeUser();
    const pet = await makePet(user.id, "meal");
    await prisma.mealLog.create({ data: { petId: pet.id, date: DAY, slot: "lunch", createdAt: at("12:30") } });
    const d = await evaluatePet(pet.id, at("15:10"), RULES_ONLY);
    expect(d?.tool).toBe("send_message");
    expect((await proactive(pet.id))[0].content).toContain("물");

    const pet2 = await makePet((await makeUser()).id, "meal");
    await prisma.mealLog.create({ data: { petId: pet2.id, date: DAY, slot: "lunch", createdAt: at("12:30") } });
    await prisma.waterLog.create({ data: { petId: pet2.id, date: DAY, ml: 1500, source: "tap", createdAt: at("14:00") } });
    await evaluatePet(pet2.id, at("15:10"), RULES_ONLY);
    expect(await proactive(pet2.id)).toHaveLength(0);
  });

  it("memory_event_today_cheers_once", async () => {
    const user = await makeUser();
    const pet = await makePet(user.id, "study");
    await prisma.petMemory.create({ data: { petId: pet.id, key: "exam", content: `${DAY}(토) 중간고사`, importance: 3 } });
    await evaluatePet(pet.id, at("09:00"), RULES_ONLY);
    await evaluatePet(pet.id, at("09:40"), RULES_ONLY);
    await evaluatePet(pet.id, at("15:00"), RULES_ONLY);
    const msgs = await proactive(pet.id);
    expect(msgs).toHaveLength(1);
    expect(msgs[0].content).toContain("중간고사");
  });

  it("three_day_absence_hello_no_guilt_words", async () => {
    const user = await makeUser({ createdAt: at("10:00", "2026-12-01") });
    const pet = await makePet(user.id, "study");
    const d = await evaluatePet(pet.id, at("11:00"), RULES_ONLY);
    expect(d?.messageId).toBeTruthy();
    const [msg] = await proactive(pet.id);
    expect(msg.content).not.toMatch(/왜|실망|벌/);
    // not again within 3 days
    await evaluatePet(pet.id, at("11:00", "2026-12-06"), RULES_ONLY);
    expect(await proactive(pet.id)).toHaveLength(1);
  });

  it("caps_pet_4_user_6_per_kst_day", async () => {
    const user = await makeUser();
    const pet = await makePet(user.id, "meal");
    await prisma.petLifeState.create({ data: { petId: pet.id, contactsDate: DAY, contactsToday: 4 } });
    await evaluatePet(pet.id, at("13:40"), RULES_ONLY);
    expect(await proactive(pet.id)).toHaveLength(0);

    const user2 = await makeUser();
    const a = await makePet(user2.id, "saju");
    const b = await makePet(user2.id, "saju");
    const c = await makePet(user2.id, "meal");
    await prisma.petLifeState.create({ data: { petId: a.id, contactsDate: DAY, contactsToday: 3 } });
    await prisma.petLifeState.create({ data: { petId: b.id, contactsDate: DAY, contactsToday: 3 } });
    await evaluatePet(c.id, at("13:40"), RULES_ONLY);
    expect(await proactive(c.id)).toHaveLength(0);

    // a stale date does not count: next KST day the pet may contact again
    await evaluatePet(pet.id, at("13:40", "2026-12-06"), RULES_ONLY);
    expect(await proactive(pet.id)).toHaveLength(1);
  });

  it("no_push_between_23_and_07_but_message_saved", async () => {
    const user = await makeUser();
    const night = await makePet(user.id, "saju");
    await evaluatePet(night.id, at("23:30"), RULES_ONLY);
    expect(await proactive(night.id)).toHaveLength(1);
    expect(pushCalls).toHaveLength(0);

    const user2 = await makeUser();
    const evening = await makePet(user2.id, "saju");
    await evaluatePet(evening.id, at("21:30"), RULES_ONLY);
    expect(pushCalls).toHaveLength(1);
    expect(pushCalls[0].payload.url).toBe(`/inbox/${evening.id}`);
    expect(pushCalls[0].userId).toBe(user2.id);
  });

  it("does_not_refire_same_rule_same_kst_date_after_clock_jump", async () => {
    const user = await makeUser();
    const pet = await makePet(user.id, "meal");
    await prisma.waterLog.create({ data: { petId: pet.id, date: DAY, ml: 1500, source: "tap", createdAt: at("09:00") } });
    await evaluatePet(pet.id, at("13:40"), RULES_ONLY);
    await evaluatePet(pet.id, at("16:00"), RULES_ONLY);
    await evaluatePet(pet.id, at("13:35"), RULES_ONLY); // clock jumps backwards
    await evaluatePet(pet.id, at("14:10"), RULES_ONLY);
    expect(await proactive(pet.id)).toHaveLength(1);
    const state = await prisma.petLifeState.findUniqueOrThrow({ where: { petId: pet.id } });
    expect(state.contactsToday).toBe(1);

    // next KST day the counter resets and the rule may fire again
    await evaluatePet(pet.id, at("13:40", "2026-12-06"), RULES_ONLY);
    const after = await prisma.petLifeState.findUniqueOrThrow({ where: { petId: pet.id } });
    expect(after.contactsDate).toBe("2026-12-06");
    expect(after.contactsToday).toBe(1);
    expect(await proactive(pet.id)).toHaveLength(2);
  });

  it("risk_signal_forces_safety_copy", async () => {
    const user = await makeUser();
    const pet = await makePet(user.id, "meal");
    await prisma.mealSignal.create({ data: { petId: pet.id, date: DAY, level: "alert" } });
    await evaluatePet(pet.id, at("13:40"), RULES_ONLY);
    await evaluatePet(pet.id, at("15:30"), RULES_ONLY);
    const msgs = await proactive(pet.id);
    expect(msgs).toHaveLength(1);
    expect(msgs[0].content).toBe(SAFETY_CHECKIN_COPY);
    expect(msgs[0].factBadge).toBe("안전 안내");
  });

  it("runLifeTick evaluates all pets and counts contacts", async () => {
    const user = await makeUser();
    await makePet(user.id, "meal");
    await makePet(user.id, "saju");
    expect(await runLifeTick(at("13:40"), RULES_ONLY)).toBe(1);
  });
});

describe("mood", () => {
  it("pure step: +8 per record, -2 per 6 h idle, floor 10", () => {
    expect(nextMood(70, 1, 0)).toBe(78);
    expect(nextMood(70, 0, 2)).toBe(66);
    expect(nextMood(12, 0, 5)).toBe(10);
    expect(nextMood(98, 2, 0)).toBe(100);
  });

  it("meal log raises mood; long idle lowers it; clock going back changes nothing", async () => {
    const user = await makeUser();
    const pet = await makePet(user.id, "meal");
    await updateLifeState(pet.id, at("08:00"));
    const s0 = await prisma.petLifeState.findUniqueOrThrow({ where: { petId: pet.id } });
    await prisma.mealLog.create({ data: { petId: pet.id, date: DAY, slot: "breakfast", createdAt: at("08:30") } });
    await updateLifeState(pet.id, at("09:00"));
    const s1 = await prisma.petLifeState.findUniqueOrThrow({ where: { petId: pet.id } });
    expect(s1.mood).toBe(Math.min(100, s0.mood + 8));
    await updateLifeState(pet.id, at("08:45")); // backwards
    expect((await prisma.petLifeState.findUniqueOrThrow({ where: { petId: pet.id } })).mood).toBe(s1.mood);
    await updateLifeState(pet.id, at("21:00")); // 12.5 h idle → −4
    expect((await prisma.petLifeState.findUniqueOrThrow({ where: { petId: pet.id } })).mood).toBe(s1.mood - 4);
  });
});

describe("dev clock", () => {
  it("keeps ticking from the override and uses KST dates", () => {
    setDevClock(at("13:30"));
    expect(kstDateKey(now())).toBe(DAY);
    expect(Math.abs(now().getTime() - at("13:30").getTime())).toBeLessThan(1000);
    setDevClock(null);
  });
});
