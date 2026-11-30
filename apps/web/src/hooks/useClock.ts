"use client";

import { useEffect, useMemo, useState } from "react";
import type { TimePeriod } from "@/lib/types";
import { resolveLightingState, type LightingState } from "@/scene/clock";

export type TimeOverrideMode = TimePeriod | "realtime";

export const TIME_OVERRIDE_OPTIONS: {
  key: TimeOverrideMode;
  label: string;
}[] = [
  { key: "realtime", label: "실시간" },
  { key: "morning", label: "아침" },
  { key: "day", label: "낮" },
  { key: "sunset", label: "노을" },
  { key: "night", label: "밤" },
];

const PERIOD_LABELS_KO: Record<TimePeriod, string> = {
  morning: "아침",
  day: "낮",
  sunset: "노을",
  night: "밤",
};

function formatClockHhMm(date: Date): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function nextTimeOverrideCycle(
  current: TimeOverrideMode
): TimeOverrideMode {
  const idx = TIME_OVERRIDE_OPTIONS.findIndex((opt) => opt.key === current);
  const nextIdx = (idx + 1) % TIME_OVERRIDE_OPTIONS.length;
  return TIME_OVERRIDE_OPTIONS[nextIdx].key;
}

const SSR_FALLBACK_DATE = new Date(2026, 0, 1, 12, 0, 0);

export function useClock() {
  const [now, setNow] = useState<Date | null>(null);
  const [timeOverride, setTimeOverride] =
    useState<TimeOverrideMode>("realtime");

  useEffect(() => {
    setNow(new Date());
    const id = window.setInterval(() => {
      setNow(new Date());
    }, 10_000);
    return () => window.clearInterval(id);
  }, []);

  const effectiveNow = now ?? SSR_FALLBACK_DATE;

  const lighting: LightingState = useMemo(
    () => resolveLightingState(effectiveNow, timeOverride),
    [effectiveNow, timeOverride]
  );

  const clockText = useMemo(
    () => (now ? formatClockHhMm(now) : "--:--"),
    [now]
  );
  const periodLabel = PERIOD_LABELS_KO[lighting.period];

  const cycleTimeOverride = () => {
    setTimeOverride((prev) => nextTimeOverrideCycle(prev));
  };

  return {
    now: effectiveNow,
    timeOverride,
    setTimeOverride,
    cycleTimeOverride,
    lighting,
    clockText,
    periodLabel,
  };
}
