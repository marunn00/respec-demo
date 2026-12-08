"use client";

import React, { useState } from "react";
import type { MealDraftDto, MealSlotKey } from "@/lib/apiClient";
import { Icon } from "@/components/shell/Icon";

export const SLOT_LABEL_KO: Record<MealSlotKey, string> = {
  breakfast: "아침",
  lunch: "점심",
  dinner: "저녁",
  snack: "간식",
};

export function guessSlot(kstHour: number): MealSlotKey {
  if (kstHour >= 5 && kstHour < 10) return "breakfast";
  if (kstHour >= 10 && kstHour < 15) return "lunch";
  if (kstHour >= 17 && kstHour < 21) return "dinner";
  return "snack";
}

export interface MealDraftSubmit {
  slot: MealSlotKey;
  items: { code: string; portion: number; sure?: boolean }[];
}

/** Recognised meal → confirm → save in one tap (spec §6.2 step 5). kcal comes from the food DB, never the model. */
export function MealDraftCard({
  draft,
  defaultSlot,
  showKcal,
  hasPhoto,
  saved,
  onSave,
  onEdit,
  onViewRecords,
}: {
  draft: MealDraftDto;
  defaultSlot: MealSlotKey;
  showKcal: boolean;
  hasPhoto?: boolean;
  saved?: boolean;
  onSave: (submit: MealDraftSubmit) => Promise<void>;
  onEdit?: () => void;
  onViewRecords?: () => void;
}) {
  const [slot, setSlot] = useState<MealSlotKey>(draft.slot ?? defaultSlot);
  const [items, setItems] = useState(draft.items.map((it) => ({ ...it })));
  const [busy, setBusy] = useState(false);

  const totalKcal = items.reduce((s, it) => s + (it.per1?.kcal ?? 0) * it.portion, 0);
  const allHaveKcal = items.every((it) => typeof it.per1?.kcal === "number");

  const bump = (i: number, delta: number) =>
    setItems((prev) =>
      prev.map((it, idx) => (idx === i ? { ...it, portion: Math.max(0.5, Math.min(5, it.portion + delta)) } : it))
    );
  const remove = (i: number) => setItems((prev) => prev.filter((_, idx) => idx !== i));

  if (saved) {
    return (
      <div className="rs-draft is-saved">
        <span className="rs-draft__saved-icon">
          <Icon name="check" size={16} stroke={2.4} />
        </span>
        <div>
          <strong>{SLOT_LABEL_KO[slot]} 기록 완료</strong>
          <span>{items.map((it) => it.name).join(", ")}</span>
        </div>
        {onViewRecords ? (
          <button type="button" className="rs-text-btn" onClick={onViewRecords}>
            기록에서 보기 <Icon name="chevron" size={14} />
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="rs-draft">
      <div className="rs-draft__head">
        <span className="rs-draft__kicker">
          {hasPhoto ? <Icon name="camera" size={14} /> : <Icon name="leaf" size={14} />}
          {hasPhoto ? "사진에서 찾았어요" : "이렇게 기록할까요?"}
        </span>
        <div className="rs-seg" role="radiogroup" aria-label="끼니">
          {(Object.keys(SLOT_LABEL_KO) as MealSlotKey[]).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={slot === k}
              className={slot === k ? "is-on" : ""}
              onClick={() => setSlot(k)}
            >
              {SLOT_LABEL_KO[k]}
            </button>
          ))}
        </div>
      </div>

      <ul className="rs-draft__items">
        {items.map((it, i) => (
          <li key={`${it.code}-${i}`}>
            <div className="rs-draft__name">
              <span>{it.name}</span>
              {!it.sure ? <em>확인 필요</em> : null}
              {showKcal && it.per1 ? <small>{Math.round(it.per1.kcal * it.portion)}kcal</small> : null}
            </div>
            <div className="rs-stepper">
              <button type="button" aria-label={`${it.name} 줄이기`} onClick={() => bump(i, -0.5)} disabled={it.portion <= 0.5}>
                −
              </button>
              <span>{it.portion}인분</span>
              <button type="button" aria-label={`${it.name} 늘리기`} onClick={() => bump(i, 0.5)}>
                +
              </button>
            </div>
            <button type="button" className="rs-draft__remove" aria-label={`${it.name} 빼기`} onClick={() => remove(i)}>
              <Icon name="close" size={14} />
            </button>
          </li>
        ))}
      </ul>

      {draft.unmatched.length ? (
        <p className="rs-draft__unmatched">
          목록에 없는 음식: {draft.unmatched.join(", ")}
          {onEdit ? (
            <button type="button" onClick={onEdit}>
              직접 찾기
            </button>
          ) : null}
        </p>
      ) : null}

      <div className="rs-draft__foot">
        {showKcal && allHaveKcal && items.length ? <span className="rs-draft__total">약 {Math.round(totalKcal)}kcal</span> : <span />}
        <div className="rs-draft__actions">
          {onEdit ? (
            <button type="button" className="rs-btn rs-btn--ghost rs-btn--sm" onClick={onEdit}>
              고치기
            </button>
          ) : null}
          <button
            type="button"
            className="rs-btn rs-btn--primary rs-btn--sm"
            disabled={busy || items.length === 0}
            onClick={async () => {
              setBusy(true);
              try {
                await onSave({ slot, items: items.map((it) => ({ code: it.code, portion: it.portion, sure: it.sure })) });
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "저장 중…" : "저장"}
          </button>
        </div>
      </div>
    </div>
  );
}
