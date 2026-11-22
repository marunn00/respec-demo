"use client";

import React from "react";

export interface MissionCardProps {
  title: string;
  progressText: string;
  rewardText: string;
  isCompleted?: boolean;
  onCardClick?: () => void;
  onComplete?: () => void;
}

export function MissionCard({
  title,
  progressText,
  rewardText,
  isCompleted = false,
  onCardClick,
  onComplete,
}: MissionCardProps) {
  return (
    <div
      className="today-mission-card"
      onClick={onCardClick}
      role="button"
      tabIndex={0}
    >
      <span className="mission-badge">오늘 과제</span>
      <div className="mission-text-col">
        <div className="mission-title">{title}</div>
        <div className="mission-sub">
          <span>{progressText}</span>
          <span>·</span>
          <span style={{ color: "var(--px-oak)" }}>{rewardText}</span>
        </div>
      </div>
      <button
        type="button"
        className={`btn-mission-complete ${isCompleted ? "done" : ""}`}
        onClick={(e) => {
          e.stopPropagation();
          onComplete?.();
        }}
      >
        {isCompleted ? (
          <>
            <img
              src="/assets/icon_check.png"
              alt=""
              className="icon-pixel-sm"
              style={{ marginRight: 4, verticalAlign: "middle" }}
            />
            완료!
          </>
        ) : (
          "완료"
        )}
      </button>
    </div>
  );
}
