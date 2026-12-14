import { keepVerbatimCandidates } from "../../../../packages/pet-workframe/src/index.mjs";
import { PLAN_TUNING } from "./tuning.mjs";
import { addDays, weekdayOf } from "./holidays-kr.mjs";

const DAY_MIN = 24 * 60;
const WEEKDAY_CHAR = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 };

function clampMin(n) {
  return Math.max(0, Math.min(DAY_MIN, n));
}

function hmToMin(h, m) {
  return Number(h) * 60 + Number(m);
}

function kindFromTitle(title) {
  if (/학교|수업|교시|강의/.test(title)) return "school";
  if (/학원/.test(title)) return "academy";
  return "fixed";
}

function pushCandidate(list, candidate) {
  if (!candidate?.quoteSpan || !candidate.title) return;
  list.push(candidate);
}

function parseScheduleLines(rawText, out) {
  const re = /([월화수목금토일]{1,7})\s+(\d{1,2}):(\d{2})\s*[-~]\s*(\d{1,2}):(\d{2})\s+([^\n]+)/g;
  for (const match of rawText.matchAll(re)) {
    const [quoteSpan, days, sh, sm, eh, em, titleRaw] = match;
    const title = titleRaw.trim();
    const startMin = hmToMin(sh, sm);
    const endMin = hmToMin(eh, em);
    if (!(endMin > startMin) || startMin >= DAY_MIN || endMin > DAY_MIN) continue;
    const kind = kindFromTitle(title);
    const buffer = kind === "academy" ? PLAN_TUNING.TRAVEL_BUFFER_MIN : 0;
    for (const ch of days) {
      const weekday = WEEKDAY_CHAR[ch];
      if (weekday === undefined) continue;
      pushCandidate(out, {
        sourceType: "timetable",
        kind,
        title,
        quoteSpan,
        weekday,
        startMin,
        endMin,
        dueAt: null,
        bufferBeforeMin: buffer,
        bufferAfterMin: buffer,
      });
    }
  }
}

function parseDeadlines(rawText, referenceDate, out) {
  const re = /([월화수목금토일])요일\s*(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분)?\s*까지\s*([^\n]+)/g;
  const ref = String(referenceDate).slice(0, 10);
  for (const match of rawText.matchAll(re)) {
    const [quoteSpan, dayCh, hour, minute, titleRaw] = match;
    const title = titleRaw.trim();
    const weekday = WEEKDAY_CHAR[dayCh];
    if (weekday === undefined || !title) continue;
    const delta = (weekday - weekdayOf(ref) + 7) % 7;
    const dueDate = addDays(ref, delta);
    const hh = String(hour).padStart(2, "0");
    const mm = String(minute ?? 0).padStart(2, "0");
    pushCandidate(out, {
      sourceType: "deadline",
      kind: null,
      title,
      quoteSpan,
      weekday: null,
      startMin: null,
      endMin: null,
      dueAt: `${dueDate}T${hh}:${mm}`,
      bufferBeforeMin: 0,
      bufferAfterMin: 0,
    });
  }
}

function parseIcs(rawText, out) {
  const re = /BEGIN:VEVENT[\s\S]*?END:VEVENT/g;
  for (const match of rawText.matchAll(re)) {
    const quoteSpan = match[0];
    const summary = quoteSpan.match(/SUMMARY:(.+)/);
    const start = quoteSpan.match(/DTSTART(?:;[^:]+)?:(\d{8})(?:T(\d{6}))?/);
    if (!summary || !start) continue;
    const title = summary[1].trim();
    const y = start[1].slice(0, 4);
    const mo = start[1].slice(4, 6);
    const d = start[1].slice(6, 8);
    const dateStr = `${y}-${mo}-${d}`;
    let startMin = null;
    let endMin = null;
    let dueAt = dateStr;
    if (start[2]) {
      startMin = hmToMin(start[2].slice(0, 2), start[2].slice(2, 4));
      const end = quoteSpan.match(/DTEND(?:;[^:]+)?:(\d{8})T(\d{6})/);
      if (end) endMin = hmToMin(end[2].slice(0, 2), end[2].slice(2, 4));
      dueAt = `${dateStr}T${start[2].slice(0, 2)}:${start[2].slice(2, 4)}`;
    }
    const kind = startMin !== null && endMin !== null ? kindFromTitle(title) : null;
    pushCandidate(out, {
      sourceType: "ics",
      kind,
      title,
      quoteSpan,
      weekday: startMin !== null ? weekdayOf(dateStr) : null,
      startMin,
      endMin,
      dueAt,
      bufferBeforeMin: kind === "academy" ? PLAN_TUNING.TRAVEL_BUFFER_MIN : 0,
      bufferAfterMin: kind === "academy" ? PLAN_TUNING.TRAVEL_BUFFER_MIN : 0,
    });
  }
}

export function parseSmartCapture(rawText, referenceDate) {
  const source = String(rawText ?? "");
  const draft = [];
  parseScheduleLines(source, draft);
  parseDeadlines(source, referenceDate, draft);
  parseIcs(source, draft);
  const kept = keepVerbatimCandidates(source, draft);
  return {
    items: kept,
    rejected: draft.length - kept.length,
  };
}

function mergeIntervals(intervals) {
  const sorted = intervals
    .filter((iv) => iv.endMin > iv.startMin)
    .map((iv) => ({ startMin: clampMin(iv.startMin), endMin: clampMin(iv.endMin) }))
    .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  const out = [];
  for (const iv of sorted) {
    const last = out[out.length - 1];
    if (!last || iv.startMin > last.endMin) out.push({ ...iv });
    else last.endMin = Math.max(last.endMin, iv.endMin);
  }
  return out;
}

function sliceGap(startMin, endMin) {
  const slots = [];
  let cursor = startMin;
  while (endMin - cursor >= PLAN_TUNING.MICRO_MIN) {
    const len = endMin - cursor;
    if (len >= PLAN_TUNING.FOCUS_MIN) {
      let take = Math.min(PLAN_TUNING.FOCUS_MAX, len);
      const rest = len - take;
      if (rest > 0 && rest < PLAN_TUNING.MICRO_MIN && len <= PLAN_TUNING.FOCUS_MAX) take = len;
      slots.push({ startMin: cursor, endMin: cursor + take, minutes: take, kind: "focus" });
      cursor += take;
      continue;
    }
    if (len <= PLAN_TUNING.MICRO_MAX) {
      slots.push({ startMin: cursor, endMin: endMin, minutes: len, kind: "micro" });
      break;
    }
    break;
  }
  return slots;
}

export function lockedIntervals({ classBlocks = [], sleepStartMin, sleepEndMin, isVacation = false }) {
  const locked = [];
  const sleepStart = sleepStartMin ?? PLAN_TUNING.SLEEP_START_MIN;
  const sleepEnd = sleepEndMin ?? PLAN_TUNING.SLEEP_END_MIN;
  if (sleepStart === sleepEnd) {
    // 수면 창이 없으면 잠그지 않는다.
  } else if (sleepStart < sleepEnd) {
    locked.push({ startMin: sleepStart, endMin: sleepEnd });
  } else {
    locked.push({ startMin: 0, endMin: sleepEnd });
    locked.push({ startMin: sleepStart, endMin: DAY_MIN });
  }
  for (const block of classBlocks) {
    if (block.locked === 0 || block.locked === false) continue;
    if (isVacation && block.kind === "school") continue;
    const before = Number(block.bufferBeforeMin ?? (block.kind === "academy" ? PLAN_TUNING.TRAVEL_BUFFER_MIN : 0));
    const after = Number(block.bufferAfterMin ?? (block.kind === "academy" ? PLAN_TUNING.TRAVEL_BUFFER_MIN : 0));
    locked.push({
      startMin: Number(block.startMin) - before,
      endMin: Number(block.endMin) + after,
    });
  }
  return mergeIntervals(locked);
}

export function solveFreeSlots({ dateStr, weekday, classBlocks = [], sleepStartMin, sleepEndMin, isVacation = false }) {
  const dayBlocks = classBlocks.filter((block) => Number(block.weekday) === Number(weekday));
  const locked = lockedIntervals({ classBlocks: dayBlocks, sleepStartMin, sleepEndMin, isVacation });
  const free = [];
  let cursor = 0;
  for (const iv of locked) {
    if (iv.startMin > cursor) free.push(...sliceGap(cursor, iv.startMin));
    cursor = Math.max(cursor, iv.endMin);
  }
  if (cursor < DAY_MIN) free.push(...sliceGap(cursor, DAY_MIN));
  return { dateStr, weekday, locked, free };
}

export function exportBusyFreeSlots(input) {
  const { locked } = solveFreeSlots(input);
  const busy = locked.map((iv) => ({ startMin: iv.startMin, endMin: iv.endMin, status: "busy" }));
  const free = [];
  let cursor = 0;
  for (const iv of locked) {
    if (iv.startMin > cursor) free.push({ startMin: cursor, endMin: iv.startMin, status: "free" });
    cursor = iv.endMin;
  }
  if (cursor < DAY_MIN) free.push({ startMin: cursor, endMin: DAY_MIN, status: "free" });
  return [...busy, ...free].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
}

function icsEscape(value) {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function stamp(dateStr, minutes) {
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  return `${dateStr.replace(/-/g, "")}T${hh}${mm}00`;
}

function foldLine(line) {
  const bytes = Buffer.from(line);
  if (bytes.length <= 73) return line;
  const parts = [];
  let offset = 0;
  let width = 73;
  while (offset < bytes.length) {
    let end = Math.min(bytes.length, offset + width);
    while (end > offset && (bytes[end] & 0xc0) === 0x80) end -= 1;
    parts.push(bytes.slice(offset, end).toString("utf8"));
    offset = end;
    width = 72;
  }
  return parts.map((part, i) => (i === 0 ? part : ` ${part}`)).join("\r\n");
}

export function generateScheduleIcs({ blocks = [], deadlines = [], petName = "하루" } = {}) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//respec//plan-pet//KO",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(`${petName} 공부 일정`)}`,
  ];
  blocks.forEach((block, index) => {
    const dateStr = String(block.date).slice(0, 10);
    const summary = block.subject || block.title || "공부 블록";
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:plan-${dateStr}-${block.startMin}-${index}@plan-pet.local`);
    lines.push(`DTSTAMP:${stamp(dateStr, block.startMin)}`);
    lines.push(`DTSTART;TZID=Asia/Seoul:${stamp(dateStr, block.startMin)}`);
    lines.push(`DTEND;TZID=Asia/Seoul:${stamp(dateStr, block.endMin ?? block.startMin + block.plannedMin)}`);
    lines.push(`SUMMARY:${icsEscape(summary)}`);
    lines.push("END:VEVENT");
  });
  deadlines.forEach((item, index) => {
    const due = String(item.dueAt ?? "");
    const dateStr = due.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
    const hm = due.slice(11, 16);
    const startMin = /^\d{2}:\d{2}$/.test(hm) ? hmToMin(hm.slice(0, 2), hm.slice(3, 5)) : 9 * 60;
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:due-${dateStr}-${index}@plan-pet.local`);
    lines.push(`DTSTAMP:${stamp(dateStr, startMin)}`);
    lines.push(`DTSTART;TZID=Asia/Seoul:${stamp(dateStr, startMin)}`);
    lines.push(`DTEND;TZID=Asia/Seoul:${stamp(dateStr, Math.min(DAY_MIN, startMin + 30))}`);
    lines.push(`SUMMARY:${icsEscape(item.title || "마감")}`);
    lines.push("END:VEVENT");
  });
  lines.push("END:VCALENDAR");
  return `${lines.map(foldLine).join("\r\n")}\r\n`;
}
