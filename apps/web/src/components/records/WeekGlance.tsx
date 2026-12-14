"use client";

import React from "react";

const DOW = ["일", "월", "화", "수", "목", "금", "토"];
const STATUS_LABEL: Record<string, string> = { none: "기록 없음", under: "조금 적게", in: "알맞게", over: "넉넉하게" };

/** 기록 › this week at a glance: one column per day, meal status as a coloured block, water as a drop. */
export function WeekGlance({
  week,
  today,
  selected,
  onSelect,
}: {
  week: { date: string; status: "none" | "under" | "in" | "over"; waterDone: boolean }[];
  today: string;
  selected: string;
  onSelect: (date: string) => void;
}) {
  const days = week.slice(-7);
  if (!days.length) return null;
  const inCount = days.filter((d) => d.status === "in").length;
  const waterCount = days.filter((d) => d.waterDone).length;
  return (
    <section className="rs-week" aria-label="이번 주 한눈에">
      <div className="rs-week__head">
        <h2>최근 7일</h2>
        <p>
          알맞게 먹은 날 <strong>{inCount}</strong> · 물 다 마신 날 <strong>{waterCount}</strong>
        </p>
      </div>
      <div className="rs-week__cols">
        {days.map((d) => {
          const k = new Date(`${d.date}T00:00:00+09:00`);
          const dow = DOW[new Date(k.getTime() + 9 * 3600_000).getUTCDay()];
          return (
            <button
              key={d.date}
              type="button"
              className={`rs-week__day ${d.date === selected ? "is-selected" : ""}`}
              onClick={() => onSelect(d.date)}
              aria-label={`${Number(d.date.slice(5, 7))}월 ${Number(d.date.slice(8, 10))}일 ${STATUS_LABEL[d.status]}${d.waterDone ? ", 물 다 마심" : ""}`}
            >
              <span className={`rs-week__bar is-${d.status}`} />
              <i className={`rs-week__drop ${d.waterDone ? "is-full" : ""}`} aria-hidden />
              <span className="rs-week__dow">{d.date === today ? "오늘" : dow}</span>
            </button>
          );
        })}
      </div>
      <div className="rs-week__legend" aria-hidden>
        <span><i className="is-in" />알맞게</span>
        <span><i className="is-under" />조금 적게</span>
        <span><i className="is-over" />넉넉하게</span>
        <span><i className="is-drop" />물 목표</span>
      </div>
    </section>
  );
}
