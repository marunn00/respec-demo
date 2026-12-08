import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/push/send", () => ({ sendPushToUser: vi.fn(async () => ({ sent: 0, removed: 0 })) }));

import { prisma, resetDb } from "../helpers/db";
import { setDevClock } from "@/lib/life/clock";
import { saveMeal, getMealToday } from "@/lib/meal/service";
import { runPetDialogue, listPetChatMessages } from "@/lib/llm/agent";
import { evaluatePet } from "@/lib/life/engine";

const at = (hhmm: string) => new Date(`2026-12-05T${hhmm}:00+09:00`);
const NO_LLM = { sparkApiKey: "", skipLocal: true, skipOllama: true };
const near = (d: Date, target: Date) => Math.abs(d.getTime() - target.getTime()) < 5_000;

async function mealPet() {
  const user = await prisma.user.create({ data: { nickname: "clock", birthYear: 2000, createdAt: at("00:01") } });
  const pet = await prisma.pet.create({
    data: { userId: user.id, track: "goal", category: "meal", name: "콩이", species: "panda", genomeJson: "{}", createdAt: at("00:01") },
  });
  await prisma.mealProfile.create({ data: { petId: pet.id, sex: "F", heightCm: 160, activity: 2 } });
  return { user, pet };
}

beforeEach(async () => {
  await resetDb();
});
afterEach(() => setDevClock(null));

describe("one clock (QA P0-3)", () => {
  it("a lunch logged at dev 13:30 is stamped 13:30 on the dev date", async () => {
    const { user, pet } = await mealPet();
    setDevClock(at("13:30"));
    const res = await saveMeal(user.id, pet.id, { slot: "lunch", items: [{ code: "F01", portion: 1 }] });
    const row = await prisma.mealLog.findUniqueOrThrow({ where: { id: res.log.id } });
    expect(row.date).toBe("2026-12-05");
    expect(near(row.createdAt, at("13:30"))).toBe(true);
    const today = await getMealToday(user.id, pet.id);
    expect(today.date).toBe("2026-12-05");
  });

  it("chat ordering follows the dev clock (proactive 13:31, then the user's reply)", async () => {
    const { user, pet } = await mealPet();
    setDevClock(at("13:40"));
    await evaluatePet(pet.id, at("13:40"), { useLlm: false });
    await runPetDialogue(user.id, pet.id, "고마워", { llmConfig: NO_LLM });
    const msgs = await listPetChatMessages(user.id, pet.id);
    expect(msgs.map((m) => m.role)).toEqual(["assistant", "user", "assistant"]);
    expect(msgs[0].isProactive).toBe(true);
    for (const m of msgs) expect(near(new Date(m.createdAt), at("13:40"))).toBe(true);
  });

  it("without an override, rows keep the real time", async () => {
    const { pet } = await mealPet();
    const before = Date.now();
    const m = await prisma.chatMessage.create({ data: { petId: pet.id, role: "user", content: "hi" } });
    expect(m.createdAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
  });
});
