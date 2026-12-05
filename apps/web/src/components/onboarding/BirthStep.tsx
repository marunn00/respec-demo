"use client";

import React, { useState } from "react";
import { StepFrame } from "./StepFrame";

const HOURS = Array.from({ length: 24 }, (_, h) => h);

export function BirthStep({
  nickname,
  birthYear,
  birthDate,
  birthHour,
  error,
  busy,
  onChange,
  onSubmit,
  onBack,
}: {
  nickname: string;
  birthYear: string;
  birthDate: string;
  birthHour: string;
  error: string | null;
  busy: boolean;
  onChange: (field: "birthYear" | "birthDate" | "birthHour", v: string) => void;
  onSubmit: () => void;
  onBack: () => void;
}) {
  const [showSaju, setShowSaju] = useState(Boolean(birthDate));
  return (
    <StepFrame
      title={
        <>
          {nickname}, 몇 년도에
          <br />
          태어났어?
        </>
      }
      subtitle="re:spec은 만 14세 이상부터 함께할 수 있어요."
      onBack={onBack}
      progress={{ index: 1, total: 4 }}
      cta={
        <button
          type="button"
          className="rs-btn rs-btn--primary rs-btn--block"
          disabled={busy || birthYear.trim().length !== 4}
          onClick={onSubmit}
        >
          {busy ? "확인하는 중" : "다음"}
        </button>
      }
    >
      <form
        className="rs-stack"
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
          placeholder="예: 2003"
          value={birthYear}
          onChange={(e) => onChange("birthYear", e.target.value.replace(/\D/g, ""))}
          aria-label="태어난 해"
          autoFocus
        />

        {showSaju ? (
          <div className="rs-card rs-card--soft rs-stack">
            <div className="rs-field">
              <label className="rs-field__label" htmlFor="ob-birthdate">
                생일 (양력)
              </label>
              <input
                id="ob-birthdate"
                className="rs-input"
                type="date"
                value={birthDate}
                min={birthYear.length === 4 ? `${birthYear}-01-01` : undefined}
                max={birthYear.length === 4 ? `${birthYear}-12-31` : undefined}
                onChange={(e) => onChange("birthDate", e.target.value)}
              />
            </div>
            <div className="rs-field">
              <label className="rs-field__label" htmlFor="ob-birthhour">
                태어난 시간
              </label>
              <select id="ob-birthhour" className="rs-input" value={birthHour} onChange={(e) => onChange("birthHour", e.target.value)}>
                <option value="">잘 몰라요</option>
                {HOURS.map((h) => (
                  <option key={h} value={String(h)}>
                    {h < 12 ? `오전 ${h === 0 ? 12 : h}시` : `오후 ${h === 12 ? 12 : h - 12}시`}
                  </option>
                ))}
              </select>
            </div>
            <p className="rs-help">사주 펫이 오늘의 기운을 읽을 때만 써요. 언제든 나 탭에서 바꿀 수 있어요.</p>
          </div>
        ) : (
          <button type="button" className="rs-linkbtn" onClick={() => setShowSaju(true)}>
            + 생일과 태어난 시간도 알려 주기 (사주용, 건너뛰어도 돼요)
          </button>
        )}
        {error ? <p className="rs-error">{error}</p> : null}
      </form>
    </StepFrame>
  );
}

export function AgeBlocked({ onBack }: { onBack: () => void }) {
  return (
    <StepFrame
      title={
        <>
          조금 더 자라면
          <br />
          다시 만나자
        </>
      }
      subtitle="re:spec은 안전을 위해 만 14세 이상만 쓸 수 있어요. 보호자와 함께 다른 기록 앱을 찾아보는 것도 좋아요."
      onBack={onBack}
      cta={
        <button type="button" className="rs-btn rs-btn--soft rs-btn--block" onClick={onBack}>
          태어난 해 다시 입력하기
        </button>
      }
    />
  );
}
