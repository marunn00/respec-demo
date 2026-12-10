"use client";

import React from "react";
import { Icon } from "@/components/shell/Icon";
import { useSheets } from "@/components/shell/sheetsContext";
import { useSession, useVillageName } from "@/components/shell/AppSession";
import { useGame } from "./GameProvider";
import { SeasonBadge } from "./SeasonBadge";
import { lampsForPets, ritualSummary } from "./gameModel";
import s from "./game.module.css";

const SHORT_LAMP_LABEL: Record<string, string> = {
  energy: "기운",
  meal: "끼니",
  talk: "한마디",
};

/** Ultra-compact 3-lamp bar mounted directly above TodayCard on mobile (stays within 25% HUD height budget). */
export function RitualBar({ className }: { className?: string }) {
  const village = useVillageName();
  const { ritual, unclaimedGifts, openGift } = useGame();
  const sheets = useSheets();
  const { pets } = useSession();
  if (!ritual) return null;

  const summary = ritualSummary(ritual);
  const gift = unclaimedGifts[0] ?? null;

  return (
    <div className={`${s.ritualBar} ${className ?? ""}`} data-interactive>
      <button
        type="button"
        className={s.ritualBarMain}
        onClick={() => sheets.openToday()}
        aria-label={`${village} 일과 ${summary.doneCount}/${summary.totalCount} 완료 · 온기 ${ritual.warmth}일 · 자세히 보기`}
      >
        <span className={s.ritualBarTitle} aria-hidden>
          일과
        </span>
        <span className={s.ritualBarLamps} aria-hidden>
          {lampsForPets(ritual.lamps, pets.map((p) => p.category)).map((lamp) => (
            <span key={lamp.id} className={`${s.barLamp} ${lamp.done ? s.isDone : ""}`}>
              <i />
              <span>{SHORT_LAMP_LABEL[lamp.id] ?? lamp.label}</span>
            </span>
          ))}
        </span>
        {ritual.warmth > 0 ? <span className={s.ritualWarmth}>{ritual.warmth}일</span> : null}
      </button>

      <div className={s.ritualBarActions}>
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
      </div>
    </div>
  );
}
