"use client";

import React, { useState } from "react";
import { useSession } from "@/components/shell/AppSession";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { Icon } from "@/components/shell/Icon";
import { LocationEditor } from "@/components/weather/WeatherSheet";

/** 나 › 날씨: location + outing time (shown once the weather server exists). */
export function WeatherSettings() {
  const { weather, weatherAvailable } = useSession();
  const [open, setOpen] = useState(false);
  if (!weatherAvailable) return null;
  const loc = weather?.location;
  return (
    <div className="rs-group" id="weather">
      <h3 className="rs-group__title">날씨</h3>
      <button type="button" className="rs-row" onClick={() => setOpen(true)}>
        <span className="rs-row__icon">
          <Icon name="mapPin" size={20} />
        </span>
        <span className="rs-row__text">
          <strong>위치</strong>
          <small>{loc ? (loc.source === "device" ? `${loc.name} (대략적인 위치)` : loc.name) : "아직 정하지 않았어요"}</small>
        </span>
        <Icon name="chevron" size={16} className="rs-row__chev" />
      </button>
      <button type="button" className="rs-row" onClick={() => setOpen(true)}>
        <span className="rs-row__icon">
          <Icon name="umbrella" size={20} />
        </span>
        <span className="rs-row__text">
          <strong>외출 시각</strong>
          <small>비 오기 전에 미리 알려 줘요</small>
        </span>
        <span className="rs-row__value">{loc?.outingTime ?? "정하지 않음"}</span>
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} snaps={[0.92]} title="위치 · 외출 시각">
        <LocationEditor onDone={() => setOpen(false)} />
      </BottomSheet>
    </div>
  );
}
