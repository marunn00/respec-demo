import { kstInstant, shiftKstDate } from "../life/clock";

export type IcsEvent = {
  uid: string;
  recurrenceId: string | null;
  summary: string;
  categories: string[];
  dueAt: Date;
  allDay: boolean;
};

type Prop = { params: Record<string, string>; value: string };

const KST = "Asia/Seoul";

function unescapeText(v: string): string {
  return v.replace(/\\([nN,;\\])/g, (_, c: string) => (c === "n" || c === "N" ? "\n" : c));
}

function parseLine(line: string): { name: string; prop: Prop } | null {
  let inQuote = false;
  let colon = -1;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') inQuote = !inQuote;
    else if (ch === ":" && !inQuote) {
      colon = i;
      break;
    }
  }
  if (colon < 1) return null;
  const head = line.slice(0, colon).split(";");
  const params: Record<string, string> = {};
  for (const p of head.slice(1)) {
    const eq = p.indexOf("=");
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { name: head[0].toUpperCase(), prop: { params, value: line.slice(colon + 1) } };
}

function tzOffsetMs(tz: string, ms: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(new Date(ms));
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second")) - Math.floor(ms / 1000) * 1000;
}

function zonedToInstant(wallUtcMs: number, tz: string): Date {
  let zone = tz;
  try {
    tzOffsetMs(zone, wallUtcMs);
  } catch {
    zone = KST;
  }
  const first = wallUtcMs - tzOffsetMs(zone, wallUtcMs);
  return new Date(wallUtcMs - tzOffsetMs(zone, first));
}

/** Parses an iCalendar date/date-time; floating or unknown-zone times are read as KST. */
export function parseIcsDate(prop: Prop): { at: Date; allDay: boolean } | null {
  const v = prop.value.trim();
  const date = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (date) {
    return { at: kstInstant(`${date[1]}-${date[2]}-${date[3]}`, "00:00"), allDay: true };
  }
  const dt = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(v);
  if (!dt) return null;
  const wall = Date.UTC(+dt[1], +dt[2] - 1, +dt[3], +dt[4], +dt[5], +dt[6]);
  if (dt[7] === "Z") return { at: new Date(wall), allDay: false };
  return { at: zonedToInstant(wall, prop.params.TZID ?? KST), allDay: false };
}

function dayKey(d: Date): string {
  return new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

/** VEVENT/VTODO → deadline. All-day entries are due at 23:59 KST on their last day. */
export function parseIcs(text: string): IcsEvent[] {
  const lines = text.replace(/^\uFEFF/, "").replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const events: IcsEvent[] = [];
  let kind: "VEVENT" | "VTODO" | null = null;
  let props = new Map<string, Prop>();
  let categories: string[] = [];

  for (const line of lines) {
    const upper = line.trim().toUpperCase();
    if (upper === "BEGIN:VEVENT" || upper === "BEGIN:VTODO") {
      kind = upper.slice(6) as "VEVENT" | "VTODO";
      props = new Map();
      categories = [];
      continue;
    }
    if (kind && upper === `END:${kind}`) {
      const ev = buildEvent(kind, props, categories);
      if (ev) events.push(ev);
      kind = null;
      continue;
    }
    if (!kind) continue;
    const parsed = parseLine(line);
    if (!parsed) continue;
    if (parsed.name === "CATEGORIES") {
      categories.push(...parsed.prop.value.split(",").map((c) => unescapeText(c).trim()).filter(Boolean));
    } else if (!props.has(parsed.name)) {
      props.set(parsed.name, parsed.prop);
    }
  }
  return events;
}

function buildEvent(kind: "VEVENT" | "VTODO", props: Map<string, Prop>, categories: string[]): IcsEvent | null {
  const uid = props.get("UID")?.value.trim();
  if (!uid) return null;
  if (props.get("STATUS")?.value.trim().toUpperCase() === "CANCELLED") return null;
  const endProp = props.get(kind === "VTODO" ? "DUE" : "DTEND");
  const end = endProp ? parseIcsDate(endProp) : null;
  const startProp = props.get("DTSTART");
  const start = startProp ? parseIcsDate(startProp) : null;
  const picked = end ?? start;
  if (!picked) return null;

  let dueAt = picked.at;
  if (picked.allDay) {
    const lastDay = end && start && end.at.getTime() > start.at.getTime() && kind === "VEVENT"
      ? shiftKstDate(dayKey(end.at), -1)
      : dayKey(picked.at);
    dueAt = kstInstant(lastDay, "23:59");
  }
  const summary = unescapeText(props.get("SUMMARY")?.value ?? "").trim() || "(제목 없음)";
  const recurrenceId = props.get("RECURRENCE-ID")?.value.trim() || null;
  return { uid, recurrenceId, summary, categories, dueAt, allDay: picked.allDay };
}

/** Course label: first category, else a leading [bracketed] part of the title. */
export function courseOf(ev: IcsEvent): string | null {
  const cat = ev.categories[0]?.trim();
  if (cat) return cat.slice(0, 40);
  const m = /^\s*[[【]([^\]】]{1,40})[\]】]/.exec(ev.summary);
  return m ? m[1].trim() : null;
}
