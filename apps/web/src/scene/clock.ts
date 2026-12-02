import type { TimePeriod } from "../lib/types";

export interface LightingState {
  period: TimePeriod;
  sunColor: string;
  sunIntensity: number;
  sunPosition: [number, number, number];
  ambientColor: string;
  ambientIntensity: number;
  skyColor: string;
  windowGlow: number;
  lightsOn: boolean;
}

interface LightingKeyframe {
  minute: number;
  sunColor: string;
  sunIntensity: number;
  sunPosition: [number, number, number];
  ambientColor: string;
  ambientIntensity: number;
  skyColor: string;
  windowGlow: number;
}

const MINUTES_PER_DAY = 1440;

const OVERRIDE_MINUTES: Record<TimePeriod, number> = {
  morning: 8 * 60 + 30,
  day: 13 * 60 + 30,
  sunset: 18 * 60 + 15,
  night: 22 * 60 + 30,
};

// Cyclic keyframes around the 24-hour clock (0 === 1440 for seamless midnight wrap).
const LIGHTING_KEYFRAMES: readonly LightingKeyframe[] = [
  {
    minute: 0,
    sunColor: "#94b4f5",
    sunIntensity: 0.52,
    sunPosition: [-6, 13, -4],
    ambientColor: "#465c91",
    ambientIntensity: 0.54,
    skyColor: "#111b3b",
    windowGlow: 0.95,
  },
  {
    minute: 210, // 03:30
    sunColor: "#8cacf0",
    sunIntensity: 0.48,
    sunPosition: [-8, 12, -2],
    ambientColor: "#3f5487",
    ambientIntensity: 0.50,
    skyColor: "#0e1633",
    windowGlow: 0.9,
  },
  {
    minute: 360, // 06:00 (morning start)
    sunColor: "#f7b886",
    sunIntensity: 0.82,
    sunPosition: [11, 8, 5],
    ambientColor: "#9e8ca6",
    ambientIntensity: 0.58,
    skyColor: "#7c98c9",
    windowGlow: 0.35,
  },
  {
    minute: 510, // 08:30
    sunColor: "#ffe1b0",
    sunIntensity: 1.2,
    sunPosition: [9, 12, 6],
    ambientColor: "#c8d6eb",
    ambientIntensity: 0.68,
    skyColor: "#8ec8f2",
    windowGlow: 0.2,
  },
  {
    minute: 660, // 11:00 (day start)
    sunColor: "#fff4dc",
    sunIntensity: 1.42,
    sunPosition: [5, 16, 7],
    ambientColor: "#dce9f7",
    ambientIntensity: 0.78,
    skyColor: "#6fb9f2",
    windowGlow: 0.1,
  },
  {
    minute: 840, // 14:00
    sunColor: "#fff8ea",
    sunIntensity: 1.5,
    sunPosition: [-2, 17, 7],
    ambientColor: "#e2edf8",
    ambientIntensity: 0.82,
    skyColor: "#63b0ef",
    windowGlow: 0.08,
  },
  {
    minute: 1020, // 17:00 (sunset start)
    sunColor: "#ffae6e",
    sunIntensity: 1.15,
    sunPosition: [-9, 10, 6],
    ambientColor: "#b5868b",
    ambientIntensity: 0.62,
    skyColor: "#e07b67",
    windowGlow: 0.55,
  },
  {
    minute: 1110, // 18:30
    sunColor: "#ff835c",
    sunIntensity: 0.85,
    sunPosition: [-11, 7, 4],
    ambientColor: "#855a7c",
    ambientIntensity: 0.52,
    skyColor: "#b84e6f",
    windowGlow: 0.78,
  },
  {
    minute: 1200, // 20:00 (night start)
    sunColor: "#9ab9f5",
    sunIntensity: 0.60,
    sunPosition: [-8, 11, -2],
    ambientColor: "#50659c",
    ambientIntensity: 0.58,
    skyColor: "#1b2754",
    windowGlow: 0.9,
  },
  {
    minute: 1320, // 22:00
    sunColor: "#96b6f2",
    sunIntensity: 0.54,
    sunPosition: [-7, 12.5, -3],
    ambientColor: "#4a5f94",
    ambientIntensity: 0.55,
    skyColor: "#131e42",
    windowGlow: 0.94,
  },
  {
    minute: 1440, // 24:00 wrap identical to 00:00
    sunColor: "#94b4f5",
    sunIntensity: 0.52,
    sunPosition: [-6, 13, -4],
    ambientColor: "#465c91",
    ambientIntensity: 0.54,
    skyColor: "#111b3b",
    windowGlow: 0.95,
  },
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  const num = Number.parseInt(clean, 16);
  if (!Number.isFinite(num)) return [0, 0, 0];
  return [(num >> 16) & 0xff, (num >> 8) & 0xff, num & 0xff];
}

function formatHexRgb(r: number, g: number, b: number): string {
  const toByte = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, "0");
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

function lerpHex(hexA: string, hexB: string, t: number): string {
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  return formatHexRgb(lerp(r1, r2, t), lerp(g1, g2, t), lerp(b1, b2, t));
}

function isValidTimePeriod(value: unknown): value is TimePeriod {
  return (
    value === "morning" ||
    value === "day" ||
    value === "sunset" ||
    value === "night"
  );
}

/**
 * Classifies minute-of-day in [0, 1440) into one of the four diorama time periods:
 * morning (06:00-11:00), day (11:00-17:00), sunset (17:00-20:00), night (20:00-06:00).
 */
export function classifyTimePeriod(minuteOfDay: number): TimePeriod {
  const m = ((minuteOfDay % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  if (m >= 360 && m < 660) return "morning";
  if (m >= 660 && m < 1020) return "day";
  if (m >= 1020 && m < 1200) return "sunset";
  return "night";
}

function resolveMinuteOfDay(
  now: Date,
  override?: TimePeriod | "realtime",
  minuteOverride?: number | null
): number {
  if (typeof minuteOverride === "number" && Number.isFinite(minuteOverride)) {
    return ((minuteOverride % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  }
  if (override && override !== "realtime" && isValidTimePeriod(override)) {
    return OVERRIDE_MINUTES[override];
  }
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
    return 12 * 60;
  }
  const minutes =
    now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  return ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

/**
 * Resolves continuous 2.5D diorama lighting parameters for a local clock Date
 * or explicit preview override. Pure calculation with zero DOM or Three.js dependencies.
 */
export function resolveLightingState(
  now: Date = new Date(),
  override?: TimePeriod | "realtime",
  minuteOverride?: number | null
): LightingState {
  const minute = resolveMinuteOfDay(now, override, minuteOverride);
  const period =
    typeof minuteOverride === "number" && Number.isFinite(minuteOverride)
      ? classifyTimePeriod(minute)
      : override && override !== "realtime" && isValidTimePeriod(override)
        ? override
        : classifyTimePeriod(minute);

  let prev = LIGHTING_KEYFRAMES[0];
  let next = LIGHTING_KEYFRAMES[LIGHTING_KEYFRAMES.length - 1];

  for (let i = 0; i < LIGHTING_KEYFRAMES.length - 1; i++) {
    const a = LIGHTING_KEYFRAMES[i];
    const b = LIGHTING_KEYFRAMES[i + 1];
    if (minute >= a.minute && minute <= b.minute) {
      prev = a;
      next = b;
      break;
    }
  }

  const span = next.minute - prev.minute;
  const rawT = span > 0 ? (minute - prev.minute) / span : 0;
  const t = Math.max(0, Math.min(1, rawT));

  return {
    period,
    sunColor: lerpHex(prev.sunColor, next.sunColor, t),
    sunIntensity: lerp(prev.sunIntensity, next.sunIntensity, t),
    sunPosition: [
      lerp(prev.sunPosition[0], next.sunPosition[0], t),
      lerp(prev.sunPosition[1], next.sunPosition[1], t),
      lerp(prev.sunPosition[2], next.sunPosition[2], t),
    ],
    ambientColor: lerpHex(prev.ambientColor, next.ambientColor, t),
    ambientIntensity: lerp(prev.ambientIntensity, next.ambientIntensity, t),
    skyColor: lerpHex(prev.skyColor, next.skyColor, t),
    windowGlow: lerp(prev.windowGlow, next.windowGlow, t),
    lightsOn: period === "night",
  };
}
