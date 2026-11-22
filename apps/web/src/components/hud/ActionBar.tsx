"use client";

import React from "react";

export type ActiveTab = "tasks" | "talk" | "plan" | "decorate" | "friends" | null;

export interface ActionBarProps {
  activeTab?: ActiveTab;
  onTabSelect: (tab: "tasks" | "talk" | "plan" | "decorate" | "friends") => void;
}

export function ActionBar({ activeTab = null, onTabSelect }: ActionBarProps) {
  return (
    <nav className="action-tab-bar" aria-label="하단 게임 액션 메뉴">
      {/* 1. 할일 (Tasks) */}
      <button
        type="button"
        className={`tab-item ${activeTab === "tasks" ? "active" : ""}`}
        onClick={() => onTabSelect("tasks")}
      >
        <svg className="tab-icon" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="3" y="2" width="10" height="12" fill="var(--px-white)" />
          <rect x="5" y="5" width="6" height="1" fill="var(--px-ink)" />
          <rect x="5" y="8" width="6" height="1" fill="var(--px-ink)" />
          <rect x="5" y="11" width="4" height="1" fill="var(--px-ink)" />
        </svg>
        <span>할일</span>
      </button>

      {/* 2. 대화 (Dialogue / Talk) */}
      <button
        type="button"
        className={`tab-item ${activeTab === "talk" ? "active" : ""}`}
        onClick={() => onTabSelect("talk")}
      >
        <svg className="tab-icon" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="2" y="3" width="12" height="8" fill="var(--px-white)" />
          <rect x="3" y="11" width="4" height="2" fill="var(--px-white)" />
          <rect x="5" y="6" width="2" height="2" fill="var(--px-ink)" />
          <rect x="9" y="6" width="2" height="2" fill="var(--px-ink)" />
        </svg>
        <span>대화</span>
      </button>

      {/* 3. 계획 (Plan) */}
      <button
        type="button"
        className={`tab-item ${activeTab === "plan" ? "active" : ""}`}
        onClick={() => onTabSelect("plan")}
      >
        <svg className="tab-icon" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="3" y="2" width="2" height="12" fill="var(--px-ink)" />
          <rect x="5" y="3" width="7" height="5" fill="var(--px-oak)" />
        </svg>
        <span>계획</span>
      </button>

      {/* 4. 꾸미기 (Decorate) */}
      <button
        type="button"
        className={`tab-item ${activeTab === "decorate" ? "active" : ""}`}
        onClick={() => onTabSelect("decorate")}
      >
        <svg className="tab-icon" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="3" y="6" width="10" height="2" fill="var(--px-wood-mid)" />
          <rect x="4" y="8" width="2" height="5" fill="var(--px-wood-mid)" />
          <rect x="10" y="8" width="2" height="5" fill="var(--px-wood-mid)" />
        </svg>
        <span>꾸미기</span>
      </button>

      {/* 5. 친구 (Friends) */}
      <button
        type="button"
        className={`tab-item ${activeTab === "friends" ? "active" : ""}`}
        onClick={() => onTabSelect("friends")}
      >
        <svg className="tab-icon" viewBox="0 0 16 16" shapeRendering="crispEdges">
          <rect x="3" y="3" width="4" height="4" fill="var(--px-denim)" />
          <rect x="9" y="3" width="4" height="4" fill="var(--px-oak)" />
          <rect x="2" y="8" width="6" height="4" fill="var(--px-denim)" />
          <rect x="8" y="8" width="6" height="4" fill="var(--px-oak)" />
        </svg>
        <span>친구</span>
      </button>
    </nav>
  );
}
