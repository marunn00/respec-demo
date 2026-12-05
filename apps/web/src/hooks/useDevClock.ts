"use client";

import { useSession } from "@/components/shell/AppSession";

export const DEV_CLOCK_PRESETS: { label: string; hhmm: string }[] = [
  { label: "아침 8시", hhmm: "08:00" },
  { label: "점심 13:30", hhmm: "13:30" },
  { label: "오후 3시", hhmm: "15:00" },
  { label: "밤 9시", hhmm: "21:00" },
];

/** ISO for today's date (KST) at hh:mm KST. */
export function kstTodayAt(hhmm: string, base = new Date()): string {
  const [h, m] = hhmm.split(":").map(Number);
  const kst = new Date(base.getTime() + 9 * 3600_000);
  const utc = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate(), h - 9, m);
  return new Date(utc).toISOString();
}

export function useDevClock() {
  const { devClock, setClock, now } = useSession();
  return { clock: devClock, enabled: devClock.enabled, now, setClock };
}
