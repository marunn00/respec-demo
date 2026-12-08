import { kstDateKey, kstInstant } from "../life/clock";

export type ChatLine = { at: Date; sender: string; text: string };

const pad = (n: number) => String(n).padStart(2, "0");

const DATE = String.raw`(\d{4})\s*(?:\.|년)\s*(\d{1,2})\s*(?:\.|월)\s*(\d{1,2})\s*(?:\.|일)?`;
const TIME = String.raw`(오전|오후)\s*(\d{1,2}):(\d{2})`;
const DATED_MESSAGE = new RegExp(String.raw`^${DATE}\s*${TIME}\s*,\s*(.+?)\s:\s(.*)$`);
const DATED_SYSTEM = new RegExp(String.raw`^${DATE}\s*${TIME}\s*[,:]`);
const DATE_SEPARATOR = new RegExp(String.raw`^[-\s]*${DATE}\s*(?:[일월화수목금토]요일)?[-\s]*$`);
const PC_MESSAGE = new RegExp(String.raw`^\[(.+?)\]\s*\[${TIME}\]\s?(.*)$`);

function instant(y: string, mo: string, d: string, marker: string, h: string, mi: string): Date {
  let hour = Number(h) % 12;
  if (marker === "오후") hour += 12;
  return kstInstant(`${y}-${pad(+mo)}-${pad(+d)}`, `${pad(hour)}:${mi}`);
}

/**
 * KakaoTalk export (.txt) → chat lines. Handles the mobile dotted form, the Korean-date form and
 * the PC form with date separator lines; unmatched lines continue the previous message.
 */
export function parseKakao(text: string, fallbackDate: Date): ChatLine[] {
  const out: ChatLine[] = [];
  let current: ChatLine | null = null;
  let separator: { y: string; mo: string; d: string } | null = null;
  const fallbackKey = kstDateKey(fallbackDate).split("-");

  for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = raw.trimEnd();

    const dated = DATED_MESSAGE.exec(line);
    if (dated) {
      current = { at: instant(dated[1], dated[2], dated[3], dated[4], dated[5], dated[6]), sender: dated[7].trim(), text: dated[8] };
      out.push(current);
      continue;
    }
    const pc = PC_MESSAGE.exec(line);
    if (pc) {
      const day = separator ?? { y: fallbackKey[0], mo: fallbackKey[1], d: fallbackKey[2] };
      current = { at: instant(day.y, day.mo, day.d, pc[2], pc[3], pc[4]), sender: pc[1].trim(), text: pc[5] };
      out.push(current);
      continue;
    }
    const sep = DATE_SEPARATOR.exec(line);
    if (sep) {
      separator = { y: sep[1], mo: sep[2], d: sep[3] };
      current = null;
      continue;
    }
    if (DATED_SYSTEM.test(line)) {
      current = null;
      continue;
    }
    if (current) current.text += `\n${line}`;
  }
  for (const m of out) m.text = m.text.trim();
  return out;
}
