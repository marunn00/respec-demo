import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pushCalls: unknown[] = [];
vi.mock("@/lib/push/send", () => ({
  sendPushToUser: vi.fn(async (...args: unknown[]) => {
    pushCalls.push(args);
    return { sent: 1, removed: 0 };
  }),
}));

import { prisma, resetDb } from "../helpers/db";
import { cacheSeoul, makeBundle } from "../helpers/weather";
import { evaluatePet } from "@/lib/life/engine";
import { setDevClock } from "@/lib/life/clock";
import { checkPetText } from "@/lib/life/agent/policy";
import { observe } from "@/lib/life/agent/observe";
import { selectActivity } from "@/lib/life/activity/selector";
import { isIndoorSpot } from "@/lib/life/activity/catalog";
import { runPetDialogue } from "@/lib/llm/agent";
import { setWeatherProvider } from "@/lib/weather/provider";
import type { PetActivityKind } from "@/lib/contracts";

const at = (hhmm: string, date = "2026-12-05") => new Date(`${date}T${hhmm}:00+09:00`);
const RULES = { useLlm: false } as const;

async function weatherPet(opts: { outingTime?: string | null; category?: string } = {}) {
  const user = await prisma.user.create({
    data: { nickname: `wx${Math.random().toString(36).slice(2, 7)}`, birthYear: 2000, createdAt: at("00:01"), outingTime: opts.outingTime ?? null },
  });
  const pet = await prisma.pet.create({
    data: { userId: user.id, track: "life", category: opts.category ?? "weather", name: "구름이", species: "penguin", genomeJson: "{}", createdAt: at("00:01") },
  });
  return { user, pet };
}

async function proactive(petId: number) {
  return prisma.chatMessage.findMany({ where: { petId, isProactive: true }, orderBy: { id: "asc" } });
}

beforeEach(async () => {
  await resetDb();
  pushCalls.length = 0;
  setDevClock(null);
  setWeatherProvider({ name: "test", fetchBundle: async () => Promise.reject(new Error("offline")) });
});
afterEach(() => {
  setDevClock(null);
  setWeatherProvider(null);
});

describe("weather pet rules", () => {
  it("morning brief: one line + weather card with outfit; mask only when air is bad", async () => {
    await cacheSeoul(makeBundle({ pm10: 120 }));
    const { pet } = await weatherPet();
    const d = await evaluatePet(pet.id, at("07:30"), RULES);
    expect(d?.tool).toBe("send_weather_card");
    const [m] = await proactive(pet.id);
    expect(m.content).toBe("좋은 아침이야. 오늘 서울은 구름 조금, 최고 11도, 미세먼지 나쁨이라 마스크 챙겨.");
    const card = JSON.parse(m.cardJson!);
    expect(card).toMatchObject({ kind: "weather", locationName: "서울", minC: 2, maxC: 11, popMax: 10, airGrade: "나쁨" });
    expect(card.outfit).toContain("코트");
    expect(await evaluatePet(pet.id, at("08:30"), RULES).then(() => proactive(pet.id))).toHaveLength(1);
  });

  it("clean air → no mask line; no brief outside 07–09", async () => {
    await cacheSeoul(makeBundle());
    const { pet } = await weatherPet();
    await evaluatePet(pet.id, at("10:00"), RULES);
    expect(await proactive(pet.id)).toHaveLength(0);
    await evaluatePet(pet.id, at("07:10", "2026-12-06"), RULES);
    const [m] = await proactive(pet.id);
    expect(m.content).not.toContain("마스크");
  });

  it("umbrella alert 30–60 min before the outing when rain ≥60% around it, once a day", async () => {
    await cacheSeoul(makeBundle({ popAt: (h, d) => (d === 0 && h === 9 ? 80 : 10) }));
    const { pet } = await weatherPet({ outingTime: "08:30" });
    const d = await evaluatePet(pet.id, at("07:45"), RULES);
    expect(d?.tool).toBe("send_message");
    const [m] = await proactive(pet.id);
    expect(m.agentIntent).toBe("umbrella_alert");
    expect(m.content).toBe("나가기 전에 우산 챙겨. 나갈 즈음 비 올 확률이 80%야.");
    await evaluatePet(pet.id, at("07:55"), RULES); // morning brief comes next, not a second umbrella
    await evaluatePet(pet.id, at("08:00"), RULES);
    const intents = (await proactive(pet.id)).map((x) => x.agentIntent);
    expect(intents.filter((i) => i === "umbrella_alert")).toHaveLength(1);
  });

  it("no umbrella without an outing time or when rain is unlikely", async () => {
    await cacheSeoul(makeBundle({ popAt: (h) => (h === 9 ? 50 : 10) }));
    const a = await weatherPet({ outingTime: "08:30" });
    const b = await weatherPet({ outingTime: null });
    for (const p of [a.pet, b.pet]) {
      await evaluatePet(p.id, at("10:10"), RULES);
      expect((await proactive(p.id)).some((x) => x.agentIntent === "umbrella_alert")).toBe(false);
    }
  });

  it("rain soon: ≥70% within two hours while dry, at most once per 6 h; never while already raining", async () => {
    await cacheSeoul(makeBundle({ popAt: (h, d) => (d === 0 && h >= 15 ? 85 : 10) }));
    const { pet } = await weatherPet();
    await evaluatePet(pet.id, at("14:00"), RULES);
    await evaluatePet(pet.id, at("15:10"), RULES);
    await evaluatePet(pet.id, at("19:30"), RULES);
    const rain = (await proactive(pet.id)).filter((x) => x.agentIntent === "rain_soon");
    expect(rain).toHaveLength(1);
    expect(rain[0].content).toBe("곧 비가 올 것 같아. 두 시간 안에 비 올 확률이 85%래.");

    await resetDb();
    await cacheSeoul(makeBundle({ condition: "rain", popAt: () => 90 }));
    const wet = await weatherPet();
    await evaluatePet(wet.pet.id, at("14:00"), RULES);
    expect((await proactive(wet.pet.id)).some((x) => x.agentIntent === "rain_soon")).toBe(false);
  });

  it("evening preview 20:00–21:30 with tomorrow's numbers from the data", async () => {
    await cacheSeoul(makeBundle());
    const { pet } = await weatherPet();
    await evaluatePet(pet.id, at("20:30"), RULES);
    const [m] = await proactive(pet.id);
    expect(m.agentIntent).toBe("weather_evening_preview");
    expect(m.content).toBe("내일은 최저 1도, 최고 9도야. 비 올 확률이 80%라 우산 챙기자.");
  });

  it("caps and quiet hours still apply", async () => {
    await cacheSeoul(makeBundle({ popAt: (h, d) => (d === 0 && h >= 23 ? 90 : d === 1 && h <= 1 ? 90 : 10) }));
    const capped = await weatherPet();
    await prisma.petLifeState.create({ data: { petId: capped.pet.id, contactsDate: "2026-12-05", contactsToday: 4 } });
    await evaluatePet(capped.pet.id, at("20:30"), RULES);
    expect(await proactive(capped.pet.id)).toHaveLength(0);

    const night = await weatherPet();
    await evaluatePet(night.pet.id, at("23:10"), RULES); // rain soon at night: saved, not pushed
    const msgs = await proactive(night.pet.id);
    expect(msgs.map((x) => x.agentIntent)).toContain("rain_soon");
    expect(pushCalls).toHaveLength(0);
  });

  it("numbers: weather pets may only say numbers from the data; other pets none", async () => {
    await cacheSeoul(makeBundle());
    const { pet } = await weatherPet();
    const obs = (await observe(pet.id, at("12:00")))!;
    expect(checkPetText("오늘 최고 11도야.", obs, null).ok).toBe(true);
    expect(checkPetText("오늘 최고 35도야.", obs, null)).toMatchObject({ ok: false, reason: "numbers_in_bubble" });
    const other = await weatherPet({ category: "saju" });
    const obs2 = (await observe(other.pet.id, at("12:00")))!;
    expect(checkPetText("오늘 최고 11도야.", obs2, null)).toMatchObject({ ok: false, reason: "numbers_in_bubble" });
  });
});

describe("weather chat", () => {
  it("answers weather questions from cached data only, with a card", async () => {
    await cacheSeoul(makeBundle({ popAt: (h, d) => (d === 0 && h === 18 ? 75 : 10) }));
    const { user, pet } = await weatherPet();
    setDevClock(at("12:00"));
    const now = await runPetDialogue(user.id, pet.id, "오늘 날씨 어때?");
    expect(now.reply).toBe("지금 서울은 구름 조금, 8도야. 오늘은 최저 2도, 최고 11도래.");
    expect(now.intent).toBe("weather_answer");
    const umbrella = await runPetDialogue(user.id, pet.id, "우산 챙겨야 해?");
    expect(umbrella.reply).toBe("오늘 남은 시간에 비 올 확률이 최대 75%야. 우산 챙겨.");
    const last = await prisma.chatMessage.findFirstOrThrow({ where: { petId: pet.id, role: "assistant" }, orderBy: { id: "desc" } });
    expect(JSON.parse(last.cardJson!).kind).toBe("weather");
  });

  it("without cached data the pet says so instead of guessing", async () => {
    const { user, pet } = await weatherPet();
    const r = await runPetDialogue(user.id, pet.id, "내일 비 와?");
    expect(r.reply).toBe("아직 날씨 소식을 못 받아왔어. 조금 있다가 다시 물어봐 줄래?");
  });
});

describe("life sim in the rain", () => {
  const OUTDOOR: PetActivityKind[] = ["garden", "water_plants", "fish", "stroll", "stargaze", "chat_friend"];
  it("rain/snow/thunder keep pets indoors", () => {
    for (const weather of ["rain", "heavy_rain", "snow", "thunder"] as const) {
      for (let i = 0; i < 40; i++) {
        const s = selectActivity({
          petId: i, category: i % 2 ? "meal" : "saju", at: new Date(at("09:00").getTime() + i * 13 * 60_000),
          needs: { hunger: 80, energy: 80, fun: 40, social: 60 }, recentKinds: [], agendaIntents: [],
          friendAvailable: true, canDecorate: true, weather,
        });
        expect(OUTDOOR).not.toContain(s.kind);
        expect(isIndoorSpot(s.spot)).toBe(true);
      }
    }
  });

  it("a weather pet watches the rain from home", () => {
    const s = selectActivity({
      petId: 3, category: "weather", at: at("14:00"), needs: { hunger: 80, energy: 80, fun: 50, social: 60 },
      recentKinds: [], agendaIntents: [], friendAvailable: false, canDecorate: false, weather: "rain",
    });
    expect(s.kind).toBe("daydream");
    expect(s.spot).toBe("room:center");
    expect(["빗소리 좋다", "창밖에 비 온다", "오늘은 집콕이야"]).toContain(s.thought);
  });

  it("clear weather still allows the garden", () => {
    const kinds = new Set<string>();
    for (let i = 0; i < 40; i++) {
      kinds.add(
        selectActivity({
          petId: i, category: "meal", at: new Date(at("09:00").getTime() + i * 13 * 60_000),
          needs: { hunger: 80, energy: 80, fun: 60, social: 60 }, recentKinds: [], agendaIntents: [],
          friendAvailable: false, canDecorate: false, weather: "clear",
        }).kind
      );
    }
    expect(kinds.has("garden")).toBe(true);
  });
});
