"use client";

import React from "react";
import type { GoalSummary } from "@/lib/contractTypes";

export interface TopBarProps {
  goals: GoalSummary[];
  activeGoalId: number | null;
  points: number;
  streak: number;
  onSwitchGoal: (goalId: number) => void;
  onAddGoal?: () => void;
  onOpenLog?: () => void;
  onResumeGoal?: (goal: GoalSummary) => void;
  onDeleteGoal?: (goalId: number) => void;
}

export function TopBar({
  goals,
  activeGoalId,
  points,
  streak,
  onSwitchGoal,
  onAddGoal,
  onOpenLog,
  onResumeGoal,
  onDeleteGoal,
}: TopBarProps) {
  return (
    <div className="top-hud-bar hud-interactive">
      {/* Goal Switcher */}
      <div className="goal-pet-switcher">
        {goals.map((goal) => {
          const isActive = goal.id === activeGoalId;
          const isDraft = goal.status === "interview" || goal.status === "planning";
          const isCat = goal.petSpecies === "cat";
          const categoryTag =
            goal.category === "study"
              ? "공부"
              : goal.category === "diet"
              ? "운동"
              : goal.category === "cert"
              ? "자격"
              : "목표";
          const tagColor = isCat ? "var(--px-wood-mid)" : "var(--px-denim)";

          return (
            <div
              key={goal.id}
              className={`pet-avatar-tab ${isActive ? "active" : "inactive"} ${isDraft ? "draft" : ""}`}
              onClick={() => {
                if (isDraft && onResumeGoal) {
                  onResumeGoal(goal);
                } else {
                  onSwitchGoal(goal.id);
                }
              }}
              title={
                isDraft
                  ? `${goal.title || goal.petName} (준비 중 - 탭하여 계속)`
                  : `${goal.title} (${goal.petName})`
              }
              role="button"
              tabIndex={0}
            >
              <img
                src={`/assets/pet_${goal.petSpecies}_idle.png`}
                alt={goal.petName}
                style={{
                  width: 22,
                  height: 22,
                  objectFit: "cover",
                  objectPosition: "0 0",
                  imageRendering: "pixelated",
                }}
              />

              <div className="goal-tab-label-col">
                <span
                  className="goal-tag"
                  style={{ color: isDraft ? "var(--px-oak)" : tagColor, whiteSpace: "nowrap" }}
                >
                  {isDraft ? "준비중" : categoryTag}
                </span>
                <span
                  style={{
                    maxWidth: "54px",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    display: "inline-block",
                  }}
                >
                  {goal.petName}
                </span>
              </div>

              {isDraft && onDeleteGoal && (
                <button
                  type="button"
                  className="btn-delete-draft-goal"
                  title="임시 목표 삭제"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteGoal(goal.id);
                  }}
                  style={{
                    padding: "2px 5px",
                    fontSize: "10px",
                    color: "var(--px-coral)",
                    fontWeight: 900,
                    background: "rgba(34,32,52,0.85)",
                    border: "1px solid var(--px-coral)",
                    borderRadius: "2px",
                    marginLeft: "2px",
                    cursor: "pointer",
                    lineHeight: 1,
                  }}
                >
                  ✕
                </button>
              )}
            </div>
          );
        })}

        {/* Add Goal Button */}
        <button
          type="button"
          className="btn-add-goal"
          onClick={onAddGoal}
          title="새 목표 입양"
        >
          <img src="/assets/icon_plus.png" alt="+" className="icon-pixel-sm" />
        </button>
      </div>

      {/* User Stat Badges */}
      <div className="user-stat-badges">
        {/* Points */}
        <div className="stat-badge badge-points" title="보유 포인트">
          <img src="/assets/icon_points.png" alt="" className="icon-pixel-sm" />
          <span>{points.toLocaleString()}P</span>
        </div>

        {/* Streak */}
        <div className="stat-badge badge-streak" title="연속 실천일">
          <img src="/assets/icon_streak.png" alt="" className="icon-pixel-sm" />
          <span>{streak}일</span>
        </div>

        {/* Chat Log Button */}
        <button
          type="button"
          className="btn-log-sheet"
          onClick={onOpenLog}
          title="대화 기록 보기"
        >
          <img src="/assets/icon_log.png" alt="" className="icon-pixel-sm" />
          <span>기록</span>
        </button>
      </div>
    </div>
  );
}
