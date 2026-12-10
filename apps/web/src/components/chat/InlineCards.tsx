"use client";

import React, { useState } from "react";
import type { MealProfileDto } from "@/lib/apiClient";
import { allowedMealModes } from "@/components/onboarding/onboardingMachine";

const ACTIVITY: { v: 1 | 2 | 3 | 4; label: string }[] = [
  { v: 1, label: "거의 앉아 있어요" },
  { v: 2, label: "가볍게 움직여요" },
  { v: 3, label: "자주 움직여요" },
  { v: 4, label: "운동을 많이 해요" },
];

const MODE_LABEL: Record<MealProfileDto["mode"], string> = {
  balance: "균형 잡힌 식사",
  maintain: "지금 체중 유지",
  lose: "천천히 감량",
  gain: "천천히 증량",
};

/**
 * 프로필 카드 (UX spec §3): asked once, right before the first meal record. 3 items, 1 screen.
 * Under-19: no goal choice ("균형 잡힌 식사로 도와줄게"), kcal hidden by default.
 */
export function MealProfileCard({
  minor,
  done,
  onSave,
}: {
  minor: boolean;
  done?: boolean;
  onSave: (p: Partial<MealProfileDto>) => Promise<void>;
}) {
  const [sex, setSex] = useState<"F" | "M" | null>(null);
  const [height, setHeight] = useState("");
  const [activity, setActivity] = useState<1 | 2 | 3 | 4>(2);
  const [mode, setMode] = useState<MealProfileDto["mode"]>("balance");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (done) {
    return <div className="rs-inline-card is-done">식단 설정을 마쳤어요</div>;
  }

  return (
    <div className="rs-inline-card">
      <div className="rs-inline-card__row">
        <span className="rs-field__label">성별과 키</span>
        <div className="rs-seg">
          {(["F", "M"] as const).map((s) => (
            <button key={s} type="button" className={sex === s ? "is-on" : ""} onClick={() => setSex(s)}>
              {s === "F" ? "여성" : "남성"}
            </button>
          ))}
        </div>
      </div>
      <div className="rs-input-unit">
        <input
          className="rs-input rs-input--sm"
          inputMode="numeric"
          maxLength={3}
          placeholder="165…"
          name="height"
          autoComplete="off"
          value={height}
          onChange={(e) => setHeight(e.target.value.replace(/\D/g, ""))}
          aria-label="키 (cm)"
        />
        <span>cm</span>
      </div>
      <span className="rs-field__label">활동량</span>
      <div className="rs-chips rs-chips--wrap">
        {ACTIVITY.map((a) => (
          <button key={a.v} type="button" className={`rs-chip ${activity === a.v ? "is-on" : ""}`} onClick={() => setActivity(a.v)}>
            {a.label}
          </button>
        ))}
      </div>
      <span className="rs-field__label">목표</span>
      {minor ? (
        <p className="rs-help">균형 잡힌 식사로 도와줄게</p>
      ) : (
        <div className="rs-chips rs-chips--wrap">
          {allowedMealModes(false).map((m) => (
            <button key={m} type="button" className={`rs-chip ${mode === m ? "is-on" : ""}`} onClick={() => setMode(m)}>
              {MODE_LABEL[m]}
            </button>
          ))}
        </div>
      )}
      {error ? <p className="rs-error">{error}</p> : null}
      <button
        type="button"
        className="rs-btn rs-btn--primary rs-btn--sm rs-btn--block"
        disabled={busy || !height || !sex}
        onClick={async () => {
          if (!sex) return;
          const h = Number(height);
          if (h < 100 || h > 230) {
            setError("키를 cm로 적어 주세요");
            return;
          }
          setBusy(true);
          setError(null);
          try {
            await onSave({ sex, heightCm: h, activity, mode: minor ? "balance" : mode, showKcal: !minor });
          } catch {
            setError("저장하지 못했어요. 다시 시도해 주세요");
          } finally {
            setBusy(false);
          }
        }}
      >
        다 됐어
      </button>
    </div>
  );
}

/** 생일 입력 카드: saju pet without a birth date. */
export function BirthdayCard({
  birthYear,
  done,
  onSave,
}: {
  birthYear: number;
  done?: boolean;
  onSave: (date: string, hour: number | null) => Promise<void>;
}) {
  const [date, setDate] = useState("");
  const [hour, setHour] = useState("");
  const [showHour, setShowHour] = useState(false);
  const [busy, setBusy] = useState(false);
  if (done) return <div className="rs-inline-card is-done">생일을 저장했어요</div>;
  return (
    <div className="rs-inline-card">
      <input
        type="date"
        className="rs-input rs-input--sm"
        value={date}
        min={`${birthYear}-01-01`}
        max={`${birthYear}-12-31`}
        onChange={(e) => setDate(e.target.value)}
        aria-label="생일"
      />
      {showHour ? (
        <select className="rs-input rs-input--sm" value={hour} onChange={(e) => setHour(e.target.value)} aria-label="태어난 시간">
          <option value="">시간 몰라요</option>
          {Array.from({ length: 24 }, (_, h) => (
            <option key={h} value={String(h)}>
              {h < 12 ? `오전 ${h === 0 ? 12 : h}시` : `오후 ${h === 12 ? 12 : h - 12}시`}
            </option>
          ))}
        </select>
      ) : (
        <button type="button" className="rs-linkbtn" onClick={() => setShowHour(true)}>
          태어난 시간도 알아요
        </button>
      )}
      <button
        type="button"
        className="rs-btn rs-btn--primary rs-btn--sm rs-btn--block"
        disabled={busy || !date}
        onClick={async () => {
          setBusy(true);
          try {
            await onSave(date, hour === "" ? null : Number(hour));
          } finally {
            setBusy(false);
          }
        }}
      >
        오늘 기운 보기
      </button>
    </div>
  );
}
