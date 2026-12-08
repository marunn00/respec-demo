import { kstDateKey, kstTime } from "../life/clock";
import { parseIcsDate } from "../ingest/ics";

export interface TimetableBlock {
  weekday: number;
  startMin: number;
  endMin: number;
  subject: string;
  location: string | null;
}

export interface TimetableParse {
  blocks: TimetableBlock[];
  /** Source lines/events that could not be turned into a block. */
  rejected: string[];
}

const DAY_CHARS = "일월화수목금토";
const SUBJECT_MAX = 40;
const LOCATION_MAX = 40;

export function validateBlock(b: { weekday: number; startMin: number; endMin: number; subject: string; location?: string | null }): TimetableBlock | null {
  const subject = b.subject.trim().replace(/\s+/g, " ").slice(0, SUBJECT_MAX);
  const location = b.location?.trim().slice(0, LOCATION_MAX) || null;
  if (!subject) return null;
  if (!Number.isInteger(b.weekday) || b.weekday < 0 || b.weekday > 6) return null;
  if (!Number.isInteger(b.startMin) || !Number.isInteger(b.endMin)) return null;
  if (b.startMin < 0 || b.endMin > 24 * 60 || b.endMin <= b.startMin) return null;
  return { weekday: b.weekday, startMin: b.startMin, endMin: b.endMin, subject, location };
}

const LINE_RE = new RegExp(
  `^([${DAY_CHARS}](?:[\\s,/·]*[${DAY_CHARS}])*)요?일?\\s*(\\d{1,2}):(\\d{2})\\s*[~\\-–—〜]\\s*(\\d{1,2}):(\\d{2})\\s+(.+)$`
);
const TIME_RE = /^\d{1,2}:\d{2}\s*[~\-–—〜]\s*\d{1,2}:\d{2}$/;

function normalizeLine(raw: string): string {
  const line = raw.replace(/\t+/g, " ").trim();
  const parts = line.split(",").map(p => p.trim());
  if (parts.length >= 3 && TIME_RE.test(parts[1])) {
    return `${parts[0]} ${parts[1]} ${parts[2]}${parts[3] ? ` (${parts[3]})` : ""}`;
  }
  return line.replace(/\s+/g, " ");
}

/** Lines like "월수 13:00-14:15 운영체제 (공학관 301)" or CSV "월,09:00~10:30,자료구조,공학관 301". */
export function parseTimetableText(text: string): TimetableParse {
  const blocks: TimetableBlock[] = [];
  const rejected: string[] = [];
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const m = LINE_RE.exec(normalizeLine(raw));
    if (!m) {
      rejected.push(raw.trim().slice(0, 80));
      continue;
    }
    const days = [...new Set([...m[1]].filter(c => DAY_CHARS.includes(c)).map(c => DAY_CHARS.indexOf(c)))];
    let subject = m[6].trim();
    let location: string | null = null;
    const loc = /^(.*?)\s*[(（]([^()（）]+)[)）]\s*$/.exec(subject);
    if (loc) {
      subject = loc[1];
      location = loc[2];
    }
    const startMin = Number(m[2]) * 60 + Number(m[3]);
    const endMin = Number(m[4]) * 60 + Number(m[5]);
    const made = days.map(weekday => validateBlock({ weekday, startMin, endMin, subject, location }));
    if (made.some(b => b === null) || Number(m[3]) > 59 || Number(m[5]) > 59) {
      rejected.push(raw.trim().slice(0, 80));
      continue;
    }
    blocks.push(...(made as TimetableBlock[]));
  }
  return { blocks, rejected };
}

const BYDAY: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

function unescapeText(v: string): string {
  return v.replace(/\\([nN,;\\])/g, (_, c: string) => (c === "n" || c === "N" ? " " : c));
}

function propOf(body: string[], name: string): { params: Record<string, string>; value: string } | null {
  for (const line of body) {
    const m = new RegExp(`^${name}((?:;[^:]*)?):(.*)$`, "i").exec(line);
    if (!m) continue;
    const params: Record<string, string> = {};
    for (const p of m[1].split(";").filter(Boolean)) {
      const eq = p.indexOf("=");
      if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
    }
    return { params, value: m[2] };
  }
  return null;
}

/** Weekly (RRULE FREQ=WEEKLY) timed events → class blocks; one-off, all-day and overnight events are rejected. */
export function parseTimetableIcs(text: string): TimetableParse {
  const blocks: TimetableBlock[] = [];
  const rejected: string[] = [];
  const lines = text.replace(/^\uFEFF/, "").replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  let body: string[] | null = null;
  for (const line of lines) {
    const upper = line.trim().toUpperCase();
    if (upper === "BEGIN:VEVENT") {
      body = [];
      continue;
    }
    if (upper !== "END:VEVENT") {
      if (body) body.push(line);
      continue;
    }
    const ev = body ?? [];
    body = null;
    const summary = unescapeText(propOf(ev, "SUMMARY")?.value ?? "").trim();
    const label = summary || "(제목 없음)";
    const startProp = propOf(ev, "DTSTART");
    const endProp = propOf(ev, "DTEND");
    const rrule = propOf(ev, "RRULE")?.value.toUpperCase() ?? "";
    const start = startProp ? parseIcsDate(startProp) : null;
    const end = endProp ? parseIcsDate(endProp) : null;
    if (!summary || !start || !end || start.allDay || end.allDay || !/FREQ=WEEKLY/.test(rrule) || kstDateKey(start.at) !== kstDateKey(end.at)) {
      rejected.push(label.slice(0, 80));
      continue;
    }
    const byday = /BYDAY=([^;]+)/.exec(rrule)?.[1];
    const startWeekday = new Date(`${kstDateKey(start.at)}T12:00:00+09:00`).getUTCDay();
    const days = byday ? byday.split(",").map(d => BYDAY[d.replace(/^[+-]?\d+/, "")]) : [startWeekday];
    const location = unescapeText(propOf(ev, "LOCATION")?.value ?? "");
    const made = days.map(weekday => (weekday === undefined ? null : validateBlock({ weekday, startMin: kstTime(start.at).minutes, endMin: kstTime(end.at).minutes, subject: summary, location })));
    if (made.length === 0 || made.some(b => b === null)) {
      rejected.push(label.slice(0, 80));
      continue;
    }
    blocks.push(...(made as TimetableBlock[]));
  }
  return { blocks, rejected };
}
