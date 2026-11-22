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
}

export function TopBar({
  goals,
  activeGoalId,
  points,
  streak,
  onSwitchGoal,
  onAddGoal,
  onOpenLog,
}: TopBarProps) {
  return (
    <div className="top-hud-bar hud-interactive">
      {/* Goal Switcher */}
      <div className="goal-pet-switcher">
        {goals.map((goal) => {
          const isActive = goal.id === activeGoalId;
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
              className={`pet-avatar-tab ${isActive ? "active" : "inactive"}`}
              onClick={() => onSwitchGoal(goal.id)}
              title={`${goal.title} (${goal.petName})`}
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
                <span className="goal-tag" style={{ color: tagColor }}>
                  {categoryTag}
                </span>
                <span>{goal.petName}</span>
              </div>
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
