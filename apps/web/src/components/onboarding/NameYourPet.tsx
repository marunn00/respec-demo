"use client";

import React from "react";
import type { SpeciesId } from "@/lib/types";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { StepFrame } from "./StepFrame";
import { PET_NAME_MAX, type AdoptType } from "./onboardingMachine";

/** UX §7.2 이름 단계: default name filled in, the pet repeats it ("별이… 마음에 들어"). */
export function NameYourPet({
  type,
  species,
  value,
  suggested = "",
  error,
  busy,
  ctaLabel,
  onChange,
  onSubmit,
  onBack,
  progressIndex,
  progress,
}: {
  type: AdoptType;
  species: SpeciesId;
  value: string;
  suggested?: string;
  error: string | null;
  busy: boolean;
  ctaLabel: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onBack: () => void;
  progressIndex?: number;
  progress?: { index: number; total: number };
}) {
  const name = value.trim();
  return (
    <StepFrame
      title="이름을 지어 주세요"
      onBack={onBack}
      progress={progress ?? (progressIndex !== undefined ? { index: progressIndex, total: 4 } : undefined)}
      art={
        <div className="rs-name-pet">
        {/* stage 1 look: show what the user is actually getting */}
        <PetAvatar species={species} formStage={1} category={type} size={132} animate state="happy" tile={false} />
        {name ? (
          <span className="rs-name-pet__bubble rs-pixel" key={name}>
            {name}… 마음에 들어
          </span>
        ) : null}
        </div>
      }
      cta={
        <button type="button" className="rs-btn rs-btn--primary rs-btn--block" disabled={busy || !name} onClick={onSubmit}>
          {busy ? <span className="rs-btn-spinner" aria-label="데려오는 중…" /> : ctaLabel}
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
          className={`rs-input rs-input--xl rs-input--center ${error ? "is-error" : ""}`}
          value={value}
          maxLength={PET_NAME_MAX}
          onChange={(e) => onChange(e.target.value)}
          placeholder="펫 이름…"
          name="petName"
          autoComplete="off"
          spellCheck={false}
          aria-label="펫 이름"
          enterKeyHint="done"
          disabled={busy}
          onFocus={(e) => {
            if (suggested && value === suggested) e.currentTarget.select();
          }}
        />
      </form>
      {error ? (
        <p className="rs-error rs-step__msg">{error}</p>
      ) : (
        <p className="rs-help rs-step__msg rs-center">
          {suggested && value === suggested ? (
            <>
              <span className="rs-suggest-tag">추천 이름</span> 눌러서 바꿀 수 있어요 · 1~{PET_NAME_MAX}자
            </>
          ) : (
            <>알에서 시작해 함께 자라요 · 1~{PET_NAME_MAX}자</>
          )}
        </p>
      )}
    </StepFrame>
  );
}
