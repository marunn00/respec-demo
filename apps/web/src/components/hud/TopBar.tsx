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
          const petColor = isCat ? "#e89f41" : "#4fc3b8";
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
              {/* Pet Mini Avatar SVG */}
              <svg className="avatar-mini-icon" viewBox="0 0 16 16" shapeRendering="crispEdges">
                <rect x="3" y="2" width="10" height="12" fill={petColor} />
                <rect x="4" y="4" width="3" height="3" fill="var(--px-ink)" />
                <rect x="9" y="4" width="3" height="3" fill="var(--px-ink)" />
                <rect x="5" y="5" width="1" height="1" fill="var(--px-white)" />
                <rect x="10" y="5" width="1" height="1" fill="var(--px-white)" />
                <rect x="3" y="8" width="2" height="2" fill="var(--px-peach)" />
                <rect x="11" y="8" width="2" height="2" fill="var(--px-peach)" />
                <rect x="6" y="10" width="4" height="2" fill="var(--px-white)" />
              </svg>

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
          +
        </button>
      </div>

      {/* User Stat Badges */}
      <div className="user-stat-badges">
        {/* Points */}
        <div className="stat-badge badge-points" title="보유 포인트">
          <svg width="12" height="12" viewBox="0 0 12 12" shapeRendering="crispEdges">
            <rect x="2" y="1" width="8" height="10" fill="var(--px-honey)" />
            <rect x="3" y="2" width="6" height="8" fill="var(--px-lamp)" />
            <rect x="5" y="4" width="2" height="4" fill="var(--px-wood-mid)" />
          </svg>
          <span>{points.toLocaleString()}P</span>
        </div>

        {/* Streak */}
        <div className="stat-badge badge-streak" title="연속 실천일">
          <svg width="12" height="12" viewBox="0 0 12 12" shapeRendering="crispEdges">
            <rect x="5" y="1" width="2" height="3" fill="var(--px-oak)" />
            <rect x="3" y="4" width="6" height="7" fill="var(--px-oak)" />
            <rect x="4" y="6" width="4" height="4" fill="var(--px-lamp)" />
          </svg>
          <span>{streak}일</span>
        </div>

        {/* Chat Log Button */}
        <button
          type="button"
          className="btn-log-sheet"
          onClick={onOpenLog}
          title="대화 기록 보기"
        >
          <svg width="14" height="12" viewBox="0 0 14 12" shapeRendering="crispEdges">
            <rect x="1" y="1" width="12" height="8" fill="var(--px-navy)" />
            <rect x="3" y="3" width="8" height="1" fill="var(--px-cream)" />
            <rect x="3" y="5" width="5" height="1" fill="var(--px-cream)" />
            <rect x="3" y="9" width="3" height="2" fill="var(--px-navy)" />
          </svg>
          <span>기록</span>
        </button>
      </div>
    </div>
  );
}
