"use client";

import React, { useEffect, useRef } from "react";
import { StepFrame } from "./StepFrame";
import { NICKNAME_MAX } from "./onboardingMachine";

export function NameStep({
  value,
  error,
  onChange,
  onSubmit,
  savedNickname,
  onContinueSaved,
}: {
  value: string;
  error: string | null;
  onChange: (v: string) => void;
  onSubmit: () => void;
  savedNickname?: string | null;
  onContinueSaved?: () => void;
}) {
  const ref = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => ref.current?.focus(), 350);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <StepFrame
      title={
        <>
          반가워!
          <br />
          이름을 알려줘
        </>
      }
      subtitle="펫들이 부를 이름이에요. 다음에 들어올 때도 이 이름으로 들어와요."
      progress={{ index: 0, total: 4 }}
      cta={
        <>
          <button type="button" className="rs-btn rs-btn--primary rs-btn--block" disabled={!value.trim()} onClick={onSubmit}>
            다음
          </button>
          {savedNickname && onContinueSaved ? (
            <button type="button" className="rs-btn rs-btn--ghost rs-btn--block" onClick={onContinueSaved}>
              {savedNickname}(으)로 계속하기
            </button>
          ) : null}
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <input
          ref={ref}
          className={`rs-input rs-input--xl ${error ? "is-error" : ""}`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="닉네임"
          maxLength={NICKNAME_MAX}
          autoComplete="nickname"
          enterKeyHint="next"
          aria-label="닉네임"
          aria-invalid={Boolean(error)}
        />
        {error ? <p className="rs-error rs-step__msg">{error}</p> : null}
      </form>
    </StepFrame>
  );
}
