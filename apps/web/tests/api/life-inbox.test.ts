import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createJsonRequest, prisma, resetDb } from "../helpers/db";
import { GET as lifeStateGet } from "@/app/api/pets/[id]/life-state/route";
import { GET as inboxGet } from "@/app/api/inbox/route";
import { POST as inboxReadPost } from "@/app/api/inbox/read/route";
import { GET as clockGet, POST as clockPost } from "@/app/api/dev/clock/route";
import { lastDevClockEvaluation } from "@/lib/life/devClockState";
import { setDevClock } from "@/lib/life/clock";

const GENOME = JSON.stringify({ species: "spirit", formStage: 1 });

async function setup() {
  const me = await prisma.user.create({ data: { nickname: "me", birthYear: 2000, birthDate: "2000-03-15" } });
  const other = await prisma.user.create({ data: { nickname: "other", birthYear: 2000 } });
  const saju = await prisma.pet.create({
    data: { userId: me.id, track: "life", category: "saju", name: "별이", species: "spirit", genomeJson: GENOME },
  });
  const meal = await prisma.pet.create({
    data: { userId: me.id, track: "goal", category: "meal", name: "콩이", species: "panda", genomeJson: GENOME },
  });
  const theirs = await prisma.pet.create({
    data: { userId: other.id, track: "life", category: "saju", name: "남의펫", species: "spirit", genomeJson: GENOME },
  });
  return { me, other, saju, meal, theirs };
}

const params = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });

beforeAll(async () => {
  await resetDb();
});
beforeEach(async () => {
  await resetDb();
  setDevClock(null);
});
afterEach(() => {
  delete process.env.DEV_CLOCK;
  setDevClock(null);
});

describe("life-state API", () => {
  it("returns the DTO for the owner and 404 cross-user", async () => {
    const { saju, theirs } = await setup();
    const res = await lifeStateGet(new Request(`http://localhost/api/pets/${saju.id}/life-state?nickname=me`), params(saju.id));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    const s = body.state;
    expect(s.petId).toBe(saju.id);
    expect(s.mood).toBeGreaterThanOrEqual(0);
    expect(s.energy).toBeLessThanOrEqual(100);
    expect(["sleep", "wake", "morning", "meal", "rest", "evening"]).toContain(s.routineSlot);
    expect(["home", "plaza", "garden", "observatory", "kitchen"]).toContain(s.location);
    expect(typeof s.nextEvent.at).toBe("string");
    expect(s.contactsToday).toBe(0);
    expect(s.lastContactAt).toBeNull();

    const cross = await lifeStateGet(new Request(`http://localhost/api/pets/${theirs.id}/life-state?nickname=me`), params(theirs.id));
    expect(cross.status).toBe(404);
  });

  it("exposes agenda and lastAction after the engine acted", async () => {
    const { meal } = await setup();
    const { evaluatePet } = await import("@/lib/life/engine");
    const at = new Date("2026-12-05T13:40:00+09:00");
    await prisma.mealProfile.create({ data: { petId: meal.id, sex: "F", heightCm: 160, activity: 2 } });
    await evaluatePet(meal.id, at, { useLlm: false });
    setDevClock(at);
    const res = await lifeStateGet(new Request(`http://localhost/api/pets/${meal.id}/life-state?nickname=me`), params(meal.id));
    const { state } = await res.json();
    expect(state.agenda.length).toBeGreaterThan(0);
    expect(state.agenda.find((a: { intent: string; done: boolean }) => a.intent.includes("점심")).done).toBe(true);
    expect(state.lastAction).toMatchObject({ tool: "request_photo", source: "rules" });
    expect(state.lastAction.reason.length).toBeGreaterThan(0);
    expect(state.location).toBe("kitchen"); // meal slot 12–14 → kitchen
  });
});

describe("inbox API", () => {
  it("sorts threads by last message desc with unread proactive counts; read zeroes them", async () => {
    const { saju, meal } = await setup();
    await prisma.chatMessage.create({
      data: { petId: saju.id, role: "assistant", content: "예전 소식", isProactive: true, createdAt: new Date("2026-12-05T08:00:00+09:00") },
    });
    await prisma.chatMessage.create({
      data: { petId: meal.id, role: "assistant", content: "점심 뭐 먹었어?", isProactive: true, createdAt: new Date("2026-12-05T13:40:00+09:00") },
    });
    await prisma.chatMessage.create({
      data: { petId: meal.id, role: "assistant", content: "물 한 잔 어때?", isProactive: true, createdAt: new Date("2026-12-05T15:00:00+09:00") },
    });
    await prisma.chatMessage.create({
      data: { petId: saju.id, role: "user", content: "고마워", createdAt: new Date("2026-12-05T09:00:00+09:00") },
    });

    const res = await inboxGet(new Request("http://localhost/api/inbox?nickname=me"));
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.threads.map((t: { petId: number }) => t.petId)).toEqual([meal.id, saju.id]);
    expect(body.threads[0].unread).toBe(2);
    expect(body.threads[0].lastMessage.content).toBe("물 한 잔 어때?");
    expect(body.threads[1].unread).toBe(1);
    expect(body.threads[1].lastMessage.content).toBe("고마워");
    expect(body.unreadTotal).toBe(3);
    expect(body.threads[0]).toMatchObject({ petName: "콩이", category: "meal", species: "panda", formStage: 1 });

    const read = await inboxReadPost(createJsonRequest("http://localhost/api/inbox/read", { nickname: "me", petId: meal.id }));
    expect(read.status).toBe(200);
    const after = await (await inboxGet(new Request("http://localhost/api/inbox?nickname=me"))).json();
    expect(after.threads.find((t: { petId: number }) => t.petId === meal.id).unread).toBe(0);
    expect(after.unreadTotal).toBe(1);
  });

  it("read is 404 for someone else's pet", async () => {
    const { theirs } = await setup();
    const res = await inboxReadPost(createJsonRequest("http://localhost/api/inbox/read", { nickname: "me", petId: theirs.id }));
    expect(res.status).toBe(404);
  });
});

describe("dev clock API", () => {
  it("is 404 unless DEV_CLOCK=1", async () => {
    delete process.env.DEV_CLOCK;
    expect((await clockGet()).status).toBe(404);
    expect((await clockPost(createJsonRequest("http://localhost/api/dev/clock", { at: null }))).status).toBe(404);
  });

  it("sets and clears the override and runs the engine for the caller", async () => {
    process.env.DEV_CLOCK = "1";
    process.env.LLM_SKIP_OLLAMA = "1";
    try {
      const { meal } = await setup();
      await prisma.mealProfile.create({ data: { petId: meal.id, sex: "F", heightCm: 160, activity: 2 } });
      const res = await clockPost(
        createJsonRequest("http://localhost/api/dev/clock", { at: "2026-12-05T13:40:00+09:00", nickname: "me" })
      );
      const body = await res.json();
      expect(body).toMatchObject({ ok: true, overridden: true, enabled: true });
      expect(Math.abs(Date.parse(body.at) - Date.parse("2026-12-05T13:40:00+09:00"))).toBeLessThan(5000);
      expect(body.evaluating).toBe(true);
      expect(await lastDevClockEvaluation()).toBe(1);

      const cleared = await (await clockPost(createJsonRequest("http://localhost/api/dev/clock", { at: null }))).json();
      expect(cleared.overridden).toBe(false);
      await lastDevClockEvaluation();
      expect((await clockPost(createJsonRequest("http://localhost/api/dev/clock", { at: "nope" }))).status).toBe(400);
    } finally {
      delete process.env.LLM_SKIP_OLLAMA;
    }
  });
});
