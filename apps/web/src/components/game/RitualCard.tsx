"use client";

import React from "react";
import type { RitualLampId } from "@/lib/contracts";
import { Icon } from "@/components/shell/Icon";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { isMealCategory, isSajuCategory } from "@/components/home/homeModel";
import { useGame } from "./GameProvider";
import s from "./game.module.css";

const DAY_LABELS = ["월", "화", "수", "목", "금", "토", "일"];

/** Full 3-lamp ritual card (desktop HomePanel & TodaySheet): calm lantern UI, zero guilt copy. */
export function RitualCard({ compact = false }: { compact?: boolean }) {
  const { ritual, unclaimedGifts, clash, busy, claimWeekly, openCollection, openGift, openClash } = useGame();
  const { pets } = useSession();
  const sheets = useSheets();
  if (!ritual) return null;

  const firstGift = unclaimedGifts[0] ?? null;

  const triggerLampAction = (lampId: RitualLampId, preferredPetId: number | null) => {
    const fallbackPetId = preferredPetId ?? pets[0]?.id ?? null;
    if (lampId === "energy") {
      const sajuPet = pets.find((p) => isSajuCategory(p.category));
      const targetId = preferredPetId ?? sajuPet?.id ?? fallbackPetId;
      if (targetId) sheets.openSaju(targetId, "today");
      return;
    }
    if (lampId === "meal") {
      const mealPet = pets.find((p) => isMealCategory(p.category));
      const targetId = preferredPetId ?? mealPet?.id ?? fallbackPetId;
      if (targetId) sheets.openChat(targetId, { action: "camera" });
      return;
    }
    if (fallbackPetId) sheets.openChat(fallbackPetId);
  };

  return (
    <section
      className={`${s.ritualCard} ${compact ? s.ritualCardCompact : ""}`}
      aria-label="별숲 일과"
      data-interactive
    >
      <div className={s.ritualHead}>
        <div className={s.ritualTitleRow}>
          <h2 className={s.ritualTitle}>별숲 일과</h2>
          <span className={s.warmthBadge}>
            <Icon name="flame" size={13} stroke={2.1} />
            온기 {ritual.warmth}일
          </span>
          {ritual.shields > 0 ? (
            <span
              className={s.shieldCount}
              title="쉬는 날에도 온기를 지켜 주는 쉬어가기 이불"
              aria-label={`쉬어가기 이불 ${ritual.shields}개`}
            >
              <Icon name="shield" size={13} stroke={2} />
              이불 {ritual.shields}
            </span>
          ) : null}
        </div>
        <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
          {clash ? (
            <button
              type="button"
              className="rs-btn rs-btn--soft rs-btn--sm"
              onClick={() => openClash()}
              style={{
                minHeight: "44px",
                background: clash.alreadyPlayed ? "var(--surface-2)" : "var(--lantern-soft, #fdf0db)",
                color: "var(--ink)",
                fontSize: "var(--fs-13)",
              }}
            >
              {clash.alreadyPlayed ? "한판 결과" : "오늘의 한판"}
            </button>
          ) : null}
          <button
            type="button"
            className="rs-text-btn"
            onClick={() => openCollection("all")}
            style={{ fontSize: "var(--fs-13)", fontWeight: 700, padding: "0 4px" }}
          >
            별숲 도감
          </button>
        </div>
      </div>

      {ritual.welcomeBack ? (
        <p className={s.welcomeBanner}>오랜만에 돌아온 날이에요. 오늘 등불 하나만 켜도 온기가 이어져요.</p>
      ) : null}

      <div className={s.lampGrid}>
        {ritual.lamps.map((lamp) => (
          <button
            key={lamp.id}
            type="button"
            className={`${s.lampBtn} ${lamp.done ? s.isDone : ""}`}
            onClick={() => triggerLampAction(lamp.id, lamp.petId)}
            aria-pressed={lamp.done}
          >
            <span className={s.lampTop}>
              <span className={s.lampDot} aria-hidden />
              <span>{lamp.label}</span>
            </span>
            <span className={s.lampHint}>{lamp.done ? "불을 켰어요" : lamp.hint}</span>
          </button>
        ))}
      </div>

      <div className={s.weekRow}>
        <div className={s.weekDots} aria-label="이번 주 등불 기록">
          {ritual.week.slice(0, 7).map((day, idx) => (
            <span
              key={day.date}
              className={`${s.weekDot} ${day.lit > 0 ? s.isLit : day.shielded ? s.isShielded : ""}`}
              title={`${day.date} · ${day.lit > 0 ? `등불 ${day.lit}개` : day.shielded ? "이불로 쉬었어요" : "쉬어감"}`}
            >
              {DAY_LABELS[idx] ?? ""}
            </span>
          ))}
        </div>
        {ritual.weeklyClaimable ? (
          <button
            type="button"
            className="rs-btn rs-btn--soft rs-btn--sm"
            disabled={busy}
            onClick={() => void claimWeekly()}
          >
            주간 온기 받기
          </button>
        ) : null}
      </div>

      {firstGift ? (
        <button type="button" className={s.giftRow} onClick={() => openGift(firstGift.id)}>
          <span className={s.giftRowLeft}>
            <Icon name="gift" size={16} stroke={2.1} />
            <span>
              {unclaimedGifts.length > 1
                ? `${firstGift.name} 외 선물 ${unclaimedGifts.length - 1}개가 도착했어요`
                : `${firstGift.name} 선물이 도착했어요`}
            </span>
          </span>
          <Icon name="chevron" size={16} />
        </button>
      ) : null}
    </section>
  );
}
