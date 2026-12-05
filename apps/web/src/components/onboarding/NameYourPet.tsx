"use client";

import React from "react";
import type { SpeciesId } from "@/lib/types";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { StepFrame } from "./StepFrame";
import { PET_NAME_MAX, type AdoptType } from "./onboardingMachine";

const SUGGEST: Record<AdoptType, string[]> = {
  saju: ["별이", "달무리", "새벽", "은하"],
  meal: ["콩이", "보리", "모찌", "누룽지"],
};

export function NameYourPet({
  type,
  species,
  value,
  error,
  busy,
  onChange,
  onSubmit,
  onBack,
  progressIndex,
}: {
  type: AdoptType;
  species: SpeciesId;
  value: string;
  error: string | null;
  busy: boolean;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onBack: () => void;
  progressIndex?: number;
}) {
  return (
    <StepFrame
      title={
        <>
          이름을
          <br />
          지어 줄래?
        </>
      }
      subtitle="한번 정한 이름으로 마을에 문패가 걸려요."
      onBack={onBack}
      progress={progressIndex !== undefined ? { index: progressIndex, total: 4 } : undefined}
      cta={
        <button type="button" className="rs-btn rs-btn--primary rs-btn--block" disabled={busy || !value.trim()} onClick={onSubmit}>
          {busy ? "데려오는 중" : "입양하기"}
        </button>
      }
    >
      <div className="rs-name-pet">
        <PetAvatar species={species} category={type} size={132} animate state="happy" tile={false} />
        {value.trim() ? <span className="rs-name-pet__bubble rs-pixel">나는 {value.trim()}!</span> : null}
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
          placeholder="펫 이름"
          aria-label="펫 이름"
          autoFocus
          enterKeyHint="done"
        />
      </form>
      <div className="rs-chips rs-chips--center">
        {SUGGEST[type].map((n) => (
          <button key={n} type="button" className={`rs-chip ${value === n ? "is-on" : ""}`} onClick={() => onChange(n)}>
            {n}
          </button>
        ))}
      </div>
      {error ? <p className="rs-error rs-step__msg">{error}</p> : null}
    </StepFrame>
  );
}
