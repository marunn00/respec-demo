"use client";

import React from "react";
import { Icon } from "@/components/shell/Icon";
import { CONDITION_LABEL, conditionIcon, tempLabel, type WeatherCardData } from "./weatherModel";

/** Weather pet's chat card (persisted card kind "weather"). Numbers come from the server forecast only. */
export function WeatherCard({ data, onMore }: { data: WeatherCardData; onMore?: () => void }) {
  const temps = `${data.minC !== null ? tempLabel(data.minC) : "–"}/${data.maxC !== null ? tempLabel(data.maxC) : "–"}`;
  const facts = [
    temps,
    data.rainProbability !== null ? `비 ${Math.round(data.rainProbability)}%` : null,
    data.airGrade ? `미세먼지 ${data.airGrade}` : null,
  ].filter(Boolean);
  return (
    <article className={`rs-wx-card is-${data.condition}`}>
      <div className="rs-wx-card__main">
        <Icon name={conditionIcon(data.condition)} size={32} stroke={1.6} />
        <div>
          <strong>
            {data.locationName ? `${data.locationName} ` : ""}
            {CONDITION_LABEL[data.condition]}
          </strong>
          <span>{facts.join(", ")}</span>
        </div>
      </div>
      {data.tip ? <p className="rs-wx-card__tip">{data.tip}</p> : null}
      {onMore ? (
        <button type="button" className="rs-wx-card__more" onClick={onMore}>
          시간별 날씨 보기
        </button>
      ) : null}
    </article>
  );
}
