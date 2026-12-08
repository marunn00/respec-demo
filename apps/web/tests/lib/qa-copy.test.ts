import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma, resetDb } from "../helpers/db";
import { agendaTextOk, dropPastItems, normalizeAgenda } from "@/lib/life/agent/plan";
import { checkPetText } from "@/lib/life/agent/policy";
import { RULE_REASONS, warmReason, collectTriggers } from "@/lib/life/rules";
import type { Observation } from "@/lib/life/agent/observe";
import { getLifeStateDto } from "@/lib/life/engine";
import { setDevClock } from "@/lib/life/clock";
import { runMealDialogueTurn, saidAmount } from "@/lib/meal/dialogue";

function obs(over: Partial<Observation> = {}): Observation {
  const o = {
    petId: 1, userId: 1, nickname: "예별", petName: "콩이", category: "meal", track: "goal", species: "panda",
    archetype: "", minor: false, at: "2026-12-05T11:35:00.000Z", date: "2026-12-05", hhmm: "20:35",
    minutes: 20 * 60 + 35, slot: "evening", quiet: false, mood: 70, energy: 70, contactsToday: 0,
    userContactsToday: 0, caps: { pet: 4, user: 6 }, fired: {}, mutedIntents: {}, lastContactAt: null,
    lastAction: null, meal: null, saju: null, memories: [], reflections: [], todayMemories: [],
    recentMessages: [], followups: [], agenda: null, lastSeenAt: null, daysAway: 0, newUserMessage: null,
    triggers: [], ...over,
  } as Observation;
  o.triggers = collectTriggers(o);
  return o;
}

describe("agenda copy (QA P1-6)", () => {
  it("rejects machine-translated, honorific, 'user', number and species-wrong items", () => {
    expect(agendaTextOk("사용자의 기분 상태를 체크하고 대화해요", "", "spirit")).toBe(false);
    expect(agendaTextOk("숙면 도와드리기", "숙면을 취하실 수 있도록", "spirit")).toBe(false);
    expect(agendaTextOk("꼬리 흔들기", "기분 좋게", "panda")).toBe(false);
    expect(agendaTextOk("꼬리 흔들기", "기분 좋게", "shiba")).toBe(true);
    expect(agendaTextOk("물 2잔 권하기", "", "panda")).toBe(false);
    expect(agendaTextOk("별 보러 가기", "오늘 하늘이 맑대", "spirit")).toBe(true);
  });

  it("drops items whose time already passed, at creation and from LLM output", () => {
    const items = [
      { at: "07:00", intent: "아침 인사", why: "", rule: null, done: false },
      { at: "20:20", intent: "밥 얘기", why: "", rule: null, done: false },
      { at: "21:30", intent: "하루 물어보기", why: "", rule: null, done: false },
    ];
    expect(dropPastItems(items, 20 * 60 + 35).map((i) => i.at)).toEqual(["20:20", "21:30"]);
    const out = normalizeAgenda(
      { items: [{ at: "07:00", intent: "아침 인사하기", why: "좋은 하루 되라고" }, { at: "21:00", intent: "별 보러 가기", why: "오늘 하늘이 맑대" }] },
      obs({ species: "spirit", category: "saju" })
    );
    expect(out.map((i) => i.at)).toEqual(["21:00"]);
  });

  it("life-state marks overdue unexecuted items missed without claiming completion", async () => {
    await resetDb();
    const u = await prisma.user.create({ data: { nickname: "agd", birthYear: 2000 } });
    const p = await prisma.pet.create({ data: { userId: u.id, track: "goal", category: "meal", name: "콩이", species: "panda", genomeJson: "{}" } });
    await prisma.petAgenda.create({
      data: {
        petId: p.id, date: "2026-12-05",
        itemsJson: JSON.stringify([
          { at: "08:00", intent: "아침 챙기기", why: "", rule: null, done: false },
          { at: "15:00", intent: "물 마시기", why: "", rule: null, done: false },
        ]),
      },
    });
    const dto = await getLifeStateDto(u.id, p.id, new Date("2026-12-05T13:30:00+09:00"));
    expect(dto.agenda!.map((a) => a.done)).toEqual([false, false]);
    expect(dto.agenda!.map((a) => a.status)).toEqual(["missed", "planned"]);
  });
});

describe("warm, blame-free, number-free copy (QA P1-12/P1-14/P1-15)", () => {
  it("replaces internal or blaming reasons", () => {
    expect(warmReason("15시인데 물이 목표의 30% 미만", { rule: "water_nudge", kind: "rule" })).toBe(RULE_REASONS.water_nudge);
    expect(warmReason("점심 기록이 없어서", { rule: "meal_lunch_nudge", kind: "rule" })).toBe(RULE_REASONS.meal_lunch_nudge);
    expect(warmReason("오늘 하늘이 예뻐서", null)).toBe("오늘 하늘이 예뻐서");
    for (const r of Object.values(RULE_REASONS)) expect(r).not.toMatch(/\d|미달|미만|없어서/);
  });

  it("bubbles: no numbers, no '응!' opener, no doubled words, 반말", () => {
    const o = obs();
    expect(checkPetText("물 2잔 마시자", o, null)).toMatchObject({ ok: false, reason: "numbers_in_bubble" });
    expect(checkPetText("응! 오늘은 같이 정리해 볼까?", o, null)).toEqual({ ok: true, text: "오늘은 같이 정리해 볼까?" });
    expect(checkPetText("오늘은 우선 우선순위만 같이 추려 볼까?", o, null).ok).toBe(false);
    expect(checkPetText("물 한 잔 마셔 보세요.", o, null)).toEqual({ ok: true, text: "물 한 잔 마셔 봐." });
  });

  it("meal draft never invents an amount the user didn't say", async () => {
    expect(saidAmount("점심에 김치찌개 먹었어")).toBe(false);
    expect(saidAmount("김치찌개 두 그릇 먹었어")).toBe(true);
    expect(saidAmount("라면 반만 먹었어")).toBe(true);
    await resetDb();
    const u = await prisma.user.create({ data: { nickname: "mealq", birthYear: 2000 } });
    const p = await prisma.pet.create({ data: { userId: u.id, track: "goal", category: "meal", name: "콩이", species: "panda", genomeJson: "{}" } });
    await prisma.mealProfile.create({ data: { petId: p.id, sex: "F", heightCm: 160, activity: 2 } });
    const turn = await runMealDialogueTurn({
      userId: u.id, petId: p.id, message: "점심에 공기밥 먹었어",
      config: { sparkApiKey: "", skipLocal: true, skipOllama: true },
    });
    expect(turn?.intent).toBe("meal_draft");
    expect(turn!.reply).not.toMatch(/\d|인분/);
    expect(turn!.draft!.items.every((i) => i.portion === 1)).toBe(true);
  });
});

beforeEach(() => setDevClock(null));
afterEach(() => setDevClock(null));
