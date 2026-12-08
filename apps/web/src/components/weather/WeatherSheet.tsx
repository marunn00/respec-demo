"use client";

import React, { useState } from "react";
import { formatApiError, saveUserLocation } from "@/lib/apiClient";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { useSession } from "@/components/shell/AppSession";
import { Icon } from "@/components/shell/Icon";
import { Skeleton, LoadingLine } from "@/components/shell/Skeleton";
import { useToast } from "@/components/shell/Toast";
import { LocationPicker } from "./LocationPicker";
import { AIR_TONE, CONDITION_LABEL, conditionIcon, dailyRows, hourlyStrip, kstHm, tempLabel } from "./weatherModel";

/** Location + outing time editor; saves through PUT /api/users/me/location and refreshes the weather. */
export function LocationEditor({ onDone }: { onDone?: () => void }) {
  const { nickname, weather, refreshWeather } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const save = async (choice: { city?: string; lat?: number; lon?: number; label: string }, outing: string | null) => {
    if (!nickname) return;
    setBusy(true);
    try {
      const ok = await saveUserLocation(nickname, { city: choice.city, lat: choice.lat, lon: choice.lon, outingTime: outing });
      if (ok === false) toast.show("날씨 서버 준비 중이에요. 잠시 뒤 다시 저장해 주세요", "error");
      else {
        toast.show(`${choice.label} 날씨로 바꿨어요`, "success");
        await refreshWeather();
        onDone?.();
      }
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <LocationPicker
      initialLabel={weather?.location?.source === "city" ? weather.location.name : null}
      initialOuting={weather?.location?.outingTime ?? null}
      busy={busy}
      submitLabel="저장"
      onSubmit={(c, o) => void save(c, o)}
    />
  );
}

/** Weather now / 24 h / 3 days / sun / place, with an inline location editor. */
export function WeatherBody() {
  const { weather, weatherAvailable, now } = useSession();
  const [editing, setEditing] = useState(false);

  if (!weatherAvailable) {
    return (
      <div className="rs-empty">
        <span className="rs-empty__icon">
          <Icon name="cloud" size={28} />
        </span>
        <h3>날씨를 불러오는 중이에요</h3>
        <p>날씨 서버가 준비되면 이곳에 지금 날씨와 예보가 보여요.</p>
      </div>
    );
  }
  if (!weather) {
    return (
      <div className="rs-stack">
        <LoadingLine text="하늘을 살피는 중이에요" />
        <Skeleton height={120} radius={22} />
        <Skeleton height={88} radius={22} />
        <Skeleton height={140} radius={22} />
      </div>
    );
  }
  if (editing || !weather.location) {
    return (
      <div className="rs-stack">
        {weather.location ? (
          <button type="button" className="rs-text-btn" onClick={() => setEditing(false)}>
            <Icon name="back" size={14} /> 날씨로 돌아가기
          </button>
        ) : (
          <p className="rs-help">어디 날씨를 볼지 골라 주세요.</p>
        )}
        <LocationEditor onDone={() => setEditing(false)} />
      </div>
    );
  }

  const w = weather.now;
  const hours = hourlyStrip(weather.forecast, now);
  const days = dailyRows(weather.forecast, now);

  return (
    <div className="rs-wx">
      {w ? (
        <section className="rs-wx__now" aria-label="지금 날씨">
          <Icon name={conditionIcon(w.condition, w.isDay)} size={56} stroke={1.5} className="rs-wx__now-icon" />
          <div className="rs-wx__now-main">
            <strong>{tempLabel(w.temperatureC)}</strong>
            <span>
              {CONDITION_LABEL[w.condition]}
              {w.feelsLikeC !== null && w.feelsLikeC !== undefined ? `, 체감 ${tempLabel(w.feelsLikeC)}` : ""}
            </span>
          </div>
          {w.airGrade ? (
            <span className={`rs-wx__air is-${AIR_TONE[w.airGrade]}`}>미세먼지 {w.airGrade}</span>
          ) : null}
        </section>
      ) : null}

      {hours.length ? (
        <section className="rs-wx__hours" aria-label="24시간 예보">
          {hours.map((h) => (
            <div key={h.key} className="rs-wx__hour">
              <span className="rs-wx__hour-t">{h.hour}</span>
              <Icon name={h.icon} size={22} />
              <strong>{h.temp}</strong>
              <span className={`rs-wx__rain ${h.rain >= 50 ? "is-high" : ""}`}>{h.rain > 0 ? `${h.rain}%` : ""}</span>
            </div>
          ))}
        </section>
      ) : null}

      {days.length ? (
        <section className="rs-wx__days" aria-label="3일 예보">
          {days.map((d) => (
            <div key={d.date} className="rs-wx__day">
              <span className="rs-wx__day-l">{d.label}</span>
              <Icon name={d.icon} size={20} />
              <span className="rs-wx__day-c">{d.condition}</span>
              <span className={`rs-wx__rain ${d.rain >= 50 ? "is-high" : ""}`}>{d.rain}%</span>
              <span className="rs-wx__day-t">
                <em>{d.min}</em> / {d.max}
              </span>
            </div>
          ))}
        </section>
      ) : null}

      {w ? (
        <section className="rs-wx__sun">
          <span>
            <Icon name="sunrise" size={18} /> 해 뜨는 시각 {kstHm(w.sunrise)}
          </span>
          <span>
            <Icon name="sunset" size={18} /> 해 지는 시각 {kstHm(w.sunset)}
          </span>
        </section>
      ) : null}

      <button type="button" className="rs-row rs-wx__place" onClick={() => setEditing(true)}>
        <span className="rs-row__icon">
          <Icon name="mapPin" size={20} />
        </span>
        <span className="rs-row__text">
          <strong>{weather.location.name}</strong>
          <small>
            {weather.location.outingTime ? `외출 ${weather.location.outingTime} 전에 비 소식을 알려 줘요` : "외출 시각을 정하면 비 오기 전에 알려 줘요"}
          </small>
        </span>
        <span className="rs-row__value">바꾸기</span>
      </button>
      <p className="rs-wx__src">날씨 정보: Open-Meteo</p>
    </div>
  );
}

export function WeatherSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { weather } = useSession();
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      snaps={[0.6, 0.92]}
      title={weather?.location?.name ? `${weather.location.name} 날씨` : "날씨"}
      className="rs-sheet--weather"
    >
      <WeatherBody />
    </BottomSheet>
  );
}
