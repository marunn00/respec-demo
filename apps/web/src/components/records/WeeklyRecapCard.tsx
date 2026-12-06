"use client";

import React, { useEffect, useState } from "react";
import type { WeeklyRecapDto } from "@/lib/recap";
import { useSession } from "@/components/shell/AppSession";
import { Icon } from "@/components/shell/Icon";
import { PetAvatar } from "@/components/shell/PetAvatar";
import {
  fetchWeeklyRecap,
  formatWeekRangeKo,
  isSundayEveningKst,
  kstMondayOf,
} from "./weeklyRecapModel";
import styles from "./weeklyRecap.module.css";

/**
 * Pixel-postcard card shown on the Records tab; highlighted on Sunday evening
 * ("일요일 저녁 엽서 도착") and tappable anytime to open the Weekly Recap sheet.
 */
export function WeeklyRecapCard({
  now,
  onOpen,
}: {
  now: Date;
  onOpen: () => void;
}) {
  const { nickname, pets } = useSession();
  const [recap, setRecap] = useState<WeeklyRecapDto | null>(null);
  const currentWeek = kstMondayOf(now);
  const sundayEvening = isSundayEveningKst(now);

  useEffect(() => {
    if (!nickname) return;
    let cancelled = false;
    void fetchWeeklyRecap(nickname, currentWeek)
      .then((r) => {
        if (!cancelled) setRecap(r);
      })
      .catch(() => {
        // card still stays tappable so sheet can retry or switch weeks
      });
    return () => {
      cancelled = true;
    };
  }, [nickname, currentWeek]);

  const weekLabel = recap ? formatWeekRangeKo(recap.weekStart, recap.weekEnd) : "이번 주";
  const activeDays = recap?.warmth.activeDays ?? 0;
  const warmth = recap?.warmth.current ?? 0;

  return (
    <button
      type="button"
      className={`${styles.entryCard} ${sundayEvening ? styles.entryCardSunday : ""}`}
      onClick={onOpen}
      aria-label="이번 주 펫들과의 기록 주간 엽서 열기"
    >
      <div className={styles.entryTop}>
        <div className={styles.entryMeta}>
          <h2 className={`${styles.entryTitle} rs-pixel`}>{sundayEvening ? "이번 주 엽서가 왔어요" : "이번 주 펫들과의 기록"}</h2>
          <p className={styles.entrySub}>
            {sundayEvening ? `${weekLabel}, 온기 ${warmth}일` : `${weekLabel}, 등불 ${activeDays}일`}
          </p>
        </div>
      </div>

      <div className={styles.entryBottom}>
        <div className={styles.avatarRow} aria-hidden>
          {pets.slice(0, 3).map((pet) => (
            <span key={pet.id} className={styles.avatarRing}>
              <PetAvatar
                genome={pet.genome}
                wearables={pet.wearables}
                category={pet.category}
                size={26}
              />
            </span>
          ))}
        </div>
        <span className={styles.openCta}>
          엽서 펼쳐 보기 <Icon name="chevron" size={14} stroke={2.4} />
        </span>
      </div>
    </button>
  );
}
