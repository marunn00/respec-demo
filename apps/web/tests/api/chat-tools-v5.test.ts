import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { prisma, resetDb, createJsonRequest } from "../helpers/db";
import { makeBundle } from "../helpers/weather";
import { GET as homeGet } from "@/app/api/pets/[id]/chat/home/route";
import { POST as actionPost } from "@/app/api/pets/[id]/chat/action/route";
import { kstInstant, setDevClock } from "@/lib/life/clock";
import { setWeatherProvider } from "@/lib/weather/provider";
import { clearWeatherBackoff } from "@/lib/weather/service";
import { KOREAN_CITIES } from "@/lib/weather/cities";
import { computeDailyFortune, computeFourPillars } from "@/lib/saju";
import { themeIcon } from "@/lib/chat/surfaces/tools";
import { surfaceKeyword } from "@/lib/chat/surfaces/format";
import type { ChatActionDto, ChatRoomHomeDto, ChatSurfaceDto } from "@/lib/contracts";

const at = kstInstant("2026-12-06", "12:00");
let seq = 0;
const params = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });
beforeEach(async () => {
  await resetDb(); setDevClock(at); vi.stubEnv("LLM_SKIP_OLLAMA", "1"); vi.stubEnv("LOCAL_LLM_BASE_URL", "");
  clearWeatherBackoff(); setWeatherProvider({ name: "test", fetchBundle: async () => makeBundle() });
});
afterEach(() => { vi.unstubAllEnvs(); setDevClock(null); setWeatherProvider(null); });
async function setup(category = "saju", birthYear = 2000) {
  const user = await prisma.user.create({ data: { nickname: `toolv5_${++seq}`, birthYear, birthDate: `${birthYear}-01-01` } });
  const pet = await prisma.pet.create({ data: { userId: user.id, category, name: "별이", track: category === "meal" ? "goal" : "life", species: "panda", genomeJson: "{}" } });
  if (category === "meal") await prisma.mealProfile.create({ data: { petId: pet.id, sex: "F", heightCm: 160, weightKg: 55, activity: 2, mode: "balance", showKcal: true, cupMl: 250 } });
  const home = async (): Promise<ChatRoomHomeDto> => {
    const res = await homeGet(new Request(`http://localhost/home?nickname=${user.nickname}`), params(pet.id)); expect(res.status).toBe(200); return (await res.json()).home;
  };
  const act = (surface: ChatSurfaceDto, action: ChatActionDto, data: Record<string, unknown> = surface.data ?? {}) => actionPost(createJsonRequest("http://localhost/action", { nickname: user.nickname, surfaceId: surface.surfaceId, action, data }), params(pet.id));
  return { user, pet, home, act };
}
function tool(h: ChatRoomHomeDto, id: string) { return h.tools.find(t => t.id === id)!.surface!; }
function strips(s: ChatSurfaceDto) { return s.components.filter(c => c.type === "Slots"); }
function button(s: ChatSurfaceDto, label: string) { return s.components.find(c => c.type === "Button" && c.label === label)! as Extract<ChatSurfaceDto["components"][number], { type: "Button" }>; }

it("nearby dates are two Mon–Sun strips across month boundaries and send immediately", async () => {
  const t = await setup(); const s = tool(await t.home(), "saju_date"); const weeks = strips(s);
  expect(weeks).toHaveLength(2); expect(weeks.map(w => w.layout)).toEqual(["strip", "strip"]);
  for (const w of weeks) expect(w.items.map(i => i.label)).toEqual(["월", "화", "수", "목", "금", "토", "일"]);
  expect(weeks[0].items.map(i => i.caption)).toEqual(["30", "1", "2", "3", "4", "5", "6"]);
  expect(weeks[1].items.map(i => i.caption)).toEqual(["7", "8", "9", "10", "11", "12", "13"]);
  expect(weeks[0].items.map(i => i.state)).toEqual(["empty", "empty", "empty", "empty", "empty", "empty", "now"]);
  expect(s.components.filter(c => c.type === "DateField")).toHaveLength(0);
  expect(s.components.some(c => c.type === "Button" && c.variant !== "secondary")).toBe(false);
  expect(button(s, "다른 날 고르기").variant).toBe("secondary");
  expect(s.components).toContainEqual(expect.objectContaining({ type: "Text", style: "caption", text: "다음 주" }));
  const res = await t.act(s, weeks[1].items[2].action!); expect(res.status).toBe(200);
  const body = await res.json(); expect(body.surface.data.date).toBe("2026-12-09"); expect(body.reply).not.toContain("·"); expect(body.sourceResolved).toBeTruthy();
});
it("the strip's week rolls over at KST midnight rather than the host timezone", async () => {
  setDevClock(kstInstant("2026-12-07", "00:00")); const t = await setup(); const s = tool(await t.home(), "saju_date");
  expect(strips(s)[0].items[0]).toMatchObject({ label: "월", caption: "7", state: "now", action: { name: "show_date", context: { date: "2026-12-07" } } });
});
it("other dates open just one DateField and one primary action, then return the selected day's facts", async () => {
  const t = await setup(); const s = tool(await t.home(), "saju_date");
  const response = await t.act(s, button(s, "다른 날 고르기").action); expect(response.status).toBe(200);
  const follow = (await response.json()).surface as ChatSurfaceDto;
  expect(follow.components.filter(c => c.type === "DateField")).toHaveLength(1);
  expect(follow.components.filter(c => c.type === "Button")).toHaveLength(1);
  expect(button(follow, "이날 보기").variant).toBe("primary");
  expect(await prisma.lifeReading.count()).toBe(0);
  const res = await t.act(follow, button(follow, "이날 보기").action, { date: "2027-01-02" }); expect(res.status).toBe(200);
  expect((await res.json()).surface.data.date).toBe("2027-01-02");
});
it("worry is four icon tiles without a picker or confirmation button, and each tile runs its topic", async () => {
  const t = await setup();
  for (const topic of ["일", "공부", "관계", "돈"]) {
    const s = tool(await t.home(), "saju_worry"); const chips = s.components.find(c => c.type === "Chips")!;
    expect(chips.layout).toBe("tiles"); expect(chips.options.map(o => [o.label, o.icon])).toEqual([["일", "notes"], ["공부", "book"], ["관계", "heart"], ["돈", "coins"]]);
    expect(s.components.some(c => ["ChoicePicker", "Button"].includes(c.type))).toBe(false);
    const res = await t.act(s, chips.options.find(o => o.label === topic)!.action); expect(res.status).toBe(200); const body = await res.json(); expect(JSON.stringify(body.surface)).toContain(`${topic} 고민`); expect(body.reply).not.toContain("·");
  }
});
it("compatibility has name, year/month/day steppers, no calendar, and one primary action", async () => {
  const t = await setup(); const s = tool(await t.home(), "saju_compat");
  expect(s.components.find(c => c.type === "TextField")).toMatchObject({ label: "상대 이름", bind: "name" });
  expect(s.components.filter(c => c.type === "Stepper").map(c => [c.bind, c.min, c.max, c.unit])).toEqual([["birth_year", 1940, 2026, "년"], ["birth_month", 1, 12, "월"], ["birth_day", 1, 31, "일"]]);
  expect(s.data).toMatchObject({ birth_year: 2000, birth_month: 1, birth_day: 1 });
  expect(s.components.some(c => c.type === "DateField")).toBe(false); expect(button(s, "궁합 보기").variant).toBe("primary");
});
it("compat assembles a real leap-day birth date and keeps action replay idempotent", async () => {
  const t = await setup(); const s = tool(await t.home(), "saju_compat"); const data = { name: "민수", birth_year: 2000, birth_month: 2, birth_day: 29 };
  const res = await t.act(s, button(s, "궁합 보기").action, data); expect(res.status).toBe(200); const body = await res.json(); expect(body.reply).toContain("민수");
  expect((await prisma.lifeReading.findFirstOrThrow()).targetBirthDate).toBe("2000-02-29");
  expect(await (await t.act(s, button(s, "궁합 보기").action, data)).json()).toEqual(body); expect(await prisma.lifeReading.count()).toBe(1);
});
it.each([[2001, 2, 29], [2000, 4, 31], [2000, 2, 30], [2027, 1, 1]])("invalid compat %i-%i-%i returns a friendly correction card without a reading", async (year, month, day) => {
  const t = await setup(); const s = tool(await t.home(), "saju_compat");
  const res = await t.act(s, button(s, "궁합 보기").action, { name: "민수", birth_year: year, birth_month: month, birth_day: day });
  expect(res.status).toBe(200); const body = await res.json(); expect(body.intent).toBe("compat_invalid_date"); expect(body.reply).toMatch(/생일|날짜|월|일/);
  expect(body.surface.components.filter((c: { type: string }) => c.type === "Stepper")).toHaveLength(3); expect(await prisma.lifeReading.count()).toBe(0);
  const corrected = await t.act(body.surface, button(body.surface, "궁합 보기").action, { name: "민수", birth_year: 2000, birth_month: 2, birth_day: 29 }); expect(corrected.status).toBe(200); expect(await prisma.lifeReading.count()).toBe(1);
});
it("previous DateField clients can still submit birthDate explicitly", async () => {
  const t = await setup(); const s = tool(await t.home(), "saju_compat");
  const res = await t.act(s, { name: "compat" }, { name: "민수", birthDate: "2001-03-15" }); expect(res.status).toBe(200);
  expect((await prisma.lifeReading.findFirstOrThrow()).targetBirthDate).toBe("2001-03-15");
  const source = await prisma.chatMessage.findFirstOrThrow({ where: { petId: t.pet.id, role: "user" } });
  expect(JSON.parse(source.surfaceJson!).surface.data).toMatchObject({ birth_year: 2001, birth_month: 3, birth_day: 15 });
});
it("the week's strip has only weekday, day number and a theme icon, followed by one real daily line", async () => {
  const t = await setup(); const s = tool(await t.home(), "saju_week"); const w = strips(s)[0];
  expect(strips(s)).toHaveLength(1); expect(w.layout).toBe("strip"); expect(w.items).toHaveLength(7);
  expect(w.items.map(i => i.label)).toEqual(["월", "화", "수", "목", "금", "토", "일"]);
  for (const i of w.items) { expect(i.caption).toMatch(/^\d{1,2}$/); expect(["book", "notes", "message", "trophy", "heart", "moon", "zap", "star"]).toContain(i.icon); expect(i.action?.name).toBe("show_date"); }
  const fortune = computeDailyFortune(computeFourPillars("2000-01-01", null), "2026-12-06");
  expect(w.items[6].icon).toBe(themeIcon(fortune.theme));
  const text = s.components.filter(c => c.type === "Text"); expect(text).toHaveLength(1); expect(text[0]).toMatchObject({ style: "body", text: expect.stringContaining(`오늘은 ${surfaceKeyword(fortune.theme)}, `) });
  expect(text[0].text).toMatch(/잘 맞아요$/);
});
it("cities are at most four nearby tiles, with other cities available as a follow-up", async () => {
  const t = await setup("weather"); const busan = KOREAN_CITIES.find(c => c.name === "부산")!;
  await prisma.user.update({ where: { id: t.user.id }, data: { locationName: busan.name, locationLat: busan.lat, locationLon: busan.lon } });
  const s = tool(await t.home(), "weather_city"); const chips = s.components.find(c => c.type === "Chips")!;
  expect(chips.layout).toBe("tiles"); expect(chips.options).toHaveLength(4); expect(chips.options[0].label).toBe("부산"); expect(chips.options.map(o => o.label)).not.toContain("서울");
  expect(s.components.some(c => c.type === "ChoicePicker")).toBe(false); expect(button(s, "다른 도시").variant).toBe("secondary");
  const response = await t.act(s, button(s, "다른 도시").action); expect(response.status).toBe(200); const follow = (await response.json()).surface as ChatSurfaceDto;
  const picker = follow.components.find(c => c.type === "ChoicePicker")!; expect(picker.options).toHaveLength(KOREAN_CITIES.length);
  const saved = await t.act(follow, { name: "set_city" }, { city: "서울" }); expect(saved.status).toBe(200); expect((await prisma.user.findUniqueOrThrow({ where: { id: t.user.id } })).locationName).toBe("서울");
});
it("outing is one TimeField and one primary action; meal recording remains two-step for a minor", async () => {
  const w = await setup("weather"); const outing = tool(await w.home(), "weather_outing");
  expect(outing.components.filter(c => c.type !== "Card").map(c => c.type)).toEqual(["TimeField", "Button"]); expect(button(outing, "시간 저장").variant).toBe("primary");
  const m = await setup("meal", 2010); const first = tool(await m.home(), "meal_quick"); const next = first.components.find(c => c.type === "Button")!;
  expect(first.components.some(c => c.type === "SearchSelect")).toBe(true);
  const draft = await (await m.act(first, next.action, { foods: ["F01", "F02"], slot: "lunch" })).json();
  expect(draft.surface.components.filter((c: { type: string }) => c.type === "Stepper")).toHaveLength(2); expect(await prisma.mealLog.count()).toBe(0); expect(JSON.stringify(draft)).not.toMatch(/kcal|체중|칼로리/i);
  const saved = await m.act(draft.surface, { name: "submit", context: { formId: "meal_draft" } }, { portion_0: 1, portion_1: .5, slot: "lunch" }); expect(saved.status).toBe(200); expect(await prisma.mealLog.count()).toBe(1);
});
it("new follow-up actions cannot use another pet topic", async () => {
  const t = await setup("weather"); const h = await t.home(); expect((await t.act(h.board, { name: "open_date_picker" })).status).toBe(400);
  const s = await setup(); expect((await s.act((await s.home()).board, { name: "open_city_picker" })).status).toBe(400);
});
it("a city tile applies immediately, retries replay, and a different tile on the closed card is rejected", async () => {
  const t = await setup("weather"); const s = tool(await t.home(), "weather_city"); const chips = s.components.find(c => c.type === "Chips")!;
  const first = await t.act(s, chips.options[0].action); expect(first.status).toBe(200); const body = await first.json();
  expect((await prisma.user.findUniqueOrThrow({ where: { id: t.user.id } })).locationName).toBe(chips.options[0].label);
  expect(await (await t.act(s, chips.options[0].action)).json()).toEqual(body);
  expect((await t.act(s, chips.options[1].action)).status).toBe(400);
});
