"use client";

import React from "react";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { Icon } from "@/components/shell/Icon";
import { weatherChip } from "./weatherModel";

/** Real weather chip next to the date/time ("rain icon 9°"). Hidden until weather exists. */
export function WeatherChip({ className }: { className?: string }) {
  const { weather } = useSession();
  const sheets = useSheets();
  const chip = weatherChip(weather?.now);
  if (!chip) return null;
  return (
    <button
      type="button"
      className={`rs-wx-chip ${className ?? ""}`}
      onClick={() => sheets.openWeather()}
      aria-label={`날씨: ${chip.label}. 자세히 보기`}
      data-interactive
    >
      <Icon name={chip.icon} size={17} stroke={2} />
      <span>{chip.temp}</span>
    </button>
  );
}
