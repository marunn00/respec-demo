import type { WalkWeatherInput } from "@respec/domain-pet-care";

export interface OpenMeteoResult {
  available: boolean;
  source: "open-meteo" | "fallback";
  latitude: number;
  longitude: number;
  weather: WalkWeatherInput;
  error?: string;
}

/** Seoul City Hall default coordinates when user has not set location. */
export const DEFAULT_SEOUL_COORDS = { latitude: 37.5665, longitude: 126.978 } as const;

export async function fetchOpenMeteoWalkWeather(opts?: {
  latitude?: number;
  longitude?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<OpenMeteoResult> {
  const latitude = opts?.latitude ?? DEFAULT_SEOUL_COORDS.latitude;
  const longitude = opts?.longitude ?? DEFAULT_SEOUL_COORDS.longitude;
  const timeoutMs = opts?.timeoutMs ?? 2500;
  const fetcher = opts?.fetchImpl ?? fetch;

  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(latitude));
  url.searchParams.set("longitude", String(longitude));
  url.searchParams.set("current", "temperature_2m,apparent_temperature,precipitation,wind_speed_10m");
  url.searchParams.set("hourly", "uv_index");
  url.searchParams.set("forecast_days", "1");
  url.searchParams.set("timezone", "Asia/Seoul");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetcher(url.toString(), {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      throw new Error(`open_meteo_http_${res.status}`);
    }
    const data = (await res.json()) as {
      current?: {
        time?: string;
        temperature_2m?: number;
        apparent_temperature?: number;
        precipitation?: number;
        wind_speed_10m?: number;
      };
      hourly?: {
        uv_index?: number[];
      };
    };
    const cur = data.current;
    if (!cur || typeof cur.temperature_2m !== "number") {
      throw new Error("open_meteo_invalid_payload");
    }
    const hourIdx = Math.min(23, Math.max(0, new Date().getHours()));
    const uvIndex = Array.isArray(data.hourly?.uv_index)
      ? Number(data.hourly!.uv_index[hourIdx] ?? 0)
      : 0;

    return {
      available: true,
      source: "open-meteo",
      latitude,
      longitude,
      weather: {
        temperatureC: cur.temperature_2m,
        apparentTempC: cur.apparent_temperature ?? cur.temperature_2m,
        precipitationMm: cur.precipitation ?? 0,
        windSpeedKmh: cur.wind_speed_10m ?? 0,
        uvIndex: Number.isFinite(uvIndex) ? uvIndex : 0,
        observedAt: cur.time,
      },
    };
  } catch (err) {
    return {
      available: false,
      source: "fallback",
      latitude,
      longitude,
      weather: {
        temperatureC: 18,
        apparentTempC: 18,
        precipitationMm: 0,
        windSpeedKmh: 5,
        uvIndex: 2,
      },
      error: err instanceof Error ? err.message : "open_meteo_failed",
    };
  } finally {
    clearTimeout(timer);
  }
}
