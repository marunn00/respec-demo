/**
 * Open-Meteo provider (forecast + air quality). No API key. Privacy: the request carries only
 * the rounded cell coordinates and a generic User-Agent — never user ids, names or exact positions.
 */
import net from "node:net";
import { intensityFor, wmoToCondition } from "./mapping";
import type { DailyPoint, HourlyPoint, WeatherBundle, WeatherCell, WeatherProvider } from "./provider";

export const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
export const AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";
export const WEATHER_USER_AGENT = "respec-weather/1.0";
const TIMEOUT_MS = 5_000;

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export function forecastUrl(cell: WeatherCell): string {
  const q = new URLSearchParams({
    latitude: cell.lat.toFixed(1),
    longitude: cell.lon.toFixed(1),
    current: "temperature_2m,apparent_temperature,precipitation,weather_code,cloud_cover,wind_speed_10m,is_day",
    hourly: "temperature_2m,precipitation_probability,weather_code",
    daily: "sunrise,sunset,temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code",
    timezone: "Asia/Seoul",
    forecast_days: "3",
  });
  return `${FORECAST_URL}?${q.toString()}`;
}

export function airUrl(cell: WeatherCell): string {
  const q = new URLSearchParams({
    latitude: cell.lat.toFixed(1),
    longitude: cell.lon.toFixed(1),
    current: "pm10,pm2_5",
    timezone: "Asia/Seoul",
  });
  return `${AIR_URL}?${q.toString()}`;
}

/** Open-Meteo local times ("2026-12-05T07:31") are KST when timezone=Asia/Seoul. */
function kstIso(local: string): string {
  return local.length === 16 ? `${local}:00+09:00` : local.includes("+") ? local : `${local}+09:00`;
}

async function getJson(fetchImpl: FetchLike, url: string): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, {
      headers: { "User-Agent": WEATHER_USER_AGENT, Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`weather_http_${res.status}`);
    return (await res.json()) as Record<string, unknown>;
  } finally {
    clearTimeout(timer);
  }
}

type Arr = (number | null)[];
const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);

export function parseForecast(json: Record<string, unknown>): Omit<WeatherBundle, "air"> {
  const cur = (json.current ?? {}) as Record<string, unknown>;
  const code = num(cur.weather_code, 3);
  const precip = num(cur.precipitation);
  const cloud = num(cur.cloud_cover);
  const condition = wmoToCondition(code);

  const h = (json.hourly ?? {}) as { time?: string[]; temperature_2m?: Arr; precipitation_probability?: Arr; weather_code?: Arr };
  const hourly: HourlyPoint[] = (h.time ?? []).map((t, i) => ({
    at: kstIso(t),
    temperatureC: num(h.temperature_2m?.[i]),
    precipitationProbability: num(h.precipitation_probability?.[i]),
    condition: wmoToCondition(num(h.weather_code?.[i], 3)),
  }));

  const d = (json.daily ?? {}) as {
    time?: string[];
    sunrise?: string[];
    sunset?: string[];
    temperature_2m_max?: Arr;
    temperature_2m_min?: Arr;
    precipitation_probability_max?: Arr;
    weather_code?: Arr;
  };
  const daily: DailyPoint[] = (d.time ?? []).map((date, i) => ({
    date,
    minC: num(d.temperature_2m_min?.[i]),
    maxC: num(d.temperature_2m_max?.[i]),
    precipitationProbabilityMax: num(d.precipitation_probability_max?.[i]),
    condition: wmoToCondition(num(d.weather_code?.[i], 3)),
    sunrise: kstIso(d.sunrise?.[i] ?? `${date}T07:30`),
    sunset: kstIso(d.sunset?.[i] ?? `${date}T17:20`),
  }));

  return {
    current: {
      condition,
      intensity: intensityFor(condition, precip, cloud),
      temperatureC: num(cur.temperature_2m),
      feelsLikeC: typeof cur.apparent_temperature === "number" ? cur.apparent_temperature : null,
      precipitationMm: precip,
      cloudCover: cloud,
      windKmh: typeof cur.wind_speed_10m === "number" ? cur.wind_speed_10m : null,
      isDay: num(cur.is_day, 1) === 1,
    },
    hourly,
    daily,
  };
}

export function parseAir(json: Record<string, unknown>): WeatherBundle["air"] {
  const cur = (json.current ?? {}) as Record<string, unknown>;
  return {
    pm10: typeof cur.pm10 === "number" ? cur.pm10 : null,
    pm25: typeof cur.pm2_5 === "number" ? cur.pm2_5 : null,
  };
}

export function createOpenMeteoProvider(fetchImpl: FetchLike = (u, i) => fetch(u, i)): WeatherProvider {
  // Some networks answer the IPv6 attempt slowly; Node's default 250 ms happy-eyeballs window
  // then fails the whole request (seen with the air-quality host). Give each family 1 s.
  try {
    net.setDefaultAutoSelectFamilyAttemptTimeout?.(1000);
  } catch {
    // older runtimes keep the default
  }
  return {
    name: "open-meteo",
    async fetchBundle(cell) {
      const [fc, air] = await Promise.all([
        getJson(fetchImpl, forecastUrl(cell)),
        // Air quality is optional: a failure there must not lose the forecast.
        getJson(fetchImpl, airUrl(cell)).catch(() => null),
      ]);
      return { ...parseForecast(fc), air: air ? parseAir(air) : { pm10: null, pm25: null } };
    },
  };
}
