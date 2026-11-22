"use client";

import React from "react";

export interface PetMenuProps {
  visible?: boolean;
  onTalk?: () => void;
  onPet?: () => void;
  onTasks?: () => void;
}

export function PetMenu({
  visible = true,
  onTalk,
  onPet,
  onTasks,
}: PetMenuProps) {
  if (!visible) return null;

  return (
    <div className="pet-quick-actions-bar">
      <button
        type="button"
        className="quick-action-chip primary"
        onClick={(e) => {
          e.stopPropagation();
          onTalk?.();
        }}
      >
        <svg width="12" height="12" viewBox="0 0 12 12" shapeRendering="crispEdges">
          <rect x="2" y="2" width="8" height="6" fill="var(--px-white)" />
          <rect x="3" y="8" width="3" height="2" fill="var(--px-white)" />
          <rect x="4" y="4" width="1" height="2" fill="var(--px-ink)" />
          <rect x="7" y="4" width="1" height="2" fill="var(--px-ink)" />
        </svg>
        <span>대화하기</span>
      </button>

      <button
        type="button"
        className="quick-action-chip"
        onClick={(e) => {
          e.stopPropagation();
          onPet?.();
        }}
      >
        {/* Heart/Hand pixel icon */}
        <svg width="12" height="12" viewBox="0 0 12 12" shapeRendering="crispEdges">
          <rect x="2" y="3" width="3" height="2" fill="var(--px-coral)" />
          <rect x="7" y="3" width="3" height="2" fill="var(--px-coral)" />
          <rect x="1" y="5" width="10" height="2" fill="var(--px-coral)" />
          <rect x="2" y="7" width="8" height="2" fill="var(--px-coral)" />
          <rect x="4" y="9" width="4" height="2" fill="var(--px-coral)" />
        </svg>
        <span>쓰다듬기</span>
      </button>

      <button
        type="button"
        className="quick-action-chip"
        onClick={(e) => {
          e.stopPropagation();
          onTasks?.();
        }}
      >
        {/* Checkbox pixel icon */}
        <svg width="12" height="12" viewBox="0 0 12 12" shapeRendering="crispEdges">
          <rect x="1" y="1" width="10" height="10" fill="var(--px-ink)" />
          <rect x="3" y="3" width="6" height="6" fill="var(--px-white)" />
          <rect x="5" y="5" width="2" height="2" fill="var(--px-oak)" />
        </svg>
        <span>퀘스트</span>
      </button>
    </div>
  );
}
