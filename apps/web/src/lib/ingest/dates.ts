import { kstDateKey, kstInstant, shiftKstDate } from "../life/clock";

const WEEKDAY: Record<string, number> = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 };

const pad = (n: number) => String(n).padStart(2, "0");

function dowOf(dateKey: string): number {
  return new Date(`${dateKey}T12:00:00+09:00`).getUTCDay();
}

function validKey(y: number, m: number, d: number): string | null {
  const key = `${y}-${pad(m)}-${pad(d)}`;
  const probe = new Date(`${key}T12:00:00+09:00`);
  if (m < 1 || m > 12 || d < 1 || Number.isNaN(probe.getTime()) || kstDateKey(probe) !== key) return null;
  return key;
}

type Hit = { index: number; length: number; key: string };

function findDay(text: string, today: string): Hit | null {
  const todayDow = dowOf(today);
  const hits: Hit[] = [];
  const push = (m: RegExpExecArray | null, key: string | null) => {
    if (m && key) hits.push({ index: m.index, length: m[0].length, key });
  };

  const iso = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  push(iso, iso && validKey(+iso[1], +iso[2], +iso[3]));

  const md = /(\d{1,2})\s*월\s*(\d{1,2})\s*일|(?<![\d/])(\d{1,2})\/(\d{1,2})(?![\d/])/.exec(text);
  if (md) {
    const month = +(md[1] ?? md[3]);
    const day = +(md[2] ?? md[4]);
    const year = Number(today.slice(0, 4));
    let key = validKey(year, month, day);
    if (key && key < today) key = validKey(year + 1, month, day);
    push(md, key);
  }

  const rel = /내일\s*모레|모레|내일|오늘/.exec(text);
  if (rel) {
    const offset = rel[0] === "오늘" ? 0 : rel[0] === "내일" ? 1 : 2;
    push(rel, shiftKstDate(today, offset));
  }

  const wd = /(?:(이번|다음|다다음)\s*주\s*)?([일월화수목금토])요일/.exec(text);
  if (wd) {
    const target = WEEKDAY[wd[2]];
    if (wd[1]) {
      const weeks = wd[1] === "이번" ? 0 : wd[1] === "다음" ? 1 : 2;
      const monday = shiftKstDate(today, -((todayDow + 6) % 7));
      push(wd, shiftKstDate(monday, weeks * 7 + ((target + 6) % 7)));
    } else {
      push(wd, shiftKstDate(today, (target - todayDow + 7) % 7));
    }
  }

  hits.sort((a, b) => a.index - b.index);
  return hits[0] ?? null;
}

function findTime(text: string): { hour: number; minute: number } | null {
  const colon = /(오전|오후)?\s*(\d{1,2}):(\d{2})/.exec(text);
  const korean = /(오전|오후)?\s*(\d{1,2})\s*시(?!간)(?:\s*(\d{1,2})\s*분|\s*(반))?/.exec(text);
  const m = [colon && { m: colon, minute: +colon[3] }, korean && { m: korean, minute: korean[4] ? 30 : +(korean[3] ?? 0) }]
    .filter((x): x is { m: RegExpExecArray; minute: number } => !!x)
    .sort((a, b) => a.m.index - b.m.index)[0];
  if (!m) return null;
  const marker = m.m[1];
  let hour = +m.m[2];
  if (hour > 24 || m.minute > 59) return null;
  if (marker === "오후" && hour < 12) hour += 12;
  else if (marker === "오전" && hour === 12) hour = 0;
  else if (!marker && hour >= 1 && hour <= 6) hour += 12;
  if (hour === 24) hour = 23;
  return { hour, minute: m.minute };
}

/** "다음 주까지" style: a week is named but no weekday, so the date is left for the user. */
export function hasVagueWeek(text: string): boolean {
  return /(이번|다음|다다음)\s*주(?!\s*[일월화수목금토]요일|말)/.test(text);
}

/** Resolves the first date expression in `text` against `base`; the clock time defaults to 23:59 KST. */
export function resolveDueDate(text: string, base: Date): { dueAt: Date; match: string } | null {
  const day = findDay(text, kstDateKey(base));
  if (!day) return null;
  const time = findTime(text);
  const hhmm = time ? `${pad(time.hour)}:${pad(time.minute)}` : "23:59";
  return { dueAt: kstInstant(day.key, hhmm), match: text.slice(day.index, day.index + day.length) };
}
