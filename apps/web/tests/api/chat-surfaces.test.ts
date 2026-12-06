import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { prisma, resetDb, createJsonRequest } from "../helpers/db";
import { cacheSeoul, makeBundle } from "../helpers/weather";
import { POST as chatPost, GET as chatGet } from "@/app/api/pets/[id]/chat/route";
import { POST as actionPost } from "@/app/api/pets/[id]/chat/action/route";
import { runPetDialogue } from "@/lib/llm/agent";
import { kstInstant, setDevClock } from "@/lib/life/clock";
import { evaluatePet } from "@/lib/life/engine";
let seq = 0;
const at = kstInstant("2026-12-05", "07:00");
const params = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });
beforeEach(async () => { await resetDb(); setDevClock(at); vi.stubEnv("LLM_SKIP_OLLAMA", "1"); vi.stubEnv("LOCAL_LLM_BASE_URL", ""); });
afterEach(() => { setDevClock(null); vi.unstubAllEnvs(); });
async function setup(category = "weather", birthYear = 2000) {
  const user = await prisma.user.create({ data: { nickname: `surface_${++seq}`, birthYear, birthDate: `${birthYear}-01-01` } });
  const pet = await prisma.pet.create({ data: { userId: user.id, name: "구름이", category, track: category === "meal" ? "goal" : "life", species: "panda", genomeJson: "{}" } });
  if (category === "meal") await prisma.mealProfile.create({ data: { petId: pet.id, sex: "F", heightCm: 160, weightKg: 55, activity: 2, mode: "balance", showKcal: true } });
  return { user, pet };
}
async function chat(petId: number, nickname: string, message: string) { const res = await chatPost(createJsonRequest("http://localhost/api/chat", { nickname, message }), params(petId)); expect(res.status).toBe(200); return res.json(); }
async function act(petId: number, nickname: string, source: { messageId: number; surface: { surfaceId: string } | null }, action: unknown, data?: unknown) {
  return actionPost(createJsonRequest("http://localhost/api/chat/action", { nickname, messageId: source.messageId, surfaceId: source.surface?.surfaceId, action, data }), params(petId));
}
it("stores weather surfaces and suggestions in history; open_sheet resolves once and echoes its client action", async () => {
  await cacheSeoul(makeBundle()); const { user, pet } = await setup();
  const reply = await chat(pet.id, user.nickname, "날씨 어때?");
  expect(reply.messageId).toBeTypeOf("number"); expect(reply.surface.version).toBe("a2ui-lite/1"); expect(reply.suggestions).toHaveLength(3);
  const response = await act(pet.id, user.nickname, reply, { name: "open_sheet", context: { sheet: "weather", petId: pet.id } });
  expect(response.status).toBe(200); const body = await response.json(); expect(body.clientAction.name).toBe("open_sheet"); expect(body.sourceSurface.resolved.label).toBeTruthy();
  const replay = await act(pet.id, user.nickname, reply, { name: "open_sheet", context: { sheet: "weather", petId: pet.id } });
  expect(await replay.json()).toEqual(body);
  const history = await (await chatGet(new Request(`http://localhost/api/chat?nickname=${user.nickname}`), params(pet.id))).json();
  const original = history.messages.find((m: { id: number }) => m.id === reply.messageId);
  expect(original.surface.resolved).toMatchObject({ label: body.sourceSurface.resolved.label }); expect(original.resolved).toEqual(original.surface.resolved);
  expect(JSON.stringify(history)).not.toContain('"payload"');
});
it("show_day computes the requested date and send_message goes through normal dialogue", async () => {
  const { user, pet } = await setup("saju");
  const source = await chat(pet.id, user.nickname, "오늘 운세 어때?");
  const response = await act(pet.id, user.nickname, source, { name: "show_day", context: { offset: 1 } });
  expect(response.status).toBe(200); const tomorrow = await response.json(); expect(JSON.stringify(tomorrow.surface)).toContain("2026-12-06");
  const normal = await act(pet.id, user.nickname, tomorrow, { name: "send_message", context: { text: "안녕" } });
  expect(normal.status).toBe(200); expect((await normal.json()).suggestions.length).toBeGreaterThanOrEqual(2);
});
it("the outing form saves the owner time and confirms the actual rain chance in that hour", async () => {
  await cacheSeoul(makeBundle({ popAt: h => h === 8 ? 80 : 10 })); const { user, pet } = await setup();
  const source = await chat(pet.id, user.nickname, "비 와?");
  const form = await (await act(pet.id, user.nickname, source, "set_outing_time")).json();
  expect(form.surface.components.some((c: { type: string }) => c.type === "ChoicePicker")).toBe(true);
  const response = await act(pet.id, user.nickname, form, "set_outing_time", { outing_time: "08:30" });
  expect(response.status).toBe(200); const saved = await response.json(); expect(saved.reply).toContain("80%");
  expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).outingTime).toBe("08:30");
  const lines = await prisma.chatMessage.findMany({ where: { petId: pet.id, role: "user" } }); expect(lines.some(l => l.content === "우산 알림 08:30")).toBe(true);
});
it("meal submit uses only the stored foods and selected portions/slot; concurrent retries do not double-save", async () => {
  const { user, pet } = await setup("meal");
  const source = await chat(pet.id, user.nickname, "점심에 공기밥 먹었어");
  const request = { name: "submit", context: { formId: "meal_draft" } };
  const replies = await Promise.all([act(pet.id, user.nickname, source, request, { slot: "dinner", portion_0: 1.5 }), act(pet.id, user.nickname, source, request, { slot: "dinner", portion_0: 1.5 })]);
  expect(replies.some(r => r.status === 200)).toBe(true);
  const rows = await prisma.mealLog.findMany({ where: { petId: pet.id }, include: { items: true } });
  expect(rows).toHaveLength(1); expect(rows[0].slot).toBe("dinner"); expect(rows[0].items[0].portion).toBe(1.5);
  const replay = await act(pet.id, user.nickname, source, request, { slot: "lunch", portion_0: 2 }); expect(replay.status).toBe(200);
  expect(await prisma.mealLog.count({ where: { petId: pet.id } })).toBe(1);
  const stored = JSON.parse((await prisma.chatMessage.findUniqueOrThrow({ where: { id: source.messageId } })).surfaceJson!);
  expect(stored.surface.data).toMatchObject({ slot: "dinner", portion_0: 1.5 });
});
it("water records once and minors never receive kcal in either surfaces or legacy drafts/cards", async () => {
  const { user, pet } = await setup("meal", 2010);
  const draft = await chat(pet.id, user.nickname, "공기밥 먹었어"); expect(JSON.stringify(draft)).not.toMatch(/kcal|칼로리|열량/i);
  const r = await act(pet.id, user.nickname, draft, "log_water"); expect(r.status).toBe(200); const next = await r.json();
  await act(pet.id, user.nickname, draft, "log_water"); expect(await prisma.waterLog.count({ where: { petId: pet.id } })).toBe(1);
  expect(next.surface.components.some((c: { type: string }) => c.type === "Stepper")).toBe(true);
  expect((await act(pet.id, user.nickname, next, { name: "submit", context: { formId: "meal_draft" } })).status).toBe(200);
  expect(await prisma.mealLog.count({ where: { petId: pet.id } })).toBe(1);
});
it("submit uses the persisted form defaults when the client has not changed a binding", async () => {
  const { user, pet } = await setup("meal"); const source = await chat(pet.id, user.nickname, "공기밥 먹었어");
  const response = await act(pet.id, user.nickname, source, { name: "submit", context: { formId: "meal_draft" } });
  expect(response.status).toBe(200);
  const log = await prisma.mealLog.findFirstOrThrow({ where: { petId: pet.id }, include: { items: true } });
  expect(log.slot).toBe("breakfast"); expect(log.items[0].portion).toBe(1);
});
it.each(["accept", "snooze", "cancel"])("commitment %s uses the offer's real id", async action => {
  const { user, pet } = await setup("meal");
  const source = await chat(pet.id, user.nickname, "이번 주 점심 기록 세 번 남길래");
  const c = await prisma.petCommitment.findFirstOrThrow({ where: { petId: pet.id } });
  const response = await act(pet.id, user.nickname, source, { name: "commitment", context: { id: c.id, action } });
  expect(response.status).toBe(200); const after = await prisma.petCommitment.findUniqueOrThrow({ where: { id: c.id } });
  if (action === "accept") expect(after.status).toBe("accepted"); else if (action === "cancel") expect(after.status).toBe("cancelled"); else expect(after.nextCheckAt!.getTime()).toBeGreaterThan(at.getTime());
});
it("a different choice on an already resolved offer is rejected rather than replaying the first choice", async () => {
  const { user, pet } = await setup("meal"); const source = await chat(pet.id, user.nickname, "이번 주 점심 기록 세 번 남길래");
  const c = await prisma.petCommitment.findFirstOrThrow({ where: { petId: pet.id } });
  expect((await act(pet.id, user.nickname, source, { name: "commitment", context: { id: c.id, action: "accept" } })).status).toBe(200);
  expect((await act(pet.id, user.nickname, source, { name: "commitment", context: { id: c.id, action: "cancel" } })).status).toBe(400);
  expect((await prisma.petCommitment.findUniqueOrThrow({ where: { id: c.id } })).status).toBe("accepted");
});
it("rejects an unknown action and invalid portions without resolving or writing records", async () => {
  const { user, pet } = await setup("meal"); const source = await chat(pet.id, user.nickname, "공기밥 먹었어");
  expect((await act(pet.id, user.nickname, source, "run_code")).status).toBe(400);
  expect((await act(pet.id, user.nickname, source, "submit", { formId: "meal_draft", slot: "lunch", portion_0: 99 })).status).toBe(400);
  expect(await prisma.mealLog.count({ where: { petId: pet.id } })).toBe(0);
  expect(JSON.parse((await prisma.chatMessage.findUniqueOrThrow({ where: { id: source.messageId } })).surfaceJson!).surface.resolved).toBeNull();
});
it("proactive morning saju, weather, and lunch contacts persist their matching surfaces", async () => {
  await cacheSeoul(makeBundle());
  for (const [category, hour] of [["saju", "08:00"], ["weather", "07:30"], ["meal", "13:40"]]) {
    const { pet } = await setup(category); await evaluatePet(pet.id, kstInstant("2026-12-05", hour), { useLlm: false });
    const msg = await prisma.chatMessage.findFirstOrThrow({ where: { petId: pet.id, isProactive: true } });
    const stored = JSON.parse(msg.surfaceJson!); expect(stored.surface.version).toBe("a2ui-lite/1");
    expect(stored.surface.components[0].tone).toBe(category === "saju" ? "saju" : category);
  }
});
it("a risk action keeps the existing no-chat-persistence safety path", async () => {
  const { user, pet } = await setup("saju"); const source = await chat(pet.id, user.nickname, "안녕");
  expect(source.surface).toBeNull(); expect(source.suggestions.length).toBeGreaterThanOrEqual(2);
  const count = await prisma.chatMessage.count({ where: { petId: pet.id } });
  const response = await act(pet.id, user.nickname, source, { name: "send_message", context: { text: "죽고 싶어" } });
  expect(response.status).toBe(200); expect((await response.json()).safetyBlocked).toBe(true);
  expect(await prisma.chatMessage.count({ where: { petId: pet.id } })).toBe(count);
});
