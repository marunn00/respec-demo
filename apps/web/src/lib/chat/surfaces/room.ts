import type { ChatComponentDto, ChatSurfaceDto } from "../../contracts";
import type { WeatherFacts } from "../../weather/petCopy";
import { airGrade, conditionKo } from "../../weather/mapping";
import { kstDateKey, shiftKstDate } from "../../life/clock";
import { computeDailyFortune } from "../../saju";
import type { FullSajuProfile } from "../../sajuMeta";
import { MEAL_SLOTS, MEAL_SLOT_LABEL } from "../../meal/service";
import { makeSurface, weatherSurface } from ".";
import { shortOutfit, surfaceDate, surfaceKeyword } from "./format";

export function quickMealSurface(id: string, slot: string): ChatSurfaceDto {
  return makeSurface(id, "meal", [
    { id: "title", type: "Text", style: "title", text: "먹은 음식 고르기" },
    { id: "foods", type: "SearchSelect", bind: "foods", source: "foods", multiple: true, placeholder: "음식 이름으로 찾아요" },
    { id: "next", type: "Button", label: "양 확인하기", variant: "primary", action: { name: "log_meal_quick", context: { stage: "draft" } } },
  ], { foods: [], slot });
}

export function mealSlots(logs: { slot: string; items: { name: string }[] }[], current: string): ChatComponentDto {
  return { id: "slots", type: "Slots", items: MEAL_SLOTS.map(slot => {
    const rows = logs.filter(l => l.slot === slot);
    return { label: MEAL_SLOT_LABEL[slot], state: rows.length ? "done" : slot === current ? "now" : "empty", caption: rows.length ? rows.flatMap(l => l.items.map(i => i.name)).slice(0, 3).join(", ") || "기록했어요" : undefined, action: { name: "log_slot", context: { slot } } };
  }) };
}

export function roomWeatherSurface(id: string, facts: WeatherFacts | null, at: Date): ChatSurfaceDto {
  if (!facts) return makeSurface(id, "weather", [
    { id: "title", type: "Text", style: "title", text: "오늘 날씨" },
    { id: "empty", type: "Text", text: "아직 예보를 받지 못했어요. 잠시 후 다시 확인해 주세요." },
  ]);
  const surface = weatherSurface(id, facts, at);
  const today = facts.bundle.daily.find(d => d.date === kstDateKey(at));
  const pop = today?.precipitationProbabilityMax;
  const parts = surface.components.filter(c => c.id !== "card" && c.id !== "actions" && c.id !== "outing");
  if (pop !== undefined) parts.push({ id: "umbrella", type: "Text", text: `비 올 확률 최대 ${pop}%예요` });
  if (pop !== undefined && pop >= 60) parts.push({ id: "umbrella_tip", type: "Text", text: "우산을 챙겨요" });
  parts.push({ id: "outing_time", type: "Stat", label: "외출 시간", value: facts.outingTime ?? "아직 정하지 않았어요" });
  return makeSurface(id, "weather", parts);
}

export function airSurface(id: string, facts: WeatherFacts | null): ChatSurfaceDto {
  const air = facts?.bundle.air;
  const grade = air ? airGrade(air.pm10, air.pm25) : null;
  return makeSurface(id, "weather", [
    { id: "title", type: "Text", style: "title", text: "미세먼지" },
    ...(air?.pm10 != null ? [{ id: "pm10", type: "Stat" as const, label: "미세먼지", value: `${air.pm10} μg/m³` }] : []),
    ...(air?.pm25 != null ? [{ id: "pm25", type: "Stat" as const, label: "초미세먼지", value: `${air.pm25} μg/m³` }] : []),
    { id: "grade", type: "Text", text: grade ? `지금 공기는 ${grade}이에요` : "아직 공기 정보를 받지 못했어요" },
    { id: "ask", type: "Button", label: "바깥 활동은 어때?", action: { name: "send_message", context: { text: "미세먼지는 어때?" } } },
  ]);
}

function futureDays(facts: WeatherFacts | null, at: Date, weekend: boolean) {
  let dates = [shiftKstDate(kstDateKey(at), 1)];
  if (weekend) {
    const weekday = new Date(`${kstDateKey(at)}T12:00:00Z`).getUTCDay();
    const saturday = shiftKstDate(kstDateKey(at), weekday === 0 ? -1 : (6 - weekday + 7) % 7);
    dates = [saturday, shiftKstDate(saturday, 1)].filter(d => d >= kstDateKey(at));
  }
  const days = facts?.bundle.daily.filter(d => dates.includes(d.date)) ?? [];
  return { dates, days };
}
export function futureWeatherReply(facts: WeatherFacts | null, at: Date, weekend: boolean): string {
  const { days } = futureDays(facts, at, weekend);
  if (!days.length) return `아직 ${weekend ? "주말" : "내일"} 예보는 없어.`;
  return days.map(d => `${surfaceDate(d.date)}은 ${d.minC}~${d.maxC}도, 비 올 확률은 ${d.precipitationProbabilityMax}%야.`).join(" ");
}
export function futureWeatherSurface(id: string, facts: WeatherFacts | null, at: Date, weekend = false): ChatSurfaceDto {
  const { dates, days } = futureDays(facts, at, weekend);
  return makeSurface(id, "weather", [
    { id: "title", type: "Text", style: "title", text: `${facts?.locationName ?? "우리 동네"} ${weekend ? "주말 날씨" : "내일 날씨"}` },
    ...days.flatMap((d, i): ChatComponentDto[] => [
      { id: `date_${i}`, type: "Text", style: "caption", text: surfaceDate(d.date, "short") },
      { id: `day_${i}`, type: "Stat", label: "하늘", value: conditionKo(d.condition) },
      { id: `temp_${i}`, type: "Stat", label: "최저/최고", value: `${d.minC}~${d.maxC}°` },
      { id: `rain_${i}`, type: "Stat", label: "비 올 확률", value: `${d.precipitationProbabilityMax}%` },
      { id: `outfit_${i}`, type: "Stat", label: "옷차림", value: shortOutfit(d.minC, d.maxC) },
    ]),
    ...(!days.length ? [{ id: "empty", type: "Text" as const, text: "아직 그날의 예보가 없어요" }] : []),
  ], { dates });
}

export function weekSurface(id: string, saju: FullSajuProfile, at: Date): ChatSurfaceDto {
  const today = kstDateKey(at);
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const start = shiftKstDate(today, -((weekday + 6) % 7));
  return makeSurface(id, "saju", [
    { id: "title", type: "Text", style: "title", text: "이번 주의 흐름" },
    { id: "days", type: "Slots", items: Array.from({ length: 7 }, (_, i) => {
      const date = shiftKstDate(start, i); const f = computeDailyFortune(saju, date);
      return { label: surfaceDate(date, "short"), state: date === today ? "now" : "empty", caption: surfaceKeyword(f.theme), action: { name: "show_date", context: { date } } };
    }) },
    { id: "caption", type: "Text", style: "caption", text: "날짜를 골라 그날의 풀이를 볼 수 있어요" },
  ]);
}
