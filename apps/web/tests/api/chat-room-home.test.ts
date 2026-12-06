import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { prisma, resetDb, createJsonRequest } from "../helpers/db";
import { cacheSeoul, makeBundle } from "../helpers/weather";
import { GET as homeGet } from "@/app/api/pets/[id]/chat/home/route";
import { GET as foodSearch } from "@/app/api/foods/search/route";
import { POST as actionPost } from "@/app/api/pets/[id]/chat/action/route";
import { kstInstant, setDevClock } from "@/lib/life/clock";
import { setWeatherProvider } from "@/lib/weather/provider";
import { clearWeatherBackoff } from "@/lib/weather/service";
import type { ChatRoomHomeDto, ChatSurfaceDto } from "@/lib/contracts";
let seq = 0;
const at = kstInstant("2026-12-05", "12:00");
const params = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });
beforeEach(async () => { await resetDb(); setDevClock(at); vi.stubEnv("LLM_SKIP_OLLAMA", "1"); vi.stubEnv("LOCAL_LLM_BASE_URL", ""); clearWeatherBackoff(); setWeatherProvider({ name: "test", fetchBundle: async () => makeBundle() }); });
afterEach(() => { vi.unstubAllEnvs(); setDevClock(null); setWeatherProvider(null); });
async function setup(category: string, birthYear = 2000) {
  const user = await prisma.user.create({ data: { nickname: `room_${++seq}`, birthYear, birthDate: `${birthYear}-01-01` } });
  const pet = await prisma.pet.create({ data: { userId: user.id, name: category, category, track: category === "meal" ? "goal" : "life", species: "panda", genomeJson: "{}" } });
  if (category === "meal") await prisma.mealProfile.create({ data: { petId: pet.id, sex: "F", heightCm: 160, weightKg: 55, activity: 2, mode: "balance", showKcal: true, cupMl: 250 } });
  return { user, pet };
}
async function home(petId: number, nickname: string): Promise<ChatRoomHomeDto> {
  const response = await homeGet(new Request(`http://localhost/home?nickname=${nickname}`), params(petId)); expect(response.status).toBe(200); return (await response.json()).home;
}
async function action(petId: number, nickname: string, surface: ChatSurfaceDto, name: string, data: Record<string, unknown> = {}, context: Record<string, unknown> = {}) {
  return actionPost(createJsonRequest("http://localhost/action", { nickname, surfaceId: surface.surfaceId, action: { name, context }, data }), params(petId));
}
function tool(h: ChatRoomHomeDto, id: string) { const found = h.tools.find(t => t.id === id)!; expect(found).toBeTruthy(); expect(found.surface).toBeTruthy(); return found.surface!; }

it("meal board reflects actual slots, current slot, water and adult intake; GET creates no chat messages", async () => {
  const { user, pet } = await setup("meal");
  await prisma.mealLog.create({ data: { petId: pet.id, date: "2026-12-05", slot: "breakfast" } });
  await prisma.waterLog.create({ data: { petId: pet.id, date: "2026-12-05", ml: 250, source: "tap" } });
  const h = await home(pet.id, user.nickname);
  const slots = h.board.components.find(c => c.type === "Slots");
  expect(slots?.type === "Slots" && slots.items.map(i => i.state)).toEqual(["done", "now", "empty", "empty"]);
  expect(h.board.components.find(c => c.type === "Cups")).toMatchObject({ filled: 1 });
  expect(h.board.components.some(c => c.type === "Stat" && c.value.includes("kcal"))).toBe(true);
  expect(tool(h, "meal_quick").components.some(c => c.type === "SearchSelect" && c.source === "foods")).toBe(true);
  expect(await prisma.chatMessage.count({ where: { petId: pet.id } })).toBe(0);
});
it("minor and unconfigured meal boards never expose kcal or body weight", async () => {
  const { user, pet } = await setup("meal", 2010); const h = await home(pet.id, user.nickname);
  expect(JSON.stringify(h)).not.toMatch(/kcal|칼로리|열량|체중|weightKg/i);
  await prisma.mealProfile.delete({ where: { petId: pet.id } });
  expect(JSON.stringify(await home(pet.id, user.nickname))).not.toMatch(/NaN|kcal|weightKg/i);
});
it("weather board and tools use cached facts and TimeField, curated cities, and air data", async () => {
  await cacheSeoul(makeBundle()); const { user, pet } = await setup("weather"); const h = await home(pet.id, user.nickname);
  expect(h.board.components.some(c => c.type === "Timeline")).toBe(true);
  expect(tool(h, "weather_outing").components.some(c => c.type === "TimeField")).toBe(true);
  expect(tool(h, "weather_city").components.find(c => c.type === "Chips")).toMatchObject({ layout: "tiles", options: expect.arrayContaining([expect.objectContaining({ label: "서울" })]) });
  expect(JSON.stringify(tool(h, "weather_air"))).toContain("미세먼지");
  await prisma.weatherCache.deleteMany(); const empty = await home(pet.id, user.nickname);
  expect(JSON.stringify(empty.board)).not.toMatch(/0%|NaN|undefined/);
});
it("saju board has a real day strip and ready date/compat/worry/week tools", async () => {
  const { user, pet } = await setup("saju"); const h = await home(pet.id, user.nickname);
  const slots = h.board.components.find(c => c.type === "Slots");
  expect(slots?.type === "Slots" && slots.items.map(s => s.label)).toEqual(["어제", "오늘", "내일"]);
  expect(tool(h, "saju_date").components.filter(c => c.type === "Slots" && c.layout === "strip")).toHaveLength(2);
  expect(tool(h, "saju_compat").components.some(c => c.type === "TextField")).toBe(true);
  expect(tool(h, "saju_week").components.find(c => c.type === "Slots")).toMatchObject({ items: expect.arrayContaining([expect.objectContaining({ state: "now" })]) });
});
it("search ranks prefixes before contains, includes only the owner's custom foods, caps at eight and has no nutrition fields", async () => {
  const { user } = await setup("meal", 2010);
  for (const name of ["아침 라임볼", "라임그릇"]) await prisma.customFood.create({ data: { userId: user.id, name, aliases: "라임별명", servingG: 100, kcal: 100, carbG: 20, proteinG: 2, fatG: 1 } });
  const response = await foodSearch(new Request(`http://localhost/foods/search?nickname=${user.nickname}&q=라임`));
  const body = await response.json(); expect(body.items.map((i: { name: string }) => i.name)).toEqual(["라임그릇", "아침 라임볼"]);
  expect(JSON.stringify(body)).not.toMatch(/kcal|weight|칼로리|체중/i);
  const all = await (await foodSearch(new Request(`http://localhost/foods/search?nickname=${user.nickname}&q=`))).json(); expect(all.items.length).toBeLessThanOrEqual(8);
});
it("quick log writes selected foods/portions once and updates the board, while slot opens a preset food picker", async () => {
  const { user, pet } = await setup("meal"); const h = await home(pet.id, user.nickname);
  const quick = tool(h, "meal_quick");
  const response = await action(pet.id, user.nickname, quick, "log_meal_quick", { foods: ["F01", "F02"], portions: [1.5, .5], slot: "lunch" });
  expect(response.status).toBe(200); const body = await response.json(); expect(body.home.board.components.some((c: { type: string }) => c.type === "Slots")).toBe(true);
  const replay = await action(pet.id, user.nickname, quick, "log_meal_quick", { foods: ["F01"], portions: [2], slot: "dinner" }); expect(await replay.json()).toEqual(body);
  const logs = await prisma.mealLog.findMany({ where: { petId: pet.id }, include: { items: true } }); expect(logs).toHaveLength(1); expect(logs[0].items.map(i => i.portion)).toEqual([1.5, .5]);
  const fresh = await home(pet.id, user.nickname); const preset = await action(pet.id, user.nickname, fresh.board, "log_slot", { slot: "dinner" });
  expect(preset.status).toBe(200); expect((await preset.json()).surface.data.slot).toBe("dinner");
});
it("quick food selection returns per-food steppers for confirmation when stage=draft", async () => {
  const { user, pet } = await setup("meal"); const h = await home(pet.id, user.nickname);
  const response = await action(pet.id, user.nickname, tool(h, "meal_quick"), "log_meal_quick", { foods: ["F01", "F02"], slot: "lunch" }, { stage: "draft" });
  const body = await response.json(); expect(response.status).toBe(200); expect(body.surface.components.filter((c: { type: string }) => c.type === "Stepper")).toHaveLength(2);
  expect(await prisma.mealLog.count({ where: { petId: pet.id } })).toBe(0);
});
it("city and outing actions save real settings and refresh the room; invalid cities do not write", async () => {
  await cacheSeoul(makeBundle()); const { user, pet } = await setup("weather"); let h = await home(pet.id, user.nickname);
  expect((await action(pet.id, user.nickname, tool(h, "weather_city"), "set_city", { city: "없는도시" })).status).toBe(400);
  const city = await action(pet.id, user.nickname, tool(h, "weather_city"), "set_city", { city: "부산" }); expect(city.status).toBe(200);
  expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).locationName).toBe("부산");
  h = await home(pet.id, user.nickname); const time = await action(pet.id, user.nickname, tool(h, "weather_outing"), "set_outing_time", { outing_time: "18:30" }); expect(time.status).toBe(200);
  expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).outingTime).toBe("18:30");
});
it("date, compatibility and the seven-day week use the existing saju engines and persist resolved user lines", async () => {
  const { user, pet } = await setup("saju"); let h = await home(pet.id, user.nickname);
  const date = await action(pet.id, user.nickname, tool(h, "saju_date"), "show_date", { date: "2026-12-08" }); expect(date.status).toBe(200); expect(JSON.stringify((await date.json()).surface)).toContain("2026-12-08");
  h = await home(pet.id, user.nickname); const compat = await action(pet.id, user.nickname, tool(h, "saju_compat"), "compat", { name: "민수", birthDate: "2001-03-15" }); expect(compat.status).toBe(200); expect(JSON.stringify(await compat.json())).toContain("민수");
  h = await home(pet.id, user.nickname); const week = await action(pet.id, user.nickname, tool(h, "saju_week"), "show_week"); const w = await week.json(); expect(week.status).toBe(200);
  expect(w.surface.components.find((c: { type: string }) => c.type === "Slots").items).toHaveLength(7);
  expect((await prisma.chatMessage.findMany({ where: { petId: pet.id, role: "user" } })).every(m => !!m.content)).toBe(true);
});
it.each(["일", "공부", "관계", "돈"])("worry %s gives topic-specific guidance anchored to today's reading", async topic => {
  const { user, pet } = await setup("saju"); const h = await home(pet.id, user.nickname);
  const response = await action(pet.id, user.nickname, tool(h, "saju_worry"), "worry", { topic }); expect(response.status).toBe(200); const body = await response.json();
  expect(body.reply.length).toBeGreaterThan(10); expect(JSON.stringify(body.surface)).toContain(topic); expect(body.home).toBeTruthy();
});

it("a ready weather chip runs normal dialogue, persists its resolved user card, and shows future rather than today's data", async () => {
  await cacheSeoul(makeBundle({ tomorrowPopMax: 87 })); const { user, pet } = await setup("weather");
  const h = await home(pet.id, user.nickname);
  const response = await action(pet.id, user.nickname, tool(h, "weather_forecast"), "send_message", {}, { text: "내일 날씨 어때?" });
  expect(response.status).toBe(200); const body = await response.json();
  expect(body.factBadge).toBe("내일 날씨"); expect(JSON.stringify(body.surface)).toContain("87%"); expect(JSON.stringify(body.surface)).toContain("2026-12-06");
  const owner = await prisma.chatMessage.findUniqueOrThrow({ where: { id: body.sourceMessageId } });
  expect(owner.role).toBe("user"); expect(owner.content).toBe("내일 날씨 어때?"); expect(JSON.parse(owner.surfaceJson!).surface.resolved.label).toBeTruthy();
  const fresh = await home(pet.id, user.nickname);
  const weekend = await action(pet.id, user.nickname, tool(fresh, "weather_forecast"), "send_message", {}, { text: "주말 날씨 어때?" });
  const w = await weekend.json(); expect(w.reply).toContain("12월 6일"); expect(w.reply).toContain("87%");
});
it("home water and native photo tools work, and an old meal submit returns the refreshed board", async () => {
  const { user, pet } = await setup("meal"); let h = await home(pet.id, user.nickname);
  const water = await action(pet.id, user.nickname, h.board, "log_water"); expect(water.status).toBe(200); expect((await water.json()).home.board.components.find((c: { type: string }) => c.type === "Cups").filled).toBe(1);
  h = await home(pet.id, user.nickname); const photo = h.tools.find(t => t.id === "meal_photo")!;
  const opened = await actionPost(createJsonRequest("http://localhost/action", { nickname: user.nickname, action: photo.action }), params(pet.id));
  expect(opened.status).toBe(200); expect((await opened.json()).clientAction.context.mode).toBe("photo");
  h = await home(pet.id, user.nickname);
  const drafted = await (await action(pet.id, user.nickname, tool(h, "meal_quick"), "log_meal_quick", { foods: ["F01"], slot: "lunch" }, { stage: "draft" })).json();
  const saved = await actionPost(createJsonRequest("http://localhost/action", { nickname: user.nickname, messageId: drafted.messageId, surfaceId: drafted.surface.surfaceId, action: { name: "submit", context: { formId: "meal_draft" } }, data: { portion_0: 1.5, slot: "lunch" } }), params(pet.id));
  const b = await saved.json(); expect(saved.status).toBe(200); expect(b.home.board.components.find((c: { type: string }) => c.type === "Slots").items[1].state).toBe("done");
});
it("minor quick save and draft responses have no kcal or weight, even when the profile showKcal flag is true", async () => {
  const { user, pet } = await setup("meal", 2010); const h = await home(pet.id, user.nickname);
  const draft = await action(pet.id, user.nickname, tool(h, "meal_quick"), "log_meal_quick", { foods: ["F01"], slot: "lunch" }, { stage: "draft" });
  expect(JSON.stringify(await draft.json())).not.toMatch(/kcal|칼로리|열량|weightKg|체중/i);
  const fresh = await home(pet.id, user.nickname); const saved = await action(pet.id, user.nickname, tool(fresh, "meal_quick"), "log_meal_quick", { foods: ["F01"], slot: "lunch" });
  expect(saved.status).toBe(200); expect(JSON.stringify(await saved.json())).not.toMatch(/kcal|칼로리|열량|weightKg|체중/i);
});
it("bad dates, unknown actions, wrong pet tools and unrecognised foods return 400 without side effects", async () => {
  const { user, pet } = await setup("saju"); const h = await home(pet.id, user.nickname);
  expect((await action(pet.id, user.nickname, tool(h, "saju_date"), "show_date", { date: "2026-02-30" })).status).toBe(400);
  expect((await action(pet.id, user.nickname, h.board, "surprise")).status).toBe(400);
  expect((await action(pet.id, user.nickname, h.board, "log_meal_quick", { foods: ["F01"], slot: "lunch" })).status).toBe(400);
  const m = await setup("meal"); const mh = await home(m.pet.id, m.user.nickname);
  expect((await action(m.pet.id, m.user.nickname, tool(mh, "meal_quick"), "log_meal_quick", { foods: ["UNKNOWN"], slot: "lunch" })).status).toBe(400);
  expect(await prisma.chatMessage.count()).toBe(0); expect(await prisma.mealLog.count()).toBe(0);
});
it("safety-blocked home dialogue leaves no owner text in chat or action receipts", async () => {
  const { user, pet } = await setup("meal"); const h = await home(pet.id, user.nickname); const text = "죽고 싶어 자살할래";
  const response = await action(pet.id, user.nickname, tool(h, "meal_suggest"), "send_message", {}, { text });
  expect(response.status).toBe(200); const b = await response.json(); expect(b.safetyBlocked).toBe(true);
  expect(await prisma.chatMessage.count({ where: { petId: pet.id } })).toBe(0);
  expect(JSON.stringify(await prisma.agentEvent.findMany({ where: { petId: pet.id } }))).not.toContain(text);
});
it("concurrent submissions share one receipt and cannot double-save a meal", async () => {
  const { user, pet } = await setup("meal"); const h = await home(pet.id, user.nickname); const quick = tool(h, "meal_quick");
  const rs = await Promise.all([1, 2].map(() => action(pet.id, user.nickname, quick, "log_meal_quick", { foods: ["F01"], slot: "lunch" })));
  expect(rs.map(r => r.status)).toContain(200); expect(rs.every(r => [200, 409].includes(r.status))).toBe(true);
  expect(await prisma.mealLog.count({ where: { petId: pet.id } })).toBe(1);
});
it("inline second-stage submit works with surfaceId only, matching both web and Mac tool hosts", async () => {
  const { user, pet } = await setup("meal"); const h = await home(pet.id, user.nickname);
  const drafted = await (await action(pet.id, user.nickname, tool(h, "meal_quick"), "log_meal_quick", { foods: ["F01"], slot: "lunch" }, { stage: "draft" })).json();
  const response = await action(pet.id, user.nickname, drafted.surface, "submit", { portion_0: 1.5, slot: "lunch" }, { formId: "meal_draft" });
  expect(response.status).toBe(200); const body = await response.json(); expect(body.home.board.components.find((c: { type: string }) => c.type === "Slots").items[1].state).toBe("done");
  const again = await action(pet.id, user.nickname, drafted.surface, "submit", { portion_0: 2, slot: "dinner" }, { formId: "meal_draft" });
  expect(await again.json()).toEqual(body); expect(await prisma.mealLog.count({ where: { petId: pet.id } })).toBe(1);
});
it("an arbitrary date's caution chip stays on that date instead of falling back to today", async () => {
  const { user, pet } = await setup("saju"); const h = await home(pet.id, user.nickname);
  const shown = await (await action(pet.id, user.nickname, tool(h, "saju_date"), "show_date", { date: "2026-12-15" })).json();
  const nav = shown.surface.components.find((c: { type: string }) => c.type === "Chips");
  const caution = nav.options.find((o: { label: string }) => o.label === "조심할 것");
  expect(caution.action).toMatchObject({ name: "show_date", context: { date: "2026-12-15", mode: "caution" } });
  const response = await actionPost(createJsonRequest("http://localhost/action", { nickname: user.nickname, messageId: shown.messageId, surfaceId: shown.surface.surfaceId, action: caution.action }), params(pet.id));
  expect(response.status).toBe(200); expect(JSON.stringify((await response.json()).surface)).toContain("2026-12-15");
});
it("button context wins over the source form's default day and mode, as real renderers submit all bindings", async () => {
  const { user, pet } = await setup("saju"); const h = await home(pet.id, user.nickname);
  const strip = h.board.components.find(c => c.type === "Slots"); const tomorrow = strip?.type === "Slots" ? strip.items[2].action! : null;
  const response = await actionPost(createJsonRequest("http://localhost/action", { nickname: user.nickname, surfaceId: h.board.surfaceId, action: tomorrow, data: h.board.data }), params(pet.id));
  const b = await response.json(); expect(response.status).toBe(200); expect(b.surface.data.date).toBe("2026-12-06");
  const nav = b.surface.components.find((c: { type: string }) => c.type === "Chips"); const today = nav.options.find((o: { label: string }) => o.label === "오늘").action;
  const back = await actionPost(createJsonRequest("http://localhost/action", { nickname: user.nickname, messageId: b.messageId, surfaceId: b.surface.surfaceId, action: today, data: b.surface.data }), params(pet.id));
  expect(back.status).toBe(200); expect((await back.json()).surface.data.date).toBe("2026-12-05");
});
it("home card copy has plain Korean dates, no joined metadata, and bounded noun stats", async () => {
  for (const category of ["saju", "weather", "meal"]) {
    if (category === "weather") await cacheSeoul(makeBundle());
    const { user, pet } = await setup(category); const h = await home(pet.id, user.nickname);
    for (const s of [h.board, ...h.tools.flatMap(t => t.surface ? [t.surface] : [])]) {
      for (const c of s.components) {
        if (c.type === "Stat") expect(c.value.length, `${category} ${c.label}: ${c.value}`).toBeLessThanOrEqual(c.label === "조심할 것" ? 28 : 14);
        const visible = c.type === "Text" ? c.text : c.type === "Stat" ? `${c.label} ${c.value}` : c.type === "Timeline" ? c.items.map(i => i.label).join(" ") : c.type === "Slots" ? c.items.map(i => `${i.label} ${i.caption ?? ""}`).join(" ") : "";
        expect(visible).not.toMatch(/·|\d{4}-\d{2}-\d{2}/);
      }
    }
  }
});
