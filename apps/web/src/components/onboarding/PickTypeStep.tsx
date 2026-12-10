"use client";

import React, { useState } from "react";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { Icon } from "@/components/shell/Icon";
import { josa } from "@/components/shell/josa";
import { StepFrame } from "./StepFrame";
import { GOAL_TITLE_MAX, type AdoptType } from "./onboardingMachine";

const GOAL_EXAMPLES = ["자격증 공부", "매일 30분 걷기", "책 한 권 읽기", "일찍 자기"];

const OPTIONS: { type: AdoptType; title: string; body: string; species: string }[] = [
  { type: "saju", title: "오늘의 기운", body: "아침마다 사주로 하루 흐름을 알려 줘요", species: "spirit" },
  { type: "meal", title: "밥 챙기기", body: "사진 한 장으로 끼니와 물을 챙겨요", species: "panda" },
  // 운동 펫 (eunji 프로토타입): 시바와 함께, 하루는 버튼 하나
  { type: "exercise", title: "같이 움직이기", body: "하루 버튼 하나, 바쁜 날은 3분이면 충분해요", species: "shiba" },
  { type: "weather", title: "날씨 챙기기", body: "비 오기 전에, 옷 입기 전에 알려 줘요", species: "penguin" },
];

/** UX §7.1 step 3: two big cards, tapping one moves on immediately (no confirm button). */
export function PickTypeStep({
  onPick,
  onBack,
  progressIndex,
  progress,
  existing,
  closeBack = true,
  error = null,
}: {
  /** /adopt closes the flow (×); first-run onboarding steps back to the birth year (←). */
  closeBack?: boolean;
  onPick: (t: AdoptType, goalTitle?: string) => void;
  error?: string | null;
  onBack?: () => void;
  progressIndex?: number;
  progress?: { index: number; total: number };
  /** Names of pets the user already has per type ("별이가 이미 있어요"). */
  existing?: Partial<Record<AdoptType, string>>;
}) {
  const [goal, setGoal] = useState("");
  const submitGoal = () => {
    if (goal.trim()) onPick("goal", goal.trim());
  };
  return (
    <StepFrame
      title="어떤 도움이 필요해요?"
      subtitle="추천 중에서 고르거나, 내 목표를 직접 적어도 돼요"
      onBack={onBack}
      backIsClose={closeBack}
      progress={progress ?? (progressIndex !== undefined ? { index: progressIndex, total: 4 } : undefined)}
    >
      <h2 className="rs-type-section">추천</h2>
      <div className="rs-type-list">
        {OPTIONS.map((o) => (
          <button key={o.type} type="button" className={`rs-type-card rs-type-card--${o.type}`} onClick={() => onPick(o.type)}>
            <PetAvatar species={o.species} category={o.type} size={84} animate tile />
            <span className="rs-type-card__text">
              <strong>{o.title}</strong>
              <span>{o.body}</span>
              {existing?.[o.type] ? <em className="rs-type-card__have">{josa(existing[o.type] as string, "이/가")} 이미 있어요</em> : null}
            </span>
            <Icon name="chevron" size={20} className="rs-type-card__go" />
          </button>
        ))}
      </div>
      <h2 className="rs-type-section">직접 정하기</h2>
      <form
        className="rs-goal-own"
        onSubmit={(e) => {
          e.preventDefault();
          submitGoal();
        }}
      >
        <p className="rs-goal-own__lead">이루고 싶은 걸 한 줄로 적으면, 그 목표를 같이 챙기는 펫이 와요.</p>
        <div className="rs-goal-own__row">
          <input
            className={`rs-input ${error ? "is-error" : ""}`}
            value={goal}
            maxLength={GOAL_TITLE_MAX}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="예: 매일 30분 걷기"
            aria-label="내 목표"
            enterKeyHint="next"
          />
          <button type="submit" className="rs-btn rs-btn--primary" disabled={!goal.trim()}>
            다음
          </button>
        </div>
        <div className="rs-chips rs-chips--wrap" aria-label="목표 예시">
          {GOAL_EXAMPLES.map((g) => (
            <button key={g} type="button" className="rs-chip" onClick={() => setGoal(g)}>
              {g}
            </button>
          ))}
        </div>
        {error ? <p className="rs-error">{error}</p> : null}
      </form>
    </StepFrame>
  );
}
