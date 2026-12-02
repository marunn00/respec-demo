import type { PlacedBlock } from "./timetableSolver";

export interface StudyCalendarEvent {
  uid: string;
  summary: string;
  description?: string;
  /** YYYY-MM-DD */
  date: string;
  startMin: number;
  endMin: number;
  rrule?: string;
}

const BYDAY = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;

function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function fmtMin(date: string, min: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, min));
  const hh = String(Math.floor(clamped / 60)).padStart(2, "0");
  const mm = String(clamped % 60).padStart(2, "0");
  return `${date.replace(/-/g, "")}T${hh}${mm}00`;
}

/**
 * Exports recommended study blocks or tasks to RFC 5545 .ics format.
 */
export function buildStudyScheduleIcs(
  events: readonly StudyCalendarEvent[],
  opts?: { calendarName?: string; dtStamp?: Date }
): string {
  const calName = opts?.calendarName ?? "re:spec 학습 일정";
  const stamp = (opts?.dtStamp ?? new Date())
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//re:spec//StudySchedule 2.0//KO",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${escapeText(calName)}`,
    "X-WR-TIMEZONE:Asia/Seoul",
  ];

  for (const ev of events) {
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${escapeText(ev.uid)}@respec.local`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`DTSTART;TZID=Asia/Seoul:${fmtMin(ev.date, ev.startMin)}`);
    lines.push(`DTEND;TZID=Asia/Seoul:${fmtMin(ev.date, ev.endMin)}`);
    if (ev.rrule) lines.push(`RRULE:${ev.rrule}`);
    lines.push(`SUMMARY:${escapeText(ev.summary)}`);
    if (ev.description) lines.push(`DESCRIPTION:${escapeText(ev.description)}`);
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

export function placedBlocksToIcsEvents(
  blocks: readonly PlacedBlock[],
  weekAnchorDate: string
): StudyCalendarEvent[] {
  return blocks.map((b, idx) => ({
    uid: `study-block-${b.day}-${b.startMin}-${idx}`,
    summary: `[학습] ${b.subject}`,
    description: "re:spec 일정 캐릭터가 추천한 집중 학습 블록입니다.",
    date: weekAnchorDate,
    startMin: b.startMin,
    endMin: b.endMin,
    rrule: `FREQ=WEEKLY;BYDAY=${BYDAY[b.day] ?? "MO"}`,
  }));
}
