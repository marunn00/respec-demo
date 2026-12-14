"use client";

import React, { useEffect, useRef } from "react";
import { StepFrame } from "./StepFrame";
import { WelcomeIsland } from "./PixelScenes";
import { NICKNAME_MAX } from "./onboardingMachine";

/** Welcome card (UX §7.1 step 1). In an installed app with no saved name, the copy becomes "이어하기". */
export function NameStep({
  value,
  error,
  busy,
  resume,
  demoLink,
  onChange,
  onSubmit,
  progress,
}: {
  value: string;
  error: string | null;
  busy: boolean;
  resume: boolean;
  demoLink?: React.ReactNode;
  onChange: (v: string) => void;
  onSubmit: () => void;
  progress?: { index: number; total: number };
}) {
  const ref = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => ref.current?.focus(), 400);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <StepFrame
      title={resume ? "다시 이름만 알려 주세요" : "작은 섬 마을에 온 걸 환영해요"}
      subtitle={resume ? "홈 화면 앱은 이름으로 이어져요. 펫들은 그대로 있어요." : "펫과 같이 사는 마을이에요. 이름부터 알려 주세요."}
      progress={resume ? undefined : (progress ?? { index: 0, total: 5 })}
      art={resume ? undefined : <WelcomeIsland />}
      cta={
        <>
          <button type="button" className="rs-btn rs-btn--primary rs-btn--block" disabled={!value.trim() || busy} onClick={onSubmit}>
            {busy ? <span className="rs-btn-spinner" aria-label="확인하는 중…" /> : resume ? "이어하기" : "다음"}
          </button>
          {demoLink}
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
          className={`rs-input ${error ? "is-error" : ""}`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="예: 별님…"
          name="nickname"
          spellCheck={false}
          maxLength={20}
          autoComplete="nickname"
          enterKeyHint="next"
          aria-label="닉네임"
          aria-invalid={Boolean(error)}
          disabled={busy}
        />
        {error ? <p className="rs-error rs-step__msg">{error}</p> : <p className="rs-help rs-step__msg">2~{NICKNAME_MAX}자, 다른 사람에게 보여요</p>}
      </form>
    </StepFrame>
  );
}

export function ReturningStep({ nickname, onContinue, onBack }: { nickname: string; onContinue: () => void; onBack: () => void }) {
  return (
    <StepFrame
      title={`다시 오셨네요, ${nickname}님`}
      subtitle="펫들이 마을에서 기다리고 있어요."
      onBack={onBack}
      cta={
        <button type="button" className="rs-btn rs-btn--primary rs-btn--block" onClick={onContinue}>
          이어하기
        </button>
      }
    />
  );
}
