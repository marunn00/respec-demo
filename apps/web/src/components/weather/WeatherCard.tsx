"use client";

import React from "react";
import { Icon } from "@/components/shell/Icon";
import { AIR_TONE, CONDITION_LABEL, conditionIcon, tempLabel, type WeatherCardData } from "./weatherModel";

/** Weather pet's chat card (persisted card kind "weather"). Numbers come from the server forecast only. */
export function WeatherCard({ data, onMore }: { data: WeatherCardData; onMore?: () => void }) {
  return (
    <article className={`rs-wx-card is-${data.condition}`}>
      <header className="rs-wx-card__head">
        <span className="rs-wx-card__place">
          <Icon name="mapPin" size={14} /> {data.locationName || "오늘 날씨"}
        </span>
        {data.airGrade ? <span className={`rs-wx__air is-${AIR_TONE[data.airGrade]}`}>미세먼지 {data.airGrade}</span> : null}
      </header>
      <div className="rs-wx-card__main">
        <Icon name={conditionIcon(data.condition)} size={40} stroke={1.6} />
        <div>
          <strong>{CONDITION_LABEL[data.condition]}</strong>
          <span>
            {data.minC !== null ? tempLabel(data.minC) : "–"} / {data.maxC !== null ? tempLabel(data.maxC) : "–"}
            {data.rainProbability !== null ? ` · 비 ${Math.round(data.rainProbability)}%` : ""}
          </span>
        </div>
      </div>
      {data.tip ? (
        <p className="rs-wx-card__tip">
          <Icon name="shirt" size={14} /> {data.tip}
        </p>
      ) : null}
      {onMore ? (
        <button type="button" className="rs-text-btn" onClick={onMore}>
          자세히 보기 <Icon name="chevron" size={14} />
        </button>
      ) : null}
    </article>
  );
}
