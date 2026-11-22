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
        <img src="/assets/icon_tasks.png" alt="" className="tab-icon icon-pixel-md" />
        <span>할일</span>
      </button>

      {/* 2. 대화 (Dialogue / Talk) */}
      <button
        type="button"
        className={`tab-item ${activeTab === "talk" ? "active" : ""}`}
        onClick={() => onTabSelect("talk")}
      >
        <img src="/assets/icon_chat.png" alt="" className="tab-icon icon-pixel-md" />
        <span>대화</span>
      </button>

      {/* 3. 계획 (Plan) */}
      <button
        type="button"
        className={`tab-item ${activeTab === "plan" ? "active" : ""}`}
        onClick={() => onTabSelect("plan")}
      >
        <img src="/assets/icon_plan.png" alt="" className="tab-icon icon-pixel-md" />
        <span>계획</span>
      </button>

      {/* 4. 꾸미기 (Decorate) */}
      <button
        type="button"
        className={`tab-item ${activeTab === "decorate" ? "active" : ""}`}
        onClick={() => onTabSelect("decorate")}
      >
        <img src="/assets/icon_decorate.png" alt="" className="tab-icon icon-pixel-md" />
        <span>꾸미기</span>
      </button>

      {/* 5. 친구 (Friends) */}
      <button
        type="button"
        className={`tab-item ${activeTab === "friends" ? "active" : ""}`}
        onClick={() => onTabSelect("friends")}
      >
        <img src="/assets/icon_friends.png" alt="" className="tab-icon icon-pixel-md" />
        <span>친구</span>
      </button>
    </nav>
  );
}
