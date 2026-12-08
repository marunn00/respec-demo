/**
 * Weather-pet facts → 반말 copy, the weather card, chat answers, and the set of numbers the pet
 * may say (only numbers that come from the weather data — never invented ones).
 */
import type { AirGrade, WeatherCondition } from "../contracts";
import { airGrade, airIsBad, conditionKo, outfitFor, WET_CONDITIONS } from "./mapping";
import type { WeatherBundle } from "./provider";
import { hoursBetween, todayOf, tomorrowOf } from "./service";

export interface WeatherFacts {
  locationName: string;
  outingTime: string | null;
  bundle: WeatherBundle;
  stale: boolean;
}

export interface WeatherCard {
  kind: "weather";
  locationName: string;
  condition: WeatherCondition;
  minC: number;
  maxC: number;
  popMax: number;
  airGrade: AirGrade | null;
  outfit: string;
}

const r = (v: number) => Math.round(v);

export function eunNeun(word: string): string {
  const code = word.trim().slice(-1).charCodeAt(0);
  const batchim = code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0;
  return `${word}${batchim ? "은" : "는"}`;
}

export function outingMinutes(outing: string | null): number | null {
  const m = outing?.match(/^(\d{2}):(\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Max precipitation probability in [outing−1h, outing+3h] today. */
export function outingRainProbability(f: WeatherFacts, date: string): number | null {
  const o = outingMinutes(f.outingTime);
  if (o === null) return null;
  const start = new Date(new Date(`${date}T00:00:00+09:00`).getTime() + (o - 60) * 60_000);
  const end = new Date(start.getTime() + 4 * 3600_000);
  const hours = hoursBetween(f.bundle, start, end);
  return hours.length ? Math.max(...hours.map((h) => h.precipitationProbability)) : null;
}

/** Max hourly precipitation probability within the next two hours. */
export function rainSoonProbability(f: WeatherFacts, at: Date): number {
  const hours = hoursBetween(f.bundle, at, new Date(at.getTime() + 2 * 3600_000));
  return hours.length ? Math.max(...hours.map((h) => h.precipitationProbability)) : 0;
}

export function isWetNow(f: WeatherFacts): boolean {
  return WET_CONDITIONS.has(f.bundle.current.condition);
}

/** Highest rain chance from now to the end of today (KST); falls back to the daily max. */
function remainingPop(b: WeatherFacts["bundle"], at: Date): number {
  const today = todayOf(b, at);
  const end = new Date(new Date(`${today?.date ?? ""}T00:00:00+09:00`).getTime() + 24 * 3600_000);
  const hours = Number.isNaN(end.getTime()) ? [] : hoursBetween(b, at, end);
  return r(hours.length ? Math.max(...hours.map((h) => h.precipitationProbability)) : (today?.precipitationProbabilityMax ?? 0));
}

export function weatherCard(f: WeatherFacts, at: Date): WeatherCard {
  const t = todayOf(f.bundle, at);
  const minC = r(t?.minC ?? f.bundle.current.temperatureC);
  const maxC = r(t?.maxC ?? f.bundle.current.temperatureC);
  return {
    kind: "weather",
    locationName: f.locationName,
    condition: f.bundle.current.condition,
    minC,
    maxC,
    // Same number the pet says: the rest of today, not hours that already passed.
    popMax: remainingPop(f.bundle, at),
    airGrade: airGrade(f.bundle.air.pm10, f.bundle.air.pm25),
    outfit: outfitFor(minC, maxC),
  };
}

/** Morning brief: one line (+ a mask note only when 미세먼지 is 나쁨 or worse). */
export function morningBriefLine(f: WeatherFacts, at: Date): string {
  const c = weatherCard(f, at);
  const dust = airIsBad(c.airGrade) ? `, 미세먼지 ${c.airGrade}이라 마스크 챙겨` : "";
  return `좋은 아침이야. 오늘 ${eunNeun(f.locationName)} ${conditionKo(c.condition)}, 최고 ${c.maxC}도${dust}.`;
}

export function umbrellaLine(pop: number): string {
  return `나가기 전에 우산 챙겨. 나갈 즈음 비 올 확률이 ${r(pop)}%야.`;
}

export function rainSoonLine(pop: number): string {
  return `곧 비가 올 것 같아. 두 시간 안에 비 올 확률이 ${r(pop)}%래.`;
}

export function eveningPreviewLine(f: WeatherFacts, at: Date): string | null {
  const t = tomorrowOf(f.bundle, at);
  if (!t) return null;
  const rain = t.precipitationProbabilityMax >= 60 ? `비 올 확률이 ${r(t.precipitationProbabilityMax)}%라 우산 챙기자.` : "비 소식은 없어.";
  return `내일은 최저 ${r(t.minC)}도, 최고 ${r(t.maxC)}도야. ${rain}`;
}

/** Every number the weather pet may say (rounded temps, probabilities, PM values, outing time parts). */
export function allowedWeatherNumbers(f: WeatherFacts): Set<string> {
  const s = new Set<string>();
  const add = (v: number | null | undefined) => {
    if (typeof v !== "number" || !Number.isFinite(v)) return;
    s.add(String(r(v)));
    s.add(String(Math.abs(r(v))));
  };
  const b = f.bundle;
  add(b.current.temperatureC);
  add(b.current.feelsLikeC);
  add(b.air.pm10);
  add(b.air.pm25);
  for (const h of b.hourly) {
    add(h.temperatureC);
    add(h.precipitationProbability);
  }
  for (const d of b.daily) {
    add(d.minC);
    add(d.maxC);
    add(d.precipitationProbabilityMax);
  }
  const o = f.outingTime?.match(/^(\d{2}):(\d{2})$/);
  if (o) {
    s.add(o[1]);
    s.add(String(Number(o[1])));
    s.add(o[2]);
  }
  return s;
}

/** True when every number in the text comes from the weather data. */
export function numbersFromWeather(text: string, f: WeatherFacts): boolean {
  const allowed = allowedWeatherNumbers(f);
  return (text.match(/\d+(?:\.\d+)?/g) ?? []).every((n) => allowed.has(String(Math.round(Number(n)))) || allowed.has(n));
}

export function isWeatherQuestion(message: string): boolean {
  if (/(날씨|날시|날쌔|비\s*와|비\s*올|비가|우산|눈\s*와|눈\s*올|기온|온도|몇\s*도|추워|더워|덥|춥|쌀쌀|미세먼지|먼지|공기|옷|뭐\s*입|입고|맑|흐려|흐림|바람|하늘)/.test(message)) return true;
  // Short time questions to a weather pet ("내일은 어때?", "주말은?") are weather follow-ups.
  return /(오늘|내일|낼|모레|주말|이따|저녁|아침|밤)/.test(message) && /(어때|\?|은$|는$|어떨|괜찮)/.test(message.trim()) && message.trim().length <= 20;
}

/** Chat answer from cached data only (QA: no invented numbers). */
export function weatherAnswer(message: string, f: WeatherFacts | null, at: Date): string {
  if (!f) return "아직 날씨 소식을 못 받아왔어. 조금 있다가 다시 물어봐 줄래?";
  const b = f.bundle;
  const today = todayOf(b, at);
  const stale = f.stale ? " 조금 전에 받아 온 소식이야." : "";
  if (/내일/.test(message)) {
    return (eveningPreviewLine(f, at) ?? "내일 소식은 아직 없어.") + stale;
  }
  if (/(미세먼지|먼지|공기)/.test(message)) {
    const g = airGrade(b.air.pm10, b.air.pm25);
    if (!g) return "미세먼지 소식은 아직 없어." + stale;
    return `지금 ${eunNeun(f.locationName)} 미세먼지 ${g}이야.${airIsBad(g) ? " 마스크 챙기자." : " 산책하기 괜찮아."}` + stale;
  }
  if (/(우산|비|눈)/.test(message)) {
    const pop = remainingPop(b, at);
    return pop >= 60
      ? `오늘 남은 시간에 비 올 확률이 최대 ${r(pop)}%야. 우산 챙겨.` + stale
      : `남은 시간엔 비 올 확률이 최대 ${r(pop)}%라 우산 없어도 될 것 같아.` + stale;
  }
  if (/(옷|입)/.test(message)) {
    const c = weatherCard(f, at);
    return `오늘 최저 ${c.minC}도, 최고 ${c.maxC}도라 ${c.outfit}.` + stale;
  }
  const c = weatherCard(f, at);
  return `지금 ${eunNeun(f.locationName)} ${conditionKo(b.current.condition)}, ${r(b.current.temperatureC)}도야. 오늘은 최저 ${c.minC}도, 최고 ${c.maxC}도래.` + stale;
}
