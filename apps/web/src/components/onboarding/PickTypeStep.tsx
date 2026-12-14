"use client";

import React, { useState } from "react";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { Icon } from "@/components/shell/Icon";
import { josa } from "@/components/shell/josa";
import { StepFrame } from "./StepFrame";
import { GOAL_TITLE_MAX, type AdoptType } from "./onboardingMachine";

const GOAL_EXAMPLES = ["자격증 공부", "매일 30분 걷기", "책 한 권 읽기", "일찍 자기"];

/**
 * A written goal that a specialist pet already covers: offer that pet first (이수용's study fox,
 * 은지's exercise shiba, Anita909's reading rabbit), keeping Yujin's "직접 정하기" as the other choice.
 */
const SPECIALIST_HINTS: { type: AdoptType; re: RegExp }[] = [
  { type: "book", re: /독서(?!실)|완독|(?:^|\s)(?:책|소설|에세이|그림책|원서)(?:을|를|\s).*읽|(?:한|두|세|\d+)\s*권\s*읽|책읽기/ },
  { type: "study", re: /공부|시험|자격증|토익|토플|오픽|수능|내신|과제|강의|단어|영어|수학|코딩|어학|일본어|중국어/ },
  { type: "exercise", re: /운동|걷기|걷|러닝|달리기|조깅|헬스|스쿼트|푸시업|요가|필라테스|산책|만보|홈트|수영|자전거|스트레칭/ },
];
export function specialistFor(goal: string): AdoptType | null {
  return SPECIALIST_HINTS.find((h) => h.re.test(goal))?.type ?? null;
}

const OPTIONS: { type: AdoptType; title: string; body: string; species: string }[] = [
  { type: "saju", title: "오늘의 기운", body: "아침마다 사주로 하루 흐름을 알려 줘요", species: "spirit" },
  { type: "meal", title: "밥 챙기기", body: "사진 한 장으로 끼니와 물을 챙겨요", species: "panda" },
  // 운동 펫 (eunji 프로토타입): 시바와 함께, 하루는 버튼 하나
  { type: "exercise", title: "같이 움직이기", body: "하루 버튼 하나, 바쁜 날은 3분이면 충분해요", species: "shiba" },
  { type: "study", title: "공부 짝꿍", body: "오늘 분량만 정하고, 쉬다 와도 반겨 줘요", species: "fox" },
  { type: "weather", title: "날씨 챙기기", body: "비 오기 전에, 옷 입기 전에 알려 줘요", species: "penguin" },
  { type: "book", title: "책 읽기", body: "하루 분량을 정해 주고, 다 읽으면 책장을 채워요", species: "rabbit" },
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
  const hintRef = React.useRef<HTMLDivElement>(null);
  const [goal, setGoal] = useState("");
  const [hint, setHint] = useState<AdoptType | null>(null);
  React.useEffect(() => {
    if (hint) hintRef.current?.scrollIntoView({ block: "nearest" });
  }, [hint]);
  const submitGoal = () => {
    const g = goal.trim();
    if (!g) return;
    const specialist = specialistFor(g);
    if (specialist && hint !== specialist && !existing?.[specialist]) {
      setHint(specialist);
      return;
    }
    onPick("goal", g);
  };
  const hinted = hint ? OPTIONS.find((o) => o.type === hint) ?? null : null;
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
            onChange={(e) => {
              setGoal(e.target.value);
              setHint(null);
            }}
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
            <button
              key={g}
              type="button"
              className="rs-chip"
              onClick={() => {
                setGoal(g);
                setHint(null);
              }}
            >
              {g}
            </button>
          ))}
        </div>
        {hinted ? (
          <div ref={hintRef} className="rs-goal-hint" role="status">
            <PetAvatar species={hinted.species} category={hinted.type} size={44} animate tile />
            <p>
              이 목표라면 <strong>‘{hinted.title}’</strong>
              {josa(hinted.title, "이/가").slice(hinted.title.length)} 잘 맞아요. {hinted.body}
            </p>
            <div className="rs-goal-hint__actions">
              <button type="button" className="rs-btn rs-btn--primary" onClick={() => onPick(hinted.type)}>
                이 펫으로 할게요
              </button>
              <button type="button" className="rs-btn rs-btn--ghost" onClick={() => onPick("goal", goal.trim())}>
                그냥 내 목표로
              </button>
            </div>
          </div>
        ) : null}
        {error ? <p className="rs-error">{error}</p> : null}
      </form>
    </StepFrame>
  );
}
