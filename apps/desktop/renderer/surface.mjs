import { PIXEL_ICONS, pixelIconKey } from "./pixelIcons.mjs";
/**
 * Plain DOM + pure model A2UI-lite renderer for the Mac desktop chat popover.
 * Supports all 18 catalog types (13 core + `DateField`, `TimeField`, `SearchSelect`,
 * `Cups`, `Slots`) plus v4.3 room theme, calendar/time/food helpers and preview fixtures.
 */

export const VALID_TYPES = new Set([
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
  "DateField",
  "TimeField",
  "SearchSelect",
  "Cups",
  "Slots",
  "Divider",
]);

const MEAL_SLOT_KO = {
  breakfast: "아침",
  lunch: "점심",
  dinner: "저녁",
  snack: "간식",
};

const SVG_NS = "http://www.w3.org/2000/svg";

const TIMELINE_PATHS = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  partlyCloudy: '<path d="M12 4v1.5M6.3 6.3l1.1 1.1M17.7 6.3l-1.1 1.1"/><path d="M9.5 11.5a3.2 3.2 0 1 1 5.6 1.5"/><path d="M7.5 18.5h8.8a3.2 3.2 0 0 0 .3-6.4A4.8 4.8 0 0 0 7 11.2a3.7 3.7 0 0 0 .5 7.3Z"/>',
  cloud: '<path d="M7.5 18.5h9.8a3.7 3.7 0 0 0 .4-7.4A5.6 5.6 0 0 0 6.9 10a4.3 4.3 0 0 0 .6 8.5Z"/>',
  rain: '<path d="M7 14.5h9.5a3.5 3.5 0 0 0 .3-7A5.2 5.2 0 0 0 6.8 6.5a4 4 0 0 0 .2 8Z"/><path d="M8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3"/>',
  drizzle: '<path d="M7 14.5h9.5a3.5 3.5 0 0 0 .3-7A5.2 5.2 0 0 0 6.8 6.5a4 4 0 0 0 .2 8Z"/><path d="M9 17.8v1.6M13 18.5v1.6M17 17.8v1.6"/>',
  snow: '<path d="M7 14.5h9.5a3.5 3.5 0 0 0 .3-7A5.2 5.2 0 0 0 6.8 6.5a4 4 0 0 0 .2 8Z"/><circle cx="9" cy="18.5" r="1"/><circle cx="13" cy="19.5" r="1"/><circle cx="17" cy="18.5" r="1"/>',
  thunder: '<path d="M7.5 14.5h1.5M15 14.5h2.3a3.7 3.7 0 0 0 .4-7.4A5.6 5.6 0 0 0 6.9 6a4.3 4.3 0 0 0 .6 8.5"/><path d="M12.5 11.5 10 16h3.5L11 21"/>',
  fog: '<path d="M4 10h16M3 14h18M5 18h14"/>',
  wind: '<path d="M3 9h11a2.5 2.5 0 1 0-2.5-2.5M3 13h15a2.5 2.5 0 1 1-2.5 2.5M3 17h7"/>',
  umbrella: '<path d="M3.5 12a8.5 8.5 0 0 1 17 0Z"/><path d="M12 12v6.5a2 2 0 0 1-4 0"/>',
  moon: '<path d="M19.5 14.6A7.8 7.8 0 0 1 9.4 4.5a7.8 7.8 0 1 0 10.1 10.1Z"/>',
  sparkle: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z"/>',
  water: '<path d="M12 3.8s6 6.4 6 10.6a6 6 0 0 1-12 0C6 10.2 12 3.8 12 3.8Z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  camera: '<path d="M4 7.5h3l1.6-2h6.8l1.6 2H20a1.5 1.5 0 0 1 1.5 1.5v9.5A1.5 1.5 0 0 1 20 20H4a1.5 1.5 0 0 1-1.5-1.5V9A1.5 1.5 0 0 1 4 7.5Z"/><circle cx="12" cy="13.5" r="3.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  records: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 9.5h16"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 9.5h16"/>',
  heart: '<path d="M12 20s-7-4.6-7-9.6A4.1 4.1 0 0 1 12 7.5a4.1 4.1 0 0 1 7 2.9C19 15.4 12 20 12 20Z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5l3.2 1.8"/>',
  mapPin: '<path d="M12 21s6-5.6 6-10.5a6 6 0 1 0-12 0C6 15.4 12 21 12 21Z"/><circle cx="12" cy="10.5" r="2.1"/>',
  star: '<path d="M12 3.5l2.4 5 5.6.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.6-.8L12 3.5Z"/>',
  chevron: '<path d="M7 10l5 5 5-5"/>',
  close: '<path d="M6 6l12 12M18 6l-12 12"/>',
};

const ICON_ALIASES = {
  sun: "sun",
  sunny: "sun",
  clear: "sun",
  partlycloudy: "partlyCloudy",
  partly_cloudy: "partlyCloudy",
  "partly-cloudy": "partlyCloudy",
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
  check: "check",
  camera: "camera",
  plus: "plus",
  records: "records",
  calendar: "calendar",
  heart: "heart",
  clock: "clock",
  mappin: "mapPin",
  map_pin: "mapPin",
  "map-pin": "mapPin",
  pin: "mapPin",
  star: "star",
  chevron: "chevron",
  close: "close",
};

export const BOARD_REFRESH_EVENTS = new Set([
  "meal_logged",
  "water_logged",
  "weather_updated",
  "life_state_changed",
  "ritual_updated",
]);

export function boardCollapseStorageKey(petId) {
  return `respec.macBoardExpanded.${petId}`;
}

export function mapWeatherSkyTone(condition, isNight) {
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

export function resolveRoomTheme(category, weatherCondition, isNight = false) {
  const cat = String(category || "").toLowerCase();
  if (cat === "saju" || cat === "compat" || cat === "love") {
    return { theme: "saju", boardTitle: "오늘의 기운", motifKind: "stars" };
  }
  if (cat === "weather") {
    return {
      theme: "weather",
      weatherSky: mapWeatherSkyTone(weatherCondition, isNight),
      boardTitle: "오늘의 날씨",
      motifKind: "sky",
    };
  }
  if (cat === "meal" || cat === "diet" || cat === "food" || cat === "nutrition") {
    return { theme: "meal", boardTitle: "오늘의 식단", motifKind: "kitchen" };
  }
  return { theme: "neutral", boardTitle: "오늘", motifKind: "none" };
}

export function isCameraAction(action) {
  if (!action || typeof action !== "object") return false;
  if (action.name === "open_camera" || action.name === "camera") return true;
  return (
    action.name === "open_sheet" &&
    action.context?.sheet === "meal" &&
    (action.context?.mode === "photo" || action.context?.mode === "camera")
  );
}

export const TIME_QUICK_PICKS = ["07:30", "08:00", "08:30", "09:00", "18:00", "20:00"];

export function parseTimeHm(value) {
  if (typeof value === "string") {
    const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
    if (m) {
      const h = Number(m[1]);
      const min = Number(m[2]);
      if (h >= 0 && h <= 23 && min >= 0 && min <= 59) return { hour: h, minute: min };
    }
  }
  return { hour: 8, minute: 30 };
}

export function formatTimeHm(hour, minute) {
  const h = ((Math.trunc(hour) % 24) + 24) % 24;
  const m = ((Math.trunc(minute) % 60) + 60) % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function stepTimeHm(value, unit, delta, stepMinutes = 10) {
  const cur = parseTimeHm(value);
  if (unit === "hour") return formatTimeHm(cur.hour + delta, cur.minute);
  const safeStep = Number.isFinite(stepMinutes) && stepMinutes > 0 ? Math.trunc(stepMinutes) : 10;
  const totalMin = cur.hour * 60 + cur.minute + delta * safeStep;
  const wrapped = ((totalMin % 1440) + 1440) % 1440;
  return formatTimeHm(Math.floor(wrapped / 60), wrapped % 60);
}

export function parseIsoDate(value) {
  if (typeof value !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const monthIndex = Number(m[2]) - 1;
  const day = Number(m[3]);
  const d = new Date(Date.UTC(year, monthIndex, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== monthIndex || d.getUTCDate() !== day) {
    return null;
  }
  return { year, monthIndex, day };
}

export function formatIsoDate(year, monthIndex, day) {
  const d = new Date(Date.UTC(year, monthIndex, day));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dt = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${dt}`;
}

export function clampIsoDate(value, min, max) {
  if (!value) return value;
  if (min && value < min) return min;
  if (max && value > max) return max;
  return value;
}

export function buildCalendarMonthGrid(year, monthIndex) {
  const firstDow = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const totalCells = firstDow + daysInMonth > 35 ? 42 : 35;
  const cells = [];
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

export function extractBoardSummary(board) {
  if (!board || !Array.isArray(board.components)) return "";
  const parts = [];
  // Same rule as the web: meal boards by slot + water, others by their first facts.
  const isMealBoard = board.components.some((c) => c.type === "Cups");
  if (!isMealBoard) {
    const line = board.components
      .filter((c) => c.type === "Stat" && c.value)
      .slice(0, 2)
      .map((c) => String(c.value).trim())
      .filter(Boolean);
    if (line.length > 0) return line.join(", ");
  }
  for (const c of board.components) {
    if (c.type === "Slots" && Array.isArray(c.items) && c.items.length > 0) {
      const doneCount = c.items.filter((it) => it.state === "done").length;
      const nowItem = c.items.find((it) => it.state === "now");
      if (nowItem) {
        parts.push(
          nowItem.caption
            ? `${nowItem.label} ${nowItem.caption}`
            : `${nowItem.label} 차례 (${doneCount}/${c.items.length})`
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
      if (
        c.type === "Text" &&
        (c.style === "caption" || c.style === "title" || c.style === "emphasis") &&
        typeof c.text === "string" &&
        c.text.trim() &&
        !parts.includes(c.text.trim())
      ) {
        parts.push(c.text.trim());
        break;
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

export function normalizeRoomHome(raw) {
  if (!raw || typeof raw !== "object") return null;
  const board = normalizeSurface(raw.board);
  if (!board) return null;
  const rawTools = Array.isArray(raw.tools) ? raw.tools : [];
  const tools = rawTools
    .filter((t) => Boolean(t && typeof t === "object"))
    .map((t) => ({
      id: typeof t.id === "string" ? t.id : "",
      label: typeof t.label === "string" ? t.label : "",
      icon: typeof t.icon === "string" ? t.icon : "sparkle",
      surface: t.surface ? normalizeSurface(t.surface) : null,
      ...(t.action && typeof t.action === "object" ? { action: normalizeAction(t.action) } : {}),
    }))
    .filter((t) => Boolean(t.id && t.label));
  return { board, tools };
}

const MAX_TREE_DEPTH = 12;

export function normalizeAction(raw) {
  if (typeof raw === "string" && raw.trim()) {
    return { name: raw.trim() };
  }
  if (!raw || typeof raw !== "object") return null;
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name) return null;
  const context =
    raw.context && typeof raw.context === "object" && !Array.isArray(raw.context)
      ? raw.context
      : undefined;
  return context ? { name, context } : { name };
}

export function normalizeResolved(raw) {
  if (!raw || typeof raw !== "object") return null;
  const label = typeof raw.label === "string" ? raw.label.trim() : "";
  if (!label) return null;
  const at = typeof raw.at === "string" && raw.at.trim() ? raw.at.trim() : new Date().toISOString();
  return { label, at };
}

/** Validates an incoming A2UI-lite surface and merges GET-history top-level `resolved`. */
export function normalizeSurface(rawSurface, rawResolved) {
  if (!rawSurface || typeof rawSurface !== "object") return null;
  if (rawSurface.version !== "a2ui-lite/1") return null;
  const surfaceId = typeof rawSurface.surfaceId === "string" ? rawSurface.surfaceId.trim() : "";
  const root = typeof rawSurface.root === "string" ? rawSurface.root.trim() : "";
  if (!surfaceId || !root || !Array.isArray(rawSurface.components)) return null;

  const components = rawSurface.components.filter(
    (c) => c && typeof c === "object" && typeof c.id === "string" && c.id.trim() && VALID_TYPES.has(c.type)
  );
  if (components.length === 0) return null;

  const data =
    rawSurface.data && typeof rawSurface.data === "object" && !Array.isArray(rawSurface.data)
      ? { ...rawSurface.data }
      : undefined;
  const resolved = normalizeResolved(rawSurface.resolved) ?? normalizeResolved(rawResolved);

  return {
    version: "a2ui-lite/1",
    surfaceId,
    root,
    components,
    ...(data ? { data } : {}),
    resolved: resolved ?? null,
  };
}

/**
 * Returns true iff the surface's root has at least one visible non-container descendant
 * so plain replies with degenerate/empty surfaces render nothing instead of empty shells.
 */
export function hasVisibleSurfaceContent(rawSurface) {
  const surface = normalizeSurface(rawSurface);
  if (!surface) return false;
  const byId = new Map();
  for (const c of surface.components) byId.set(c.id, c);

  const checkNode = (id, visited, depth) => {
    if (depth > MAX_TREE_DEPTH || visited.has(id)) return false;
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

  return checkNode(surface.root, new Set(), 0);
}

export function normalizeSuggestions(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const label = typeof item.label === "string" ? item.label.trim() : "";
    const action = normalizeAction(item.action);
    if (label && action) out.push({ label, action });
  }
  return out;
}

function roundDecimal(v) {
  return Math.round(v * 1000) / 1000;
}

export function clampStepperValue(value, min, max, step = 1) {
  const safeMin = Number.isFinite(min) ? min : 0;
  const safeMax = Number.isFinite(max) && max >= safeMin ? max : safeMin;
  const safeStep = Number.isFinite(step) && step > 0 ? step : 1;
  const base = Number.isFinite(value) ? value : safeMin;
  const clamped = Math.min(safeMax, Math.max(safeMin, base));
  const steps = Math.round((clamped - safeMin) / safeStep);
  return roundDecimal(Math.min(safeMax, Math.max(safeMin, safeMin + steps * safeStep)));
}

export function formatStepperValue(value) {
  return String(roundDecimal(value));
}

export function clampMeterValue(value) {
  const safe = Number.isFinite(value) ? value : 0;
  const ratio = Math.min(1, Math.max(0, safe));
  return { ratio, percent: Math.round(ratio * 100) };
}

export function toggleChoiceValue(current, value, multiple) {
  if (!multiple) return value;
  const prev = Array.isArray(current) ? current.map(String) : [];
  return prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value];
}

export function initSurfaceData(surface) {
  const next = { ...(surface.data || {}) };
  for (const c of surface.components || []) {
    if (c.type === "Stepper" && c.bind) {
      const n = typeof next[c.bind] === "number" ? next[c.bind] : Number(next[c.bind]);
      next[c.bind] = clampStepperValue(Number.isFinite(n) ? n : c.min, c.min, c.max, c.step);
    } else if (c.type === "ChoicePicker" && c.bind) {
      if (c.multiple) {
        next[c.bind] = Array.isArray(next[c.bind]) ? next[c.bind].map(String) : [];
      } else if (typeof next[c.bind] !== "string") {
        next[c.bind] = c.options?.[0]?.value ?? "";
      }
    } else if (c.type === "TextField" && c.bind) {
      if (typeof next[c.bind] !== "string") next[c.bind] = "";
    } else if (c.type === "DateField" && c.bind) {
      if (typeof next[c.bind] !== "string") next[c.bind] = "";
    } else if (c.type === "TimeField" && c.bind) {
      if (typeof next[c.bind] !== "string") next[c.bind] = "08:30";
    } else if (c.type === "SearchSelect" && c.bind) {
      if (c.multiple) {
        next[c.bind] = Array.isArray(next[c.bind]) ? next[c.bind].map(String) : [];
      } else if (typeof next[c.bind] !== "string") {
        next[c.bind] = "";
      }
    }
  }
  return next;
}

export function deriveActionUserEcho(action, buttonLabel, data) {
  if (!action || !action.name) return null;
  const ctx = action.context || {};
  switch (action.name) {
    case "open_sheet":
    case "open_tool":
    case "open_camera":
    case "camera":
      return null;
    case "send_message": {
      const t = typeof ctx.text === "string" ? ctx.text.trim() : "";
      return t || (buttonLabel || "").trim() || null;
    }
    case "set_outing_time": {
      const time = String(ctx.time ?? data?.outing_time ?? "").trim();
      return time ? `우산 알림 ${time}` : (buttonLabel || "").trim() || "외출 알림 저장";
    }
    case "log_water":
      return "물 한 잔 마셨어";
    case "log_meal_quick": {
      if (ctx.stage === "draft") return null;
      const slot = typeof data?.slot === "string" ? data.slot : "";
      const slotKo = MEAL_SLOT_KO[slot];
      return slotKo ? `${slotKo} 식단 기록` : (buttonLabel || "").trim() || "식단 기록";
    }
    case "date_fortune": {
      const d = String(ctx.date ?? data?.date ?? "").trim();
      return d ? `${d} 기운 어때?` : "그날 기운 보기";
    }
    case "compat_reading": {
      const name = String(data?.target_name ?? "").trim();
      return name ? `${name}하고 궁합 어때?` : "궁합 보기";
    }
    case "set_city": {
      const city = String(data?.city ?? "").trim();
      return city ? `${city} 날씨 알려줘` : "지역 바꾸기";
    }
    case "submit": {
      const slot = typeof data?.slot === "string" ? data.slot : "";
      const slotKo = MEAL_SLOT_KO[slot];
      return slotKo ? `${slotKo} 기록 저장` : (buttonLabel || "").trim() || "저장";
    }
    default:
      return (buttonLabel || "").trim() || null;
  }
}

export function isResolvingAction(action) {
  return Boolean(
    action &&
      (action.name === "submit" ||
        action.name === "commitment" ||
        action.name === "set_outing_time" ||
        action.name === "log_water" ||
        action.name === "log_meal_quick")
  );
}

export function defaultResolvedLabel(action, buttonLabel) {
  if (!action) return "처리했어요";
  if (action.name === "commitment") {
    const sub = String(action.context?.action || "");
    if (sub === "accept") return "수락했어요";
    if (sub === "snooze") return "조금 미뤘어요";
    if (sub === "cancel") return "취소했어요";
  }
  if (action.name === "set_outing_time") return "알림을 맞췄어요";
  if (action.name === "log_water") return "물 한 잔 기록했어요";
  if (action.name === "submit") return "저장했어요";
  return buttonLabel ? `${buttonLabel} 완료` : "처리했어요";
}

export function findLastPetSuggestions(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return [];
  const last = messages[messages.length - 1];
  if (!last || last.role === "user" || last.resolved || last.surface?.resolved) return [];
  return normalizeSuggestions(last.suggestions);
}

export function createSvgIcon(doc, name, size = 16) {
  const raw = String(name || "").trim();
  // Prefer the shared pixel icon set (same as the web chat); fall back to the line icons.
  const pk = pixelIconKey(raw) || pixelIconKey(ICON_ALIASES[raw.toLowerCase()] || "");
  if (pk && typeof doc?.createElementNS === "function") {
    const px = doc.createElementNS(SVG_NS, "svg");
    px.setAttribute("viewBox", "0 0 24 24");
    px.setAttribute("width", String(size));
    px.setAttribute("height", String(size));
    px.setAttribute("fill", "currentColor");
    px.setAttribute("shape-rendering", "crispEdges");
    px.setAttribute("aria-hidden", "true");
    px.innerHTML = PIXEL_ICONS[pk];
    return px;
  }
  const key = ICON_ALIASES[raw.toLowerCase()] || ICON_ALIASES[raw] || raw;
  const pathMarkup = TIMELINE_PATHS[key];
  if (!pathMarkup || typeof doc?.createElementNS !== "function") return null;
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.9");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = pathMarkup;
  return svg;
}

/**
 * Renders one A2UI-lite `ChatSurfaceDto` tree into native DOM elements styled by `chat.css`.
 */
export function renderSurfaceElement(
  rawSurface,
  {
    pending = false,
    disabled = false,
    variant = "message",
    onAction,
    searchFoods,
    onOpenCustomFood,
    doc = document,
  } = {}
) {
  const surface = normalizeSurface(rawSurface);
  if (!surface || !doc || !hasVisibleSurfaceContent(surface)) return null;

  const byId = new Map();
  for (const c of surface.components) {
    byId.set(c.id, c);
  }

  const data = initSurfaceData(surface);
  const isResolved = Boolean(surface.resolved);
  const locked = Boolean(pending || disabled || isResolved);

  const fireAction = (action, label) => {
    if (locked || typeof onAction !== "function") return;
    onAction(action, {
      surfaceId: surface.surfaceId,
      label,
      data: { ...data },
    });
  };

  let textIdSeq = 0;
  let cardTone = null;
  const TONE_ICON = { saju: "crystal", weather: "umbrella", meal: "bowl" };

  /** Consecutive stats become one facts list; the first is the lead (same rule as the web renderer). */
  const groupStats = (parent) => {
    const kids = [...parent.children];
    let run = [];
    const flush = () => {
      if (run.length === 0) return;
      const list = doc.createElement("div");
      list.className = "a2ui-facts";
      run[0].before(list);
      run.forEach((el, i) => {
        el.classList.add("a2ui-fact");
        if (i === 0 && run.length > 1) el.classList.add("is-lead");
        list.appendChild(el);
      });
      run = [];
    };
    for (const k of kids) {
      if (k.classList && k.classList.contains("a2ui-stat")) run.push(k);
      else flush();
    }
    flush();
    // 년·월·일 steppers sit side by side
    let steps = [];
    const flushSteps = () => {
      if (steps.length > 1) {
        const rowEl = doc.createElement("div");
        rowEl.className = "a2ui-stepper-row";
        steps[0].before(rowEl);
        steps.forEach((el) => rowEl.appendChild(el));
      }
      steps = [];
    };
    for (const k of [...parent.children]) {
      if (k.classList && k.classList.contains("a2ui-stepper")) steps.push(k);
      else flushSteps();
    }
    flushSteps();
  };

  const buildNode = (id, visited, depth) => {
    if (depth > MAX_TREE_DEPTH || visited.has(id)) return null;
    const comp = byId.get(id);
    if (!comp) return null;
    const nextVisited = new Set(visited);
    nextVisited.add(id);

    switch (comp.type) {
      case "Card": {
        cardTone = comp.tone || null;
        const renderedChildren = [];
        for (const cid of comp.children || []) {
          const child = buildNode(cid, nextVisited, depth + 1);
          if (child) renderedChildren.push(child);
        }
        if (renderedChildren.length === 0) return null;
        const el = doc.createElement("section");
        el.className = `a2ui-card${variant === "board" ? " is-board" : variant === "tool" ? " is-tool" : ""}`;
        el.setAttribute("role", "region");
        el.setAttribute(
          "aria-label",
          variant === "board" ? "오늘 보드" : variant === "tool" ? "전용 도구 카드" : "대화 카드"
        );
        el.setAttribute("data-surface-id", surface.surfaceId);
        el.setAttribute("data-tone", comp.tone || "neutral");
        if (pending) el.setAttribute("aria-busy", "true");
        if (isResolved) {
          el.setAttribute("data-resolved", "true");
          el.setAttribute("aria-disabled", "true");
        }
        if (pending) {
          const bar = doc.createElement("div");
          bar.className = "a2ui-pending";
          bar.setAttribute("aria-hidden", "true");
          el.appendChild(bar);
        }
        for (const child of renderedChildren) el.appendChild(child);
        groupStats(el);
        if (surface.resolved) {
          const footer = doc.createElement("div");
          footer.className = "a2ui-resolved";
          footer.setAttribute("role", "status");
          const check = createSvgIcon(doc, "check");
          if (check) footer.appendChild(check);
          const span = doc.createElement("span");
          span.textContent = surface.resolved.label;
          footer.appendChild(span);
          el.appendChild(footer);
        }
        return el;
      }

      case "Column": {
        const renderedChildren = [];
        for (const cid of comp.children || []) {
          const child = buildNode(cid, nextVisited, depth + 1);
          if (child) renderedChildren.push(child);
        }
        if (renderedChildren.length === 0) return null;
        const el = doc.createElement("div");
        el.className = `a2ui-col${comp.gap === "m" ? " gap-m" : ""}`;
        for (const child of renderedChildren) el.appendChild(child);
        groupStats(el);
        return el;
      }

      case "Row": {
        const renderedChildren = [];
        for (const cid of comp.children || []) {
          const child = buildNode(cid, nextVisited, depth + 1);
          if (child) renderedChildren.push(child);
        }
        if (renderedChildren.length === 0) return null;
        const el = doc.createElement("div");
        const allStats = renderedChildren.length > 1 && renderedChildren.every((c) => c.classList && c.classList.contains("a2ui-stat"));
        if (allStats && variant !== "board") {
          el.className = "a2ui-col";
          for (const child of renderedChildren) el.appendChild(child);
          groupStats(el);
          return el;
        }
        el.className = `a2ui-row${comp.gap === "m" ? " gap-m" : ""}`;
        for (const child of renderedChildren) el.appendChild(child);
        return el;
      }

      case "Text": {
        const variant = comp.style || "body";
        const el = doc.createElement(variant === "title" ? "h4" : "p");
        el.className = `a2ui-text style-${variant}`;
        // v5: captions are plain text (no icon chip)
        el.textContent = comp.text || "";
        return el;
      }

      case "Stat": {
        const el = doc.createElement("div");
        el.className = "a2ui-stat";
        const lbl = doc.createElement("span");
        lbl.className = "a2ui-stat-label";
        lbl.textContent = comp.label || "";
        const val = doc.createElement("strong");
        val.className = "a2ui-stat-value";
        val.textContent = comp.value || "";
        el.append(lbl, val);
        if (comp.hint) {
          const hint = doc.createElement("span");
          hint.className = "a2ui-stat-hint";
          hint.textContent = comp.hint;
          el.appendChild(hint);
        }
        return el;
      }

      case "Meter": {
        const { percent } = clampMeterValue(comp.value);
        const el = doc.createElement("div");
        el.className = `a2ui-meter tone-${comp.tone || "good"}`;
        const head = doc.createElement("div");
        head.className = "a2ui-meter-head";
        const lbl = doc.createElement("span");
        lbl.textContent = comp.label || "";
        const pct = doc.createElement("span");
        pct.className = "a2ui-meter-pct";
        pct.textContent = `${percent}%`;
        head.append(lbl, pct);
        const track = doc.createElement("div");
        track.className = "a2ui-meter-track";
        track.setAttribute("role", "progressbar");
        track.setAttribute("aria-label", comp.label || "진행률");
        track.setAttribute("aria-valuemin", "0");
        track.setAttribute("aria-valuemax", "100");
        track.setAttribute("aria-valuenow", String(percent));
        const fill = doc.createElement("div");
        fill.className = "a2ui-meter-fill";
        fill.style.transform = `scaleX(${percent / 100})`;
        track.appendChild(fill);
        el.append(head, track);
        return el;
      }

      case "Timeline": {
        const list = doc.createElement("div");
        list.className = "a2ui-timeline";
        list.setAttribute("role", "list");
        list.setAttribute("tabindex", "0");
        list.setAttribute("aria-label", "시간별 흐름");
        for (const item of comp.items || []) {
          const cell = doc.createElement("div");
          cell.className = `a2ui-tl-item${item.emphasis ? " is-emphasis" : ""}`;
          cell.setAttribute("role", "listitem");
          const t = doc.createElement("span");
          t.className = "a2ui-tl-time";
          t.textContent = item.time || "";
          cell.appendChild(t);
          if (item.icon) {
            const iconWrap = doc.createElement("span");
            iconWrap.className = "a2ui-tl-icon";
            iconWrap.setAttribute("aria-hidden", "true");
            const svg = createSvgIcon(doc, item.icon);
            if (svg) iconWrap.appendChild(svg);
            else iconWrap.textContent = item.icon;
            cell.appendChild(iconWrap);
          }
          const lbl = doc.createElement("span");
          lbl.className = "a2ui-tl-label";
          lbl.textContent = item.label || "";
          cell.appendChild(lbl);
          list.appendChild(cell);
        }
        return list;
      }

      case "Chips": {
        if (comp.layout === "tiles") {
          // 2×2 big picks that act at once.
          const grid = doc.createElement("div");
          grid.className = "a2ui-tiles";
          grid.setAttribute("role", "group");
          grid.setAttribute("aria-label", "고르기");
          for (const opt of comp.options || []) {
            const t = doc.createElement("button");
            t.type = "button";
            t.className = "a2ui-tile";
            t.disabled = locked;
            if (opt.icon) {
              const ic = createSvgIcon(doc, opt.icon, 24);
              if (ic) t.appendChild(ic);
            }
            const lb = doc.createElement("span");
            lb.textContent = opt.label;
            t.appendChild(lb);
            t.addEventListener("click", () => fireAction(opt.action, opt.label));
            grid.appendChild(t);
          }
          return grid;
        }
        // Same rule as the web: a reply card carries no chip row; the suggestions under the message do.
        if (variant === "message" && depth > 0) return null;
        const wrap = doc.createElement("div");
        wrap.className = `a2ui-chips${depth > 0 ? " in-card" : ""}`;
        wrap.setAttribute("role", "group");
        wrap.setAttribute("aria-label", "이어서 보기");
        for (const opt of comp.options || []) {
          const btn = doc.createElement("button");
          btn.type = "button";
          btn.className = "a2ui-chip";
          btn.textContent = opt.label;
          btn.disabled = locked;
          btn.addEventListener("click", () => fireAction(opt.action, opt.label));
          wrap.appendChild(btn);
        }
        return wrap;
      }

      case "Button": {
        const btn = doc.createElement("button");
        btn.type = "button";
        const primary = comp.variant !== "secondary";
        btn.className = `a2ui-btn ${primary ? "primary" : "secondary"}`;
        btn.textContent = comp.label;
        btn.disabled = locked;
        btn.addEventListener("click", () => fireAction(comp.action, comp.label));
        return btn;
      }

      case "ChoicePicker": {
        const wrap = doc.createElement("div");
        wrap.className = "a2ui-picker";
        if (comp.label) {
          const lbl = doc.createElement("span");
          lbl.className = "a2ui-field-label";
          lbl.textContent = comp.label;
          wrap.appendChild(lbl);
        }
        const list = doc.createElement("div");
        list.className = "a2ui-picker-list";
        list.setAttribute("role", comp.multiple ? "group" : "radiogroup");
        list.setAttribute("aria-label", comp.label || comp.bind);
        const btnRefs = [];

        const syncButtons = () => {
          const cur = data[comp.bind];
          for (const { opt, btn } of btnRefs) {
            const selected = comp.multiple
              ? Array.isArray(cur) && cur.map(String).includes(opt.value)
              : String(cur ?? "") === opt.value;
            btn.className = `a2ui-choice${selected ? " is-selected" : ""}`;
            if (comp.multiple) btn.setAttribute("aria-pressed", String(selected));
            else btn.setAttribute("aria-checked", String(selected));
          }
        };

        (comp.options || []).forEach((opt, idx) => {
          const btn = doc.createElement("button");
          btn.type = "button";
          btn.className = "a2ui-choice";
          btn.textContent = opt.label;
          btn.disabled = locked;
          if (!comp.multiple) btn.setAttribute("role", "radio");
          btn.addEventListener("click", () => {
            if (locked) return;
            data[comp.bind] = toggleChoiceValue(data[comp.bind], opt.value, comp.multiple);
            syncButtons();
          });
          btn.addEventListener("keydown", (e) => {
            if (locked || comp.multiple || btnRefs.length === 0) return;
            let nextIdx = -1;
            if (e.key === "ArrowRight" || e.key === "ArrowDown") {
              nextIdx = (idx + 1) % btnRefs.length;
            } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
              nextIdx = (idx - 1 + btnRefs.length) % btnRefs.length;
            }
            if (nextIdx >= 0) {
              e.preventDefault();
              data[comp.bind] = toggleChoiceValue(
                data[comp.bind],
                btnRefs[nextIdx].opt.value,
                false
              );
              syncButtons();
              btnRefs[nextIdx].btn.focus();
            }
          });
          btnRefs.push({ opt, btn });
          list.appendChild(btn);
        });
        syncButtons();
        wrap.appendChild(list);
        return wrap;
      }

      case "Stepper": {
        const wrap = doc.createElement("div");
        wrap.className = "a2ui-stepper";
        const lbl = doc.createElement("span");
        lbl.className = "a2ui-stepper-label";
        lbl.textContent = comp.label;
        const ctrl = doc.createElement("div");
        ctrl.className = "a2ui-stepper-ctrl";

        const minusBtn = doc.createElement("button");
        minusBtn.type = "button";
        minusBtn.className = "a2ui-step-btn";
        minusBtn.setAttribute("aria-label", `${comp.label} 줄이기`);
        minusBtn.textContent = "−";

        const valEl = doc.createElement("span");
        valEl.className = "a2ui-stepper-val";
        valEl.setAttribute("role", "spinbutton");
        valEl.setAttribute("tabindex", locked ? "-1" : "0");
        valEl.setAttribute("aria-label", comp.label);
        valEl.setAttribute("aria-valuemin", String(comp.min));
        valEl.setAttribute("aria-valuemax", String(comp.max));
        if (locked) valEl.setAttribute("aria-disabled", "true");

        const plusBtn = doc.createElement("button");
        plusBtn.type = "button";
        plusBtn.className = "a2ui-step-btn";
        plusBtn.setAttribute("aria-label", `${comp.label} 늘리기`);
        plusBtn.textContent = "+";

        const renderVal = () => {
          const cur = clampStepperValue(Number(data[comp.bind]), comp.min, comp.max, comp.step);
          data[comp.bind] = cur;
          valEl.textContent = `${formatStepperValue(cur)}${comp.unit || ""}`;
          valEl.setAttribute("aria-valuenow", String(cur));
          valEl.setAttribute(
            "aria-valuetext",
            `${formatStepperValue(cur)}${comp.unit ? ` ${comp.unit}` : ""}`
          );
          minusBtn.disabled = locked || cur <= comp.min;
          plusBtn.disabled = locked || cur >= comp.max;
        };

        const applyDelta = (deltaSteps) => {
          if (locked) return;
          const next = clampStepperValue(
            Number(data[comp.bind]) + deltaSteps * comp.step,
            comp.min,
            comp.max,
            comp.step
          );
          if (next !== data[comp.bind]) {
            data[comp.bind] = next;
            renderVal();
          }
        };

        const bindHold = (btn, deltaSteps) => {
          let holdTimer = null;
          let repeatTimer = null;
          let pointerHandled = false;
          const stop = () => {
            if (holdTimer !== null) {
              clearTimeout(holdTimer);
              holdTimer = null;
            }
            if (repeatTimer !== null) {
              clearInterval(repeatTimer);
              repeatTimer = null;
            }
          };
          btn.addEventListener("pointerdown", (e) => {
            if (locked || (e.button !== 0 && e.pointerType === "mouse")) return;
            pointerHandled = true;
            stop();
            applyDelta(deltaSteps);
            holdTimer = setTimeout(() => {
              repeatTimer = setInterval(() => applyDelta(deltaSteps), 110);
            }, 360);
          });
          for (const ev of ["pointerup", "pointerleave", "pointercancel", "blur"]) {
            btn.addEventListener(ev, stop);
          }
          btn.addEventListener("click", () => {
            if (pointerHandled) {
              pointerHandled = false;
              return;
            }
            applyDelta(deltaSteps);
          });
        };

        bindHold(minusBtn, -1);
        bindHold(plusBtn, 1);

        valEl.addEventListener("keydown", (e) => {
          if (locked) return;
          if (e.key === "ArrowUp" || e.key === "ArrowRight") {
            e.preventDefault();
            applyDelta(1);
          } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
            e.preventDefault();
            applyDelta(-1);
          } else if (e.key === "Home") {
            e.preventDefault();
            data[comp.bind] = comp.min;
            renderVal();
          } else if (e.key === "End") {
            e.preventDefault();
            data[comp.bind] = comp.max;
            renderVal();
          }
        });

        renderVal();
        ctrl.append(minusBtn, valEl, plusBtn);
        wrap.append(lbl, ctrl);
        return wrap;
      }

      case "TextField": {
        textIdSeq += 1;
        const uid = `a2ui-tf-${surface.surfaceId}-${textIdSeq}`;
        const wrap = doc.createElement("div");
        wrap.className = "a2ui-field";
        if (comp.label) {
          const lbl = doc.createElement("label");
          lbl.className = "a2ui-field-label";
          lbl.setAttribute("for", uid);
          lbl.textContent = comp.label;
          wrap.appendChild(lbl);
        }
        const input = doc.createElement("input");
        input.id = uid;
        input.type = "text";
        input.className = "a2ui-input";
        input.value = typeof data[comp.bind] === "string" ? data[comp.bind] : "";
        if (comp.placeholder) input.placeholder = comp.placeholder;
        input.setAttribute("aria-label", comp.label || comp.placeholder || comp.bind);
        input.maxLength = 200;
        input.disabled = locked;
        input.addEventListener("input", () => {
          data[comp.bind] = input.value;
        });
        wrap.appendChild(input);
        return wrap;
      }

      case "DateField": {
        textIdSeq += 1;
        const uid = `a2ui-df-${surface.surfaceId}-${textIdSeq}`;
        const wrap = doc.createElement("div");
        wrap.className = "a2ui-field a2ui-date-wrap";
        if (comp.label) {
          const lbl = doc.createElement("label");
          lbl.className = "a2ui-field-label";
          lbl.setAttribute("for", uid);
          lbl.textContent = comp.label;
          wrap.appendChild(lbl);
        }
        const row = doc.createElement("div");
        row.className = "a2ui-date-row";

        const input = doc.createElement("input");
        input.id = uid;
        input.type = "date";
        input.className = "a2ui-input a2ui-date-input";
        input.value = typeof data[comp.bind] === "string" ? data[comp.bind] : "";
        if (comp.min) input.min = comp.min;
        if (comp.max) input.max = comp.max;
        input.disabled = locked;
        input.setAttribute("aria-label", comp.label || "날짜 선택");

        const calBtn = doc.createElement("button");
        calBtn.type = "button";
        calBtn.className = "a2ui-cal-btn";
        calBtn.disabled = locked;
        calBtn.setAttribute("aria-label", `${comp.label || "날짜"} 달력 열기`);
        calBtn.setAttribute("aria-expanded", "false");
        const calIcon = createSvgIcon(doc, "calendar", 15);
        if (calIcon) calBtn.appendChild(calIcon);
        else calBtn.textContent = "달력";

        const calPopover = doc.createElement("div");
        calPopover.className = "a2ui-pixel-cal hidden";
        calPopover.setAttribute("role", "dialog");
        calPopover.setAttribute("aria-label", "날짜 달력");

        let calOpen = false;
        const now = new Date();
        const initialParsed = parseIsoDate(input.value);
        let viewYear = initialParsed ? initialParsed.year : now.getFullYear();
        let viewMonth = initialParsed ? initialParsed.monthIndex : now.getMonth();

        const renderCal = () => {
          calPopover.innerHTML = "";
          if (!calOpen) return;
          const head = doc.createElement("div");
          head.className = "a2ui-pixel-cal-head";
          const prevM = doc.createElement("button");
          prevM.type = "button";
          prevM.className = "a2ui-pixel-cal-nav";
          prevM.setAttribute("aria-label", "이전 달");
          prevM.textContent = "◀";
          prevM.addEventListener("click", () => {
            if (viewMonth === 0) {
              viewYear -= 1;
              viewMonth = 11;
            } else viewMonth -= 1;
            renderCal();
          });
          const title = doc.createElement("strong");
          title.className = "a2ui-pixel-cal-title";
          title.textContent = `${viewYear}.${String(viewMonth + 1).padStart(2, "0")}`;
          const nextM = doc.createElement("button");
          nextM.type = "button";
          nextM.className = "a2ui-pixel-cal-nav";
          nextM.setAttribute("aria-label", "다음 달");
          nextM.textContent = "▶";
          nextM.addEventListener("click", () => {
            if (viewMonth === 11) {
              viewYear += 1;
              viewMonth = 0;
            } else viewMonth += 1;
            renderCal();
          });
          head.append(prevM, title, nextM);
          calPopover.appendChild(head);

          const wkRow = doc.createElement("div");
          wkRow.className = "a2ui-pixel-cal-grid is-week";
          for (const d of ["일", "월", "화", "수", "목", "금", "토"]) {
            const sp = doc.createElement("span");
            sp.className = "a2ui-pixel-cal-wk";
            sp.textContent = d;
            wkRow.appendChild(sp);
          }
          calPopover.appendChild(wkRow);

          const grid = doc.createElement("div");
          grid.className = "a2ui-pixel-cal-grid";
          for (const cell of buildCalendarMonthGrid(viewYear, viewMonth)) {
            const btn = doc.createElement("button");
            btn.type = "button";
            const outOfRange = Boolean((comp.min && cell.iso < comp.min) || (comp.max && cell.iso > comp.max));
            const selected = input.value === cell.iso;
            btn.className = `a2ui-pixel-cal-day${cell.inMonth ? "" : " is-dim"}${selected ? " is-sel" : ""}`;
            btn.disabled = locked || outOfRange;
            btn.textContent = String(cell.day);
            btn.setAttribute("aria-label", cell.iso);
            btn.setAttribute("aria-pressed", String(selected));
            btn.addEventListener("click", () => {
              const clamped = clampIsoDate(cell.iso, comp.min, comp.max);
              data[comp.bind] = clamped;
              input.value = clamped;
              calOpen = false;
              calPopover.className = "a2ui-pixel-cal hidden";
              calBtn.setAttribute("aria-expanded", "false");
            });
            grid.appendChild(btn);
          }
          calPopover.appendChild(grid);
        };

        input.addEventListener("input", () => {
          const next = clampIsoDate(input.value, comp.min, comp.max);
          data[comp.bind] = next;
          input.value = next;
          const p = parseIsoDate(next);
          if (p) {
            viewYear = p.year;
            viewMonth = p.monthIndex;
            if (calOpen) renderCal();
          }
        });

        calBtn.addEventListener("click", () => {
          if (locked) return;
          calOpen = !calOpen;
          calBtn.setAttribute("aria-expanded", String(calOpen));
          calPopover.className = calOpen ? "a2ui-pixel-cal" : "a2ui-pixel-cal hidden";
          if (calOpen) renderCal();
        });

        row.append(input, calBtn);
        wrap.append(row, calPopover);
        return wrap;
      }

      case "TimeField": {
        const wrap = doc.createElement("div");
        wrap.className = "a2ui-field";
        if (comp.label) {
          const lbl = doc.createElement("span");
          lbl.className = "a2ui-field-label";
          lbl.textContent = comp.label;
          wrap.appendChild(lbl);
        }
        const curStr = () => (typeof data[comp.bind] === "string" && data[comp.bind] ? data[comp.bind] : "08:30");
        data[comp.bind] = curStr();
        const stepMin = Number.isFinite(comp.stepMinutes) && comp.stepMinutes > 0 ? comp.stepMinutes : 10;

        const spinRow = doc.createElement("div");
        spinRow.className = "a2ui-time-row";
        spinRow.setAttribute("role", "group");
        spinRow.setAttribute("aria-label", comp.label || "시각 맞추기");

        const hVal = doc.createElement("span");
        hVal.className = "a2ui-time-num";
        const mVal = doc.createElement("span");
        mVal.className = "a2ui-time-num";
        const quickRefs = [];

        const syncTimeUi = () => {
          const str = curStr();
          const p = parseTimeHm(str);
          hVal.textContent = `${String(p.hour).padStart(2, "0")}시`;
          mVal.textContent = `${String(p.minute).padStart(2, "0")}분`;
          for (const { val, btn } of quickRefs) {
            const on = str === val;
            btn.className = `a2ui-time-pick${on ? " is-selected" : ""}`;
            btn.setAttribute("aria-pressed", String(on));
          }
        };

        const mkUnit = (unitLabel, decLabel, incLabel, valEl, onDec, onInc) => {
          const box = doc.createElement("div");
          box.className = "a2ui-time-unit";
          const bMinus = doc.createElement("button");
          bMinus.type = "button";
          bMinus.className = "a2ui-step-btn";
          bMinus.setAttribute("aria-label", decLabel);
          bMinus.textContent = "−";
          bMinus.disabled = locked;
          bMinus.addEventListener("click", onDec);

          valEl.setAttribute("aria-label", unitLabel);

          const bPlus = doc.createElement("button");
          bPlus.type = "button";
          bPlus.className = "a2ui-step-btn";
          bPlus.setAttribute("aria-label", incLabel);
          bPlus.textContent = "+";
          bPlus.disabled = locked;
          bPlus.addEventListener("click", onInc);

          box.append(bMinus, valEl, bPlus);
          return box;
        };

        spinRow.append(
          mkUnit(
            "시",
            "시간 줄이기",
            "시간 늘리기",
            hVal,
            () => {
              data[comp.bind] = stepTimeHm(curStr(), "hour", -1, stepMin);
              syncTimeUi();
            },
            () => {
              data[comp.bind] = stepTimeHm(curStr(), "hour", 1, stepMin);
              syncTimeUi();
            }
          ),
          (() => {
            const sep = doc.createElement("span");
            sep.className = "a2ui-time-sep";
            sep.setAttribute("aria-hidden", "true");
            sep.textContent = ":";
            return sep;
          })(),
          mkUnit(
            "분",
            "분 줄이기",
            "분 늘리기",
            mVal,
            () => {
              data[comp.bind] = stepTimeHm(curStr(), "minute", -1, stepMin);
              syncTimeUi();
            },
            () => {
              data[comp.bind] = stepTimeHm(curStr(), "minute", 1, stepMin);
              syncTimeUi();
            }
          )
        );

        const picksRow = doc.createElement("div");
        picksRow.className = "a2ui-time-picks";
        picksRow.setAttribute("role", "group");
        picksRow.setAttribute("aria-label", "자주 쓰는 시각");
        for (const pStr of TIME_QUICK_PICKS) {
          const btn = doc.createElement("button");
          btn.type = "button";
          btn.className = "a2ui-time-pick";
          btn.textContent = pStr;
          btn.disabled = locked;
          btn.addEventListener("click", () => {
            if (locked) return;
            data[comp.bind] = pStr;
            syncTimeUi();
          });
          quickRefs.push({ val: pStr, btn });
          picksRow.appendChild(btn);
        }

        syncTimeUi();
        wrap.append(spinRow, picksRow);
        return wrap;
      }

      case "SearchSelect": {
        textIdSeq += 1;
        const uid = `a2ui-ss-${surface.surfaceId}-${textIdSeq}`;
        const wrap = doc.createElement("div");
        wrap.className = "a2ui-field";
        if (comp.label) {
          const lbl = doc.createElement("label");
          lbl.className = "a2ui-field-label";
          lbl.setAttribute("for", uid);
          lbl.textContent = comp.label;
          wrap.appendChild(lbl);
        }
        const chipsWrap = doc.createElement("div");
        chipsWrap.className = "a2ui-ss-chosen";

        const input = doc.createElement("input");
        input.id = uid;
        input.type = "search";
        input.className = "a2ui-input";
        input.placeholder = comp.placeholder || "음식 이름 검색";
        input.disabled = locked;
        input.setAttribute("role", "combobox");
        input.setAttribute("aria-expanded", "true");
        input.setAttribute("aria-autocomplete", "list");

        const listEl = doc.createElement("div");
        listEl.className = "a2ui-ss-list";
        listEl.setAttribute("role", "listbox");
        listEl.setAttribute("aria-label", comp.label || "음식 목록");

        const labelCache = new Map(WIRE_FOODS.map((f) => [f.code, f.name]));
        let results = searchWireFoods("");
        let activeIdx = 0;
        let debounceTimer = null;

        const getSelectedCodes = () => {
          const cur = data[comp.bind];
          if (comp.multiple) return Array.isArray(cur) ? cur.map(String) : [];
          return typeof cur === "string" && cur ? [cur] : [];
        };

        const syncChosen = () => {
          chipsWrap.innerHTML = "";
          const codes = getSelectedCodes();
          chipsWrap.className = codes.length > 0 ? "a2ui-ss-chosen" : "a2ui-ss-chosen hidden";
          for (const code of codes) {
            const chip = doc.createElement("button");
            chip.type = "button";
            chip.className = "a2ui-ss-chip";
            chip.disabled = locked;
            chip.textContent = `${labelCache.get(code) || code} ×`;
            chip.setAttribute("aria-label", `${labelCache.get(code) || code} 빼기`);
            chip.addEventListener("click", () => {
              if (locked) return;
              if (comp.multiple) {
                data[comp.bind] = codes.filter((c) => c !== code);
              } else {
                data[comp.bind] = "";
              }
              syncChosen();
              renderResults();
            });
            chipsWrap.appendChild(chip);
          }
        };

        const pickItem = (item) => {
          if (locked) return;
          labelCache.set(item.code, item.name);
          if (comp.multiple) {
            const cur = getSelectedCodes();
            data[comp.bind] = cur.includes(item.code)
              ? cur.filter((c) => c !== item.code)
              : [...cur, item.code];
          } else {
            data[comp.bind] = item.code;
          }
          syncChosen();
          renderResults();
        };

        const renderResults = () => {
          listEl.innerHTML = "";
          const selectedSet = new Set(getSelectedCodes());
          if (results.length === 0) {
            const empty = doc.createElement("div");
            empty.className = "a2ui-ss-empty";
            const msg = doc.createElement("span");
            msg.textContent = `'${input.value.trim() || "검색어"}' 음식이 목록에 없어.`;
            const addBtn = doc.createElement("button");
            addBtn.type = "button";
            addBtn.className = "a2ui-ss-custom-btn";
            addBtn.disabled = locked;
            addBtn.textContent = "직접 등록";
            addBtn.addEventListener("click", () => {
              if (typeof onOpenCustomFood === "function") onOpenCustomFood(input.value.trim());
              else fireAction({ name: "open_sheet", context: { sheet: "meal" } }, "직접 등록");
            });
            empty.append(msg, addBtn);
            listEl.appendChild(empty);
            return;
          }
          results.forEach((item, idx) => {
            labelCache.set(item.code, item.name);
            const btn = doc.createElement("button");
            btn.type = "button";
            const selected = selectedSet.has(item.code);
            btn.className = `a2ui-ss-opt${selected ? " is-selected" : ""}${idx === activeIdx ? " is-active" : ""}`;
            btn.disabled = locked;
            btn.setAttribute("role", "option");
            btn.setAttribute("aria-selected", String(selected));
            const nm = doc.createElement("span");
            nm.className = "a2ui-ss-opt-name";
            nm.textContent = item.name;
            const sv = doc.createElement("span");
            sv.className = "a2ui-ss-opt-srv";
            sv.textContent = item.servingLabel || "";
            btn.append(nm, sv);
            btn.addEventListener("click", () => pickItem(item));
            listEl.appendChild(btn);
          });
        };

        const runQuery = async (q) => {
          if (typeof searchFoods === "function") {
            try {
              const found = await searchFoods(q);
              if (Array.isArray(found)) {
                results = found;
                activeIdx = 0;
                renderResults();
                return;
              }
            } catch {
              // Fallback cleanly to local wire list if search IPC throws.
            }
          }
          results = searchWireFoods(q);
          activeIdx = 0;
          renderResults();
        };

        input.addEventListener("input", () => {
          if (debounceTimer) clearTimeout(debounceTimer);
          const q = input.value;
          debounceTimer = setTimeout(() => {
            void runQuery(q);
          }, 140);
        });

        input.addEventListener("keydown", (e) => {
          if (locked || results.length === 0) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            activeIdx = (activeIdx + 1) % results.length;
            renderResults();
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            activeIdx = (activeIdx - 1 + results.length) % results.length;
            renderResults();
          } else if (e.key === "Enter" && results[activeIdx]) {
            e.preventDefault();
            pickItem(results[activeIdx]);
          }
        });

        syncChosen();
        renderResults();
        wrap.append(chipsWrap, input, listEl);
        return wrap;
      }

      case "Cups": {
        const total = Math.max(1, Math.min(12, Math.trunc(Number(comp.total) || 8)));
        const filled = Math.max(0, Math.min(total, Math.trunc(Number(comp.filled) || 0)));
        const wrap = doc.createElement("div");
        wrap.className = "a2ui-cups";
        const head = doc.createElement("div");
        head.className = "a2ui-cups-head";
        const lbl = doc.createElement("span");
        lbl.textContent = comp.label || "오늘 물";
        const cnt = doc.createElement("span");
        cnt.className = "a2ui-cups-cnt";
        cnt.textContent = `${filled} / ${total}잔`;
        head.append(lbl, cnt);

        const row = doc.createElement("div");
        row.className = "a2ui-cups-row";
        row.setAttribute("role", "group");
        row.setAttribute("aria-label", `${comp.label || "오늘 물"} ${total}잔 중 ${filled}잔`);
        for (let idx = 0; idx < total; idx += 1) {
          const isFilled = idx < filled;
          const btn = doc.createElement("button");
          btn.type = "button";
          btn.className = `a2ui-cup-btn${isFilled ? " is-filled" : ""}`;
          btn.disabled = locked || !comp.action;
          btn.setAttribute("aria-label", `${idx + 1}번째 물컵${isFilled ? " 채워짐" : " 비어 있음"}`);
          btn.setAttribute("aria-pressed", String(isFilled));
          if (typeof doc.createElementNS === "function") {
            const glass = doc.createElementNS(SVG_NS, "svg");
            glass.setAttribute("viewBox", "0 0 24 28");
            glass.setAttribute("width", "18");
            glass.setAttribute("height", "22");
            glass.setAttribute("aria-hidden", "true");
            glass.innerHTML = isFilled
              ? '<path d="M5 4h14l-1.6 19.5a1.5 1.5 0 0 1-1.5 1.4H8.1a1.5 1.5 0 0 1-1.5-1.4L5 4Z" fill="none" stroke="currentColor" stroke-width="1.8"/><path class="a2ui-cup-water" d="M6.4 12h11.2l-1 11.4a.8.8 0 0 1-.8.7H8.2a.8.8 0 0 1-.8-.7L6.4 12Z"/>'
              : '<path d="M5 4h14l-1.6 19.5a1.5 1.5 0 0 1-1.5 1.4H8.1a1.5 1.5 0 0 1-1.5-1.4L5 4Z" fill="none" stroke="currentColor" stroke-width="1.8"/>';
            btn.appendChild(glass);
          } else {
            btn.textContent = isFilled ? "●" : "○";
          }
          if (comp.action) {
            btn.addEventListener("click", () => fireAction(comp.action, "물 +1잔"));
          }
          row.appendChild(btn);
        }
        wrap.append(head, row);
        return wrap;
      }

      case "Slots": {
        if (comp.layout === "strip") {
          // 7-day strip: equal columns, weekday char over a pixel number, never wraps.
          const strip = doc.createElement("div");
          strip.className = "a2ui-strip";
          strip.setAttribute("role", "list");
          strip.setAttribute("aria-label", "날짜");
          for (const item of comp.items || []) {
            const day = doc.createElement(item.action ? "button" : "span");
            if (item.action) day.type = "button";
            day.className = `a2ui-strip-day${item.state === "now" ? " is-now" : ""}${item.state === "done" ? " is-done" : ""}`;
            day.setAttribute("role", "listitem");
            const wd = doc.createElement("span");
            wd.className = "a2ui-strip-wd";
            wd.textContent = item.label || "";
            const num = doc.createElement("span");
            num.className = "a2ui-strip-num";
            num.textContent = item.caption || "";
            day.append(wd, num);
            if (item.icon) {
              const ic = createSvgIcon(doc, item.icon, 14);
              if (ic) day.appendChild(ic);
            }
            if (item.action) {
              day.disabled = locked;
              day.setAttribute("aria-label", `${item.label}요일 ${item.caption || ""}일`);
              day.addEventListener("click", () => fireAction(item.action, `${item.caption || ""}일`));
            }
            strip.appendChild(day);
          }
          return strip;
        }
        const list = doc.createElement("div");
        list.className = "a2ui-slots";
        list.setAttribute("role", "list");
        list.setAttribute("aria-label", "상태 요약");
        for (const item of comp.items || []) {
          const st = item.state === "done" || item.state === "now" ? item.state : "empty";
          const clickable = Boolean(item.action && !locked);
          const cell = doc.createElement(item.action ? "button" : "div");
          if (item.action) {
            cell.type = "button";
            cell.disabled = !clickable;
            cell.addEventListener("click", () => fireAction(item.action, item.label));
          }
          cell.className = `a2ui-slot is-${st}`;
          cell.setAttribute("role", "listitem");
          if (st === "now") cell.setAttribute("aria-current", "true");
          const top = doc.createElement("span");
          top.className = "a2ui-slot-label";
          top.textContent = item.label || "";
          const cap = doc.createElement("span");
          cap.className = "a2ui-slot-cap";
          cap.textContent = item.caption || (st === "done" ? "완료" : st === "now" ? "지금" : "예정");
          cell.append(top, cap);
          list.appendChild(cell);
        }
        return list;
      }

      case "Divider": {
        const hr = doc.createElement("hr");
        hr.className = "a2ui-divider";
        return hr;
      }

      default:
        return null;
    }
  };

  const rootComp = byId.get(surface.root);
  const el = buildNode(surface.root, new Set(), 0);
  if (!el) return null;
  // Steppers can arrive under any container (tool panels too): pair every run into one dial row.
  const stepParents = new Set();
  (typeof el.querySelectorAll === "function" ? el.querySelectorAll(".a2ui-stepper") : []).forEach((st) => {
    if (st.parentElement && !st.parentElement.classList.contains("a2ui-stepper-row")) stepParents.add(st.parentElement);
  });
  stepParents.forEach((p) => groupStats(p));
  if (surface.resolved && rootComp && rootComp.type !== "Card") {
    const card = doc.createElement("section");
    card.className = "a2ui-card";
    card.setAttribute("data-resolved", "true");
    card.setAttribute("data-surface-id", surface.surfaceId);
    const footer = doc.createElement("div");
    footer.className = "a2ui-resolved";
    footer.setAttribute("role", "status");
    const span = doc.createElement("span");
    span.textContent = surface.resolved.label;
    footer.appendChild(span);
    card.append(el, footer);
    return card;
  }
  return el;
}

export const WIRE_FOODS = [
  { code: "kimchi_fried_rice", name: "김치볶음밥", servingLabel: "1그릇 320g" },
  { code: "kimbap", name: "김밥", servingLabel: "1줄 250g" },
  { code: "bibimbap", name: "비빔밥", servingLabel: "1그릇 350g" },
  { code: "boiled_egg", name: "삶은 달걀", servingLabel: "1개 50g" },
  { code: "greek_yogurt", name: "그릭요거트", servingLabel: "1컵 150g" },
  { code: "chicken_salad", name: "닭가슴살 샐러드", servingLabel: "1볼 240g" },
  { code: "miso_soup", name: "된장국", servingLabel: "1그릇 220g" },
  { code: "banana", name: "바나나", servingLabel: "1개 110g" },
];

export function searchWireFoods(query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return WIRE_FOODS.slice(0, 6);
  return WIRE_FOODS.filter(
    (f) => f.name.toLowerCase().includes(q) || f.code.toLowerCase().includes(q)
  );
}

export function buildDesktopPreviewRoomHome(category = "weather") {
  const cat = String(category || "weather").toLowerCase();
  if (cat === "meal") {
    return {
      board: {
        version: "a2ui-lite/1",
        surfaceId: "home:8:board:preview",
        root: "b_card",
        components: [
          { id: "b_card", type: "Card", tone: "meal", children: ["b_col"] },
          { id: "b_col", type: "Column", gap: "s", children: ["m_slots", "m_cups"] },
          {
            id: "m_slots",
            type: "Slots",
            items: [
              { label: "아침", state: "done", caption: "요거트", action: { name: "open_tool", context: { toolId: "quick_meal", slot: "breakfast" } } },
              { label: "점심", state: "now", caption: "기록하기", action: { name: "open_tool", context: { toolId: "quick_meal", slot: "lunch" } } },
              { label: "저녁", state: "empty", action: { name: "open_tool", context: { toolId: "quick_meal", slot: "dinner" } } },
              { label: "간식", state: "empty", action: { name: "open_tool", context: { toolId: "quick_meal", slot: "snack" } } },
            ],
          },
          {
            id: "m_cups",
            type: "Cups",
            label: "오늘 물",
            filled: 4,
            total: 8,
            action: { name: "log_water", context: {} },
          },
        ],
      },
      tools: [
        {
          id: "photo",
          label: "사진 기록",
          icon: "camera",
          surface: null,
          action: { name: "open_sheet", context: { sheet: "meal", mode: "photo", surfaceId: "home:8:photo:preview" } },
        },
        {
          id: "quick_meal",
          label: "빠른 기록",
          icon: "plus",
          surface: {
            version: "a2ui-lite/1",
            surfaceId: "home:8:quick_meal:preview",
            root: "t_card",
            data: { foods: ["kimchi_fried_rice"], slot: "lunch" },
            components: [
              { id: "t_card", type: "Card", tone: "meal", children: ["t_col"] },
              { id: "t_col", type: "Column", gap: "s", children: ["t_search", "t_slot", "t_save"] },
              { id: "t_search", type: "SearchSelect", bind: "foods", label: "먹은 음식 찾기", placeholder: "예: 김치볶음밥", source: "foods", multiple: true },
              {
                id: "t_slot",
                type: "ChoicePicker",
                bind: "slot",
                label: "언제 먹었어?",
                options: [
                  { value: "breakfast", label: "아침" },
                  { value: "lunch", label: "점심" },
                  { value: "dinner", label: "저녁" },
                  { value: "snack", label: "간식" },
                ],
              },
              { id: "t_save", type: "Button", label: "다음 · 양 고르기", variant: "primary", action: { name: "log_meal_quick", context: { stage: "draft" } } },
            ],
          },
        },
        { id: "water", label: "물 한 잔", icon: "water", surface: null, action: { name: "log_water", context: {} } },
        { id: "what_eat", label: "뭐 먹지", icon: "sparkle", surface: null, action: { name: "send_message", context: { text: "오늘 뭐 먹으면 좋을까?" } } },
      ],
    };
  }

  if (cat === "saju" || cat === "compat" || cat === "love") {
    return {
      board: {
        version: "a2ui-lite/1",
        surfaceId: "home:7:board:preview",
        root: "s_card",
        components: [
          { id: "s_card", type: "Card", tone: "saju", children: ["s_col"] },
          { id: "s_col", type: "Column", gap: "s", children: ["s_cap", "s_stats", "s_days"] },
          { id: "s_cap", type: "Text", style: "caption", text: "오늘 일진 · 병오일" },
          { id: "s_stats", type: "Row", gap: "s", children: ["s_kw", "s_good", "s_caution"] },
          { id: "s_kw", type: "Stat", label: "키워드", value: "정리 · 집중" },
          { id: "s_good", type: "Stat", label: "잘 맞는 일", value: "밀린 메모" },
          { id: "s_caution", type: "Stat", label: "조심할 것", value: "늦은 카페인" },
          {
            id: "s_days",
            type: "Slots",
            items: [
              { label: "어제", state: "done", action: { name: "show_day", context: { offset: -1, label: "어제" } } },
              { label: "오늘", state: "now", caption: "정리", action: { name: "show_day", context: { offset: 0, label: "오늘" } } },
              { label: "내일", state: "empty", action: { name: "show_day", context: { offset: 1, label: "내일" } } },
            ],
          },
        ],
      },
      tools: [
        {
          id: "date_pick",
          label: "날짜 골라 보기",
          icon: "records",
          surface: {
            version: "a2ui-lite/1",
            surfaceId: "home:7:date_pick:preview",
            root: "d_card",
            data: { date: "2026-12-06" },
            components: [
              { id: "d_card", type: "Card", tone: "saju", children: ["d_col"] },
              { id: "d_col", type: "Column", gap: "s", children: ["d_input", "d_btn"] },
              { id: "d_input", type: "DateField", bind: "date", label: "어떤 날 기운 볼까?" },
              { id: "d_btn", type: "Button", label: "그날 기운 보기", variant: "primary", action: { name: "date_fortune", context: {} } },
            ],
          },
        },
        {
          id: "compat",
          label: "궁합",
          icon: "heart",
          surface: {
            version: "a2ui-lite/1",
            surfaceId: "home:7:compat:preview",
            root: "cp_card",
            data: { target_name: "", target_birth_date: "2002-05-14" },
            components: [
              { id: "cp_card", type: "Card", tone: "saju", children: ["cp_col"] },
              { id: "cp_col", type: "Column", gap: "s", children: ["cp_name", "cp_birth", "cp_btn"] },
              { id: "cp_name", type: "TextField", bind: "target_name", label: "상대 이름", placeholder: "예: 민수" },
              { id: "cp_birth", type: "DateField", bind: "target_birth_date", label: "상대 생일" },
              { id: "cp_btn", type: "Button", label: "궁합 보기", variant: "primary", action: { name: "compat_reading", context: {} } },
            ],
          },
        },
        {
          id: "worry",
          label: "고민 주제",
          icon: "sparkle",
          surface: {
            version: "a2ui-lite/1",
            surfaceId: "home:7:worry:preview",
            root: "wr_card",
            data: { topic: "work" },
            components: [
              { id: "wr_card", type: "Card", tone: "saju", children: ["wr_col"] },
              { id: "wr_col", type: "Column", gap: "s", children: ["wr_pick", "wr_btn"] },
              {
                id: "wr_pick",
                type: "ChoicePicker",
                bind: "topic",
                label: "요즘 어떤 쪽이 궁금해?",
                options: [
                  { value: "work", label: "일" },
                  { value: "study", label: "공부" },
                  { value: "relation", label: "관계" },
                  { value: "money", label: "돈" },
                ],
              },
              { id: "wr_btn", type: "Button", label: "맞춤 조언 듣기", variant: "primary", action: { name: "worry_topic", context: {} } },
            ],
          },
        },
        {
          id: "week_flow",
          label: "이번 주 흐름",
          icon: "star",
          surface: null,
          action: { name: "send_message", context: { text: "이번 주 기운 흐름 정리해 줘" } },
        },
      ],
    };
  }

  // Weather room default
  return {
    board: {
      version: "a2ui-lite/1",
      surfaceId: "home:9:board:preview",
      root: "w_card",
      components: [
        { id: "w_card", type: "Card", tone: "weather", children: ["w_col"] },
        { id: "w_col", type: "Column", gap: "s", children: ["w_cap", "w_tl", "w_row"] },
        { id: "w_cap", type: "Text", style: "caption", text: "서울 성수동 · 지금 11° 흐림" },
        {
          id: "w_tl",
          type: "Timeline",
          items: [
            { time: "지금", label: "11° 20%", icon: "cloud" },
            { time: "18시", label: "9° 70%", icon: "rain", emphasis: true },
            { time: "21시", label: "8° 50%", icon: "drizzle" },
            { time: "00시", label: "6° 10%", icon: "moon" },
          ],
        },
        { id: "w_row", type: "Row", gap: "s", children: ["w_adv", "w_out"] },
        { id: "w_adv", type: "Stat", label: "우산 · 옷차림", value: "작은 우산 · 가벼운 겉옷" },
        { id: "w_out", type: "Stat", label: "외출 알림", value: "08:30", hint: "비 예보 시" },
      ],
    },
    tools: [
      {
        id: "outing_time",
        label: "외출 시간",
        icon: "clock",
        surface: {
          version: "a2ui-lite/1",
          surfaceId: "home:9:outing_time:preview",
          root: "o_card",
          data: { outing_time: "08:30" },
          components: [
            { id: "o_card", type: "Card", tone: "weather", children: ["o_col"] },
            { id: "o_col", type: "Column", gap: "s", children: ["o_time", "o_btn"] },
            { id: "o_time", type: "TimeField", bind: "outing_time", label: "언제 집에서 나가?", stepMinutes: 10 },
            { id: "o_btn", type: "Button", label: "외출 시각 저장", variant: "primary", action: { name: "set_outing_time", context: {} } },
          ],
        },
      },
      { id: "tomorrow_wx", label: "내일·주말", icon: "sun", surface: null, action: { name: "send_message", context: { text: "내일이랑 이번 주말 날씨 어때?" } } },
      {
        id: "city",
        label: "지역 바꾸기",
        icon: "mapPin",
        surface: {
          version: "a2ui-lite/1",
          surfaceId: "home:9:city:preview",
          root: "c_card",
          data: { city: "서울" },
          components: [
            { id: "c_card", type: "Card", tone: "weather", children: ["c_col"] },
            { id: "c_col", type: "Column", gap: "s", children: ["c_pick", "c_btn"] },
            {
              id: "c_pick",
              type: "ChoicePicker",
              bind: "city",
              label: "어디 날씨 볼까?",
              options: [
                { value: "서울", label: "서울" },
                { value: "부산", label: "부산" },
                { value: "대구", label: "대구" },
                { value: "제주", label: "제주" },
              ],
            },
            { id: "c_btn", type: "Button", label: "지역 적용", variant: "primary", action: { name: "set_city", context: {} } },
          ],
        },
      },
      { id: "dust", label: "미세먼지", icon: "wind", surface: null, action: { name: "send_message", context: { text: "오늘 미세먼지 어때?" } } },
    ],
  };
}

/** Rich ?preview=1 fixture data covering all 18 catalog types, v4.3 room boards & tools. */
export function createDesktopPreviewState(petKey = "weather") {
  const key = String(petKey || "weather").toLowerCase();
  const petByKey = {
    saju: {
      id: 7,
      name: "별이",
      category: "saju",
      level: 5,
      genome: { species: "spirit", formStage: 1, paletteId: "default", rarity: "common" },
      wearables: { head: null, face: null, back: null },
    },
    meal: {
      id: 8,
      name: "콩이",
      category: "meal",
      level: 4,
      genome: { species: "cloud", formStage: 1, paletteId: "cream", rarity: "common" },
      wearables: { head: null, face: null, back: null },
    },
    weather: {
      id: 9,
      name: "구름이",
      category: "weather",
      level: 4,
      weatherCondition: "rain",
      genome: { species: "cloud", formStage: 1, paletteId: "sky", rarity: "common" },
      wearables: { head: null, face: null, back: null },
    },
  };
  const pet = petByKey[key] || petByKey.weather;
  const home = buildDesktopPreviewRoomHome(pet.category);

  const messages = [
    {
      id: 901,
      role: "assistant",
      isProactive: true,
      content: "오후 6시쯤 비 소식 있어. 우산 알림 시간 맞출래?",
      agentReason: "오후 강수 확률 70% 예보가 떠서 미리 챙겨 봤어요",
      surface: {
        version: "a2ui-lite/1",
        surfaceId: "mac-prev-weather",
        root: "card",
        data: { outing_time: "08:30" },
        components: [
          { id: "card", type: "Card", tone: "weather", children: ["col"] },
          {
            id: "col",
            type: "Column",
            gap: "s",
            children: ["cap", "tl", "row_stats", "div", "pick", "btn"],
          },
          { id: "cap", type: "Text", style: "caption", text: "성수동 · 지금 11° 흐림" },
          {
            id: "tl",
            type: "Timeline",
            items: [
              { time: "12시", label: "13° 10%", icon: "partlyCloudy" },
              { time: "15시", label: "14° 20%", icon: "cloud" },
              { time: "18시", label: "11° 70%", icon: "rain", emphasis: true },
              { time: "21시", label: "8° 60%", icon: "drizzle" },
            ],
          },
          { id: "row_stats", type: "Row", gap: "s", children: ["st1", "st2"] },
          { id: "st1", type: "Stat", label: "기온", value: "5° / 14°", hint: "일교차 9°" },
          { id: "st2", type: "Stat", label: "옷차림", value: "가벼운 코트" },
          { id: "div", type: "Divider" },
          {
            id: "pick",
            type: "ChoicePicker",
            bind: "outing_time",
            label: "우산 알림 시각",
            options: [
              { value: "08:00", label: "08:00" },
              { value: "08:30", label: "08:30" },
              { value: "18:00", label: "18:00" },
            ],
          },
          {
            id: "btn",
            type: "Button",
            label: "우산 알림 맞추기",
            variant: "primary",
            action: { name: "set_outing_time", context: {} },
          },
        ],
        resolved: null,
      },
    },
    {
      id: 902,
      role: "assistant",
      isProactive: false,
      content: "아침 먹은 것도 한 번에 정리해 둘게.",
      surface: {
        version: "a2ui-lite/1",
        surfaceId: "mac-prev-meal",
        root: "card",
        data: { slot: "lunch", portion_0: 1, memo: "" },
        components: [
          { id: "card", type: "Card", tone: "meal", children: ["col"] },
          {
            id: "col",
            type: "Column",
            gap: "s",
            children: ["t", "body", "slot_pick", "step", "memo", "meter", "chips", "act_row"],
          },
          { id: "t", type: "Text", style: "title", text: "김치볶음밥 식단 초안" },
          { id: "body", type: "Text", style: "body", text: "인분 수 고르면 바로 기록돼." },
          {
            id: "slot_pick",
            type: "ChoicePicker",
            bind: "slot",
            options: [
              { value: "breakfast", label: "아침" },
              { value: "lunch", label: "점심" },
              { value: "dinner", label: "저녁" },
            ],
          },
          {
            id: "step",
            type: "Stepper",
            bind: "portion_0",
            label: "김치볶음밥",
            min: 0.5,
            max: 2,
            step: 0.5,
            unit: "인분",
          },
          {
            id: "memo",
            type: "TextField",
            bind: "memo",
            label: "메모",
            placeholder: "예: 반만 먹었어",
          },
          {
            id: "meter",
            type: "Meter",
            label: "오늘 물 목표 6잔 중 4잔",
            value: 0.67,
            tone: "calm",
          },
          {
            id: "chips",
            type: "Chips",
            options: [
              { label: "날씨 시트", action: { name: "open_sheet", context: { sheet: "weather" } } },
              { label: "물 +1잔", action: { name: "log_water", context: {} } },
            ],
          },
          { id: "act_row", type: "Row", gap: "s", children: ["save_b", "edit_b"] },
          {
            id: "save_b",
            type: "Button",
            label: "저장",
            variant: "primary",
            action: { name: "submit", context: { formId: "meal_draft" } },
          },
          {
            id: "edit_b",
            type: "Button",
            label: "고치기",
            variant: "secondary",
            action: { name: "open_sheet", context: { sheet: "meal" } },
          },
        ],
        resolved: null,
      },
      suggestions: [
        { label: "오늘 우산 챙길까", action: { name: "send_message", context: { text: "오늘 우산 챙길까?" } } },
        { label: "물 한 잔 마셨어", action: { name: "log_water", context: {} } },
        { label: "날씨 자세히", action: { name: "open_sheet", context: { sheet: "weather" } } },
      ],
    },
    {
      id: 903,
      role: "assistant",
      isProactive: false,
      content: "아침 약 약속은 이미 지켰지!",
      surface: {
        version: "a2ui-lite/1",
        surfaceId: "mac-prev-done",
        root: "card",
        components: [
          { id: "card", type: "Card", tone: "saju", children: ["col"] },
          { id: "col", type: "Column", gap: "s", children: ["e", "b"] },
          { id: "e", type: "Text", style: "emphasis", text: "오늘 기운 · 차분한 정리" },
          { id: "b", type: "Text", style: "body", text: "오전에 손 댄 일을 가볍게 끝내기 좋아." },
        ],
        resolved: { label: "확인했어요", at: "2026-12-06T00:15:00.000Z" },
      },
      suggestions: [
        { label: "오늘 우산 챙길까", action: { name: "send_message", context: { text: "오늘 우산 챙길까?" } } },
        { label: "물 한 잔 마셨어", action: { name: "log_water", context: {} } },
        { label: "날씨 자세히", action: { name: "open_sheet", context: { sheet: "weather" } } },
      ],
    },
  ];

  return { pet, home, messages, suggestions: messages[2].suggestions };
}

export function simulateDesktopPreviewAction(
  { action, data, surface, surfaceId, petCategory },
  buttonLabel
) {
  const at = new Date().toISOString();
  const label = defaultResolvedLabel(action, buttonLabel);
  const resolvedMeta = { label, at };
  const sid = surfaceId || surface?.surfaceId || null;
  const sourceSurface = surface
    ? {
        ...surface,
        data: { ...(surface.data || {}), ...(data || {}) },
        resolved: resolvedMeta,
      }
    : null;
  const sourceFields = sourceSurface
    ? { sourceSurface }
    : { sourceSurface: null, sourceResolved: resolvedMeta };

  if (action?.name === "set_outing_time") {
    const t = String(data?.outing_time || action.context?.time || "08:30");
    const nextHome = sid?.startsWith("home:") ? buildDesktopPreviewRoomHome("weather") : undefined;
    if (nextHome) {
      nextHome.board.components = nextHome.board.components.map((c) =>
        c.id === "w_out" ? { ...c, value: t } : c
      );
    }
    return {
      ok: true,
      messageId: Date.now(),
      reply: `알겠어! ${t} 전에 비 소식 있으면 바로 알려 줄게.`,
      replyParts: [`알겠어! ${t} 전에 비 소식 있으면 바로 알려 줄게.`],
      sourceSurfaceId: sid,
      sourceResolved: resolvedMeta,
      ...sourceFields,
      ...(nextHome ? { home: nextHome } : {}),
      suggestions: [
        { label: "내일 날씨는?", action: { name: "send_message", context: { text: "내일 날씨 어때?" } } },
        { label: "날씨 시트", action: { name: "open_sheet", context: { sheet: "weather" } } },
      ],
    };
  }
  if (action?.name === "log_meal_quick" && action.context?.stage === "draft") {
    const rawFoods = Array.isArray(data?.foods)
      ? data.foods.map(String).filter(Boolean)
      : ["kimchi_fried_rice"];
    const foods = rawFoods.length > 0 ? rawFoods : ["kimchi_fried_rice"];
    const slot = typeof data?.slot === "string" ? data.slot : "lunch";
    const initialData = { slot, foods };
    const stepChildren = [];
    const stepComps = [];
    foods.forEach((code, idx) => {
      const foodName = WIRE_FOODS.find((f) => f.code === code)?.name || code;
      const key = `portion_${idx}`;
      initialData[key] = 1;
      const id = `qm_step_${idx}`;
      stepChildren.push(id);
      stepComps.push({
        id,
        type: "Stepper",
        bind: key,
        label: foodName,
        min: 0.5,
        max: 2,
        step: 0.5,
        unit: "인분",
      });
    });
    return {
      ok: true,
      messageId: Date.now(),
      reply: "양만 맞추면 바로 저장해 둘게!",
      replyParts: ["양만 맞추면 바로 저장해 둘게!"],
      sourceSurface: null,
      sourceSurfaceId: sid,
      sourceResolved: resolvedMeta,
      surface: {
        version: "a2ui-lite/1",
        surfaceId: `home:8:log_meal_quick_draft:${Date.now()}`,
        root: "qm_card",
        data: initialData,
        components: [
          { id: "qm_card", type: "Card", tone: "meal", children: ["qm_col"] },
          { id: "qm_col", type: "Column", gap: "s", children: ["qm_title", ...stepChildren, "qm_slot", "qm_save"] },
          { id: "qm_title", type: "Text", style: "emphasis", text: "양만 맞추면 바로 기록돼!" },
          ...stepComps,
          {
            id: "qm_slot",
            type: "ChoicePicker",
            bind: "slot",
            label: "끼니",
            options: [
              { value: "breakfast", label: "아침" },
              { value: "lunch", label: "점심" },
              { value: "dinner", label: "저녁" },
              { value: "snack", label: "간식" },
            ],
          },
          { id: "qm_save", type: "Button", label: "식단 저장", variant: "primary", action: { name: "log_meal_quick", context: { stage: "save", foods } } },
        ],
      },
    };
  }
  if (action?.name === "log_meal_quick" || action?.name === "submit") {
    const p0 = data?.portion_0 ?? 1;
    const foods = Array.isArray(data?.foods)
      ? data.foods.map(String)
      : Array.isArray(action.context?.foods)
        ? action.context.foods.map(String)
        : [];
    const foodName = foods.length
      ? WIRE_FOODS.find((f) => f.code === foods[0])?.name || foods[0]
      : "김치볶음밥";
    const slot = typeof data?.slot === "string" ? data.slot : "lunch";
    const nextHome = buildDesktopPreviewRoomHome("meal");
    nextHome.board.components = nextHome.board.components.map((c) =>
      c.type === "Slots"
        ? {
            ...c,
            items: c.items.map((it) =>
              (slot === "lunch" && it.label === "점심") ||
              (slot === "dinner" && it.label === "저녁") ||
              (slot === "snack" && it.label === "간식") ||
              (slot === "breakfast" && it.label === "아침")
                ? { ...it, state: "done", caption: foodName }
                : it
            ),
          }
        : c
    );
    return {
      ok: true,
      messageId: Date.now(),
      reply: `잘 먹었네! ${foodName} ${p0}인분 저장했어.`,
      replyParts: [`잘 먹었네! ${foodName} ${p0}인분 저장했어.`],
      sourceSurfaceId: sid,
      sourceResolved: resolvedMeta,
      ...sourceFields,
      ...(sid?.startsWith("home:") || petCategory === "meal" ? { home: nextHome } : {}),
      suggestions: [{ label: "물 한 잔", action: { name: "log_water", context: {} } }],
    };
  }
  if (action?.name === "log_water") {
    const nextHome = sid?.startsWith("home:") || petCategory === "meal" ? buildDesktopPreviewRoomHome("meal") : undefined;
    if (nextHome) {
      nextHome.board.components = nextHome.board.components.map((c) =>
        c.type === "Cups" ? { ...c, filled: Math.min(c.total, c.filled + 1) } : c
      );
    }
    return {
      ok: true,
      messageId: Date.now(),
      reply: "물 한 잔 기록했어. 꿀꺽!",
      replyParts: ["물 한 잔 기록했어. 꿀꺽!"],
      sourceSurfaceId: sid,
      sourceResolved: resolvedMeta,
      ...sourceFields,
      ...(nextHome ? { home: nextHome } : {}),
    };
  }
  if (action?.name === "date_fortune") {
    const d = String(data?.date || action.context?.date || "오늘");
    return {
      ok: true,
      messageId: Date.now(),
      reply: `${d}은 중심을 잡고 차분히 풀어가면 좋은 기운이 들어와.`,
      replyParts: [`${d}은 중심을 잡고 차분히 풀어가면 좋은 기운이 들어와.`],
      sourceSurfaceId: sid,
      sourceResolved: resolvedMeta,
      ...sourceFields,
    };
  }
  if (action?.name === "compat_reading") {
    const nm = String(data?.target_name || "").trim() || "그 사람";
    return {
      ok: true,
      messageId: Date.now(),
      reply: `${nm}과는 템포만 맞추면 대화가 잘 통하는 흐름이야.`,
      replyParts: [`${nm}과는 템포만 맞추면 대화가 잘 통하는 흐름이야.`],
      sourceSurfaceId: sid,
      sourceResolved: resolvedMeta,
      ...sourceFields,
    };
  }
  if (action?.name === "worry_topic") {
    const labels = { work: "일", study: "공부", relation: "관계", money: "돈" };
    const t = labels[String(data?.topic || "")] || "고민";
    return {
      ok: true,
      messageId: Date.now(),
      reply: `${t} 쪽 기운은 무리보다 한 박자 쉬어 가는 편이 유리해.`,
      replyParts: [`${t} 쪽 기운은 무리보다 한 박자 쉬어 가는 편이 유리해.`],
      sourceSurfaceId: sid,
      sourceResolved: resolvedMeta,
      ...sourceFields,
    };
  }
  if (action?.name === "set_city") {
    const city = String(data?.city || "서울");
    return {
      ok: true,
      messageId: Date.now(),
      reply: `${city} 날씨 기준으로 바꿔 둘게!`,
      replyParts: [`${city} 날씨 기준으로 바꿔 둘게!`],
      sourceSurfaceId: sid,
      sourceResolved: resolvedMeta,
      ...sourceFields,
    };
  }
  if (action?.name === "show_day") {
    const lbl = String(action.context?.label || "오늘");
    return {
      ok: true,
      messageId: Date.now(),
      reply: `${lbl} 기운은 차분히 흐름을 타기 좋은 날이야.`,
      replyParts: [`${lbl} 기운은 차분히 흐름을 타기 좋은 날이야.`],
      sourceSurfaceId: sid,
      sourceResolved: resolvedMeta,
      ...sourceFields,
    };
  }
  return {
    ok: true,
    messageId: Date.now(),
    reply: "응, 바로 챙겨 뒀어.",
    replyParts: ["응, 바로 챙겨 뒀어."],
    sourceSurfaceId: sid,
    sourceResolved: resolvedMeta,
    ...sourceFields,
  };
}
