import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/push/send", () => ({ sendPushToUser: vi.fn(async () => ({ sent: 0, removed: 0 })) }));

import { createJsonRequest, prisma, resetDb } from "../helpers/db";
import { GET as chatGet } from "@/app/api/pets/[id]/chat/route";
import { GET as inboxGet } from "@/app/api/inbox/route";
import { GET as lifeStateGet } from "@/app/api/pets/[id]/life-state/route";
import { POST as quietPost } from "@/app/api/pets/[id]/quiet/route";
import { evaluatePet } from "@/lib/life/engine";
import { setDevClock } from "@/lib/life/clock";

const at = (hhmm: string, date = "2026-12-05") => new Date(`${date}T${hhmm}:00+09:00`);
const params = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });

async function mealPet(nickname = "tp") {
  const user = await prisma.user.create({ data: { nickname, birthYear: 2000, createdAt: at("00:01") } });
  const pet = await prisma.pet.create({
    data: { userId: user.id, track: "goal", category: "meal", name: "콩이", species: "panda", genomeJson: "{}", createdAt: at("00:01") },
  });
  await prisma.mealProfile.create({ data: { petId: pet.id, sex: "F", heightCm: 160, activity: 2 } });
  return { user, pet };
}

beforeEach(async () => {
  await resetDb();
  setDevClock(null);
});

describe("agent transparency (UX §12-1)", () => {
  it("chat items, inbox lastMessage and agenda carry reason/source/why", async () => {
    const { pet } = await mealPet();
    await evaluatePet(pet.id, at("13:40"), { useLlm: false });

    const chat = await (await chatGet(new Request(`http://localhost/api/pets/${pet.id}/chat?nickname=tp`), params(pet.id))).json();
    const proactive = chat.messages.find((m: { isProactive: boolean }) => m.isProactive);
    expect(proactive.agentReason).toBe("13:30까지 점심 기록이 없어서");
    expect(proactive.agentSource).toBe("rules");
    expect(proactive.agentIntent).toBe("meal_lunch_nudge");

    const inbox = await (await inboxGet(new Request("http://localhost/api/inbox?nickname=tp"))).json();
    expect(inbox.threads[0].lastMessage.reason).toBe("13:30까지 점심 기록이 없어서");

    setDevClock(at("13:41"));
    const ls = await (await lifeStateGet(new Request(`http://localhost/api/pets/${pet.id}/life-state?nickname=tp`), params(pet.id))).json();
    expect(ls.state.agenda.every((a: { why?: string }) => typeof a.why === "string" && a.why.length > 0)).toBe(true);
  });
});

describe("quiet intents (UX §12-4)", () => {
  it("muting an intent stops that contact; other intents still fire", async () => {
    const { pet } = await mealPet();
    setDevClock(at("09:00"));
    const res = await quietPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/quiet`, { nickname: "tp", intent: "meal_lunch_nudge", days: 3 }),
      params(pet.id)
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Date.parse(body.until) - at("09:00").getTime()).toBeGreaterThan(3 * 86400_000 - 5000);

    await evaluatePet(pet.id, at("13:40"), { useLlm: false });
    expect(await prisma.chatMessage.count({ where: { petId: pet.id, isProactive: true } })).toBe(0);
    await evaluatePet(pet.id, at("15:10"), { useLlm: false }); // water nudge is a different intent
    const msgs = await prisma.chatMessage.findMany({ where: { petId: pet.id, isProactive: true } });
    expect(msgs).toHaveLength(1);
    expect(msgs[0].agentIntent).toBe("water_nudge");
    // after the mute expires the lunch nudge returns
    await evaluatePet(pet.id, at("13:40", "2026-12-09"), { useLlm: false });
    expect(await prisma.chatMessage.count({ where: { petId: pet.id, agentIntent: "meal_lunch_nudge" } })).toBe(1);
  });

  it("validates input and ownership; safety cannot be muted", async () => {
    const { pet } = await mealPet();
    await prisma.user.create({ data: { nickname: "other", birthYear: 2000 } });
    const url = `http://localhost/api/pets/${pet.id}/quiet`;
    expect((await quietPost(createJsonRequest(url, { nickname: "tp", intent: "all", days: 2 }), params(pet.id))).status).toBe(400);
    expect((await quietPost(createJsonRequest(url, { nickname: "tp", intent: "safety_checkin", days: 1 }), params(pet.id))).status).toBe(400);
    expect((await quietPost(createJsonRequest(url, { nickname: "other", intent: "all", days: 1 }), params(pet.id))).status).toBe(404);

    setDevClock(at("09:00"));
    await quietPost(createJsonRequest(url, { nickname: "tp", intent: "all", days: 1 }), params(pet.id));
    await prisma.mealSignal.create({ data: { petId: pet.id, date: "2026-12-05", level: "alert" } });
    await evaluatePet(pet.id, at("13:40"), { useLlm: false });
    const msgs = await prisma.chatMessage.findMany({ where: { petId: pet.id, isProactive: true } });
    expect(msgs).toHaveLength(1);
    expect(msgs[0].agentIntent).toBe("safety_checkin");
    setDevClock(null);
  });
});
