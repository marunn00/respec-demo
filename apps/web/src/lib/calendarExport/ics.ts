import { kstDateKey, kstHHMM, shiftKstDate } from "../life/clock";

export type ExportEvent =
  | { uid: string; stamp: Date; summary: string; allDayDate: string }
  | { uid: string; stamp: Date; summary: string; start: Date; end: Date };

export function escapeIcsText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** RFC 5545 §3.1: lines over 75 octets are folded with CRLF + space, never inside a UTF-8 sequence. */
export function foldIcsLine(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let cur = "";
  let curBytes = 0;
  let limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (curBytes + n > limit) {
      parts.push(cur);
      cur = "";
      curBytes = 0;
      limit = 74;
    }
    cur += ch;
    curBytes += n;
  }
  parts.push(cur);
  return parts.join("\r\n ");
}

function utcStamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export function buildCalendar(events: ExportEvent[]): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//respec//calendar//KO", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:respec 마감", "X-WR-TIMEZONE:Asia/Seoul"];
  for (const e of events) {
    lines.push("BEGIN:VEVENT", `UID:${e.uid}`, `DTSTAMP:${utcStamp(e.stamp)}`);
    if ("allDayDate" in e) {
      lines.push(`DTSTART;VALUE=DATE:${e.allDayDate.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${shiftKstDate(e.allDayDate, 1).replace(/-/g, "")}`);
    } else {
      lines.push(`DTSTART:${utcStamp(e.start)}`, `DTEND:${utcStamp(e.end)}`);
    }
    lines.push(`SUMMARY:${escapeIcsText(e.summary)}`, "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}

/** Deadlines stored at 23:59 KST mean "that day" (all-day); anything else is a timed due. */
export function deadlineEvent(t: { id: number; title: string; dueDate: Date; updatedAt: Date }): ExportEvent {
  const base = { uid: `deadline-${t.id}@respec`, stamp: t.updatedAt, summary: `마감: ${t.title}` };
  if (kstHHMM(t.dueDate) === "23:59") return { ...base, allDayDate: kstDateKey(t.dueDate) };
  return { ...base, start: t.dueDate, end: new Date(t.dueDate.getTime() + 30 * 60_000) };
}
