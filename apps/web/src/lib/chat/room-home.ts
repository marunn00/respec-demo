import { randomUUID } from "node:crypto";
import type { ChatActionDto, ChatComponentDto, ChatRoomHomeDto, ChatSurfaceDto } from "../contracts";
import { prisma } from "../db";
import { ApiError } from "../users";
import { now, kstDateKey, shiftKstDate } from "../life/clock";
import { sajuSurfaceGuidance } from "../life/sajuVoice";
import { guessSlot, getMealTargetsFor, type MealProfileSummary } from "../meal/service";
import { ageFromBirthYear, isMealMinor } from "../meal/targets";
import { makeSurface, sajuSurface } from "./surfaces";
import { sajuForUser, weatherFactsFor } from "./surfaces/reply";
import { airSurface, mealSlots, quickMealSurface, roomWeatherSurface, weekSurface } from "./surfaces/room";
import { surfaceDate } from "./surfaces/format";
import { studyFacts } from "../study/service";
import { cityChoiceSurface, compatibilitySurface, dateChoiceSurface, worrySurface } from "./surfaces/tools";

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
      tool("meal_water", "+1 물", "water", makeSurface(waterId, "meal", [{ id: "save", type: "Button", label: "한 잔 기록", action: { name: "log_water" }, variant: "primary" }])),
      tool("meal_suggest", "뭐 먹지", "star", makeSurface(suggestId, "meal", [{ id: "ask", type: "Button", label: "메뉴 추천", variant: "primary", action: { name: "send_message", context: { text: "오늘 뭐 먹을까?" } } }])),
    ];
  } else if (pet.category === "weather") {
    const facts = await weatherFactsFor(pet.user);
    board = roomWeatherSurface(id("board"), facts, at);
    if (!facts) { board.components.push({ id: "outing_time", type: "Stat", label: "외출 시간", value: pet.user.outingTime ?? "아직 정하지 않았어요" }); const root = board.components[0]; if ("children" in root) root.children.push("outing_time"); }
    tools = [
      tool("weather_outing", "외출 시간", "clock", makeSurface(id("weather_outing"), "weather", [{ id: "time", type: "TimeField", bind: "outing_time", label: "외출 시간", stepMinutes: 10 }, { id: "save", type: "Button", label: "시간 저장", variant: "primary", action: { name: "set_outing_time" } }], { outing_time: pet.user.outingTime })),
      tool("weather_forecast", "내일과 주말", "records", makeSurface(id("weather_forecast"), "weather", [{ id: "days", type: "Chips", layout: "tiles", options: [{ label: "내일", icon: "sun", action: { name: "send_message", context: { text: "내일 날씨 어때?" } } }, { label: "주말", icon: "notes", action: { name: "send_message", context: { text: "주말 날씨 어때?" } } }] }])),
      tool("weather_city", "도시", "mapPin", cityChoiceSurface(id("weather_city"), pet.user)),
      tool("weather_air", "미세먼지", "wind", airSurface(id("weather_air"), facts)),
    ];
  } else if (["saju", "compat", "love"].includes(pet.category)) {
    const { saju, fortune } = sajuForUser(pet.user, 0, at);
    board = sajuSurface({ id: id("board"), fortune, ...sajuSurfaceGuidance(saju, fortune, at), offset: 0 });
    const strip: ChatComponentDto = { id: "strip", type: "Slots", items: [-1, 0, 1].map((offset, i) => ({ label: ["어제", "오늘", "내일"][i], state: offset === 0 ? "now" : "empty", caption: surfaceDate(shiftKstDate(date, offset), "short"), action: { name: "show_date", context: { date: shiftKstDate(date, offset) } } })) };
    board.components.push(strip); const root = board.components[0]; if ("children" in root) root.children.push(strip.id);
    tools = [
      tool("saju_date", "날짜 고르기", "records", dateChoiceSurface(id("saju_date"), at)),
      tool("saju_compat", "궁합", "heart", compatibilitySurface(id("saju_compat"), at)),
      tool("saju_worry", "고민", "sparkle", worrySurface(id("saju_worry"))),
      tool("saju_week", "이번 주", "records", weekSurface(id("saju_week"), saju, at)),
    ];
  } else if (pet.category === "study") {
    // 이수용's study pet: the board only reads the plan; today's task is created when the sheet opens.
    const facts = await studyFacts(petId);
    const open = (mode?: string): ChatActionDto => ({ name: "open_sheet", context: { sheet: "study", petId, ...(mode ? { mode } : {}) } });
    const parts: ChatComponentDto[] = [{ id: "title", type: "Text", style: "title", text: facts ? `오늘의 ${facts.subject}` : "공부 계획 만들기" }];
    if (!facts) {
      parts.push({ id: "need", type: "Text", style: "caption", text: "과목과 하루 시간을 정하면 오늘 분량을 같이 정해요." });
      parts.push({ id: "setup", type: "Button", label: "계획 세우기", variant: "primary", action: open("setup") });
    } else {
      if (facts.todayText) parts.push({ id: "today", type: "Stat", label: facts.todayStatus === "recognized" ? "오늘 분량 · 인정됨" : "오늘 분량", value: facts.todayText });
      if (facts.idleStudyDays >= 2) parts.push({ id: "return", type: "Text", style: "emphasis", text: "복귀 퀘스트: 10분만 같이 해요." });
      if (facts.reviewConcept) parts.push({ id: "review", type: "Text", style: "caption", text: `다시 볼 곳 · ${facts.reviewConcept}` });
      parts.push({ id: "open", type: "Button", label: "공부 열기", variant: "primary", action: open() });
    }
    board = makeSurface(id("board"), "neutral", parts);
    tools = facts ? [
      { id: "study_today", label: "오늘 분량", icon: "book", surface: null, action: open() },
      { id: "study_ten", label: "10분 모드", icon: "hourglass", surface: null, action: open("ten") },
      tool("study_teach", "설명하기", "lightbulb", makeSurface(id("study_teach"), "neutral", [{ id: "ask", type: "Button", label: "배운 걸 설명해 볼게", variant: "primary", action: { name: "send_message", context: { text: "오늘 배운 거 설명해 볼게" } } }])),
      ...(facts.reviewConcept ? [tool("study_review", "다시 볼 곳", "notes", makeSurface(id("study_review"), "neutral", [{ id: "ask", type: "Button", label: `${facts.reviewConcept} 다시 보기`, variant: "primary", action: { name: "send_message", context: { text: `${facts.reviewConcept} 다시 설명해 줘` } } }]))] : []),
    ] : [{ id: "study_today", label: "계획 세우기", icon: "book", surface: null, action: open("setup") }];
  } else {
    board = makeSurface(id("board"), "neutral", [{ id: "title", type: "Text", style: "title", text: "오늘도 같이해요" }]); tools = [];
  }
  // Each nested tap can identify a home surface without a ChatMessage row.
  for (const s of [board, ...tools.flatMap(t => t.surface ? [t.surface] : [])]) bindSurfaceSource(s);
  return { board, tools };
}
