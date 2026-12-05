"use client";

import React, { useEffect, useMemo, useState } from "react";
import { getWeatherCities, type WeatherCityDto } from "@/lib/apiClient";
import { Icon } from "@/components/shell/Icon";
import { FALLBACK_CITIES, roundCoord, searchCities, validOutingTime } from "./weatherModel";

export interface LocationChoice {
  city?: string;
  lat?: number;
  lon?: number;
  label: string;
}

/**
 * City search + "현재 위치 사용" (rounded to ~10 km before it leaves the device) + optional 외출 시각.
 * Shared by the weather adoption step, the weather sheet and the 나 tab.
 */
export function LocationPicker({
  initialLabel,
  initialOuting,
  busy,
  submitLabel,
  onSubmit,
  onSkipOuting,
}: {
  initialLabel?: string | null;
  initialOuting?: string | null;
  busy?: boolean;
  submitLabel: string;
  onSubmit: (choice: LocationChoice, outingTime: string | null) => void;
  /** Shown as a secondary action when the outing time is optional. */
  onSkipOuting?: (choice: LocationChoice) => void;
}) {
  const [cities, setCities] = useState<WeatherCityDto[]>(FALLBACK_CITIES);
  const [query, setQuery] = useState("");
  const [choice, setChoice] = useState<LocationChoice | null>(
    initialLabel ? { city: initialLabel, label: initialLabel } : null
  );
  const [outing, setOuting] = useState(initialOuting ?? "08:30");
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  useEffect(() => {
    getWeatherCities()
      .then((list) => {
        if (list && list.length) setCities(list);
      })
      .catch(() => {});
  }, []);

  const results = useMemo(() => searchCities(cities, query).slice(0, 30), [cities, query]);

  const useDevice = () => {
    if (!("geolocation" in navigator)) {
      setGeoError("이 기기에서는 위치를 쓸 수 없어요. 도시를 골라 주세요.");
      return;
    }
    setLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setChoice({ lat: roundCoord(pos.coords.latitude), lon: roundCoord(pos.coords.longitude), label: "현재 위치 (대략)" });
      },
      () => {
        setLocating(false);
        setGeoError("위치를 가져오지 못했어요. 도시를 골라 주세요.");
      },
      { enableHighAccuracy: false, maximumAge: 30 * 60_000, timeout: 10_000 }
    );
  };

  return (
    <div className="rs-loc">
      <button type="button" className="rs-loc__device" onClick={useDevice} disabled={locating}>
        <span className="rs-row__icon">
          <Icon name="locate" size={20} />
        </span>
        <span className="rs-row__text">
          <strong>{locating ? "위치 찾는 중…" : "현재 위치 사용"}</strong>
          <small>정확한 위치 대신 약 10km 범위의 대략적인 위치만 써요</small>
        </span>
      </button>
      {geoError ? <p className="rs-error">{geoError}</p> : null}

      <label className="rs-field">
        <span className="rs-field__label">도시 찾기</span>
        <input
          className="rs-input"
          type="search"
          name="city"
          autoComplete="off"
          spellCheck={false}
          placeholder="예: 서울…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <ul className="rs-loc__list" role="listbox" aria-label="도시">
        {results.map((c) => {
          const on = choice?.city === c.name;
          return (
            <li key={c.name}>
              <button
                type="button"
                role="option"
                aria-selected={on}
                className={`rs-loc__city ${on ? "is-on" : ""}`}
                onClick={() => setChoice({ city: c.name, label: c.name })}
              >
                <Icon name="mapPin" size={16} />
                {c.name}
                {on ? <Icon name="check" size={16} stroke={2.4} className="rs-loc__check" /> : null}
              </button>
            </li>
          );
        })}
        {results.length === 0 ? <li className="rs-help">찾는 도시가 없어요. 가까운 큰 도시를 골라 주세요.</li> : null}
      </ul>

      <label className="rs-field">
        <span className="rs-field__label">외출 시각 (비 오기 전에 알려 줄게요)</span>
        <input
          className="rs-input"
          type="time"
          name="outingTime"
          value={outing}
          onChange={(e) => setOuting(e.target.value)}
        />
      </label>

      <div className="rs-loc__actions">
        <button
          type="button"
          className="rs-btn rs-btn--primary rs-btn--block"
          disabled={!choice || busy || !validOutingTime(outing)}
          onClick={() => choice && onSubmit(choice, outing)}
        >
          {busy ? "저장 중…" : choice ? `${choice.label} · ${submitLabel}` : "위치를 골라 주세요"}
        </button>
        {onSkipOuting ? (
          <button
            type="button"
            className="rs-btn rs-btn--ghost rs-btn--block"
            disabled={!choice || busy}
            onClick={() => choice && onSkipOuting(choice)}
          >
            외출 시각은 나중에 정할게요
          </button>
        ) : null}
      </div>
    </div>
  );
}
