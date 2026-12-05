"use client";

import React, { useEffect, useRef } from "react";

const DOW = ["일", "월", "화", "수", "목", "금", "토"];

export interface DayCell {
  date: string; // YYYY-MM-DD
  status?: "none" | "under" | "in" | "over";
  waterDone?: boolean;
}

/** Horizontal day picker. Dots show the meal status the server computed for that day. */
export function DateStrip({
  days,
  selected,
  today,
  onSelect,
}: {
  days: DayCell[];
  selected: string;
  today: string;
  onSelect: (date: string) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>(".is-selected");
    el?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [selected]);
  return (
    <div className="rs-datestrip" ref={ref} role="tablist" aria-label="날짜">
      {days.map((d) => {
        const dt = new Date(`${d.date}T00:00:00+09:00`);
        const k = new Date(dt.getTime() + 9 * 3600_000);
        const isToday = d.date === today;
        return (
          <button
            key={d.date}
            type="button"
            role="tab"
            aria-selected={d.date === selected}
            className={`rs-day ${d.date === selected ? "is-selected" : ""} ${isToday ? "is-today" : ""}`}
            onClick={() => onSelect(d.date)}
          >
            <span className="rs-day__dow">{isToday ? "오늘" : DOW[k.getUTCDay()]}</span>
            <span className="rs-day__num">{k.getUTCDate()}</span>
            <span className={`rs-day__dot rs-day__dot--${d.status ?? "none"}`} aria-hidden />
          </button>
        );
      })}
    </div>
  );
}
