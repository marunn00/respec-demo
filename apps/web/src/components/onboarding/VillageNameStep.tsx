"use client";

import React from "react";
import { StepFrame } from "./StepFrame";
import { VillageIsland } from "./PixelScenes";
import { VILLAGE_NAME_MAX } from "./onboardingMachine";

/** Right after the nickname: the user names the village (empty = 별숲). The island's sign shows it live. */
export function VillageNameStep({
  value,
  error,
  progress,
  onChange,
  onSubmit,
  onBack,
}: {
  value: string;
  error: string | null;
  progress?: { index: number; total: number };
  onChange: (v: string) => void;
  onSubmit: () => void;
  onBack: () => void;
}) {
  const shown = value.trim().replace(/\s*마을$/, "") || "별숲";
  return (
    <StepFrame
      title="마을 이름을 지어 주세요"
      subtitle="펫들과 함께 살 섬 마을이에요. 나중에 '나' 탭에서 바꿀 수 있어요."
      onBack={onBack}
      progress={progress}
      art={<VillageIsland name={shown} />}
      cta={
        <button type="button" className="rs-btn rs-btn--primary rs-btn--block" onClick={onSubmit}>
          {value.trim() ? `${shown} 마을로 할게요` : "별숲 마을로 할게요"}
        </button>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <div className="rs-input-unit rs-input-unit--lg">
          <input
            className={`rs-input ${error ? "is-error" : ""}`}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="별숲"
            maxLength={VILLAGE_NAME_MAX + 3}
            aria-label="마을 이름"
            enterKeyHint="next"
            autoComplete="off"
            spellCheck={false}
          />
          <span>마을</span>
        </div>
        {error ? (
          <p className="rs-error rs-step__msg">{error}</p>
        ) : (
          <p className="rs-help rs-step__msg">1~{VILLAGE_NAME_MAX}자 · 비워 두면 별숲 마을이에요</p>
        )}
      </form>
    </StepFrame>
  );
}
