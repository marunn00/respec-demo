import type {
  ChatActionDto,
  ChatComponentDto,
  ChatSurfaceDto,
  WeatherCondition,
} from "@/lib/contracts";
import { isMealCategory, isSajuCategory } from "@/components/home/homeModel";

export type RoomThemeId = "saju" | "weather" | "meal" | "neutral";
export type WeatherSkyTone = "clear-day" | "clear-night" | "cloudy" | "rain" | "snow";

export interface RoomThemeMeta {
  theme: RoomThemeId;
  weatherSky?: WeatherSkyTone;
  boardTitle: string;
  motifKind: "stars" | "sky" | "kitchen" | "none";
}

export function mapWeatherSkyTone(
  condition: WeatherCondition | string | null | undefined,
  isNight: boolean
): WeatherSkyTone {
  switch (condition) {
    case "snow":
      return "snow";
    case "rain":
    case "heavy_rain":
    case "drizzle":
    case "thunder":
      return "rain";
    case "cloudy":
    case "fog":
      return "cloudy";
    case "partly_cloudy":
      return isNight ? "clear-night" : "cloudy";
    case "clear":
    default:
      return isNight ? "clear-night" : "clear-day";
  }
}

export function resolveRoomTheme(
  category: string | null | undefined,
  weatherCondition?: WeatherCondition | string | null,
  isNight = false
): RoomThemeMeta {
  if (category && isSajuCategory(category)) {
    return { theme: "saju", boardTitle: "오늘의 기운", motifKind: "stars" };
  }
  if (category === "weather") {
    return {
      theme: "weather",
      weatherSky: mapWeatherSkyTone(weatherCondition, isNight),
      boardTitle: "오늘의 날씨",
      motifKind: "sky",
    };
  }
  if (category === "book") return { theme: "neutral", boardTitle: "오늘의 독서", motifKind: "none" };
  if (category && isMealCategory(category)) {
    return { theme: "meal", boardTitle: "오늘의 식단", motifKind: "kitchen" };
  }
  return { theme: "neutral", boardTitle: "오늘", motifKind: "none" };
}

export const BOARD_REFRESH_EVENTS = new Set<string>([
  "reading_logged",
  "meal_logged",
  "water_logged",
  "weather_updated",
  "life_state_changed",
  "ritual_updated",
]);

export function boardCollapseStorageKey(petId: number): string {
  return `respec.chatBoardCollapsed.${petId}`;
}

export const TIME_QUICK_PICKS = ["07:30", "08:00", "08:30", "09:00", "18:00", "20:00"] as const;

export function parseTimeHm(value: string | null | undefined): { hour: number; minute: number } {
  if (typeof value === "string") {
    const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
    if (m) {
      const h = Number(m[1]);
      const min = Number(m[2]);
      if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
        return { hour: h, minute: min };
      }
    }
  }
  return { hour: 8, minute: 30 };
}

export function formatTimeHm(hour: number, minute: number): string {
  const h = ((Math.trunc(hour) % 24) + 24) % 24;
  const m = ((Math.trunc(minute) % 60) + 60) % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function stepTimeHm(
  value: string | null | undefined,
  unit: "hour" | "minute",
  delta: number,
  stepMinutes = 10
): string {
  const cur = parseTimeHm(value);
  if (unit === "hour") {
    return formatTimeHm(cur.hour + delta, cur.minute);
  }
  const safeStep = Number.isFinite(stepMinutes) && stepMinutes > 0 ? Math.trunc(stepMinutes) : 10;
  const totalMin = cur.hour * 60 + cur.minute + delta * safeStep;
  const wrapped = ((totalMin % 1440) + 1440) % 1440;
  return formatTimeHm(Math.floor(wrapped / 60), wrapped % 60);
}

export function parseIsoDate(value: string | null | undefined): {
  year: number;
  monthIndex: number;
  day: number;
} | null {
  if (typeof value !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const monthIndex = Number(m[2]) - 1;
  const day = Number(m[3]);
  const d = new Date(Date.UTC(year, monthIndex, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== monthIndex ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, monthIndex, day };
}

export function formatIsoDate(year: number, monthIndex: number, day: number): string {
  const d = new Date(Date.UTC(year, monthIndex, day));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dt = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${dt}`;
}

export function clampIsoDate(value: string, min?: string, max?: string): string {
  if (!value) return value;
  if (min && value < min) return min;
  if (max && value > max) return max;
  return value;
}

export interface CalendarGridCell {
  iso: string;
  day: number;
  inMonth: boolean;
}

/** Builds a 35 or 42 cell Sunday-first month grid for the pixel-calendar popover. */
export function buildCalendarMonthGrid(year: number, monthIndex: number): CalendarGridCell[] {
  const firstDow = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const totalCells = firstDow + daysInMonth > 35 ? 42 : 35;
  const cells: CalendarGridCell[] = [];
  for (let idx = 0; idx < totalCells; idx += 1) {
    const dayOffset = idx - firstDow + 1;
    const d = new Date(Date.UTC(year, monthIndex, dayOffset));
    const iso = formatIsoDate(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    cells.push({
      iso,
      day: d.getUTCDate(),
      inMonth: d.getUTCMonth() === monthIndex && d.getUTCFullYear() === year,
    });
  }
  return cells;
}

/** Compact one-line summary for collapsed room boards (e.g. Mac default bar & Web collapsed strip). */
export function extractBoardSummary(board: ChatSurfaceDto | null | undefined): string {
  if (!board || !Array.isArray(board.components)) return "";
  const parts: string[] = [];

  // Meal boards summarise by slot + water; other boards (saju date strip, weather) by their facts.
  const isMealBoard = board.components.some((c) => c.type === "Cups");
  if (!isMealBoard) {
    const facts = board.components.filter(
      (c): c is Extract<typeof c, { type: "Stat" }> => c.type === "Stat" && Boolean(c.value)
    );
    const line = facts.slice(0, 2).map((f) => f.value.trim()).filter(Boolean);
    if (line.length > 0) return line.join(", ");
  }

  for (const c of board.components) {
    if (c.type === "Slots" && c.items.length > 0) {
      const doneCount = c.items.filter((it) => it.state === "done").length;
      const nowItem = c.items.find((it) => it.state === "now");
      if (nowItem) {
        parts.push(
          nowItem.caption ? `${nowItem.label} ${nowItem.caption}` : `${nowItem.label} 차례 (${doneCount}/${c.items.length})`
        );
      } else {
        parts.push(`${doneCount}/${c.items.length} 완료`);
      }
      break;
    }
  }

  for (const c of board.components) {
    if (c.type === "Cups") {
      parts.push(`물 ${c.filled}/${c.total}잔`);
      break;
    }
  }

  if (parts.length < 2) {
    for (const c of board.components) {
      if (c.type === "Text" && (c.style === "caption" || c.style === "title" || c.style === "emphasis")) {
        const t = c.text.trim();
        if (t && !parts.includes(t)) {
          parts.push(t);
          break;
        }
      }
    }
  }

  if (parts.length < 2) {
    for (const c of board.components) {
      if (c.type === "Stat" && c.value) {
        parts.push(`${c.label} ${c.value}`);
        break;
      }
    }
  }

  return parts.slice(0, 2).join(", ");
}

const INTERACTIVE_FORM_TYPES = new Set<ChatComponentDto["type"]>([
  "ChoicePicker",
  "Stepper",
  "TextField",
  "DateField",
  "TimeField",
  "SearchSelect",
]);

/**
 * Determines whether a tool surface should open in a mobile sheet on <= 640px
 * (keeps tall search/calendar forms roomy above the keyboard on mobile).
 */
export function isTallToolSurface(surface: ChatSurfaceDto | null | undefined): boolean {
  if (!surface || !Array.isArray(surface.components)) return false;
  let formControls = 0;
  for (const c of surface.components) {
    if (c.type === "SearchSelect" || c.type === "DateField") return true;
    if (INTERACTIVE_FORM_TYPES.has(c.type)) formControls += 1;
  }
  return formControls >= 3;
}

export function isCameraAction(action: ChatActionDto | null | undefined): boolean {
  if (!action) return false;
  if (action.name === "open_camera" || action.name === "camera") return true;
  return (
    action.name === "open_sheet" &&
    action.context?.sheet === "meal" &&
    (action.context?.mode === "photo" || action.context?.mode === "camera")
  );
}
