/**
 * Continuous sun model: real (or estimated) sunrise/sunset → sun elevation/azimuth, a named
 * light phase (night, blue hour, golden hour, day, sunset glow, civil twilight) and the
 * blend weights the village palette uses. Pure: no three.js, no DOM.
 *
 * World axes: +x east, −z north, +z south (the camera looks north from the south), so the
 * noon sun is in front of the island and lights the facades the player sees.
 */
import type { TimePeriod } from "../../lib/types";

export type SunPhase = "night" | "blue" | "golden_morning" | "day" | "golden_evening" | "twilight";

export interface SunState {
  /** degrees above the horizon (negative = below) */
  elevation: number;
  /** degrees, compass bearing (90 east … 180 south … 270 west) */
  azimuth: number;
  /** unit vector toward the sun (or toward the moon when the sun is down) */
  dir: [number, number, number];
  phase: SunPhase;
  /** legacy 4-period bucket for code that still thinks in periods */
  period: TimePeriod;
  /** 0 day … 1 full night (smooth) */
  night: number;
  /** warm golden/sunset influence 0..1 */
  golden: number;
  /** lit windows / lanterns 0..1 */
  glow: number;
  /** morning half of the day (before solar noon) */
  morning: boolean;
}

const DAY_MS = 86_400_000;

/** Estimated sunrise/sunset for a date at a latitude/longitude (NOAA-style, ±few minutes). */
export function estimateSunTimes(date: Date, lat = 37.57, lon = 126.98): { sunrise: Date; sunset: Date } {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const doy = Math.floor((date.getTime() - start) / DAY_MS);
  const g = ((2 * Math.PI) / 365) * (doy - 1);
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const latR = (lat * Math.PI) / 180;
  const zen = (90.833 * Math.PI) / 180;
  const cosH = Math.cos(zen) / (Math.cos(latR) * Math.cos(decl)) - Math.tan(latR) * Math.tan(decl);
  const ha = (Math.acos(Math.max(-1, Math.min(1, cosH))) * 180) / Math.PI;
  const noonUtcMin = 720 - 4 * lon - eqTime;
  const base = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  // the local (KST-ish) day containing `date`: shift so sunrise lands on the same local date
  let sunrise = new Date(base + (noonUtcMin - 4 * ha) * 60_000);
  let sunset = new Date(base + (noonUtcMin + 4 * ha) * 60_000);
  // keep them on the calendar day of `date` in local time
  while (sunset.getTime() < date.getTime() - DAY_MS / 2) {
    sunrise = new Date(sunrise.getTime() + DAY_MS);
    sunset = new Date(sunset.getTime() + DAY_MS);
  }
  while (sunrise.getTime() > date.getTime() + DAY_MS / 2) {
    sunrise = new Date(sunrise.getTime() - DAY_MS);
    sunset = new Date(sunset.getTime() - DAY_MS);
  }
  return { sunrise, sunset };
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Sun state at `now` given today's sunrise/sunset. Elevation follows a sine arc between them
 * (max ≈ noon elevation for the season), dips to −30° at local midnight.
 */
export function sunStateAt(now: Date, sunrise: Date, sunset: Date, maxElevation = 35): SunState {
  const t = now.getTime();
  const sr = sunrise.getTime();
  const ss = sunset.getTime();
  const dayLen = Math.max(1, ss - sr);
  const nightLen = DAY_MS - dayLen;
  let elevation: number;
  let azimuth: number;
  let morning: boolean;
  if (t >= sr && t <= ss) {
    const k = (t - sr) / dayLen; // 0..1 across the day
    elevation = Math.sin(Math.PI * k) * maxElevation;
    azimuth = 90 + 180 * k;
    morning = k < 0.5;
  } else {
    // time since sunset (wrapping through midnight)
    let since = t > ss ? t - ss : t + DAY_MS - ss;
    since = ((since % DAY_MS) + DAY_MS) % DAY_MS;
    const k = Math.min(1, since / Math.max(1, nightLen));
    elevation = -Math.sin(Math.PI * k) * 30;
    azimuth = 270 + 180 * k;
    morning = k > 0.5;
  }
  // a few degrees of grace so dawn/dusk light (twilight) exists right at the horizon
  const e = elevation;
  const night = 1 - smooth(-7, 1, e);
  // golden hour: rises through dawn twilight, peaks just above the horizon, fades by ~16°
  const golden = e < 3 ? smooth(-6, 3, e) : 1 - smooth(3, 16, e);
  const glow = 1 - smooth(-3, 9, e);
  let phase: SunPhase;
  if (e < -6) phase = "night";
  else if (e < 0) phase = morning ? "blue" : "twilight";
  else if (e < 8) phase = morning ? "golden_morning" : "golden_evening";
  else phase = "day";
  const period: TimePeriod = phase === "night" || (phase === "twilight" && e < -3) ? "night" : !morning && e < 10 ? "sunset" : morning && e < 22 ? "morning" : "day";
  // direction: the sun by day, a steady moon (high in the south-west) by night
  let dir: [number, number, number];
  if (e > -4) {
    const az = (azimuth * Math.PI) / 180;
    const el = (Math.max(e, 4) * Math.PI) / 180; // never graze below the island
    dir = [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
  } else dir = [-0.35, 0.82, 0.45];
  const L = Math.hypot(...dir);
  dir = [dir[0] / L, dir[1] / L, dir[2] / L];
  return { elevation: e, azimuth: ((azimuth % 360) + 360) % 360, dir, phase, period, night, golden: Math.max(0, golden), glow, morning };
}

/** Representative clock time for a legacy period (keeps setTimeOverride working). */
export function timeForPeriod(period: TimePeriod, sunrise: Date, sunset: Date): Date {
  const sr = sunrise.getTime();
  const ss = sunset.getTime();
  switch (period) {
    case "morning":
      return new Date(sr + 90 * 60_000);
    case "day":
      return new Date((sr + ss) / 2);
    case "sunset":
      return new Date(ss - 12 * 60_000);
    case "night":
      return new Date(ss + 3 * 3_600_000);
  }
}

/** Parse "HH:MM" into a Date on the same local day as `ref`. */
export function atLocalTime(ref: Date, hhmm: string): Date | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const d = new Date(ref);
  d.setHours(Math.min(23, Number(m[1])), Math.min(59, Number(m[2])), 0, 0);
  return d;
}
