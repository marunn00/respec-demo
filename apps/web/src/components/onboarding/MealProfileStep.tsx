"use client";

import React from "react";
import { josa } from "@/components/shell/josa";
import { StepFrame } from "./StepFrame";
import { allowedMealModes, type MealMode, type MealProfileDraft } from "./onboardingMachine";

const ACTIVITY: { v: 1 | 2 | 3 | 4; label: string; hint: string }[] = [
  { v: 1, label: "거의 앉아 있어요", hint: "공부·사무" },
  { v: 2, label: "가볍게 움직여요", hint: "통학·산책" },
  { v: 3, label: "자주 움직여요", hint: "주 3회 운동" },
  { v: 4, label: "운동을 많이 해요", hint: "거의 매일" },
];

const MODE_LABEL: Record<MealMode, string> = {
  balance: "균형 잡힌 식사",
  maintain: "지금 체중 유지",
  lose: "천천히 감량",
  gain: "천천히 증량",
};

export function MealProfileStep({
  petName,
  value,
  minor,
  error,
  busy,
  onChange,
  onSubmit,
}: {
  petName: string;
  value: MealProfileDraft;
  minor: boolean;
  error: string | null;
  busy: boolean;
  onChange: (patch: Partial<MealProfileDraft>) => void;
  onSubmit: () => void;
}) {
  const modes = allowedMealModes(minor);
  return (
    <StepFrame
      title={
        <>
          {josa(petName, "이/가")} 너를 더
          <br />
          잘 챙길 수 있게
        </>
      }
      subtitle="하루 권장 범위를 계산하는 데만 써요. 숫자는 식품 데이터로만 계산해요."
      cta={
        <button type="button" className="rs-btn rs-btn--primary rs-btn--block" disabled={busy || !value.heightCm} onClick={onSubmit}>
          {busy ? "저장하는 중" : "다 됐어"}
        </button>
      }
    >
      <div className="rs-stack">
        <div className="rs-field">
          <span className="rs-field__label">성별</span>
          <div className="rs-seg rs-seg--block">
            {(["F", "M"] as const).map((s) => (
              <button key={s} type="button" className={value.sex === s ? "is-on" : ""} onClick={() => onChange({ sex: s })}>
                {s === "F" ? "여성" : "남성"}
              </button>
            ))}
          </div>
        </div>
        <div className="rs-field">
          <label className="rs-field__label" htmlFor="ob-height">
            키
          </label>
          <div className="rs-input-unit">
            <input
              id="ob-height"
              className="rs-input"
              inputMode="numeric"
              maxLength={3}
              placeholder="165"
              value={value.heightCm}
              onChange={(e) => onChange({ heightCm: e.target.value.replace(/\D/g, "") })}
            />
            <span>cm</span>
          </div>
        </div>
        <div className="rs-field">
          <span className="rs-field__label">평소 활동량</span>
          <div className="rs-option-grid">
            {ACTIVITY.map((a) => (
              <button
                key={a.v}
                type="button"
                className={`rs-option ${value.activity === a.v ? "is-on" : ""}`}
                onClick={() => onChange({ activity: a.v })}
              >
                <strong>{a.label}</strong>
                <span>{a.hint}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="rs-field">
          <span className="rs-field__label">목표</span>
          <div className="rs-chips rs-chips--wrap">
            {modes.map((m) => (
              <button key={m} type="button" className={`rs-chip ${value.mode === m ? "is-on" : ""}`} onClick={() => onChange({ mode: m })}>
                {MODE_LABEL[m]}
              </button>
            ))}
          </div>
          {minor ? <p className="rs-help">만 19세 미만은 성장에 필요한 만큼 골고루 먹는 걸 함께 챙겨요.</p> : null}
        </div>
        {error ? <p className="rs-error">{error}</p> : null}
      </div>
    </StepFrame>
  );
}
