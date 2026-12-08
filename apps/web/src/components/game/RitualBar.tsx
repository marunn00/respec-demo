"use client";

import React from "react";
import { Icon } from "@/components/shell/Icon";
import { useSheets } from "@/components/shell/sheetsContext";
import { useGame } from "./GameProvider";
import { SeasonBadge } from "./SeasonBadge";
import { ritualSummary } from "./gameModel";
import s from "./game.module.css";

const SHORT_LAMP_LABEL: Record<string, string> = {
  energy: "기운",
  meal: "끼니",
  talk: "한마디",
};

/** Ultra-compact 3-lamp bar mounted directly above TodayCard on mobile (stays within 25% HUD height budget). */
export function RitualBar({ className }: { className?: string }) {
  const { ritual, unclaimedGifts, clash, openCollection, openGift, openClash } = useGame();
  const sheets = useSheets();
  if (!ritual) return null;

  const summary = ritualSummary(ritual);
  const gift = unclaimedGifts[0] ?? null;
  const showClashChip = Boolean(!gift && clash && !clash.alreadyPlayed);

  return (
    <div className={`${s.ritualBar} ${className ?? ""}`} data-interactive>
      <button
        type="button"
        className={s.ritualBarMain}
        onClick={() => sheets.openToday()}
        aria-label={`별숲 일과 ${summary.doneCount}/${summary.totalCount} 완료 · 온기 ${ritual.warmth}일 · 자세히 보기`}
      >
        <span className={s.ritualBarLamps} aria-hidden>
          {ritual.lamps.map((lamp) => (
            <span key={lamp.id} className={`${s.barLamp} ${lamp.done ? s.isDone : ""}`}>
              <i />
              <span>{SHORT_LAMP_LABEL[lamp.id] ?? lamp.label}</span>
            </span>
          ))}
        </span>
        {ritual.warmth > 0 ? <span className={s.ritualWarmth}>{ritual.warmth}일</span> : null}
      </button>

      <div className={s.ritualBarActions}>
        {showClashChip ? (
          <button
            type="button"
            className={s.miniPillBtn}
            onClick={() => openClash()}
            aria-label="오늘의 한판 시작하기"
          >
            <span>한판</span>
          </button>
        ) : null}
        <SeasonBadge compact />
        {gift ? (
          <button
            type="button"
            className={s.miniPillBtn}
            onClick={() => openGift(gift.id)}
            aria-label={`도착한 선물 ${gift.name} 받기`}
          >
            <Icon name="gift" size={14} stroke={2.1} />
            <span>선물</span>
          </button>
        ) : null}
        <button
          type="button"
          className={s.miniIconBtn}
          onClick={() => openCollection("all")}
          aria-label="별숲 도감 열기"
          title="별숲 도감"
        >
          <Icon name="book" size={15} stroke={2} />
        </button>
      </div>
    </div>
  );
}
