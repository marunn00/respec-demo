import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/push/send", () => ({ sendPushToUser: vi.fn(async () => ({ sent: 0, removed: 0 })) }));

import { createJsonRequest, prisma, resetDb } from "../helpers/db";
import { GET as chatGet } from "@/app/api/pets/[id]/chat/route";
import { POST as readingPost } from "@/app/api/pets/[id]/life/reading/route";
import { POST as mealLogPost } from "@/app/api/pets/[id]/meal/logs/route";
import { evaluatePet } from "@/lib/life/engine";
import { setDevClock } from "@/lib/life/clock";
import { listLifeReadings } from "@/lib/life";
import { buildDialogueSystemPrompt } from "@/lib/llm/agent";
import { splitReplyParts } from "@/lib/llm/templates";
import { stillFormal } from "@/lib/llm/voice";

const at = (hhmm: string) => new Date(`2026-12-05T${hhmm}:00+09:00`);
const params = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });

async function setup() {
  const user = await prisma.user.create({
    data: { nickname: "cards", birthYear: 1998, birthDate: "1998-03-15", birthHour: 10, points: 100, createdAt: at("00:01") },
  });
  const saju = await prisma.pet.create({
    data: { userId: user.id, track: "life", category: "saju", name: "별이", species: "spirit", genomeJson: "{}", createdAt: at("00:01") },
  });
  const meal = await prisma.pet.create({
    data: { userId: user.id, track: "goal", category: "meal", name: "콩이", species: "panda", genomeJson: "{}", createdAt: at("00:01") },
  });
  await prisma.mealProfile.create({ data: { petId: meal.id, sex: "F", heightCm: 160, activity: 2, showKcal: true } });
  return { user, saju, meal };
}

async function chat(petId: number) {
  const res = await chatGet(new Request(`http://localhost/api/pets/${petId}/chat?nickname=cards`), params(petId));
  return (await res.json()).messages as { role: string; content: string; card?: { kind: string } & Record<string, unknown> }[];
}

beforeEach(async () => {
  await resetDb();
});
afterEach(() => setDevClock(null));

describe("chat cards persist (QA P1-1/P1-2/P1-3/P1-16)", () => {
  it("the 8 AM saju contact is one short 반말 line + a saju card, and records show today's reading", async () => {
    const { user, saju } = await setup();
    setDevClock(at("08:00"));
    const d = await evaluatePet(saju.id, at("08:00"), { useLlm: false });
    expect(d?.tool).toBe("send_saju_card");
    const msgs = await chat(saju.id);
    const morning = msgs.find((m) => m.card?.kind === "saju")!;
    expect(morning).toBeTruthy();
    expect(splitReplyParts(morning.content)).toHaveLength(1);
    expect(morning.content.length).toBeLessThanOrEqual(40);
    expect(stillFormal(morning.content)).toBe(false);
    expect(morning.content).not.toMatch(/\d/);
    expect(morning.card!.fortune).toBeTruthy();

    const { readings } = await listLifeReadings(user.id, saju.id);
    expect(readings).toHaveLength(1);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).points).toBe(100); // no reward for a pet-started card
  });

  it("a requested saju reading lands in the thread with its card", async () => {
    const { saju } = await setup();
    const res = await readingPost(createJsonRequest(`http://localhost/api/pets/${saju.id}/life/reading`, { nickname: "cards", kind: "saju" }), params(saju.id));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.chatMessage.card.kind).toBe("saju");
    const msgs = await chat(saju.id);
    expect(msgs.at(-1)!.card).toMatchObject({ kind: "saju" });
    expect(typeof msgs.at(-1)!.card!.headline).toBe("string");
  });

  it("a saved meal leaves a meal_saved card and the pet's reply (no numbers in the bubble)", async () => {
    const { meal } = await setup();
    setDevClock(at("12:40"));
    const res = await mealLogPost(
      createJsonRequest(`http://localhost/api/pets/${meal.id}/meal/logs`, {
        nickname: "cards",
        meal: { slot: "lunch", items: [{ code: "F01", portion: 1 }] },
      }),
      params(meal.id)
    );
    expect(res.status).toBe(201);
    const last = (await chat(meal.id)).at(-1)!;
    expect(last.role).toBe("assistant");
    expect(last.content).toBe("점심 잘 먹었네. 오후엔 물도 한 잔 하자.");
    expect(last.card).toMatchObject({ kind: "meal_saved", slot: "lunch", items: [{ name: "공기밥", portion: 1 }] });
    expect(typeof last.card!.kcal).toBe("number");
  });
});

describe("pet knows the user's birth data (QA P1-5)", () => {
  it("puts birthday and hour in the dialogue prompt", () => {
    const prompt = buildDialogueSystemPrompt({
      pet: { name: "별이", species: "spirit", track: "life", category: "saju", formStage: 1, archetype: "", mood: "calm", level: 1, streak: 0 },
      memories: [],
      todoTasks: [],
      activePlanTitle: null,
      latestReadingSummary: null,
      user: { nickname: "예별", birthYear: 1998, birthDate: "1998-03-15", birthHour: 10, birthMinute: 0, birthCalendar: "solar" },
    });
    expect(prompt).toContain("1998년 3월 15일");
    expect(prompt).toContain("10시");
    expect(prompt).toContain("다시 묻지 마");
  });
});
