import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createJsonRequest, prisma, resetDb } from "../helpers/db";
import { airJson, openMeteoForecastJson } from "../helpers/weather";
import { airGrade, intensityFor, outfitFor, wmoToCondition } from "@/lib/weather/mapping";
import { createOpenMeteoProvider, WEATHER_USER_AGENT } from "@/lib/weather/openMeteo";
import { setWeatherProvider } from "@/lib/weather/provider";
import { cellOf, getWeatherForCell, readCachedWeather, weatherForUser } from "@/lib/weather/service";
import { findCity, KOREAN_CITIES } from "@/lib/weather/cities";
import { GET as weatherGet } from "@/app/api/weather/route";
import { GET as citiesGet } from "@/app/api/weather/cities/route";
import { PUT as locationPut } from "@/app/api/users/me/location/route";
import { subscribeUserEvents } from "@/lib/events";

interface Call {
  url: string;
  headers: Record<string, string>;
}

function mockFetch(opts: { fail?: boolean; code?: number } = {}) {
  const calls: Call[] = [];
  const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    if (opts.fail) throw new Error("offline");
    const body = url.includes("air-quality") ? airJson(95, 20) : openMeteoForecastJson({ code: opts.code ?? 61, precip: 2.5 });
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  return { calls, fetchImpl };
}

beforeEach(async () => {
  await resetDb();
  setWeatherProvider(null);
});
afterEach(() => setWeatherProvider(null));

describe("mappings", () => {
  it("maps WMO codes to conditions", () => {
    expect([0, 1, 2, 3, 45, 51, 61, 65, 71, 80, 82, 95].map(wmoToCondition)).toEqual([
      "clear", "clear", "partly_cloudy", "cloudy", "fog", "drizzle", "rain", "heavy_rain", "snow", "rain", "heavy_rain", "thunder",
    ]);
  });

  it("intensity grows with precipitation and clouds", () => {
    expect(intensityFor("rain", 0.5, 100)).toBeLessThan(intensityFor("rain", 6, 100));
    expect(intensityFor("heavy_rain", 1, 100)).toBeGreaterThanOrEqual(0.7);
    expect(intensityFor("cloudy", 0, 80)).toBe(0.8);
  });

  it("Korean air grades (worse of PM10 / PM2.5)", () => {
    expect(airGrade(30, 15)).toBe("좋음");
    expect(airGrade(31, 10)).toBe("보통");
    expect(airGrade(20, 36)).toBe("나쁨");
    expect(airGrade(151, 10)).toBe("매우나쁨");
    expect(airGrade(10, 76)).toBe("매우나쁨");
    expect(airGrade(null, null)).toBeNull();
  });

  it("outfit bands", () => {
    expect(outfitFor(25, 33)).toContain("반바지");
    expect(outfitFor(18, 24)).toContain("가디건");
    expect(outfitFor(8, 16)).toContain("자켓");
    expect(outfitFor(2, 11)).toContain("코트");
    expect(outfitFor(-8, 0)).toContain("패딩");
  });

  it("curated cities, no geocoder", () => {
    expect(KOREAN_CITIES.length).toBeGreaterThanOrEqual(40);
    expect(findCity("서울특별시")?.name).toBe("서울");
    expect(findCity("서귀포시")?.name).toBe("서귀포");
    expect(findCity("뉴욕")).toBeNull();
  });
});

describe("provider + cache", () => {
  it("requests only rounded coordinates with a generic User-Agent (privacy)", async () => {
    const { calls, fetchImpl } = mockFetch();
    setWeatherProvider(createOpenMeteoProvider(fetchImpl));
    await prisma.user.create({ data: { nickname: "secret-nick", birthYear: 2000, locationLat: 37.6, locationLon: 127.0 } });
    const w = await getWeatherForCell(cellOf(37.56654, 126.97797));
    expect(w?.bundle.current.condition).toBe("rain");
    expect(calls).toHaveLength(2);
    for (const c of calls) {
      expect(c.url).toContain("latitude=37.6");
      expect(c.url).toContain("longitude=127.0");
      expect(c.url).not.toMatch(/37\.566|126\.97|secret|nick|user/i);
      expect(c.headers["User-Agent"]).toBe(WEATHER_USER_AGENT);
    }
    expect(calls[0].url).toContain("timezone=Asia%2FSeoul");
    expect(calls[0].url).toContain("forecast_days=3");
  });

  it("reuses the cell cache for 30 min across users, then refetches", async () => {
    const { calls, fetchImpl } = mockFetch();
    setWeatherProvider(createOpenMeteoProvider(fetchImpl));
    await getWeatherForCell(cellOf(37.6, 127.0));
    await getWeatherForCell(cellOf(37.61, 126.98)); // same 0.1° cell
    expect(calls).toHaveLength(2); // forecast + air, once
    await prisma.weatherCache.updateMany({ data: { fetchedAt: new Date(Date.now() - 31 * 60_000) } });
    await getWeatherForCell(cellOf(37.6, 127.0));
    expect(calls).toHaveLength(4);
  });

  it("serves the last cache with stale=true when the provider fails", async () => {
    setWeatherProvider(createOpenMeteoProvider(mockFetch().fetchImpl));
    await getWeatherForCell(cellOf(37.6, 127.0));
    await prisma.weatherCache.updateMany({ data: { fetchedAt: new Date(Date.now() - 2 * 3600_000) } });
    setWeatherProvider(createOpenMeteoProvider(mockFetch({ fail: true }).fetchImpl));
    const w = await getWeatherForCell(cellOf(37.6, 127.0));
    expect(w?.stale).toBe(true);
    expect(w?.bundle.current.condition).toBe("rain");
    // never cached + offline → null, not a throw
    expect(await getWeatherForCell(cellOf(35.2, 129.1))).toBeNull();
  });

  it("publishes weather_updated to users in the cell when the weather changes", async () => {
    await prisma.user.create({ data: { nickname: "wx", birthYear: 2000 } });
    const seen: string[] = [];
    const unsub = subscribeUserEvents("wx", (e) => seen.push(e.type));
    setWeatherProvider(createOpenMeteoProvider(mockFetch({ code: 2 }).fetchImpl));
    await getWeatherForCell(cellOf(37.6, 127.0));
    await prisma.weatherCache.updateMany({ data: { fetchedAt: new Date(Date.now() - 31 * 60_000) } });
    setWeatherProvider(createOpenMeteoProvider(mockFetch({ code: 63 }).fetchImpl));
    await getWeatherForCell(cellOf(37.6, 127.0));
    unsub();
    expect(seen.filter((t) => t === "weather_updated")).toHaveLength(2);
  });

  it("tests can never reach the network without an injected provider", async () => {
    expect(await getWeatherForCell(cellOf(36.4, 127.4))).toBeNull();
    expect(await readCachedWeather(cellOf(36.4, 127.4))).toBeNull();
  });
});

describe("APIs", () => {
  it("GET /api/weather returns now + 24 h forecast + location; cities list; location update rounds", async () => {
    setWeatherProvider(createOpenMeteoProvider(mockFetch().fetchImpl));
    await prisma.user.create({ data: { nickname: "loc", birthYear: 2000 } });
    const body = await (await weatherGet(new Request("http://localhost/api/weather?nickname=loc"))).json();
    expect(body.location).toEqual({ name: "서울", lat: 37.6, lon: 127.0, source: "city", outingTime: null });
    expect(body.now).toMatchObject({ locationName: "서울", condition: "rain", airGrade: "나쁨" });
    expect(body.now.sunrise).toMatch(/\+09:00$/);
    expect(body.forecast.daily).toHaveLength(3);
    expect(body.forecast.hourly.length).toBeLessThanOrEqual(24);

    const cities = await (await citiesGet()).json();
    expect(cities.cities.find((c: { name: string }) => c.name === "부산")).toEqual({ name: "부산", lat: 35.2, lon: 129.1 });

    const put = await locationPut(createJsonRequest("http://localhost/api/users/me/location", { nickname: "loc", city: "부산", outingTime: "08:30" }, "PUT"));
    expect((await put.json()).location).toEqual({ name: "부산", lat: 35.2, lon: 129.1, source: "city", outingTime: "08:30" });
    const dev = await locationPut(createJsonRequest("http://localhost/api/users/me/location", { nickname: "loc", lat: 37.27123, lon: 127.01456 }, "PUT"));
    expect((await dev.json()).location).toMatchObject({ name: "수원", lat: 37.3, lon: 127.0, source: "device" });
    const row = await prisma.user.findUniqueOrThrow({ where: { nickname: "loc" } });
    expect(row.locationLat).toBe(37.3);
    expect((await locationPut(createJsonRequest("http://localhost/api/users/me/location", { nickname: "loc", outingTime: "25:00" }, "PUT"))).status).toBe(400);
    expect((await locationPut(createJsonRequest("http://localhost/api/users/me/location", { nickname: "loc", city: "뉴욕" }, "PUT"))).status).toBe(400);
  });

  it("weatherForUser works from cache when offline", async () => {
    setWeatherProvider(createOpenMeteoProvider(mockFetch({ fail: true }).fetchImpl));
    const u = await prisma.user.create({ data: { nickname: "off", birthYear: 2000 } });
    const w = await weatherForUser(u);
    expect(w.now).toBeNull();
    expect(w.stale).toBe(true);
  });
});
