// Ported from eunji's exercise-pet prototype (branch eunji, docs/prototypes/exercise-pet).
import http from "node:http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createJsonRequest, prisma, resetDb } from "../helpers/db";

import { POST as enterPost } from "@/app/api/users/enter/route";
import { POST as petsPost } from "@/app/api/pets/route";
import { GET as exGet } from "@/app/api/pets/[id]/exercise/route";
import { POST as setupPost } from "@/app/api/pets/[id]/exercise/setup/route";
import { POST as sportPost } from "@/app/api/pets/[id]/exercise/sport/route";
import { POST as completePost } from "@/app/api/pets/[id]/exercise/complete/route";
import { POST as modePost } from "@/app/api/pets/[id]/exercise/mode/route";
import { POST as sickPost } from "@/app/api/pets/[id]/exercise/sick/route";
import { POST as resumePost } from "@/app/api/pets/[id]/exercise/resume/route";
import { POST as verifyPost } from "@/app/api/pets/[id]/exercise/verify/route";
import { POST as reflectionPost } from "@/app/api/pets/[id]/exercise/reflection/route";
import { POST as suggestionPost } from "@/app/api/pets/[id]/exercise/suggestion/route";
import { POST as planPost } from "@/app/api/pets/[id]/exercise/plan/route";
import { GET as calendarGet } from "@/app/api/pets/[id]/exercise/calendar/route";
import { POST as chatPost } from "@/app/api/pets/[id]/chat/route";
import { GET as homeGet } from "@/app/api/pets/[id]/chat/home/route";
import { exerciseNudgeFacts } from "@/lib/exercise/service";
import { kstDateKey, kstInstant, shiftKstDate } from "@/lib/life/clock";
import { weekStart } from "@/lib/exercise/rules";

const ctx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });
const today = () => kstDateKey(new Date());

async function makeUser(nickname: string, category = "exercise") {
  await enterPost(createJsonRequest("http://localhost/api/users/enter", { nickname, birthYear: 2000 }));
  const res = await petsPost(createJsonRequest("http://localhost/api/pets", { nickname, track: "goal", category, name: "콩이", species: "shiba" }));
  expect(res.status).toBe(201);
  return (await res.json()).pet.id as number;
}
const post = async (fn: (r: Request, c: ReturnType<typeof ctx>) => Promise<Response>, petId: number, path: string, body: Record<string, unknown>) => {
  const res = await fn(createJsonRequest(`http://localhost/api/pets/${petId}/exercise/${path}`, body), ctx(petId));
  return { status: res.status, json: await res.json() };
};
const getToday = async (nickname: string, petId: number) =>
  (await (await exGet(new Request(`http://localhost/api/pets/${petId}/exercise?nickname=${nickname}`), ctx(petId))).json()).today;
const setup = (nickname: string, petId: number, s: Record<string, unknown> = { sport: "run", answer: "some" }) => post(setupPost, petId, "setup", { nickname, setup: s });

/** OpenAI-compatible fake local LLM (LOCAL_LLM_BASE_URL). */
async function startMockLlm(handler: (system: string, user: string) => unknown) {
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      const payload = handler(body.messages?.[0]?.content ?? "", body.messages?.at(-1)?.content ?? "");
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(payload) } }] }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  return { url: `http://127.0.0.1:${(server.address() as { port: number }).port}/v1`, close: () => new Promise<void>((r) => server.close(() => r())) };
}

const prevEnv: Record<string, string | undefined> = {};

describe("exercise pet API (eunji's prototype rules)", () => {
  beforeEach(async () => {
    await resetDb();
    for (const k of ["LLM_API_KEY", "LOCAL_LLM_BASE_URL", "OLLAMA_URL"]) prevEnv[k] = process.env[k];
    process.env.LLM_API_KEY = "";
    delete process.env.LOCAL_LLM_BASE_URL;
    process.env.OLLAMA_URL = "http://127.0.0.1:1"; // closed → template / vision "unknown"
  });
  afterEach(() => {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("adopts a shiba exercise pet with the gym room, then needs the 3-tap setup", async () => {
    const petId = await makeUser("ex1");
    const room = await prisma.petRoom.findUnique({ where: { petId }, include: { furniture: true } });
    expect(room?.themeId).toBe("theme_gym");
    expect((await getToday("ex1", petId)).needsSetup).toBe(true);
    const r = await setup("ex1", petId);
    expect(r.status).toBe(200);
    expect(r.json.result.profile).toMatchObject({ sport: "run", sportName: "러닝", level: 3, weekly: 3, goal: "러닝 2km", unit: "km" });
    expect(r.json.today).toMatchObject({ needsSetup: false, status: "main", week: { done: 0, target: 3 }, streakWeeks: 0 });
  });

  it("rejects other pets and bad input", async () => {
    const mealId = await makeUser("ex2", "meal");
    expect((await exGet(new Request(`http://localhost/api/pets/${mealId}/exercise?nickname=ex2`), ctx(mealId))).status).toBe(400);
    const petId = await makeUser("ex3");
    expect((await setup("ex3", petId, { sport: "swim", answer: "some" })).status).toBe(400);
    expect((await setup("ex3", petId, { sport: "custom", answer: "some" })).status).toBe(400);
    expect((await post(completePost, petId, "complete", { nickname: "ex3" })).status).toBe(409);
  });

  it("judges a custom sport (template fallback) and blocks non-exercise", async () => {
    const petId = await makeUser("ex4");
    expect((await post(sportPost, petId, "sport", { nickname: "ex4", text: "클라이밍" })).json).toMatchObject({ isExercise: true, name: "클라이밍" });
    expect((await post(sportPost, petId, "sport", { nickname: "ex4", text: "게임" })).json.isExercise).toBe(false);
    expect((await post(sportPost, petId, "sport", { nickname: "ex4", text: "흉통" })).json).toMatchObject({ safetyBlocked: true, safetyLevel: "emergency" });
    const r = await setup("ex4", petId, { sport: "custom", sportName: "클라이밍", answer: "none" });
    expect(r.json.result.profile).toMatchObject({ goal: "클라이밍 20분", weekly: 2 });
  });

  it("Plan B pays 10/5 (halved XP), main afterwards pays only the difference, once per date:kind", async () => {
    const petId = await makeUser("ex5");
    await setup("ex5", petId);
    const light = await post(modePost, petId, "mode", { nickname: "ex5", mode: "planB" });
    expect(light.json.today.status).toBe("planB");
    const next = await post(modePost, petId, "mode", { nickname: "ex5", mode: "planB", next: true });
    expect(next.json.today.today.planBIndex).toBe((light.json.today.today.planBIndex + 1) % 3);

    const b = await post(completePost, petId, "complete", { nickname: "ex5" });
    expect(b.json.result).toMatchObject({ already: false, kind: "planB", granted: { xp: 5, points: 5 } });
    expect(b.json.today.status).toBe("done-planB");
    const m = await post(completePost, petId, "complete", { nickname: "ex5", kind: "main" });
    expect(m.json.result).toMatchObject({ already: false, kind: "main", granted: { xp: 5, points: 5 } });
    expect((await post(completePost, petId, "complete", { nickname: "ex5" })).json.result.already).toBe(true);

    const logs = await prisma.pointLog.findMany({ where: { petId, source: "exercise" }, orderBy: { id: "asc" } });
    expect(logs.map((l) => l.idempotencyKey)).toEqual([`exercise:${petId}:${today()}:planB`, `exercise:${petId}:${today()}:main`]);
    const pet = await prisma.pet.findUniqueOrThrow({ where: { id: petId }, include: { user: true } });
    expect(pet.xp).toBe(10);
    expect(pet.user.points).toBeGreaterThanOrEqual(10);
    expect(pet.streak).toBe(0); // weekly rules only — the daily streak is never touched

    const week = (await getToday("ex5", petId)).week;
    expect(week).toMatchObject({ done: 1, light: 0 });
    // reflection, and sick after a done day never lowers the count
    expect((await post(reflectionPost, petId, "reflection", { nickname: "ex5", note: "  가볍게 뛰니 좋았다 " })).json.result.day.note).toBe("가볍게 뛰니 좋았다");
    const sick = await post(sickPost, petId, "sick", { nickname: "ex5" });
    expect(sick.json.result.afterDone).toBe(true);
    expect(sick.json.today.week).toMatchObject({ sick: 0, target: 3 });
  });

  it("sick → this week −1 once per day; ongoing pain pauses suggestions until resumed", async () => {
    const petId = await makeUser("ex6");
    await setup("ex6", petId);
    const s = await post(sickPost, petId, "sick", { nickname: "ex6" });
    expect(s.json.today).toMatchObject({ status: "sick", week: { sick: 1, target: 2 } });
    expect((await post(sickPost, petId, "sick", { nickname: "ex6" })).json.result.again).toBe(true);
    const ongoing = await post(sickPost, petId, "sick", { nickname: "ex6", ongoing: true });
    expect(ongoing.json.today.status).toBe("painHold");
    expect((await post(resumePost, petId, "resume", { nickname: "ex6" })).json.today.status).toBe("sick");
  });

  it("≥7 days off → first day back is forced Plan B and resets the judging window", async () => {
    const petId = await makeUser("ex7");
    await setup("ex7", petId);
    const t = today();
    await prisma.exerciseDay.deleteMany({ where: { petId } });
    await prisma.exerciseProfile.update({ where: { petId }, data: { startDate: shiftKstDate(t, -20), basisDate: shiftKstDate(t, -20) } });
    await prisma.exerciseDay.create({ data: { petId, date: shiftKstDate(t, -9), done: "main" } });
    const h = await getToday("ex7", petId);
    expect(h).toMatchObject({ status: "planB", returnDay: true });
    expect((await prisma.exerciseProfile.findUniqueOrThrow({ where: { petId } })).basisDate).toBe(t);
    const back = await post(modePost, petId, "mode", { nickname: "ex7", mode: "main" });
    expect(back.json.today.status).toBe("planB"); // can't skip the gentle restart
  });

  it("2-week suggestion ④ → declining 'harder' means no ask for 4 weeks; plan card adjusts", async () => {
    const petId = await makeUser("ex8");
    await setup("ex8", petId);
    const ws = weekStart(today());
    await prisma.exerciseProfile.update({ where: { petId }, data: { startDate: shiftKstDate(ws, -21), basisDate: shiftKstDate(ws, -21) } });
    for (const w of [-14, -7]) for (const n of [0, 1, 2]) await prisma.exerciseDay.create({ data: { petId, date: shiftKstDate(ws, w + n), done: "main" } });
    const h = await getToday("ex8", petId);
    expect(h.suggestion).toMatchObject({ rule: 4, change: "level+1", message: "요즘 잘하던데, 조금 늘려 볼까?" });
    expect(h.streakWeeks).toBe(2);
    const no = await post(suggestionPost, petId, "suggestion", { nickname: "ex8", id: h.suggestion.id, yes: false });
    expect(no.json.today.suggestion).toBeNull();
    const prof = await prisma.exerciseProfile.findUniqueOrThrow({ where: { petId } });
    expect(prof.noUpUntil).toBe(shiftKstDate(today(), 28));
    expect((await post(suggestionPost, petId, "suggestion", { nickname: "ex8", id: h.suggestion.id, yes: true })).status).toBe(404);

    const easier = await post(planPost, petId, "plan", { nickname: "ex8", action: "easier" });
    expect(easier.json.result.profile.goal).toBe("러닝 1.5km");
    const weekly = await post(planPost, petId, "plan", { nickname: "ex8", action: "weekly", weekly: 5 });
    expect(weekly.json.line).toBe("좋아, 일주일에 5번으로 할게!");
    // lowering difficulty never shrinks the pet
    const pet = await prisma.pet.findUniqueOrThrow({ where: { id: petId } });
    expect(pet.level).toBeGreaterThanOrEqual(1);

    const cal = await (await calendarGet(new Request(`http://localhost/api/pets/${petId}/exercise/calendar?nickname=ex8&weeks=3`), ctx(petId))).json();
    expect(cal.calendar.cells).toHaveLength(21);
    expect(cal.calendar.cells.filter((c: { state: string }) => c.state === "main")).toHaveLength(6);
  });

  it("photo verify: vision down → photoFail, nothing granted, nothing stored", async () => {
    const petId = await makeUser("ex9");
    await setup("ex9", petId);
    const form = new FormData();
    form.set("nickname", "ex9");
    form.set("photo", new File([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lxoAAAAASUVORK5CYII=", "base64")], "run.png", { type: "image/png" }));
    const res = await verifyPost(new Request(`http://localhost/api/pets/${petId}/exercise/verify`, { method: "POST", body: form }), ctx(petId));
    const json = await res.json();
    expect(json).toMatchObject({ photoFail: true, line: "사진이 잘 안 보여!" });
    expect(await prisma.pointLog.count({ where: { petId, source: "exercise" } })).toBe(0);
  });

  it("chat: LLM intents are re-checked against the user's words; emergency stops the pet act", async () => {
    const petId = await makeUser("ex10");
    await setup("ex10", petId);
    const llm = await startMockLlm((system) =>
      system.includes("운동 펫") ? { intent: "complete", reply: "좋아, 기록해 둘게!", memoryNote: "저녁에 운동함" } : { intent: "chat", taskIndex: null, reply: "응!" }
    );
    process.env.LOCAL_LLM_BASE_URL = llm.url;
    try {
      const say = async (message: string) =>
        (await chatPost(createJsonRequest(`http://localhost/api/pets/${petId}/chat`, { nickname: "ex10", message }), ctx(petId))).json();
      const ask = await say("오늘 운동할까?");
      expect(ask.intent).toBe("exercise_chat"); // LLM said complete, the user did not
      expect(await prisma.pointLog.count({ where: { petId, source: "exercise" } })).toBe(0);
      const done = await say("오늘 운동 다 했어");
      expect(done.intent).toBe("exercise_complete");
      expect(done.factBadge).toMatch(/인증/);
      expect(await prisma.pointLog.count({ where: { petId, source: "exercise" } })).toBe(1);
      expect((await prisma.exerciseProfile.findUniqueOrThrow({ where: { petId } })).memoryNote).toBe("저녁에 운동함");

      const sos = await say("뛰다가 가슴이 조여 와");
      expect(sos).toMatchObject({ safetyBlocked: true, safetyKind: "emergency" });
      expect(sos.reply).toContain("119");
      expect((await getToday("ex10", petId)).status).toBe("painHold");
    } finally {
      await llm.close();
    }
  });

  it("evening nudge facts + chat room tools", async () => {
    const petId = await makeUser("ex11");
    await setup("ex11", petId);
    const t = today();
    expect(await exerciseNudgeFacts(petId, kstInstant(t, "17:30"))).toBeNull();
    const f = await exerciseNudgeFacts(petId, kstInstant(t, "19:00"));
    expect(f).toMatchObject({ goal: "러닝 2km", week: { done: 0, target: 3 } });
    await post(completePost, petId, "complete", { nickname: "ex11" });
    expect(await exerciseNudgeFacts(petId, kstInstant(t, "19:00"))).toBeNull();

    const home = await (await homeGet(new Request(`http://localhost/api/pets/${petId}/chat/home?nickname=ex11`), ctx(petId))).json();
    expect(home.home.tools.map((x: { id: string }) => x.id)).toEqual(["exercise_certify", "exercise_planb", "exercise_sick", "exercise_plan"]);
  });
});
