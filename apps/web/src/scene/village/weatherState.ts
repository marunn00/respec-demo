/**
 * Weather as continuously blended amounts (pure, testable). The renderer reads the current
 * mix every frame; `setTarget` changes what it eases toward over ~3 s. Snow cover and
 * wetness accumulate over minutes and fade slowly, like the real thing.
 */
import type { WeatherCondition } from "../../lib/contracts";

export interface WeatherMix {
  /** cloud cover 0..1 (cloud shadows, flatter light, desaturation) */
  cloud: number;
  /** rain amount 0..1 (streak count, splashes) */
  rain: number;
  /** snowfall 0..1 */
  snow: number;
  /** fog 0..1 */
  fog: number;
  /** thunderstorm 0..1 (flashes, darker sky) */
  thunder: number;
  /** wind km/h (rain angle, anemometer, windsock) */
  wind: number;
  /** ground wetness 0..1 (darker tint, puddle sheen) — accumulates */
  wet: number;
  /** snow cover on roofs/ground 0..1 — accumulates over minutes */
  snowCover: number;
}

export const CLEAR: WeatherMix = { cloud: 0, rain: 0, snow: 0, fog: 0, thunder: 0, wind: 6, wet: 0, snowCover: 0 };

/** Instant targets for a condition (intensity 0..1 scales precipitation/cloud). */
export function weatherTargets(condition: WeatherCondition, intensity: number, windKmh?: number): Omit<WeatherMix, "wet" | "snowCover"> {
  const i = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 0.5));
  const k = 0.45 + 0.55 * i;
  const base = { cloud: 0, rain: 0, snow: 0, fog: 0, thunder: 0, wind: windKmh ?? 8 };
  switch (condition) {
    case "clear":
      return { ...base, cloud: 0.05 * i };
    case "partly_cloudy":
      return { ...base, cloud: 0.3 + 0.25 * i };
    case "cloudy":
      return { ...base, cloud: 0.7 + 0.3 * i };
    case "fog":
      return { ...base, cloud: 0.55, fog: 0.5 + 0.5 * i, wind: Math.min(base.wind, 6) };
    case "drizzle":
      return { ...base, cloud: 0.75, rain: 0.25 * k };
    case "rain":
      return { ...base, cloud: 0.85, rain: 0.6 * k, wind: windKmh ?? 14 };
    case "heavy_rain":
      return { ...base, cloud: 1, rain: k, wind: windKmh ?? 24 };
    case "snow":
      return { ...base, cloud: 0.8, snow: k, wind: windKmh ?? 8 };
    case "thunder":
      return { ...base, cloud: 1, rain: 0.8 * k + 0.2, thunder: 1, wind: windKmh ?? 28 };
  }
}

export class WeatherState {
  readonly mix: WeatherMix = { ...CLEAR };
  private target = weatherTargets("clear", 0);

  setTarget(w: { condition: WeatherCondition; intensity: number; windKmh?: number } | null): void {
    this.target = w ? weatherTargets(w.condition, w.intensity, w.windKmh) : weatherTargets("clear", 0);
  }

  /** `instant` jumps straight to the target (reduced motion, first frame). */
  update(dt: number, instant = false): WeatherMix {
    const m = this.mix;
    const k = instant ? 1 : 1 - Math.exp(-dt / 1.0); // ~3 s to settle (3 time constants)
    for (const key of ["cloud", "rain", "snow", "fog", "thunder", "wind"] as const) m[key] += (this.target[key] - m[key]) * k;
    // wetness: soaks in while raining (~40 s), dries slowly (~3 min)
    m.wet = instant ? Math.min(1, this.target.rain * 1.4) : m.rain > 0.05 ? Math.min(1, m.wet + dt * (m.rain / 40)) : Math.max(0, m.wet - dt / 180);
    // snow cover: builds over ~3 minutes of snowfall, melts over ~10 minutes
    m.snowCover = instant
      ? this.target.snow > 0.05 ? 0.7 : m.snowCover
      : m.snow > 0.05
        ? Math.min(1, m.snowCover + dt * (m.snow / 180))
        : Math.max(0, m.snowCover - dt / 600);
    return m;
  }
}
