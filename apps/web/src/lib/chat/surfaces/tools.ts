import type { ChatComponentDto, ChatSurfaceDto } from "../../contracts";
import { kstDateKey, shiftKstDate } from "../../life/clock";
import { KOREAN_CITIES } from "../../weather/cities";
import { makeSurface } from ".";

const WEEKDAYS = ["월", "화", "수", "목", "금", "토", "일"];
export function weekStart(at: Date): string {
  const today = kstDateKey(at);
  return shiftKstDate(today, -((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7));
}
export function weekStrip(id: string, start: string, today: string): Extract<ChatComponentDto, { type: "Slots" }> {
  return { id, type: "Slots", layout: "strip", items: WEEKDAYS.map((label, i) => {
    const date = shiftKstDate(start, i);
    return { label, caption: String(Number(date.slice(8))), state: date === today ? "now" : "empty", action: { name: "show_date", context: { date } } };
  }) };
}
export function dateChoiceSurface(id: string, at: Date): ChatSurfaceDto {
  const start = weekStart(at); const today = kstDateKey(at);
  return makeSurface(id, "saju", [
    weekStrip("this_week", start, today),
    { id: "next_label", type: "Text", style: "caption", text: "다음 주" },
    weekStrip("next_week", shiftKstDate(start, 7), today),
    { id: "other", type: "Button", label: "다른 날 고르기", variant: "secondary", action: { name: "open_date_picker" } },
  ]);
}
export function datePickerSurface(id: string, at: Date): ChatSurfaceDto {
  return makeSurface(id, "saju", [
    { id: "date", type: "DateField", bind: "date", label: "날짜", min: "1900-01-01", max: "2100-12-31" },
    { id: "show", type: "Button", label: "이날 보기", variant: "primary", action: { name: "show_date" } },
  ], { date: kstDateKey(at) });
}
export function worrySurface(id: string): ChatSurfaceDto {
  return makeSurface(id, "saju", [{ id: "topics", type: "Chips", layout: "tiles", options: [
    { label: "일", icon: "notes" }, { label: "공부", icon: "book" }, { label: "관계", icon: "heart" }, { label: "돈", icon: "coins" },
  ].map(topic => ({ ...topic, action: { name: "worry", context: { topic: topic.label } } })) }]);
}
export function compatibilitySurface(id: string, at: Date, values: Record<string, unknown> = {}): ChatSurfaceDto {
  const year = Number(kstDateKey(at).slice(0, 4));
  const bound = (key: string, min: number, max: number, fallback: number) => typeof values[key] === "number" && Number.isInteger(values[key]) && Number(values[key]) >= min && Number(values[key]) <= max ? Number(values[key]) : fallback;
  return makeSurface(id, "saju", [
    { id: "name", type: "TextField", bind: "name", label: "상대 이름", placeholder: "이름 또는 별명" },
    { id: "birth", type: "Row", children: ["year", "month", "day"], gap: "s" },
    { id: "year", type: "Stepper", bind: "birth_year", min: 1940, max: year, step: 1, label: "태어난 해", unit: "년" },
    { id: "month", type: "Stepper", bind: "birth_month", min: 1, max: 12, step: 1, label: "태어난 달", unit: "월" },
    { id: "day", type: "Stepper", bind: "birth_day", min: 1, max: 31, step: 1, label: "태어난 날", unit: "일" },
    { id: "show", type: "Button", label: "궁합 보기", variant: "primary", action: { name: "compat" } },
  ], { name: typeof values.name === "string" ? values.name : "", birth_year: bound("birth_year", 1940, year, Math.min(2000, year)), birth_month: bound("birth_month", 1, 12, 1), birth_day: bound("birth_day", 1, 31, 1) });
}
export function themeIcon(theme: string): string {
  return [["배움", "book"], ["정리", "notes"], ["표현", "message"], ["성과", "trophy"], ["관계", "heart"], ["휴식", "moon"], ["실행", "zap"]].find(([keyword]) => theme.includes(keyword))?.[1] ?? "star";
}
export function cityChoiceSurface(id: string, location: { locationLat: number; locationLon: number }): ChatSurfaceDto {
  const lonScale = Math.cos(location.locationLat * Math.PI / 180);
  const distance = (city: typeof KOREAN_CITIES[number]) => (city.lat - location.locationLat) ** 2 + ((city.lon - location.locationLon) * lonScale) ** 2;
  const nearby = [...KOREAN_CITIES].sort((a, b) => distance(a) - distance(b)).slice(0, 4);
  return makeSurface(id, "weather", [
    { id: "cities", type: "Chips", layout: "tiles", options: nearby.map(city => ({ label: city.name, icon: "mapPin", action: { name: "set_city", context: { city: city.name } } })) },
    { id: "other", type: "Button", label: "다른 도시", variant: "secondary", action: { name: "open_city_picker" } },
  ]);
}
export function cityPickerSurface(id: string, city: string): ChatSurfaceDto {
  return makeSurface(id, "weather", [
    { id: "city", type: "ChoicePicker", bind: "city", label: "도시", options: KOREAN_CITIES.map(c => ({ value: c.name, label: c.name })) },
    { id: "save", type: "Button", label: "도시 저장", variant: "primary", action: { name: "set_city" } },
  ], { city });
}
