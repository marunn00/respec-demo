"use client";

import React from "react";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { Icon } from "@/components/shell/Icon";
import { StepFrame } from "./StepFrame";
import type { AdoptType } from "./onboardingMachine";

const OPTIONS: { type: AdoptType; title: string; body: string; species: string; points: string[] }[] = [
  {
    type: "saju",
    title: "사주 펫",
    body: "매일 아침 오늘의 기운을 먼저 알려 줘요",
    species: "spirit",
    points: ["오늘의 기운 카드", "친구와 궁합"],
  },
  {
    type: "meal",
    title: "식단 펫",
    body: "끼니와 물을 같이 챙기고, 잊으면 먼저 물어봐요",
    species: "panda",
    points: ["사진 한 장으로 기록", "물 한 잔 알림"],
  },
];

export function PickTypeStep({
  onPick,
  onBack,
  progressIndex,
}: {
  onPick: (t: AdoptType) => void;
  onBack?: () => void;
  progressIndex?: number;
}) {
  return (
    <StepFrame
      title={
        <>
          어떤 도움이
          <br />
          필요해?
        </>
      }
      subtitle="고른 펫이 마을에 집을 짓고 함께 살아요. 다른 펫도 나중에 데려올 수 있어요."
      onBack={onBack}
      progress={progressIndex !== undefined ? { index: progressIndex, total: 4 } : undefined}
    >
      <div className="rs-type-list">
        {OPTIONS.map((o) => (
          <button key={o.type} type="button" className={`rs-type-card rs-type-card--${o.type}`} onClick={() => onPick(o.type)}>
            <PetAvatar species={o.species} category={o.type} size={84} animate tile />
            <span className="rs-type-card__text">
              <strong>{o.title}</strong>
              <span>{o.body}</span>
              <span className="rs-type-card__points">
                {o.points.map((p) => (
                  <em key={p}>{p}</em>
                ))}
              </span>
            </span>
            <Icon name="chevron" size={20} className="rs-type-card__go" />
          </button>
        ))}
      </div>
    </StepFrame>
  );
}
