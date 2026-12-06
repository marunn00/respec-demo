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
      cta={
        <button type="button" className="rs-btn rs-btn--primary rs-btn--block" disabled={busy || !name} onClick={onSubmit}>
          {busy ? <span className="rs-btn-spinner" aria-label="데려오는 중…" /> : ctaLabel}
        </button>
      }
    >
      <div className="rs-name-pet">
        <PetAvatar species={species} category={type} size={132} animate state="happy" tile={false} />
        {name ? (
          <span className="rs-name-pet__bubble rs-pixel" key={name}>
            {name}… 마음에 들어
          </span>
        ) : null}
      </div>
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
        />
      </form>
      {error ? <p className="rs-error rs-step__msg">{error}</p> : <p className="rs-help rs-step__msg rs-center">1~{PET_NAME_MAX}자</p>}
    </StepFrame>
  );
}
