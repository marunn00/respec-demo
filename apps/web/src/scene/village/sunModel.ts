/**
 * Continuous sun model: real (or estimated) sunrise/sunset → sun elevation/azimuth, a named
 * light phase (night, blue hour, golden hour, day, sunset glow, civil twilight) and the
 * blend weights the village palette uses. Pure: no three.js, no DOM.
 *
 * World axes: +x east, −z north, +z south (the camera looks north from the south), so the
 * noon sun is in front of the island and lights the facades the player sees.
 */
import type { TimePeriod } from "../../lib/types";
import type { Season, SeasonDto } from "../../lib/contracts";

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

/* ───────────────────────── KST 24 solar terms & festivals (local fallback) ───────────────────────── */

const KST_OFFSET_MS = 9 * 3_600_000;

export const SOLAR_TERMS: readonly { key: string; name: string; deg: number }[] = [
  { key: "chunbun", name: "춘분", deg: 0 },
  { key: "cheongmyeong", name: "청명", deg: 15 },
  { key: "gogu", name: "곡우", deg: 30 },
  { key: "ipha", name: "입하", deg: 45 },
  { key: "soman", name: "소만", deg: 60 },
  { key: "mangjong", name: "망종", deg: 75 },
  { key: "haji", name: "하지", deg: 90 },
  { key: "soseo", name: "소서", deg: 105 },
  { key: "daeseo", name: "대서", deg: 120 },
  { key: "ipchu", name: "입추", deg: 135 },
  { key: "cheoseo", name: "처서", deg: 150 },
  { key: "baengno", name: "백로", deg: 165 },
  { key: "chubun", name: "추분", deg: 180 },
  { key: "hallo", name: "한로", deg: 195 },
  { key: "sanggang", name: "상강", deg: 210 },
  { key: "ipdong", name: "입동", deg: 225 },
  { key: "soseol", name: "소설", deg: 240 },
  { key: "daeseol", name: "대설", deg: 255 },
  { key: "dongji", name: "동지", deg: 270 },
  { key: "sohan", name: "소한", deg: 285 },
  { key: "daehan", name: "대한", deg: 300 },
  { key: "ipchun", name: "입춘", deg: 315 },
  { key: "usu", name: "우수", deg: 330 },
  { key: "gyeongchip", name: "경칩", deg: 345 },
];

const LUNAR_HOLIDAYS: readonly { date: string; key: string; name: string; festivalId?: string; windowDays?: number }[] = [
  // 설날
  { date: "2025-01-29", key: "seollal", name: "설날", festivalId: "seollal", windowDays: 2 },
  { date: "2026-02-17", key: "seollal", name: "설날", festivalId: "seollal", windowDays: 2 },
  { date: "2027-02-06", key: "seollal", name: "설날", festivalId: "seollal", windowDays: 2 },
  { date: "2028-01-26", key: "seollal", name: "설날", festivalId: "seollal", windowDays: 2 },
  { date: "2029-02-13", key: "seollal", name: "설날", festivalId: "seollal", windowDays: 2 },
  { date: "2030-02-03", key: "seollal", name: "설날", festivalId: "seollal", windowDays: 2 },
  // 정월대보름
  { date: "2025-02-12", key: "daeboreum", name: "정월대보름" },
  { date: "2026-03-03", key: "daeboreum", name: "정월대보름" },
  { date: "2027-02-20", key: "daeboreum", name: "정월대보름" },
  { date: "2028-02-09", key: "daeboreum", name: "정월대보름" },
  { date: "2029-02-27", key: "daeboreum", name: "정월대보름" },
  { date: "2030-02-17", key: "daeboreum", name: "정월대보름" },
  // 단오
  { date: "2025-05-31", key: "dano", name: "단오" },
  { date: "2026-06-19", key: "dano", name: "단오" },
  { date: "2027-06-09", key: "dano", name: "단오" },
  { date: "2028-05-28", key: "dano", name: "단오" },
  { date: "2029-06-16", key: "dano", name: "단오" },
  { date: "2030-06-05", key: "dano", name: "단오" },
  // 추석
  { date: "2025-10-06", key: "chuseok", name: "추석", festivalId: "chuseok_lanterns", windowDays: 3 },
  { date: "2026-09-25", key: "chuseok", name: "추석", festivalId: "chuseok_lanterns", windowDays: 3 },
  { date: "2027-09-15", key: "chuseok", name: "추석", festivalId: "chuseok_lanterns", windowDays: 3 },
  { date: "2028-10-03", key: "chuseok", name: "추석", festivalId: "chuseok_lanterns", windowDays: 3 },
  { date: "2029-09-22", key: "chuseok", name: "추석", festivalId: "chuseok_lanterns", windowDays: 3 },
  { date: "2030-09-12", key: "chuseok", name: "추석", festivalId: "chuseok_lanterns", windowDays: 3 },
];

function sunLongitudeDeg(ms: number): number {
  const jd = ms / DAY_MS + 2440587.5;
  const n = jd - 2451545.0;
  const L = (((280.46 + 0.9856474 * n) % 360) + 360) % 360;
  const g = ((((357.528 + 0.9856003 * n) % 360) + 360) % 360) * (Math.PI / 180);
  const lam = L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g);
  return ((lam % 360) + 360) % 360;
}

function signedDegDiff(a: number, b: number): number {
  return ((a - b + 540) % 360) - 180;
}

function findCrossing(refMs: number, targetDeg: number, dir: -1 | 1): Date {
  let lo = refMs;
  let hi = refMs;
  const d0 = signedDegDiff(sunLongitudeDeg(refMs), targetDeg);
  for (let i = 1; i <= 22; i++) {
    const t = refMs + dir * i * DAY_MS;
    const d = signedDegDiff(sunLongitudeDeg(t), targetDeg);
    if ((dir > 0 && d0 < 0 && d >= 0) || (dir < 0 && d0 >= 0 && d < 0)) {
      lo = dir > 0 ? refMs + (i - 1) * DAY_MS : t;
      hi = dir > 0 ? t : refMs + (i - 1) * DAY_MS;
      break;
    }
  }
  if (lo === hi) return new Date(refMs + dir * 15 * DAY_MS);
  for (let k = 0; k < 20; k++) {
    const mid = (lo + hi) / 2;
    if (signedDegDiff(sunLongitudeDeg(mid), targetDeg) < 0) lo = mid;
    else hi = mid;
  }
  return new Date(Math.round(hi));
}

function kstParts(date: Date): { str: string; year: number; month: number; day: number; dayMs: number } {
  const k = new Date(date.getTime() + KST_OFFSET_MS);
  const year = k.getUTCFullYear();
  const month = k.getUTCMonth() + 1;
  const day = k.getUTCDate();
  const str = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const dayMs = Date.UTC(year, month - 1, day);
  return { str, year, month, day, dayMs };
}

function kstDateMs(yyyyMmDd: string): number {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/**
 * Pure KST calendar fallback for GET /api/season/now:
 * computes season, 24 Korean solar terms, lunar/solar holidays, and village festivalId.
 */
export function computeLocalSeason(date: Date): SeasonDto {
  const { str, month, day, dayMs } = kstParts(date);
  const season: Season = month >= 3 && month <= 5 ? "spring" : month >= 6 && month <= 8 ? "summer" : month >= 9 && month <= 11 ? "autumn" : "winter";

  const idx = Math.floor(sunLongitudeDeg(date.getTime()) / 15) % 24;
  const curTerm = SOLAR_TERMS[idx];
  const nextTerm = SOLAR_TERMS[(idx + 1) % 24];

  const curStart = findCrossing(date.getTime(), curTerm.deg, -1);
  const nextStart = findCrossing(date.getTime(), nextTerm.deg, 1);
  const nextKst = kstParts(nextStart);
  const daysLeft = Math.max(1, Math.round((nextKst.dayMs - dayMs) / DAY_MS));

  let holiday: { key: string; name: string } | null = null;
  let festivalId: string | null = null;

  for (const h of LUNAR_HOLIDAYS) {
    const diffDays = Math.abs(dayMs - kstDateMs(h.date)) / DAY_MS;
    if (diffDays === 0) holiday = { key: h.key, name: h.name };
    if (h.festivalId && h.windowDays !== undefined && diffDays <= h.windowDays) {
      festivalId = h.festivalId;
    }
  }

  if (!holiday && curTerm.key === "dongji" && kstParts(curStart).str === str) {
    holiday = { key: "dongji", name: "동지" };
  }

  if (!festivalId) {
    if (month === 12 && day >= 19 && day <= 24) festivalId = "dongji_patjuk";
    else if (month === 12 && day >= 5 && day <= 12) festivalId = "first_snow";
    else if (month === 4 && day >= 1 && day <= 15) festivalId = "cherry_blossom";
    else if ((month === 6 && day >= 20) || (month === 7 && day <= 15)) festivalId = "summer_hydrangea";
  }

  return {
    date: str,
    season,
    solarTerm: { key: curTerm.key, name: curTerm.name, startsAt: curStart.toISOString() },
    nextSolarTerm: { key: nextTerm.key, name: nextTerm.name, startsAt: nextStart.toISOString(), daysLeft },
    holiday,
    festivalId,
  };
}
