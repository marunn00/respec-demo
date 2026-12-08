/**
 * Weather service: 0.1° cell cache in the DB (shared across users, 30 min), stale fallback,
 * per-user DTOs, location updates, and weather_updated SSE when a cell's weather changes.
 */
import type { UserLocationDto, WeatherForecastDto, WeatherNowDto } from "../contracts";
import { prisma } from "../db";
import { publishUserEvent } from "../events";
import { ApiError } from "../users";
import { now } from "../life/clock";
import { findCity, nearestCity } from "./cities";
import { airGrade } from "./mapping";
import { createOpenMeteoProvider } from "./openMeteo";
import { getWeatherProvider, type WeatherBundle, type WeatherCell, type WeatherProvider } from "./provider";

export const CACHE_TTL_MS = 30 * 60_000;

export function roundCoord(v: number): number {
  return Math.round(v * 10) / 10;
}

export function cellOf(lat: number, lon: number): WeatherCell {
  return { lat: roundCoord(lat), lon: roundCoord(lon) };
}

export function cellKey(cell: WeatherCell): string {
  return `${cell.lat.toFixed(1)},${cell.lon.toFixed(1)}`;
}

function provider(): WeatherProvider {
  const p = getWeatherProvider();
  if (p) return p;
  if (process.env.VITEST) {
    // Tests must never touch the network: inject a provider with setWeatherProvider().
    return { name: "disabled", fetchBundle: async () => Promise.reject(new Error("weather_network_disabled_in_tests")) };
  }
  return createOpenMeteoProvider();
}

export interface CachedWeather {
  bundle: WeatherBundle;
  fetchedAt: Date;
  stale: boolean;
}

/** DB cache only — never touches the network (safe for page loads and the ticker's rules). */
export async function readCachedWeather(cell: WeatherCell): Promise<CachedWeather | null> {
  const row = await prisma.weatherCache.findUnique({ where: { cellKey: cellKey(cell) } });
  if (!row) return null;
  try {
    const bundle = JSON.parse(row.payloadJson) as WeatherBundle;
    return { bundle, fetchedAt: row.fetchedAt, stale: Date.now() - row.fetchedAt.getTime() > CACHE_TTL_MS };
  } catch {
    return null;
  }
}

function signature(b: WeatherBundle): string {
  return `${b.current.condition}|${Math.round(b.current.temperatureC)}|${b.current.isDay}|${airGrade(b.air.pm10, b.air.pm25)}`;
}

const inflight = new Map<string, Promise<CachedWeather | null>>();
const failureBackoff = new Map<string, { failures: number; until: number }>();
let lastProviderSeen: WeatherProvider | null = null;
const BACKOFF_BASE_MS = 30_000;
const BACKOFF_MAX_MS = 10 * 60_000;

export function clearWeatherBackoff(cell?: WeatherCell): void {
  if (cell) failureBackoff.delete(cellKey(cell));
  else failureBackoff.clear();
}

/**
 * Fresh cache → returned as is. Otherwise fetch (5 s timeout) and store; on failure the last
 * cache is returned with stale=true (or null if there never was one). Concurrent calls share one fetch.
 * Repeated failures apply per-cell exponential backoff (30 s .. 10 min) unless `force` is set.
 */
export async function getWeatherForCell(cell: WeatherCell, opts: { force?: boolean } = {}): Promise<CachedWeather | null> {
  const activeProvider = provider();
  if (activeProvider !== lastProviderSeen) {
    failureBackoff.clear();
    lastProviderSeen = activeProvider;
  }

  const cached = await readCachedWeather(cell);
  if (cached && !cached.stale && !opts.force) return cached;
  const key = cellKey(cell);
  const backoff = failureBackoff.get(key);
  if (!opts.force && backoff && Date.now() < backoff.until) {
    return cached ? { ...cached, stale: true } : null;
  }
  const running = inflight.get(key);
  if (running) return running;
  const job = (async () => {
    try {
      const bundle = await activeProvider.fetchBundle(cell);
      const fetchedAt = new Date();
      failureBackoff.delete(key);
      await prisma.weatherCache.upsert({
        where: { cellKey: key },
        create: { cellKey: key, lat: cell.lat, lon: cell.lon, payloadJson: JSON.stringify(bundle), fetchedAt },
        update: { payloadJson: JSON.stringify(bundle), fetchedAt },
      });
      if (!cached || signature(cached.bundle) !== signature(bundle)) {
        await announceCell(cell, bundle);
      }
      return { bundle, fetchedAt, stale: false };
    } catch (err) {
      const prevFailures = failureBackoff.get(key)?.failures ?? 0;
      const failures = prevFailures + 1;
      const delayMs = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** (failures - 1));
      failureBackoff.set(key, { failures, until: Date.now() + delayMs });
      console.warn("[weather] fetch failed:", err instanceof Error ? err.message : String(err));
      return cached ? { ...cached, stale: true } : null;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, job);
  return job;
}

/** weather_updated SSE to every user whose location is this cell. */
async function announceCell(cell: WeatherCell, bundle: WeatherBundle): Promise<void> {
  const users = await prisma.user.findMany({
    where: { locationLat: cell.lat, locationLon: cell.lon },
    select: { nickname: true, locationName: true },
  });
  for (const u of users) {
    publishUserEvent({
      type: "weather_updated",
      nickname: u.nickname,
      payload: { now: toNowDto(bundle, u.locationName, new Date()) },
      ts: now().toISOString(),
    });
  }
}

/* ───────── DTOs ───────── */

export function toNowDto(b: WeatherBundle, locationName: string, fetchedAt: Date, at: Date = now()): WeatherNowDto {
  const today = todayOf(b, at);
  return {
    locationName,
    condition: b.current.condition,
    intensity: b.current.intensity,
    temperatureC: Math.round(b.current.temperatureC * 10) / 10,
    feelsLikeC: b.current.feelsLikeC,
    precipitationMm: b.current.precipitationMm,
    cloudCover: b.current.cloudCover,
    windKmh: b.current.windKmh,
    isDay: b.current.isDay,
    sunrise: today?.sunrise ?? "",
    sunset: today?.sunset ?? "",
    pm10: b.air.pm10,
    pm25: b.air.pm25,
    airGrade: airGrade(b.air.pm10, b.air.pm25),
    updatedAt: fetchedAt.toISOString(),
  };
}

function kstDate(d: Date): string {
  return new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

export function todayOf(b: WeatherBundle, at: Date) {
  const date = kstDate(at);
  return b.daily.find((d) => d.date === date) ?? b.daily[0] ?? null;
}

export function tomorrowOf(b: WeatherBundle, at: Date) {
  const date = kstDate(new Date(at.getTime() + 86400_000));
  return b.daily.find((d) => d.date === date) ?? null;
}

/** Hourly points within [from, to). */
export function hoursBetween(b: WeatherBundle, from: Date, to: Date) {
  return b.hourly.filter((h) => {
    const t = Date.parse(h.at);
    return t >= from.getTime() && t < to.getTime();
  });
}

export function toForecastDto(b: WeatherBundle, at: Date = now()): WeatherForecastDto {
  const hourStart = new Date(Math.floor(at.getTime() / 3600_000) * 3600_000);
  return {
    hourly: hoursBetween(b, hourStart, new Date(hourStart.getTime() + 24 * 3600_000)),
    daily: b.daily.slice(0, 3),
  };
}

/* ───────── users ───────── */

interface UserLoc {
  locationName: string;
  locationLat: number;
  locationLon: number;
  locationSource: string;
  outingTime: string | null;
}

export function locationDto(u: UserLoc): UserLocationDto {
  return {
    name: u.locationName,
    lat: u.locationLat,
    lon: u.locationLon,
    source: u.locationSource === "device" ? "device" : "city",
    outingTime: u.outingTime,
  };
}

/** GET /api/weather: may fetch (bounded by 5 s) when the cache is stale. */
export async function weatherForUser(u: UserLoc): Promise<{
  now: WeatherNowDto | null;
  forecast: WeatherForecastDto | null;
  location: UserLocationDto;
  stale: boolean;
}> {
  const cell = cellOf(u.locationLat, u.locationLon);
  const w = await getWeatherForCell(cell);
  return {
    now: w ? toNowDto(w.bundle, u.locationName, w.fetchedAt) : null,
    forecast: w ? toForecastDto(w.bundle) : null,
    location: locationDto(u),
    stale: w?.stale ?? true,
  };
}

/** Cache-only now-weather for life-state / me (never blocks; kicks a background refresh if stale). */
export async function cachedNowForUser(u: Pick<UserLoc, "locationName" | "locationLat" | "locationLon">): Promise<WeatherNowDto | null> {
  const cell = cellOf(u.locationLat, u.locationLon);
  const w = await readCachedWeather(cell);
  if (!w || w.stale) void getWeatherForCell(cell).catch(() => null);
  return w ? toNowDto(w.bundle, u.locationName, w.fetchedAt) : null;
}

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** PUT /api/users/me/location { city } | { lat, lon } (+ outingTime "HH:MM" | null). */
export async function updateUserLocation(userId: number, body: Record<string, unknown>): Promise<UserLocationDto> {
  const data: Partial<UserLoc> = {};
  if (typeof body.city === "string") {
    const city = findCity(body.city);
    if (!city) throw new ApiError(400, "unknown_city");
    const cell = cellOf(city.lat, city.lon);
    Object.assign(data, { locationName: city.name, locationLat: cell.lat, locationLon: cell.lon, locationSource: "city" });
  } else if (typeof body.lat === "number" && typeof body.lon === "number") {
    if (body.lat < 32 || body.lat > 39.5 || body.lon < 124 || body.lon > 132) throw new ApiError(400, "location_out_of_range");
    const cell = cellOf(body.lat, body.lon);
    // Exact device coordinates are never stored — only the 0.1° cell and the nearest city name.
    Object.assign(data, {
      locationName: nearestCity(body.lat, body.lon).name,
      locationLat: cell.lat,
      locationLon: cell.lon,
      locationSource: "device",
    });
  }
  if (body.outingTime !== undefined) {
    if (body.outingTime === null || body.outingTime === "") data.outingTime = null;
    else if (typeof body.outingTime === "string" && HHMM_RE.test(body.outingTime)) data.outingTime = body.outingTime;
    else throw new ApiError(400, "invalid_outing_time");
  }
  if (Object.keys(data).length === 0) throw new ApiError(400, "nothing_to_update");
  const u = await prisma.user.update({ where: { id: userId }, data });
  return locationDto(u);
}

/** Ticker: refresh every distinct user cell whose cache is older than 30 min. */
export async function refreshAllUserCells(): Promise<number> {
  const cells = await prisma.user.findMany({ distinct: ["locationLat", "locationLon"], select: { locationLat: true, locationLon: true } });
  let refreshed = 0;
  for (const c of cells) {
    const cell = cellOf(c.locationLat, c.locationLon);
    const cached = await readCachedWeather(cell);
    if (cached && !cached.stale) continue;
    if (await getWeatherForCell(cell)) refreshed += 1;
  }
  return refreshed;
}
