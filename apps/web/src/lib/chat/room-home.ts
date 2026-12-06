import { randomUUID } from "node:crypto";
import type { ChatComponentDto, ChatRoomHomeDto, ChatSurfaceDto } from "../contracts";
import { prisma } from "../db";
import { ApiError } from "../users";
import { now, kstDateKey, shiftKstDate } from "../life/clock";
import { sajuSurfaceGuidance } from "../life/sajuVoice";
import { guessSlot, getMealTargetsFor, type MealProfileSummary } from "../meal/service";
import { ageFromBirthYear, isMealMinor } from "../meal/targets";
import { KOREAN_CITIES } from "../weather/cities";
import { makeSurface, sajuSurface } from "./surfaces";
import { sajuForUser, weatherFactsFor } from "./surfaces/reply";
import { airSurface, mealSlots, quickMealSurface, roomWeatherSurface, weekSurface } from "./surfaces/room";
import { surfaceDate } from "./surfaces/format";

export function homeSurfaceId(petId: number, toolId: string) { return `home:${petId}:${toolId}:${randomUUID()}`; }
export function bindSurfaceSource(surface: ChatSurfaceDto, id = surface.surfaceId): ChatSurfaceDto {
  surface.surfaceId = id;
  for (const c of surface.components) {
    if ("action" in c && c.action) c.action.context = { ...c.action.context, surfaceId: id };
    if (c.type === "Chips" || c.type === "Slots") for (const item of c.type === "Chips" ? c.options : c.items) if (item.action) item.action.context = { ...item.action.context, surfaceId: id };
  }
  return surface;
}
/** Read-only: opening a room never creates chat messages, rewards or meal tasks. */
export async function getChatRoomHome(userId: number, petId: number, at = now()): Promise<ChatRoomHomeDto> {
  const pet = await prisma.pet.findFirst({ where: { id: petId, userId }, include: { user: true, mealProfile: true } });
  if (!pet) throw new ApiError(404, "pet_not_found");
  const date = kstDateKey(at);
  const id = (tool: string) => homeSurfaceId(petId, tool);
  const tool = (toolId: string, label: string, icon: string, surface: ChatSurfaceDto): ChatRoomHomeDto["tools"][number] => ({ id: toolId, label, icon, surface });
  let board: ChatSurfaceDto;
  let tools: ChatRoomHomeDto["tools"];
  if (pet.category === "meal") {
    const [logs, water] = await Promise.all([
      prisma.mealLog.findMany({ where: { petId, date }, include: { items: true }, orderBy: { id: "asc" } }),
      prisma.waterLog.aggregate({ where: { petId, date }, _sum: { ml: true } }),
    ]);
    const parts: ChatComponentDto[] = [{ id: "title", type: "Text", style: "title", text: "오늘의 식사" }, mealSlots(logs, guessSlot(at))];
    const profile = pet.mealProfile;
    if (profile) {
      const targets = await getMealTargetsFor(petId, pet.user.birthYear, { ...profile, sex: profile.sex === "M" ? "M" : "F", activity: profile.activity as MealProfileSummary["activity"], mode: profile.mode as MealProfileSummary["mode"] });
      const ml = water._sum.ml ?? 0;
      parts.push({ id: "water", type: "Cups", label: `물 ${ml} / ${targets.waterGoalMl}mL`, filled: Math.floor(ml / profile.cupMl), total: Math.ceil(targets.waterGoalMl / profile.cupMl), action: { name: "log_water" } });
      if (!isMealMinor(ageFromBirthYear(pet.user.birthYear, at)) && profile.showKcal) {
        const used = logs.flatMap(l => l.items).reduce((sum, i) => sum + i.kcal, 0);
        parts.push({ id: "remaining", type: "Stat", label: "남은 섭취 범위", value: `${Math.max(0, Math.round(targets.min - used))}~${Math.max(0, Math.round(targets.max - used))}kcal` });
      }
    } else {
      parts.push({ id: "water", type: "Text", style: "caption", text: `마신 물 ${water._sum.ml ?? 0}mL` }, { id: "setup_hint", type: "Text", style: "caption", text: "식단 설정에서 물 목표를 정해 주세요" });
      parts.push({ id: "setup", type: "Button", label: "식단 설정", action: { name: "open_sheet", context: { sheet: "meal", mode: "setup", petId } } });
    }
    board = makeSurface(id("board"), "meal", parts);
    const waterId = id("meal_water"); const suggestId = id("meal_suggest"); const photoId = id("meal_photo");
    tools = [
      { id: "meal_photo", label: "사진", icon: "camera", surface: null, action: { name: "open_sheet", context: { sheet: "meal", mode: "photo", petId, surfaceId: photoId } } },
      tool("meal_quick", "빠른 기록", "plus", quickMealSurface(id("meal_quick"), guessSlot(at))),
      tool("meal_water", "+1 물", "water", makeSurface(waterId, "meal", [{ id: "title", type: "Text", style: "title", text: "물 한 잔 마셨나요?" }, { id: "save", type: "Button", label: "+1잔 기록", action: { name: "log_water" }, variant: "primary" }])),
      tool("meal_suggest", "뭐 먹지", "star", makeSurface(suggestId, "meal", [{ id: "ask", type: "Button", label: "다음 끼니 추천받기", action: { name: "send_message", context: { text: "오늘 뭐 먹을까?" } } }])),
    ];
  } else if (pet.category === "weather") {
    const facts = await weatherFactsFor(pet.user);
    board = roomWeatherSurface(id("board"), facts, at);
    if (!facts) { board.components.push({ id: "outing_time", type: "Stat", label: "외출 시간", value: pet.user.outingTime ?? "아직 정하지 않았어요" }); const root = board.components[0]; if ("children" in root) root.children.push("outing_time"); }
    tools = [
      tool("weather_outing", "외출 시간", "clock", makeSurface(id("weather_outing"), "weather", [{ id: "time", type: "TimeField", bind: "outing_time", label: "외출 시간", stepMinutes: 10 }, { id: "save", type: "Button", label: "시간 저장", variant: "primary", action: { name: "set_outing_time" } }], { outing_time: pet.user.outingTime })),
      tool("weather_forecast", "내일·주말", "records", makeSurface(id("weather_forecast"), "weather", [{ id: "days", type: "Chips", options: [{ label: "내일", action: { name: "send_message", context: { text: "내일 날씨 어때?" } } }, { label: "주말", action: { name: "send_message", context: { text: "주말 날씨 어때?" } } }] }])),
      tool("weather_city", "도시", "mapPin", makeSurface(id("weather_city"), "weather", [{ id: "city", type: "ChoicePicker", bind: "city", label: "예보를 볼 도시", options: KOREAN_CITIES.map(c => ({ value: c.name, label: c.name })) }, { id: "save", type: "Button", label: "도시 저장", variant: "primary", action: { name: "set_city" } }], { city: pet.user.locationName })),
      tool("weather_air", "미세먼지", "wind", airSurface(id("weather_air"), facts)),
    ];
  } else if (["saju", "compat", "love"].includes(pet.category)) {
    const { saju, fortune } = sajuForUser(pet.user, 0, at);
    board = sajuSurface({ id: id("board"), fortune, ...sajuSurfaceGuidance(saju, fortune, at), offset: 0 });
    const strip: ChatComponentDto = { id: "strip", type: "Slots", items: [-1, 0, 1].map((offset, i) => ({ label: ["어제", "오늘", "내일"][i], state: offset === 0 ? "now" : "empty", caption: surfaceDate(shiftKstDate(date, offset), "short"), action: { name: "show_date", context: { date: shiftKstDate(date, offset) } } })) };
    board.components.push(strip); const root = board.components[0]; if ("children" in root) root.children.push(strip.id);
    tools = [
      tool("saju_date", "날짜 고르기", "records", makeSurface(id("saju_date"), "saju", [{ id: "date", type: "DateField", bind: "date", label: "궁금한 날짜" }, { id: "show", type: "Button", label: "이날 보기", variant: "primary", action: { name: "show_date" } }], { date })),
      tool("saju_compat", "궁합", "heart", makeSurface(id("saju_compat"), "saju", [{ id: "name", type: "TextField", bind: "name", label: "상대 이름", placeholder: "이름 또는 별명" }, { id: "birth", type: "DateField", bind: "birthDate", label: "상대 생년월일", max: date }, { id: "show", type: "Button", label: "함께 보기", variant: "primary", action: { name: "compat" } }], { name: "", birthDate: null })),
      tool("saju_worry", "고민", "sparkle", makeSurface(id("saju_worry"), "saju", [{ id: "topic", type: "ChoicePicker", bind: "topic", label: "어떤 고민인가요?", options: ["일", "공부", "관계", "돈"].map(value => ({ value, label: value })) }, { id: "show", type: "Button", label: "오늘의 조언", variant: "primary", action: { name: "worry" } }], { topic: "일" })),
      tool("saju_week", "이번 주", "records", weekSurface(id("saju_week"), saju, at)),
    ];
  } else {
    board = makeSurface(id("board"), "neutral", [{ id: "title", type: "Text", style: "title", text: "오늘도 같이해요" }]); tools = [];
  }
  // Each nested tap can identify a home surface without a ChatMessage row.
  for (const s of [board, ...tools.flatMap(t => t.surface ? [t.surface] : [])]) bindSurfaceSource(s);
  return { board, tools };
}
