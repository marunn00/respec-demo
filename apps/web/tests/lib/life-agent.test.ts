import http from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/push/send", () => ({ sendPushToUser: vi.fn(async () => ({ sent: 0, removed: 0 })) }));

import { prisma, resetDb } from "../helpers/db";
import { evaluatePet } from "@/lib/life/engine";
import { checkAction } from "@/lib/life/agent/policy";
import { makeAction } from "@/lib/life/agent/tools";
import type { Observation } from "@/lib/life/agent/observe";
import { collectTriggers, SAFETY_CHECKIN_COPY } from "@/lib/life/rules";
import { reflectDay } from "@/lib/life/agent/reflect";
import { mergeAgenda } from "@/lib/life/agent/plan";

/* ───────── synthetic observations for the policy layer ───────── */

function obsAt(overrides: Partial<Observation> = {}): Observation {
  const base: Observation = {
    petId: 1,
    userId: 1,
    nickname: "t",
    petName: "콩이",
    category: "meal",
    track: "goal",
    species: "panda",
    archetype: "",
    minor: false,
    at: "2026-12-05T04:40:00.000Z", // 13:40 KST
    date: "2026-12-05",
    hhmm: "13:40",
    minutes: 13 * 60 + 40,
    slot: "meal",
    quiet: false,
    mood: 70,
    energy: 70,
    contactsToday: 0,
    userContactsToday: 0,
    caps: { pet: 4, user: 6 },
    fired: {},
    mutedIntents: {},
    lastContactAt: null,
    lastAction: null,
    meal: { hasProfile: true, breakfast: false, lunch: false, dinner: false, waterMl: 0, waterGoalMl: 1500, waterPct: 0, riskAlert: false },
    saju: null,
    memories: [],
    reflections: [],
    todayMemories: [],
    recentMessages: [],
    followups: [],
    agenda: null,
    lastSeenAt: null,
    daysAway: 0,
    newUserMessage: null,
    triggers: [],
  };
  const o = { ...base, ...overrides };
  o.triggers = collectTriggers(o);
  return o;
}

const photo = makeAction({
  tool: "request_photo",
  reason: "점심 기록이 없어서",
  trigger: "rule:meal_lunch_nudge",
  text: "점심 뭐 먹었어? 사진 보내 줘.",
  mealSlot: "lunch",
});

describe("policy", () => {
  it("accepts a valid contact and pushes outside quiet hours", () => {
    const v = checkAction(photo, obsAt());
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.push).toBe(true);
  });

  it("rejects over pet cap and over user cap", () => {
    expect(checkAction(photo, obsAt({ contactsToday: 4 }))).toEqual({ ok: false, reason: "pet_daily_cap" });
    expect(checkAction(photo, obsAt({ userContactsToday: 6 }))).toEqual({ ok: false, reason: "user_daily_cap" });
  });

  it("quiet hours: message allowed but no push", () => {
    const o = obsAt({ quiet: true });
    const v = checkAction(photo, o);
    expect(v.ok && v.push).toBe(false);
  });

  it("risk signal: only the safety copy goes out", () => {
    const o = obsAt({ meal: { ...obsAt().meal!, riskAlert: true } });
    expect(checkAction(photo, o)).toEqual({ ok: false, reason: "risk_requires_safety_copy" });
    const v = checkAction(makeAction({ tool: "send_message", reason: "안부", trigger: "rule:safety_checkin", text: "다이어트 힘내!" }), o);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.action.text).toBe(SAFETY_CHECKIN_COPY);
    expect(checkAction(makeAction({ tool: "create_task", reason: "x", title: "줄넘기" }), o).ok).toBe(false);
  });

  it("rejects contact without a trigger, duplicates, invented numbers, minors' diet talk", () => {
    expect(checkAction({ ...photo, trigger: null }, obsAt())).toEqual({ ok: false, reason: "contact_without_trigger" });
    expect(checkAction(photo, obsAt({ fired: { "meal_lunch_nudge:2026-12-05": "x" } })).ok).toBe(false);
    expect(checkAction({ ...photo, text: "점심 먹으면 +10P 줄게" }, obsAt()).ok).toBe(false);
    expect(checkAction({ ...photo, text: "점심은 500kcal 이하로!" }, obsAt()).ok).toBe(false);
    expect(checkAction({ ...photo, text: "점심 거르고 살 빼자" }, obsAt({ minor: true }))).toEqual({ ok: false, reason: "minor_diet" });
  });

  it("caps open follow-ups at 2 and validates time", () => {
    const f = makeAction({ tool: "schedule_followup", reason: "나중에 묻기", at: "20:00", content: "발표 연습" });
    expect(checkAction(f, obsAt()).ok).toBe(true);
    const two = [
      { id: 1, dueAt: "2026-12-05T12:00:00.000Z", reason: "a", due: false },
      { id: 2, dueAt: "2026-12-05T13:00:00.000Z", reason: "b", due: false },
    ];
    expect(checkAction(f, obsAt({ followups: two }))).toEqual({ ok: false, reason: "too_many_followups" });
    expect(checkAction({ ...f, at: "25:99" }, obsAt()).ok).toBe(false);
  });

  it("strips emoji and tool names from text", () => {
    const v = checkAction({ ...photo, text: "점심 뭐 먹었어? 🍚 complete_task 사진 줘" }, obsAt());
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.action.text).not.toMatch(/🍚|complete_task/);
  });
});

/* ───────── agent loop with a mocked LLM ───────── */

type Mode = "photo" | "error" | "nothing";
let mode: Mode = "photo";
const calls: string[] = [];
let server: http.Server;
let baseUrl = "";

function reply(res: http.ServerResponse, content: unknown) {
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }));
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { messages: { role: string; content: string }[] };
      const system = body.messages[0]?.content ?? "";
      if (mode === "error") {
        res.statusCode = 500;
        res.end("boom");
        return;
      }
      if (system.includes("최대 4개 계획")) {
        calls.push("agenda");
        return reply(res, {
          items: [
            { at: "09:00", intent: "아침 산책 같이 생각하기", why: "기분 좋게 시작하려고" },
            { at: "13:30", intent: "점심 기록 챙기기", why: "점심을 자주 잊어" },
            { at: "15:00", intent: "물 한 잔 권하기", why: "오후엔 물을 잊어" },
          ],
        });
      }
      if (system.includes("기억할 점")) {
        calls.push("reflect");
        return reply(res, { notes: [{ content: "점심 알림엔 사진으로 바로 답해 줌" }] });
      }
      calls.push("action");
      if (system.includes("candidateId")) return reply(res, { candidateId: mode === "nothing" ? "wait" : "c1" });
      if (mode === "nothing") return reply(res, { tool: "do_nothing", trigger: null, reason: "지금은 쉬자", text: null, at: null, title: null, minutes: null, key: null, content: null, location: null, mealSlot: null });
      return reply(res, {
        tool: "request_photo",
        trigger: "rule:meal_lunch_nudge",
        reason: "점심 기록이 아직 없어서",
        text: "점심 맛있게 먹었어? 사진 한 장 보내 주면 같이 기록할게.",
        at: null,
        title: null,
        minutes: null,
        key: null,
        content: null,
        location: null,
        mealSlot: "lunch",
      });
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}/v1`;
  await resetDb();
});

afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
});

beforeEach(async () => {
  await resetDb();
  calls.length = 0;
  mode = "photo";
});

const llm = () => ({ llmConfig: { sparkApiKey: "", localBaseUrl: baseUrl, skipOllama: true } });
const at = (hhmm: string, date = "2026-12-05") => new Date(`${date}T${hhmm}:00+09:00`);

async function mealPet() {
  const user = await prisma.user.create({ data: { nickname: `ag${Math.random().toString(36).slice(2, 8)}`, birthYear: 2000, createdAt: at("00:01") } });
  const pet = await prisma.pet.create({
    data: { userId: user.id, track: "goal", category: "meal", name: "콩이", species: "panda", genomeJson: "{}", createdAt: at("00:01") },
  });
  await prisma.mealProfile.create({ data: { petId: pet.id, sex: "F", heightCm: 160, activity: 2 } });
  return pet;
}

describe("agent loop", () => {
  it("picks request_photo at 13:40 without lunch (source agent, reason stored)", async () => {
    const pet = await mealPet();
    const d = await evaluatePet(pet.id, at("13:40"), llm());
    expect(d).toMatchObject({ tool: "request_photo", source: "agent" });
    const msg = await prisma.chatMessage.findFirstOrThrow({ where: { petId: pet.id, isProactive: true } });
    expect(msg.agentReason).toBe("점심은 잘 챙겼는지 궁금해서"); // blaming reason replaced (QA P1-12)
    expect(msg.content).toContain("점심");
    const state = await prisma.petLifeState.findUniqueOrThrow({ where: { petId: pet.id } });
    expect(JSON.parse(state.lastActionJson!)).toMatchObject({ tool: "request_photo", source: "agent" });
  });

  it("falls back to rules when the LLM throws", async () => {
    mode = "error";
    const pet = await mealPet();
    const d = await evaluatePet(pet.id, at("13:40"), llm());
    expect(d).toMatchObject({ tool: "request_photo", source: "rules" });
  });

  it("an invalid wait cannot discard a due action; fallback executes once", async () => {
    mode = "nothing";
    const pet = await mealPet();
    await evaluatePet(pet.id, at("13:40"), llm());
    const actionsAfterFirst = calls.filter((c) => c === "action").length;
    await evaluatePet(pet.id, at("13:50"), llm());
    expect(calls.filter((c) => c === "action").length).toBe(actionsAfterFirst);
    expect(await prisma.chatMessage.count({ where: { petId: pet.id, isProactive: true } })).toBe(1);
  });

  it("agenda is derived once per KST day without spending another generation", async () => {
    mode = "nothing";
    const pet = await mealPet();
    await evaluatePet(pet.id, at("07:10"), llm());
    await evaluatePet(pet.id, at("08:10"), llm());
    expect(calls.filter((c) => c === "agenda")).toHaveLength(0);
    const rows = await prisma.petAgenda.findMany({ where: { petId: pet.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0].source).toBe("rules");
    const items = JSON.parse(rows[0].itemsJson);
    expect(items.find((i: { intent: string }) => i.intent.includes("점심")).rule).toBe("meal_lunch_nudge");
    await evaluatePet(pet.id, at("07:10", "2026-12-06"), llm());
    expect(await prisma.petAgenda.count({ where: { petId: pet.id } })).toBe(2);
  });

  it("agenda falls back to rules when the LLM fails", async () => {
    mode = "error";
    const pet = await mealPet();
    await evaluatePet(pet.id, at("07:10"), llm());
    const row = await prisma.petAgenda.findFirstOrThrow({ where: { petId: pet.id } });
    expect(row.source).toBe("rules");
  });

  it("reflect writes memory at the sleep slot (once)", async () => {
    const pet = await mealPet();
    await prisma.chatMessage.create({ data: { petId: pet.id, role: "user", content: "점심 김밥 먹었어", createdAt: at("13:50") } });
    await evaluatePet(pet.id, at("23:30"), llm());
    await evaluatePet(pet.id, at("23:45"), llm());
    expect(calls.filter((c) => c === "reflect")).toHaveLength(1);
    const mem = await prisma.petMemory.findUniqueOrThrow({ where: { petId_key: { petId: pet.id, key: "reflect_2026-12-05_1" } } });
    expect(mem.content).toContain("사진");
  });

  it("reflect has a deterministic fallback", async () => {
    mode = "error";
    const pet = await mealPet();
    await prisma.chatMessage.create({ data: { petId: pet.id, role: "user", content: "안녕", createdAt: at("10:00") } });
    const r = await reflectDay(pet.id, "2026-12-05", llm().llmConfig);
    expect(r.source).toBe("rules");
    expect(r.notes[0]).toContain("답장 1번");
  });
});

describe("mergeAgenda", () => {
  it("keeps rule essentials, drops the pet's extras beyond 4, sorts by time", () => {
    const own = [
      { at: "07:30", intent: "응원하기", why: "", rule: null, done: false },
      { at: "12:00", intent: "산책 권하기", why: "", rule: null, done: false },
      { at: "18:00", intent: "관측대 가기", why: "", rule: null, done: false },
    ];
    const essentials = [
      { at: "08:00", intent: "오늘의 기운 전하기", why: "", rule: "saju_morning_reading", done: false },
      { at: "21:30", intent: "하루 돌아보기", why: "", rule: "saju_evening_review", done: false },
    ];
    const merged = mergeAgenda(own, essentials);
    expect(merged).toHaveLength(4);
    expect(merged.map((i) => i.at)).toEqual(["07:30", "08:00", "12:00", "21:30"]);
  });
});
