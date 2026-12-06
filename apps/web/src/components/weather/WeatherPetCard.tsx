"use client";

import React, { useState } from "react";
import type { PetSummary } from "@/lib/pets";
import { formatApiError } from "@/lib/apiClient";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { Icon } from "@/components/shell/Icon";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { useToast } from "@/components/shell/Toast";
import { useVillage } from "@/components/home/VillageProvider";
import { buildWeatherPetCopy } from "@/components/records/recordsModel";
import styles from "@/components/records/recordsV4.module.css";

/** Integrated Weather Pet section for the Records tab: today's line, outing tip, and daily weather check-in. */
export function WeatherPetCard({ pet }: { pet: PetSummary }) {
  const { nickname, weather, now, refresh } = useSession();
  const sheets = useSheets();
  const toast = useToast();
  const village = useVillage();
  const [busy, setBusy] = useState(false);
  const [checkedIn, setCheckedIn] = useState(false);

  const copy = buildWeatherPetCopy(pet.name, weather, now);

  const handleCheckin = async () => {
    if (!nickname || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/pets/${pet.id}/weather-checkin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        rewarded?: boolean;
        reward?: { points?: number; xp?: number };
        error?: string;
      };
      if (!res.ok || !data.ok) {
        toast.show(data.error ? formatApiError(new Error(data.error)) : "날씨 확인을 저장하지 못했어요", "error");
        return;
      }
      setCheckedIn(true);
      village.playReaction(pet.id, "happy");
      if (data.rewarded && data.reward?.points) {
        toast.show(`오늘 날씨 확인! · +${data.reward.points}P · XP +${data.reward.xp ?? 0}`, "success");
      } else {
        toast.show("오늘 날씨 확인은 이미 마쳤어요");
      }
      await refresh();
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className={styles.weatherCard} aria-label={`${pet.name} 오늘 날씨 한마디`}>
      <div className={styles.weatherTop}>
        <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={52} animate />
        <div className={styles.weatherMeta}>
          <strong>
            <span className="rs-pixel">{pet.name}</span>의 하늘 소식
          </strong>
          {copy.badges.length > 0 ? (
            <div className={styles.badges}>
              {copy.badges.map((b, i) => (
                <span key={i} className={styles.badge}>
                  {b}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className={styles.speechBubble}>
        <span className="rs-pixel">{copy.todayLine}</span>
      </div>

      <div className={styles.tipBox}>
        <Icon name="umbrella" size={18} />
        <span>{copy.outingTip}</span>
      </div>

      <div className={styles.actions}>
        <button
          type="button"
          className={`rs-btn rs-btn--soft rs-btn--sm ${styles.weatherBtn}`}
          disabled={busy || checkedIn}
          onClick={() => void handleCheckin()}
        >
          <Icon name="check" size={16} /> {checkedIn ? "오늘 확인 완료" : busy ? "확인 중…" : "오늘 날씨 확인"}
        </button>
        <button
          type="button"
          className={`rs-btn rs-btn--ghost rs-btn--sm ${styles.weatherBtn}`}
          onClick={() => sheets.openWeather()}
        >
          예보 자세히
        </button>
        <button
          type="button"
          className={`rs-btn rs-btn--ghost rs-btn--sm ${styles.weatherBtn}`}
          onClick={() => sheets.openChat(pet.id)}
        >
          대화하기
        </button>
      </div>
    </article>
  );
}
