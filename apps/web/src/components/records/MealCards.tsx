"use client";

import React from "react";
import type { MealLogDto, MealSlotKey } from "@/lib/apiClient";
import { Icon } from "@/components/shell/Icon";
import { SLOT_LABEL_KO } from "@/components/chat/MealDraftCard";
import { formatKstTime } from "@/components/home/homeModel";

const ORDER: MealSlotKey[] = ["breakfast", "lunch", "dinner", "snack"];

export function MealCards({
  logs,
  showKcal,
  onAdd,
  onOpen,
}: {
  logs: MealLogDto[];
  showKcal: boolean;
  onAdd: (slot: MealSlotKey) => void;
  onOpen: () => void;
}) {
  return (
    <div className="rs-meals">
      {ORDER.map((slot) => {
        const slotLogs = logs.filter((l) => l.slot === slot);
        if (slotLogs.length === 0) {
          if (slot === "snack") return null;
          return (
            <button key={slot} type="button" className="rs-meal rs-meal--empty" onClick={() => onAdd(slot)}>
              <span className="rs-meal__slot">{SLOT_LABEL_KO[slot]}</span>
              <span className="rs-meal__empty">
                <Icon name="camera" size={16} /> 사진 한 장으로 기록하기
              </span>
            </button>
          );
        }
        return slotLogs.map((log) => {
          const kcal = log.items.reduce((s, it) => s + (it.kcal ?? 0), 0);
          return (
            <button key={log.id} type="button" className="rs-meal" onClick={onOpen}>
              <span className="rs-meal__head">
                <span className="rs-meal__slot">{SLOT_LABEL_KO[slot]}</span>
                <span className="rs-meal__time">{formatKstTime(log.createdAt)}</span>
                {log.hasPhoto ? (
                  <span className="rs-meal__photo" title="사진 기록">
                    <Icon name="camera" size={13} />
                  </span>
                ) : null}
                {showKcal && kcal ? <span className="rs-meal__kcal">{Math.round(kcal)} kcal</span> : null}
              </span>
              <span className="rs-meal__items">{log.items.map((it) => it.name).join(" · ")}</span>
            </button>
          );
        });
      })}
    </div>
  );
}
