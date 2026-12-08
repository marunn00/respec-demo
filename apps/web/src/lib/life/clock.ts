/**
 * Server-wide clock for the life engine (spec §10.1 "시간 앞당기기").
 * A dev override is a fixed starting instant that keeps ticking from when it was set,
 * so the demo can jump to 13:30 and the world keeps moving from there.
 * Every daily counter, cap and quiet-hour check reads this clock and Asia/Seoul dates.
 */

interface DevClockState {
  overrideAt: number | null; // ms epoch the clock was set to
  setAtReal: number; // real ms epoch when it was set
}

const g = globalThis as unknown as { __respecDevClock?: DevClockState };

function state(): DevClockState {
  if (!g.__respecDevClock) g.__respecDevClock = { overrideAt: null, setAtReal: 0 };
  return g.__respecDevClock;
}

export function isDevClockEnabled(): boolean {
  return process.env.DEV_CLOCK === "1";
}

/** Current time, honouring a dev-clock override. */
export function now(): Date {
  const s = state();
  if (s.overrideAt === null) return new Date();
  return new Date(s.overrideAt + (Date.now() - s.setAtReal));
}

/** Sets (Date) or clears (null) the dev-clock override. Callers gate on isDevClockEnabled(). */
export function setDevClock(at: Date | null): void {
  const s = state();
  if (at === null) {
    s.overrideAt = null;
    s.setAtReal = 0;
    return;
  }
  s.overrideAt = at.getTime();
  s.setAtReal = Date.now();
}

export function isDevClockOverridden(): boolean {
  return state().overrideAt !== null;
}

const KST_OFFSET_MS = 9 * 3600_000;

/** "YYYY-MM-DD" in Asia/Seoul. */
export function kstDateKey(d: Date): string {
  return new Date(d.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Hour and minute in Asia/Seoul. */
export function kstTime(d: Date): { hour: number; minute: number; minutes: number } {
  const k = new Date(d.getTime() + KST_OFFSET_MS);
  const hour = k.getUTCHours();
  const minute = k.getUTCMinutes();
  return { hour, minute, minutes: hour * 60 + minute };
}

/** "HH:MM" in Asia/Seoul. */
export function kstHHMM(d: Date): string {
  const { hour, minute } = kstTime(d);
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** The instant of a KST wall-clock time on a KST date. */
export function kstInstant(dateKey: string, hhmm: string): Date {
  return new Date(`${dateKey}T${hhmm}:00+09:00`);
}

export function shiftKstDate(dateKey: string, days: number): string {
  const d = new Date(`${dateKey}T12:00:00+09:00`);
  d.setUTCDate(d.getUTCDate() + days);
  return kstDateKey(d);
}

/** Quiet hours: 23:00–07:00 KST, no push (in-app only). */
export function isQuietHours(d: Date): boolean {
  const { hour } = kstTime(d);
  return hour >= 23 || hour < 7;
}
