"use client";

import React from "react";

function Arc({ r, pct, cls, stroke }: { r: number; pct: number; cls: string; stroke: number }) {
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, pct));
  return (
    <>
      <circle className="rs-ring__track" cx="60" cy="60" r={r} strokeWidth={stroke} />
      <circle
        style={{ opacity: p > 0 ? 1 : 0 }}
        className={`rs-ring__arc ${cls}`}
        cx="60"
        cy="60"
        r={r}
        strokeWidth={stroke}
        strokeDasharray={`${c * p} ${c}`}
        transform="rotate(-90 60 60)"
      />
    </>
  );
}

/**
 * Outer ring = food toward the day's range (server targets), inner ring = water toward the goal.
 * When the profile hides kcal, the outer ring shows meals logged out of 3 instead.
 */
export function MealRing({
  showKcal,
  kcal,
  min,
  max,
  mealsLogged,
  waterMl,
  waterGoal,
  cupMl = 250,
  status,
}: {
  cupMl?: number;
  showKcal: boolean;
  kcal: number | null;
  min: number | null;
  max: number | null;
  mealsLogged: number;
  waterMl: number;
  waterGoal: number;
  status: "none" | "under" | "in" | "over";
}) {
  const foodPct = showKcal && kcal !== null && max ? kcal / max : Math.min(1, mealsLogged / 3);
  const waterPct = waterGoal ? waterMl / waterGoal : 0;
  const statusLabel = { none: "아직 기록 전", under: "조금 더 먹어도 돼요", in: "알맞게 먹고 있어요", over: "오늘은 넉넉했어요" }[status];
  return (
    <div className="rs-ring-card">
      <svg className="rs-ring" viewBox="0 0 120 120" role="img" aria-label={`식사 ${Math.round(foodPct * 100)}%, 물 ${Math.round(waterPct * 100)}%`}>
        <Arc r={52} pct={foodPct} cls={`is-food is-${status}`} stroke={11} />
        <Arc r={37} pct={waterPct} cls="is-water" stroke={9} />
      </svg>
      <div className="rs-ring-card__legend">
        <span className="rs-ring-card__status">{statusLabel}</span>
        <div className="rs-ring-card__row">
          <i className="is-food" />
          {showKcal && kcal !== null ? (
            <span>
              <strong>{Math.round(kcal).toLocaleString()}</strong>
              {min && max ? ` / ${min.toLocaleString()}~${max.toLocaleString()} kcal` : " kcal"}
            </span>
          ) : (
            <span>
              <strong>{mealsLogged}</strong> / 3끼
            </span>
          )}
        </div>
        <div className="rs-ring-card__row">
          <i className="is-water" />
          <span>
            <strong>{Math.floor(waterMl / Math.max(1, cupMl))}</strong> / {Math.max(1, Math.round(waterGoal / Math.max(1, cupMl)))}잔
            <small className="rs-ring-card__ml"> · {waterMl.toLocaleString()}mL</small>
          </span>
        </div>
      </div>
    </div>
  );
}
