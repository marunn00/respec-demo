/**
 * Weather provider interface. Dev/demo uses Open-Meteo (no key); a commercial launch swaps in
 * 기상청 공공데이터 by implementing the same interface and calling setWeatherProvider().
 */
import type { WeatherCondition } from "../contracts";

export interface WeatherCell {
  /** Already rounded to 0.1° — the only location data that ever leaves the server. */
  lat: number;
  lon: number;
}

export interface HourlyPoint {
  at: string; // ISO with +09:00
  temperatureC: number;
  precipitationProbability: number;
  condition: WeatherCondition;
}

export interface DailyPoint {
  date: string; // KST YYYY-MM-DD
  minC: number;
  maxC: number;
  precipitationProbabilityMax: number;
  condition: WeatherCondition;
  sunrise: string;
  sunset: string;
}

/** Normalised provider output (location name is added per user at read time). */
export interface WeatherBundle {
  current: {
    condition: WeatherCondition;
    intensity: number;
    temperatureC: number;
    feelsLikeC: number | null;
    precipitationMm: number;
    cloudCover: number;
    windKmh: number | null;
    isDay: boolean;
  };
  /** Every hour the provider returned (3 days); sliced to "next 24 h" at read time. */
  hourly: HourlyPoint[];
  daily: DailyPoint[];
  air: { pm10: number | null; pm25: number | null };
}

export interface WeatherProvider {
  readonly name: string;
  fetchBundle(cell: WeatherCell): Promise<WeatherBundle>;
}

const g = globalThis as unknown as { __respecWeatherProvider?: WeatherProvider };

export function setWeatherProvider(p: WeatherProvider | null): void {
  g.__respecWeatherProvider = p ?? undefined;
}

export function getWeatherProvider(): WeatherProvider | null {
  return g.__respecWeatherProvider ?? null;
}
