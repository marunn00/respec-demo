/** Weather view models (contracts: WeatherNowDto, WeatherForecastDto, UserLocationDto). Pure. */
import type { AirGrade, WeatherCondition, WeatherForecastDto, WeatherNowDto } from "@/lib/contracts";

export const CONDITION_LABEL: Record<WeatherCondition, string> = {
  clear: "맑음",
  partly_cloudy: "구름 조금",
  cloudy: "흐림",
  fog: "안개",
  drizzle: "이슬비",
  rain: "비",
  heavy_rain: "많은 비",
  snow: "눈",
  thunder: "뇌우",
};

/** Icon name in the app's own icon set (components/shell/Icon.tsx), never emoji. */
export function conditionIcon(c: WeatherCondition, isDay = true): string {
  switch (c) {
    case "clear":
      return isDay ? "sun" : "moon";
    case "partly_cloudy":
      return isDay ? "partlyCloudy" : "partlyCloudyNight";
    case "cloudy":
      return "cloud";
    case "fog":
      return "fog";
    case "drizzle":
      return "drizzle";
    case "rain":
    case "heavy_rain":
      return "rain";
    case "snow":
      return "snow";
    case "thunder":
      return "thunder";
  }
}

export function tempLabel(c: number | null | undefined): string {
  if (c === null || c === undefined || !Number.isFinite(c)) return "–";
  return `${Math.round(c)}°`;
}

export const AIR_TONE: Record<AirGrade, "good" | "ok" | "bad" | "worst"> = {
  좋음: "good",
  보통: "ok",
  나쁨: "bad",
  매우나쁨: "worst",
};

/** Night follows the real sun when we know it; otherwise the fixed 19–6 h fallback (KST). */
export function isNightAt(now: Date, sun: { sunrise?: string | null; sunset?: string | null } | null | undefined): boolean {
  const rise = sun?.sunrise ? new Date(sun.sunrise).getTime() : NaN;
  const set = sun?.sunset ? new Date(sun.sunset).getTime() : NaN;
  if (Number.isFinite(rise) && Number.isFinite(set) && set > rise) {
    // compare times of day (KST) so a dev clock on another date still uses today's sun times
    const tod = (t: number) => (((t + 9 * 3600_000) % 86_400_000) + 86_400_000) % 86_400_000;
    const n = tod(now.getTime());
    return n < tod(rise) || n >= tod(set);
  }
  const h = (now.getUTCHours() + 9) % 24;
  return h >= 19 || h < 6;
}

export function kstHm(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 9 * 3600_000);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

/** Header chip "9°" + icon; null when there is no weather yet. */
export function weatherChip(now: WeatherNowDto | null | undefined): { icon: string; temp: string; label: string } | null {
  if (!now) return null;
  return {
    icon: conditionIcon(now.condition, now.isDay),
    temp: tempLabel(now.temperatureC),
    label: `${now.locationName} ${CONDITION_LABEL[now.condition]} ${tempLabel(now.temperatureC)}`,
  };
}

export interface HourCell {
  key: string;
  hour: string; // "지금" | "15시"
  icon: string;
  temp: string;
  rain: number; // 0..100
}

/** Next 24 h, starting at the current hour, every `step` hours. */
export function hourlyStrip(forecast: WeatherForecastDto | null | undefined, now: Date, step = 1): HourCell[] {
  const start = now.getTime() - 3600_000;
  const rows = (forecast?.hourly ?? [])
    .filter((h) => new Date(h.at).getTime() >= start)
    .slice(0, 24)
    .filter((_, i) => i % step === 0);
  return rows.map((h, i) => {
    const k = new Date(new Date(h.at).getTime() + 9 * 3600_000);
    const hr = k.getUTCHours();
    return {
      key: h.at,
      hour: i === 0 ? "지금" : `${hr}시`,
      icon: conditionIcon(h.condition, hr >= 6 && hr < 19),
      temp: tempLabel(h.temperatureC),
      rain: Math.max(0, Math.min(100, Math.round(h.precipitationProbability))),
    };
  });
}

const DOW = ["일", "월", "화", "수", "목", "금", "토"];

export interface DayRow {
  date: string;
  label: string; // 오늘 / 내일 / 월
  icon: string;
  min: string;
  max: string;
  rain: number;
  condition: string;
}

export function dailyRows(forecast: WeatherForecastDto | null | undefined, now: Date): DayRow[] {
  const today = new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
  const tomorrow = new Date(now.getTime() + 33 * 3600_000).toISOString().slice(0, 10);
  return (forecast?.daily ?? []).slice(0, 3).map((d) => {
    const dow = new Date(`${d.date}T12:00:00+09:00`).getUTCDay();
    const label = d.date === today ? "오늘" : d.date === tomorrow ? "내일" : `${DOW[dow]}요일`;
    return {
      date: d.date,
      label,
      icon: conditionIcon(d.condition),
      min: tempLabel(d.minC),
      max: tempLabel(d.maxC),
      rain: Math.round(d.precipitationProbabilityMax),
      condition: CONDITION_LABEL[d.condition],
    };
  });
}

/** Persisted chat card from the weather pet (cardJson kind "weather"). Tolerant parser. */
export interface WeatherCardData {
  locationName: string;
  condition: WeatherCondition;
  minC: number | null;
  maxC: number | null;
  rainProbability: number | null;
  airGrade: AirGrade | null;
  tip: string;
}

const CONDITIONS = Object.keys(CONDITION_LABEL) as WeatherCondition[];

export function parseWeatherCard(raw: Record<string, unknown>): WeatherCardData | null {
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const condition = str(raw.condition) as WeatherCondition;
  if (!CONDITIONS.includes(condition)) return null;
  const grade = str(raw.airGrade) as AirGrade;
  return {
    locationName: str(raw.locationName) || str(raw.location) || "",
    condition,
    minC: num(raw.minC ?? raw.min),
    maxC: num(raw.maxC ?? raw.max),
    rainProbability: num(raw.popMax ?? raw.rainProbability ?? raw.precipitationProbability ?? raw.precipitationProbabilityMax),
    airGrade: grade in AIR_TONE ? grade : null,
    tip: str(raw.tip) || str(raw.outfitTip) || str(raw.outfit),
  };
}

/** Fallback city list when GET /api/weather/cities is not available (lat/lon rounded to 0.1°). */
export const FALLBACK_CITIES = [
  { name: "서울", lat: 37.6, lon: 127.0 },
  { name: "부산", lat: 35.2, lon: 129.1 },
  { name: "인천", lat: 37.5, lon: 126.7 },
  { name: "대구", lat: 35.9, lon: 128.6 },
  { name: "대전", lat: 36.4, lon: 127.4 },
  { name: "광주", lat: 35.2, lon: 126.9 },
  { name: "울산", lat: 35.5, lon: 129.3 },
  { name: "세종", lat: 36.5, lon: 127.3 },
  { name: "수원", lat: 37.3, lon: 127.0 },
  { name: "성남", lat: 37.4, lon: 127.1 },
  { name: "고양", lat: 37.7, lon: 126.8 },
  { name: "용인", lat: 37.2, lon: 127.2 },
  { name: "청주", lat: 36.6, lon: 127.5 },
  { name: "전주", lat: 35.8, lon: 127.1 },
  { name: "천안", lat: 36.8, lon: 127.1 },
  { name: "춘천", lat: 37.9, lon: 127.7 },
  { name: "강릉", lat: 37.8, lon: 128.9 },
  { name: "포항", lat: 36.0, lon: 129.3 },
  { name: "창원", lat: 35.2, lon: 128.7 },
  { name: "제주", lat: 33.5, lon: 126.5 },
];

/** Case/space-insensitive search, prefix matches first. */
export function searchCities<T extends { name: string }>(cities: T[], query: string): T[] {
  const q = query.replace(/\s+/g, "").toLowerCase();
  if (!q) return cities;
  const hits = cities.filter((c) => c.name.replace(/\s+/g, "").toLowerCase().includes(q));
  return hits.sort((a, b) => Number(!a.name.startsWith(query.trim())) - Number(!b.name.startsWith(query.trim())));
}

/** Device location is only ever sent rounded to 0.1° (~10 km). */
export function roundCoord(v: number): number {
  return Math.round(v * 10) / 10;
}

export function validOutingTime(v: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}
