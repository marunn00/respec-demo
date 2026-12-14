import type {
  ChatActionDto,
  ChatComponentDto,
  ChatSuggestionDto,
  ChatSurfaceDto,
} from "@/lib/contracts";
import type { SajuTab } from "@/components/shell/sheetUrl";
import type { SheetsApi } from "@/components/shell/sheetsContext";

export type SurfaceDataValue = string | number | boolean | string[] | null;
export type SurfaceDataMap = Record<string, SurfaceDataValue>;

export const VALID_COMPONENT_TYPES = [
  "Card",
  "Column",
  "Row",
  "Text",
  "Stat",
  "Meter",
  "Timeline",
  "Chips",
  "Button",
  "ChoicePicker",
  "Stepper",
  "TextField",
  "Divider",
  "DateField",
  "TimeField",
  "SearchSelect",
  "Cups",
  "Slots",
] as const;

const VALID_TYPE_SET = new Set<string>(VALID_COMPONENT_TYPES);

const MEAL_SLOT_KO: Record<string, string> = {
  breakfast: "아침",
  lunch: "점심",
  dinner: "저녁",
  snack: "간식",
};

const TIMELINE_ICON_MAP: Record<string, string> = {
  sun: "sun",
  sunny: "sun",
  clear: "sun",
  partlycloudy: "partlyCloudy",
  partly_cloudy: "partlyCloudy",
  "partly-cloudy": "partlyCloudy",
  partlycloudynight: "partlyCloudyNight",
  partly_cloudy_night: "partlyCloudyNight",
  cloud: "cloud",
  cloudy: "cloud",
  overcast: "cloud",
  rain: "rain",
  rainy: "rain",
  drizzle: "drizzle",
  shower: "drizzle",
  snow: "snow",
  thunder: "thunder",
  storm: "thunder",
  fog: "fog",
  mist: "fog",
  wind: "wind",
  umbrella: "umbrella",
  moon: "moon",
  night: "moon",
  sparkle: "sparkle",
  water: "water",
  clock: "clock",
  heart: "heart",
  star: "star",
  check: "check",
};

const SAJU_TAB_SET = new Set<SajuTab>(["today", "chart", "daewoon", "period", "compat"]);

/** Normalizes a server-sent ChatActionDto (defensive against partial or string actions). */
export function normalizeChatAction(raw: unknown): ChatActionDto | null {
  if (typeof raw === "string" && raw.trim()) {
    return { name: raw.trim() };
  }
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === "string" ? obj.name.trim() : "";
  if (!name) return null;
  const context =
    obj.context && typeof obj.context === "object" && !Array.isArray(obj.context)
      ? (obj.context as Record<string, unknown>)
      : undefined;
  return context ? { name, context } : { name };
}

export function normalizeResolved(raw: unknown): ChatSurfaceDto["resolved"] {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const label = typeof obj.label === "string" ? obj.label.trim() : "";
  if (!label) return null;
  const at = typeof obj.at === "string" && obj.at.trim() ? obj.at.trim() : new Date().toISOString();
  return { label, at };
}

/**
 * Parses and validates an incoming A2UI-lite surface payload.
 * Also merges top-level `rawResolved` from GET history rows when `surface.resolved` is omitted.
 */
export function surfaceFromServer(
  rawSurface: unknown,
  rawResolved?: unknown
): ChatSurfaceDto | null {
  if (!rawSurface || typeof rawSurface !== "object") return null;
  const src = rawSurface as Record<string, unknown>;
  if (src.version !== "a2ui-lite/1") return null;
  const surfaceId = typeof src.surfaceId === "string" ? src.surfaceId.trim() : "";
  const root = typeof src.root === "string" ? src.root.trim() : "";
  if (!surfaceId || !root || !Array.isArray(src.components)) return null;

  const components: ChatComponentDto[] = [];
  for (const item of src.components) {
    if (!item || typeof item !== "object") continue;
    const comp = item as Record<string, unknown>;
    if (
      typeof comp.id === "string" &&
      comp.id.trim() &&
      typeof comp.type === "string" &&
      VALID_TYPE_SET.has(comp.type)
    ) {
      components.push(comp as ChatComponentDto);
    }
  }
  if (components.length === 0) return null;

  const data =
    src.data && typeof src.data === "object" && !Array.isArray(src.data)
      ? ({ ...src.data } as SurfaceDataMap)
      : undefined;
  const resolved = normalizeResolved(src.resolved) ?? normalizeResolved(rawResolved);

  return {
    version: "a2ui-lite/1",
    surfaceId,
    root,
    components,
    ...(data ? { data } : {}),
    resolved: resolved ?? null,
  };
}

/** Defensively parses server suggestion chips under the last pet message. */
export function suggestionsFromServer(raw: unknown): ChatSuggestionDto[] {
  if (!Array.isArray(raw)) return [];
  const out: ChatSuggestionDto[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const label = typeof obj.label === "string" ? obj.label.trim() : "";
    const action = normalizeChatAction(obj.action);
    if (label && action) {
      out.push({ label, action });
    }
  }
  return out;
}

/** Indexes flat surface components by id while ignoring malformed entries. */
export function buildComponentIndex(
  components: ChatComponentDto[]
): Map<string, ChatComponentDto> {
  const map = new Map<string, ChatComponentDto>();
  for (const c of components) {
    if (c && typeof c.id === "string" && c.id) {
      map.set(c.id, c);
    }
  }
  return map;
}

const MAX_VISIBILITY_DEPTH = 12;

/**
 * Guards against empty or degenerate surfaces (e.g. a Card with `children: []` or
 * only missing/blank nodes): returns true iff the root has at least one visible descendant.
 */
export function hasVisibleSurfaceContent(
  surface: ChatSurfaceDto | null | undefined
): boolean {
  if (!surface || !surface.root || !Array.isArray(surface.components) || surface.components.length === 0) {
    return false;
  }
  const byId = buildComponentIndex(surface.components);

  const checkNode = (id: string, visited: Set<string>, depth: number): boolean => {
    if (depth > MAX_VISIBILITY_DEPTH || visited.has(id)) return false;
    const comp = byId.get(id);
    if (!comp) return false;
    const nextVisited = new Set(visited);
    nextVisited.add(id);

    switch (comp.type) {
      case "Card":
      case "Column":
      case "Row":
        return (
          Array.isArray(comp.children) &&
          comp.children.some((cid) => checkNode(cid, nextVisited, depth + 1))
        );
      case "Text":
        return typeof comp.text === "string" && comp.text.trim().length > 0;
      case "Stat":
        return (
          (typeof comp.label === "string" && comp.label.trim().length > 0) ||
          (typeof comp.value === "string" && comp.value.trim().length > 0)
        );
      case "Meter":
        return (
          (typeof comp.label === "string" && comp.label.trim().length > 0) ||
          (typeof comp.value === "number" && Number.isFinite(comp.value))
        );
      case "Timeline":
        return Array.isArray(comp.items) && comp.items.length > 0;
      case "Chips":
      case "ChoicePicker":
        return Array.isArray(comp.options) && comp.options.length > 0;
      case "Button":
      case "Stepper":
        return typeof comp.label === "string" && comp.label.trim().length > 0;
      case "TextField":
      case "DateField":
      case "TimeField":
      case "SearchSelect":
        return typeof comp.bind === "string" && comp.bind.trim().length > 0;
      case "Cups":
        return Number.isFinite(comp.total) && comp.total > 0;
      case "Slots":
        return Array.isArray(comp.items) && comp.items.length > 0;
      case "Divider":
      default:
        return false;
    }
  };

  return checkNode(surface.root, new Set<string>(), 0);
}

function roundDecimal(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Clamps and snaps a numeric stepper value within [min, max] avoiding float drift. */
export function clampStepperValue(
  value: number,
  min: number,
  max: number,
  step = 1
): number {
  const safeMin = Number.isFinite(min) ? min : 0;
  const safeMax = Number.isFinite(max) && max >= safeMin ? max : safeMin;
  const safeStep = Number.isFinite(step) && step > 0 ? step : 1;
  const base = Number.isFinite(value) ? value : safeMin;
  const clamped = Math.min(safeMax, Math.max(safeMin, base));
  const stepsFromMin = Math.round((clamped - safeMin) / safeStep);
  const snapped = Math.min(safeMax, Math.max(safeMin, safeMin + stepsFromMin * safeStep));
  return roundDecimal(snapped);
}

export function stepValue(
  current: number,
  deltaSteps: number,
  min: number,
  max: number,
  step: number
): number {
  const safeStep = Number.isFinite(step) && step > 0 ? step : 1;
  return clampStepperValue(current + deltaSteps * safeStep, min, max, safeStep);
}

export function formatStepperValue(value: number): string {
  const rounded = roundDecimal(value);
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/**
 * Seeds local form state from `surface.data` and fills defaults for bound interactive controls
 * so `submit` always sends a complete data model matching be1's keys (`slot`, `portion_0`, `outing_time`).
 */
export function initSurfaceData(surface: ChatSurfaceDto): SurfaceDataMap {
  const next: SurfaceDataMap = { ...(surface.data ?? {}) };
  for (const c of surface.components) {
    if (c.type === "Stepper" && c.bind) {
      const existing = next[c.bind];
      const numeric = typeof existing === "number" ? existing : Number(existing);
      next[c.bind] = clampStepperValue(
        Number.isFinite(numeric) ? numeric : c.min,
        c.min,
        c.max,
        c.step
      );
    } else if (c.type === "ChoicePicker" && c.bind) {
      const existing = next[c.bind];
      if (c.multiple) {
        next[c.bind] = Array.isArray(existing) ? existing.map(String) : [];
      } else if (typeof existing !== "string") {
        next[c.bind] = c.options[0]?.value ?? "";
      }
    } else if (c.type === "TextField" && c.bind) {
      if (typeof next[c.bind] !== "string") {
        next[c.bind] = "";
      }
    } else if (c.type === "DateField" && c.bind) {
      if (typeof next[c.bind] !== "string") {
        next[c.bind] = c.min ?? "";
      }
    } else if (c.type === "TimeField" && c.bind) {
      const raw = typeof next[c.bind] === "string" ? String(next[c.bind]).trim() : "";
      next[c.bind] = /^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(raw) ? raw.padStart(5, "0") : "08:30";
    } else if (c.type === "SearchSelect" && c.bind) {
      const existing = next[c.bind];
      if (c.multiple) {
        next[c.bind] = Array.isArray(existing) ? existing.map(String) : [];
      } else if (typeof existing !== "string") {
        next[c.bind] = "";
      }
    }
  }
  return next;
}

export function toggleChoiceValue(
  current: SurfaceDataValue | undefined,
  value: string,
  multiple?: boolean
): string | string[] {
  if (!multiple) return value;
  const prev = Array.isArray(current) ? current.map(String) : [];
  return prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value];
}

export function isChoiceSelected(
  current: SurfaceDataValue | undefined,
  value: string,
  multiple?: boolean
): boolean {
  if (multiple) {
    return Array.isArray(current) && current.map(String).includes(value);
  }
  return String(current ?? "") === value;
}

export function clampMeterValue(value: number): { ratio: number; percent: number } {
  const safe = Number.isFinite(value) ? value : 0;
  const ratio = Math.min(1, Math.max(0, safe));
  return { ratio, percent: Math.round(ratio * 100) };
}

/** Maps a timeline icon token to an internal Icon name, or preserves short custom text. */
export function normalizeTimelineIcon(icon?: string): {
  iconName?: string;
  fallbackText?: string;
} {
  if (!icon || !icon.trim()) return {};
  const trimmed = icon.trim();
  const mapped = TIMELINE_ICON_MAP[trimmed.toLowerCase()];
  if (mapped) return { iconName: mapped };
  return { fallbackText: trimmed };
}

/**
 * Produces an instant, conversational user-bubble line when a control action fires.
 * Returns null for silent navigation actions (`open_sheet`).
 */
export function deriveActionUserEcho(
  action: ChatActionDto,
  buttonLabel?: string,
  data?: SurfaceDataMap
): string | null {
  const ctx = action.context ?? {};
  switch (action.name) {
    case "open_sheet":
      return null;
    case "send_message": {
      const text = typeof ctx.text === "string" ? ctx.text.trim() : "";
      return text || (buttonLabel ?? "").trim() || null;
    }
    case "set_outing_time": {
      const rawTime = ctx.time ?? data?.outing_time;
      const time = typeof rawTime === "string" ? rawTime.trim() : "";
      if (time) return `우산 알림 ${time}`;
      return (buttonLabel ?? "").trim() || "외출 알림 저장";
    }
    case "log_water":
      return "물 한 잔 마셨어";
    case "submit":
    case "quick_meal": {
      const slot = typeof data?.slot === "string" ? data.slot : "";
      const slotKo = MEAL_SLOT_KO[slot];
      if (slotKo) return `${slotKo} 기록 저장`;
      return (buttonLabel ?? "").trim() || "저장";
    }
    case "log_meal_quick": {
      if (ctx.stage === "draft") return "먹은 음식 골랐어";
      const slot = typeof data?.slot === "string" ? data.slot : "";
      const slotKo = MEAL_SLOT_KO[slot];
      if (slotKo) return `${slotKo} 기록 저장`;
      return (buttonLabel ?? "").trim() || "저장";
    }
    case "show_day": {
      const dateStr = typeof data?.date === "string" ? data.date : typeof ctx.date === "string" ? ctx.date : "";
      if (dateStr) return `${dateStr} 기운 보기`;
      return (buttonLabel ?? "").trim() || null;
    }
    case "date_fortune": {
      const dateStr = typeof data?.date === "string" ? data.date.trim() : "";
      return dateStr ? `${dateStr} 기운 보기` : (buttonLabel ?? "").trim() || "날짜 기운";
    }
    case "compat_reading": {
      const partner = typeof data?.target_name === "string" ? data.target_name.trim() : "";
      return partner ? `${partner}님과 궁합 보기` : (buttonLabel ?? "").trim() || "궁합 보기";
    }
    case "worry_topic": {
      const topicMap: Record<string, string> = {
        work: "일",
        study: "공부",
        relation: "관계",
        money: "돈",
      };
      const topic = typeof data?.topic === "string" ? topicMap[data.topic] ?? data.topic : "";
      return topic ? `${topic} 고민 이야기해 줘` : (buttonLabel ?? "").trim() || null;
    }
    case "set_city": {
      const city = typeof data?.city === "string" ? data.city.trim() : "";
      return city ? `${city} 날씨로 바꾸기` : (buttonLabel ?? "").trim() || "지역 바꾸기";
    }
    default:
      return (buttonLabel ?? "").trim() || null;
  }
}

export function isResolvingAction(action: ChatActionDto): boolean {
  return (
    action.name === "submit" ||
    action.name === "commitment" ||
    action.name === "set_outing_time" ||
    action.name === "log_water" ||
    action.name === "quick_meal" ||
    action.name === "log_meal_quick" ||
    action.name === "date_fortune" ||
    action.name === "compat_reading" ||
    action.name === "worry_topic" ||
    action.name === "set_city"
  );
}

/** Fallback caption shown only if server omits `sourceSurface` after a resolving action. */
export function defaultResolvedLabel(action: ChatActionDto, buttonLabel?: string): string {
  if (action.name === "commitment") {
    const sub = String(action.context?.action ?? "");
    if (sub === "accept") return "수락했어요";
    if (sub === "snooze") return "조금 미뤘어요";
    if (sub === "cancel") return "취소했어요";
  }
  if (action.name === "set_outing_time") return "알림을 맞췄어요";
  if (action.name === "log_water") return "물 한 잔 기록했어요";
  if (action.name === "submit" || action.name === "quick_meal" || action.name === "log_meal_quick") {
    return action.context?.stage === "draft" ? "초안을 만들었어요" : "저장했어요";
  }
  if (action.name === "date_fortune" || action.name === "compat_reading") return "살펴봤어요";
  if (action.name === "worry_topic") return "이야기를 남겼어요";
  if (action.name === "set_city") return "지역을 바꿨어요";
  return buttonLabel ? `${buttonLabel} 완료` : "처리했어요";
}

/** Routes declarative `open_sheet` actions through `useSheets` / router cleanly. */
export function openSheetFromContext(
  sheets: SheetsApi,
  pushRoute: (href: string) => void,
  defaultPetId: number,
  context?: Record<string, unknown>
): boolean {
  const sheet = typeof context?.sheet === "string" ? context.sheet.trim().toLowerCase() : "";
  const rawPetId = Number(context?.petId);
  const targetPetId =
    Number.isInteger(rawPetId) && rawPetId > 0 ? rawPetId : defaultPetId;

  switch (sheet) {
    case "saju":
    case "life": {
      const rawTab = typeof context?.tab === "string" ? context.tab : "today";
      const tab: SajuTab = SAJU_TAB_SET.has(rawTab as SajuTab)
        ? (rawTab as SajuTab)
        : "today";
      sheets.openSaju(targetPetId, tab);
      return true;
    }
    case "weather":
      sheets.openWeather();
      return true;
    case "meal":
    case "exercise":
    case "study":
    case "book":
    case "goal":
    case "evolution":
    case "shop":
      sheets.openPanel(sheet, targetPetId);
      return true;
    case "growth":
      sheets.openPanel("evolution", targetPetId);
      return true;
    case "today":
      sheets.openToday();
      return true;
    case "pet":
      sheets.openPet(targetPetId);
      return true;
    case "chat":
      sheets.openChat(targetPetId);
      return true;
    case "collection":
      sheets.openCollection?.();
      return Boolean(sheets.openCollection);
    case "gift": {
      const giftId = Number(context?.giftId);
      sheets.openGift?.(Number.isInteger(giftId) && giftId > 0 ? giftId : undefined);
      return Boolean(sheets.openGift);
    }
    case "install":
      sheets.openInstall();
      return true;
    case "records":
      pushRoute(`/records?pet=${targetPetId}`);
      return true;
    default:
      return false;
  }
}

/** One-line label for a folded (older) card: its title plus the lead value, then the resolved label. */
export function surfaceSummary(surface: ChatSurfaceDto | null | undefined): string {
  const comps = (surface?.components ?? []) as Array<{ type: string; style?: string; text?: string; value?: string }>;
  const title = comps.find((c) => c.type === "Text" && (c.style === "title" || c.style === "emphasis"));
  const lead = comps.find((c) => c.type === "Stat" && c.value);
  const parts = [title?.text, lead?.value].filter(Boolean).map((t) => String(t).trim());
  if (surface?.resolved?.label) parts.push(surface.resolved.label);
  return parts.slice(0, 2).join(", ");
}
