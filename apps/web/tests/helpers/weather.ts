import type { WeatherBundle } from "@/lib/weather/provider";
import type { WeatherCondition } from "@/lib/contracts";
import { prisma } from "./db";

const DAYS = ["2026-12-05", "2026-12-06", "2026-12-07"];

/** Open-Meteo-shaped JSON (forecast). `popAt(hourIndex)` gives precipitation probability per hour. */
export function openMeteoForecastJson(opts: { code?: number; temp?: number; precip?: number; cloud?: number; popAt?: (i: number) => number } = {}) {
  const time: string[] = [];
  const temps: number[] = [];
  const pops: number[] = [];
  const codes: number[] = [];
  for (const [d, day] of DAYS.entries()) {
    for (let h = 0; h < 24; h++) {
      time.push(`${day}T${String(h).padStart(2, "0")}:00`);
      temps.push(5 + h / 3 + d);
      pops.push(opts.popAt ? opts.popAt(d * 24 + h) : 10);
      codes.push(opts.code ?? 2);
    }
  }
  return {
    latitude: 37.6,
    longitude: 127.0,
    current: {
      temperature_2m: opts.temp ?? 8.2,
      apparent_temperature: 5.1,
      precipitation: opts.precip ?? 0,
      weather_code: opts.code ?? 2,
      cloud_cover: opts.cloud ?? 40,
      wind_speed_10m: 12,
      is_day: 1,
    },
    hourly: { time, temperature_2m: temps, precipitation_probability: pops, weather_code: codes },
    daily: {
      time: DAYS,
      sunrise: DAYS.map((d) => `${d}T07:31`),
      sunset: DAYS.map((d) => `${d}T17:14`),
      temperature_2m_max: [11, 9, 7],
      temperature_2m_min: [2, 1, -1],
      precipitation_probability_max: [20, 80, 10],
      weather_code: [2, 63, 3],
    },
  };
}

export function airJson(pm10 = 25, pm25 = 12) {
  return { current: { pm10, pm2_5: pm25 } };
}

/** A normalised bundle for rule tests (no provider involved). */
export function makeBundle(opts: {
  condition?: WeatherCondition;
  popAt?: (hourOfDay: number, dayIndex: number) => number;
  todayPopMax?: number;
  tomorrowPopMax?: number;
  pm10?: number;
  pm25?: number;
} = {}): WeatherBundle {
  const hourly = [];
  for (const [d, day] of DAYS.entries()) {
    for (let h = 0; h < 24; h++) {
      hourly.push({
        at: `${day}T${String(h).padStart(2, "0")}:00:00+09:00`,
        temperatureC: 5 + h / 3,
        precipitationProbability: opts.popAt ? opts.popAt(h, d) : 10,
        condition: (opts.condition ?? "partly_cloudy") as WeatherCondition,
      });
    }
  }
  return {
    current: {
      condition: opts.condition ?? "partly_cloudy",
      intensity: 0.4,
      temperatureC: 8.2,
      feelsLikeC: 5.1,
      precipitationMm: 0,
      cloudCover: 40,
      windKmh: 12,
      isDay: true,
    },
    hourly,
    daily: DAYS.map((date, i) => ({
      date,
      minC: [2, 1, -1][i],
      maxC: [11, 9, 7][i],
      precipitationProbabilityMax: [opts.todayPopMax ?? 20, opts.tomorrowPopMax ?? 80, 10][i],
      condition: (["partly_cloudy", "rain", "cloudy"] as WeatherCondition[])[i],
      sunrise: `${date}T07:31:00+09:00`,
      sunset: `${date}T17:14:00+09:00`,
    })),
    air: { pm10: opts.pm10 ?? 25, pm25: opts.pm25 ?? 12 },
  };
}

/** Puts a bundle in the cache for Seoul's default cell (37.6, 127.0). */
export async function cacheSeoul(bundle: WeatherBundle, fetchedAt = new Date()) {
  await prisma.weatherCache.upsert({
    where: { cellKey: "37.6,127.0" },
    create: { cellKey: "37.6,127.0", lat: 37.6, lon: 127.0, payloadJson: JSON.stringify(bundle), fetchedAt },
    update: { payloadJson: JSON.stringify(bundle), fetchedAt },
  });
}
