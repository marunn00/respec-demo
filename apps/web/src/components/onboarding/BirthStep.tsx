"use client";

import React, { useState } from "react";
import { StepFrame } from "./StepFrame";
import { CalendarResident } from "./PixelScenes";

/** UX §7.1 step 2: birth year only (4 digits, numeric keypad). */
export function BirthStep({
  birthYear,
  error,
  busy,
  progress,
  onChange,
  onSubmit,
  onBack,
}: {
  birthYear: string;
  error: string | null;
  busy: boolean;
  progress?: { index: number; total: number };
  onChange: (v: string) => void;
  onSubmit: () => void;
  onBack: () => void;
}) {
  return (
    <StepFrame
      title="태어난 해를 알려 주세요"
      subtitle="만 14세 이상부터 쓸 수 있어요"
      art={<CalendarResident />}
      onBack={onBack}
      progress={progress ?? { index: 1, total: 5 }}
      cta={
        <button type="button" className="rs-btn rs-btn--primary rs-btn--block" disabled={busy || birthYear.trim().length !== 4} onClick={onSubmit}>
          {busy ? <span className="rs-btn-spinner" aria-label="확인하는 중…" /> : "다음"}
        </button>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <input
          className={`rs-input rs-input--xl ${error ? "is-error" : ""}`}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={4}
          placeholder="2004"
          name="birthYear"
          autoComplete="bday-year"
          value={birthYear}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
          aria-label="태어난 해"
          autoFocus
          disabled={busy}
        />
        {error ? <p className="rs-error rs-step__msg">{error}</p> : null}
      </form>
    </StepFrame>
  );
}

/** UX §3: neutral grey, same wording as the server's under_age message. */
export function AgeBlocked({ onBack }: { onBack: () => void }) {
  return (
    <StepFrame
      title="지금은 함께할 수 없어요"
      subtitle="re:spec은 만 14세 이상부터 쓸 수 있어요. 개인정보 보호를 위한 기준이에요."
      cta={
        <button type="button" className="rs-btn rs-btn--soft rs-btn--block" onClick={onBack}>
          처음으로
        </button>
      }
    />
  );
}

/** Saju pets only: "생일을 알려 주면 오늘 기운을 봐 줄게요" (UX §7.1). */
export function BirthdayStep({
  birthYear,
  busy,
  error,
  progress,
  onSave,
  onSkip,
  onBack,
}: {
  birthYear: number;
  busy: boolean;
  error: string | null;
  progress?: { index: number; total: number };
  onSave: (
    date: string,
    hour: number | null,
    minute: number | null,
    calendar: "solar" | "lunar",
    gender: "female" | "male" | null,
    isLeapMonth?: boolean
  ) => void;
  onSkip: () => void;
  onBack: () => void;
}) {
  const [date, setDate] = useState("");
  const [showTime, setShowTime] = useState(false);
  const [calendar, setCalendar] = useState<"solar" | "lunar">("solar");
  const [isLeapMonth, setIsLeapMonth] = useState(false);
  const [hour, setHour] = useState("");
  const [minute, setMinute] = useState("");
  const [gender, setGender] = useState<"female" | "male" | null>(null);
  return (
    <StepFrame
      title="생일을 알려 주면 오늘 기운을 봐 줄게요"
      onBack={onBack}
      progress={progress ?? { index: 3, total: 4 }}
      cta={
        <>
          <button
            type="button"
            className="rs-btn rs-btn--primary rs-btn--block"
            disabled={busy || !date}
            onClick={() =>
              onSave(
                date,
                hour === "" ? null : Number(hour),
                hour === "" ? null : minute === "" ? 0 : Number(minute),
                calendar,
                gender,
                calendar === "lunar" ? isLeapMonth : false
              )
            }
          >
            {busy ? <span className="rs-btn-spinner" aria-label="저장하는 중…" /> : "다음"}
          </button>
          <button type="button" className="rs-btn rs-btn--ghost rs-btn--block" disabled={busy} onClick={onSkip}>
            나중에 알려 줄게요
          </button>
        </>
      }
    >
      <div className="rs-stack">
        <input
          type="date"
          className="rs-input"
          value={date}
          min={`${birthYear}-01-01`}
          max={`${birthYear}-12-31`}
          onChange={(e) => setDate(e.target.value)}
          aria-label="생일"
        />
        {showTime ? (
          <div className="rs-card rs-card--soft rs-stack">
            <div className="rs-seg rs-seg--block" role="radiogroup" aria-label="양력 음력">
              {(["solar", "lunar"] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={calendar === c}
                  className={calendar === c ? "is-on" : ""}
                  onClick={() => {
                    setCalendar(c);
                    if (c === "solar") setIsLeapMonth(false);
                  }}
                >
                  {c === "solar" ? "양력" : "음력"}
                </button>
              ))}
            </div>
            {calendar === "lunar" ? (
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  minHeight: "44px",
                  fontSize: "var(--fs-13)",
                  color: "var(--ink-2)",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={isLeapMonth}
                  onChange={(e) => setIsLeapMonth(e.target.checked)}
                  style={{ width: "18px", height: "18px" }}
                />
                <span>윤달이에요</span>
              </label>
            ) : null}
            <div className="rs-time-row">
              <select className="rs-input" value={hour} onChange={(e) => setHour(e.target.value)} aria-label="시">
                <option value="">시간 몰라요</option>
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={String(h)}>
                    {h < 12 ? `오전 ${h === 0 ? 12 : h}시` : `오후 ${h === 12 ? 12 : h - 12}시`}
                  </option>
                ))}
              </select>
              <select className="rs-input" value={minute} onChange={(e) => setMinute(e.target.value)} aria-label="분" disabled={hour === ""}>
                {Array.from({ length: 12 }, (_, i) => i * 5).map((m) => (
                  <option key={m} value={String(m)}>
                    {m}분
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : (
          <button type="button" className="rs-linkbtn" onClick={() => setShowTime(true)}>
            태어난 시간도 알아요
          </button>
        )}
        <GenderSeg value={gender} onChange={setGender} />
        {error ? <p className="rs-error">{error}</p> : null}
      </div>
    </StepFrame>
  );
}

/** Optional gender for 사주 대운 direction only (UX: skippable, never required). */
export function GenderSeg({
  value,
  onChange,
  label = "성별 (선택 · 대운 방향에만 써요)",
}: {
  value: "female" | "male" | null;
  onChange: (v: "female" | "male" | null) => void;
  label?: string;
}) {
  const opts: Array<["female" | "male" | null, string]> = [
    ["female", "여"],
    ["male", "남"],
    [null, "선택 안 함"],
  ];
  return (
    <div className="rs-field">
      <span className="rs-field__label" id="gender-label">
        {label}
      </span>
      <div className="rs-seg rs-seg--block" role="radiogroup" aria-labelledby="gender-label">
        {opts.map(([v, label]) => (
          <button
            key={label}
            type="button"
            role="radio"
            aria-checked={value === v}
            className={value === v ? "is-on" : ""}
            onClick={() => onChange(v)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
