"use client";

import React from "react";
import { useGame } from "./GameProvider";
import { SEASON_LABELS } from "./gameModel";
import s from "./game.module.css";

/** Calm solar-term pill placed beside WeatherChip in mobile HomeHeader & desktop HomePanel. */
export function SeasonBadge({ compact = false }: { compact?: boolean }) {
  const { season, openCollection } = useGame();
  if (!season) return null;

  const text = compact ? season.solarTerm.name : `${SEASON_LABELS[season.season]} · ${season.solarTerm.name}`;
  const holidayLabel = season.holiday?.name;

  return (
    <button
      type="button"
      className={s.seasonPill}
      onClick={() => openCollection("seasonal")}
      aria-label={`절기 ${season.solarTerm.name}${holidayLabel ? ` · ${holidayLabel}` : ""} · 도감 열기`}
      title={holidayLabel ?? `다음 절기 · ${season.nextSolarTerm.name} D-${season.nextSolarTerm.daysLeft}`}
      data-interactive
    >
      {season.festivalId ? <span className={s.seasonDot} aria-hidden /> : null}
      <span>{holidayLabel && !compact ? `${season.solarTerm.name} · ${holidayLabel}` : text}</span>
    </button>
  );
}
