"use client";

import React from "react";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { Icon } from "@/components/shell/Icon";
import { CONDITION_LABEL, conditionIcon, dailyRows, tempLabel } from "./weatherModel";

/** Records tab "오늘 날씨" row; hidden until weather exists. */
export function WeatherRow() {
  const { weather, now } = useSession();
  const sheets = useSheets();
  const w = weather?.now;
  if (!w) return null;
  const today = dailyRows(weather?.forecast, now)[0];
  return (
    <button type="button" className="rs-wx-row" onClick={() => sheets.openWeather()}>
      <Icon name={conditionIcon(w.condition, w.isDay)} size={28} stroke={1.7} />
      <span className="rs-wx-row__text">
        <strong>
          오늘 날씨 · {w.locationName} {tempLabel(w.temperatureC)}
        </strong>
        <small>
          {CONDITION_LABEL[w.condition]}
          {today ? ` · ${today.min} / ${today.max} · 비 ${today.rain}%` : ""}
          {w.airGrade ? ` · 미세먼지 ${w.airGrade}` : ""}
        </small>
      </span>
      <Icon name="chevron" size={16} className="rs-row__chev" />
    </button>
  );
}
