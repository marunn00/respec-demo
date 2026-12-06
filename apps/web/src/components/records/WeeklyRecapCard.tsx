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
      <span className={styles.airmailEdge} aria-hidden />
      <div className={styles.entryTop}>
        <div className={styles.entryMeta}>
          <span className={`${styles.stamp} ${sundayEvening ? `${styles.stampSunday} rs-pixel` : "rs-pixel"}`}>
            <Icon name={sundayEvening ? "sparkle" : "records"} size={12} />
            {sundayEvening ? "일요일 저녁 엽서 도착" : "주간 엽서"}
          </span>
          <h2 className={`${styles.entryTitle} rs-pixel`}>이번 주 펫들과의 기록</h2>
          <p className={styles.entrySub}>
            {sundayEvening
              ? `${weekLabel} · 한 주 동안 함께 모은 이야기를 펼쳐 보세요`
              : `${weekLabel} · 등불 ${activeDays}일 · 지난 주 기록도 볼 수 있어요`}
          </p>
        </div>

        <div className={styles.postmark} aria-hidden>
          <strong className="rs-pixel">{warmth}</strong>
          <small>온기</small>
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
