"use client";

import React from "react";
import type { RadarAxisDto } from "@/lib/apiClient";
import { Icon } from "@/components/shell/Icon";
import { MEAL_STATUS_COPY } from "./mealModel";
import styles from "./mealSheet.module.css";

/** 6-axis daily nutrition radar rendered entirely with Sea-Glass CSS custom properties. */
export function TokenNutrientRadar({ axes }: { axes: RadarAxisDto[] }) {
  if (!axes || axes.length !== 6) return null;
  const W = 312;
  const H = 236;
  const cx = W / 2;
  const cy = 116;
  const R = 74;

  const pt = (i: number, pct: number) => {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 6;
    const r = (Math.min(150, Math.max(0, pct)) / 150) * R;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as const;
  };
  const poly = (pcts: number[]) => pcts.map((p, i) => pt(i, p).map((v) => v.toFixed(1)).join(",")).join(" ");
  const ring = (pct: number) => poly(axes.map(() => pct));
  const over = (a: RadarAxisDto) =>
    a.kind === "limit" ? a.pct > 100 : a.kind === "range" && a.band ? a.pct > a.band[1] : false;

  return (
    <figure className={styles.chartFigure}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="오늘 영양 균형 육각형 그래프">
        {[50, 100, 150].map((p) => (
          <polygon
            key={p}
            points={ring(p)}
            fill="none"
            stroke={p === 100 ? "var(--brand)" : "var(--line-2)"}
            strokeWidth={p === 100 ? 1.5 : 1}
            strokeDasharray={p === 100 ? "4 3" : undefined}
          />
        ))}
        {axes.map((_, i) => {
          const [x, y] = pt(i, 150);
          return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="var(--line-2)" strokeWidth={1} />;
        })}
        <polygon
          points={poly(axes.map((a) => a.pct))}
          fill="var(--meal-soft)"
          fillOpacity={0.78}
          stroke="var(--meal)"
          strokeWidth={2}
        />
        {axes.map((a, i) => {
          const [x, y] = pt(i, a.pct);
          return (
            <circle
              key={a.key}
              cx={x}
              cy={y}
              r={3.5}
              fill={over(a) ? "var(--danger)" : "var(--meal)"}
              stroke="var(--surface)"
              strokeWidth={1.2}
            />
          );
        })}
        {axes.map((a, i) => {
          const [x, y] = pt(i, 184);
          const anchor = Math.abs(x - cx) < 6 ? "middle" : x > cx ? "start" : "end";
          return (
            <text
              key={a.key}
              x={x}
              y={y}
              textAnchor={anchor}
              fontSize={11}
              fontWeight={650}
              fill={over(a) ? "var(--danger)" : "var(--ink)"}
            >
              <tspan x={x} dy={-2}>
                {a.label}
              </tspan>
              <tspan x={x} dy={13} fontSize={10} fontWeight={500} fill="var(--muted)">
                {a.value}
                {a.unit} · {a.pct}%
              </tspan>
            </text>
          );
        })}
      </svg>
      <figcaption className={styles.chartCaption}>
        점선 = 하루 권장 기준 · 붉은 점 = 상한을 넘긴 항목이에요
      </figcaption>
    </figure>
  );
}

/** 7-day meal & water status strip using semantic tokens. */
export function WeeklyMealBars({
  week,
}: {
  week: { date: string; status: "none" | "under" | "in" | "over"; waterDone: boolean }[];
}) {
  const toneVar: Record<"none" | "under" | "in" | "over", string> = {
    none: "var(--line-2)",
    under: "var(--water)",
    in: "var(--brand)",
    over: "var(--accent)",
  };
  const dowNames = ["일", "월", "화", "수", "목", "금", "토"];

  return (
    <div className={styles.weekBars} aria-label="최근 7일 식사 흐름">
      {week.map((d) => {
        const dow = dowNames[new Date(`${d.date}T12:00:00+09:00`).getUTCDay()];
        return (
          <div key={d.date} className={styles.weekCol} title={`${d.date} ${MEAL_STATUS_COPY[d.status]}`}>
            <span
              className={styles.weekBar}
              style={{
                background: toneVar[d.status],
                height: d.status === "none" ? 6 : 12,
              }}
            />
            <span className={styles.weekDay}>
              {dow}
              {d.waterDone ? (
                <span className={styles.weekWaterDot} aria-label="물 목표 달성">
                  <Icon name="water" size={10} stroke={2.4} />
                </span>
              ) : null}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Weight trend SVG chart rendered with Sea-Glass tokens (adult-only). */
export function TokenWeightChart({
  series,
}: {
  series: { date: string; kg: number | null; trend: number | null }[];
}) {
  const start = series.findIndex((s) => s.trend !== null);
  const s = start > 0 ? series.slice(start) : series;
  const vals = s.flatMap((x) => [x.kg, x.trend]).filter((v): v is number => v !== null);
  if (vals.length < 2) {
    return <p className={styles.mutedNote}>며칠 더 기록하면 체중 흐름 선이 그려져요.</p>;
  }
  const lo = Math.min(...vals) - 0.5;
  const hi = Math.max(...vals) + 0.5;
  const W = 312;
  const H = 128;
  const padL = 42;
  const padR = 12;
  const padT = 14;
  const padB = 18;
  const X = (i: number) => padL + (i / Math.max(1, s.length - 1)) * (W - padL - padR);
  const Y = (v: number) => H - padB - ((v - lo) / Math.max(0.1, hi - lo)) * (H - padT - padB);

  const path = s
    .map((x, i) =>
      x.trend === null ? "" : `${i && s[i - 1].trend !== null ? "L" : "M"}${X(i).toFixed(1)},${Y(x.trend).toFixed(1)}`
    )
    .join("");
  const mid = (lo + hi) / 2;

  return (
    <figure className={styles.chartFigure}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="체중 추세 그래프">
        {[hi, mid, lo].map((v, idx) => (
          <g key={idx}>
            <line
              x1={padL}
              y1={Y(v)}
              x2={W - padR}
              y2={Y(v)}
              stroke="var(--line)"
              strokeDasharray="3 3"
              strokeWidth={1}
            />
            <text x={padL - 6} y={Y(v) + 3.5} textAnchor="end" fontSize={10} fill="var(--muted)">
              {v.toFixed(1)}
            </text>
          </g>
        ))}
        {s.map((x, i) =>
          x.kg !== null ? (
            <circle key={x.date} cx={X(i)} cy={Y(x.kg)} r={3} fill="var(--muted)" fillOpacity={0.65} />
          ) : null
        )}
        <path d={path} fill="none" stroke="var(--brand)" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <figcaption className={styles.chartCaption}>초록 선 = 최근 평균 흐름 (kg)</figcaption>
    </figure>
  );
}
