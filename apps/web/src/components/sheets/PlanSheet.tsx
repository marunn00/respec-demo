"use client";

import React from "react";
import type { PlanDraft } from "@/lib/contractTypes";

export interface PlanSheetProps {
  visible?: boolean;
  goalTitle: string;
  plan: PlanDraft;
  currentPhaseIndex?: number;
  onClose: () => void;
}

export function PlanSheet({
  visible = true,
  goalTitle,
  plan,
  currentPhaseIndex = 2,
  onClose,
}: PlanSheetProps) {
  if (!visible) return null;

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet">
        {/* Header */}
        <div className="sheet-header">
          <div className="sheet-title">
            <svg width="16" height="16" viewBox="0 0 16 16" shapeRendering="crispEdges">
              <rect x="2" y="2" width="3" height="12" fill="var(--px-ink)" />
              <rect x="5" y="3" width="9" height="6" fill="var(--px-oak)" />
            </svg>
            <span>목표 계획: {goalTitle}</span>
          </div>
          <button
            type="button"
            className="btn-sheet-close"
            onClick={onClose}
            title="닫기"
          >
            ✕
          </button>
        </div>

        {/* Scroll Body */}
        <div className="sheet-scroll-body">
          {/* Progress Summary Header */}
          <div
            style={{
              background: "var(--px-cream-dark)",
              border: "1px solid var(--px-ink)",
              padding: "8px 10px",
              display: "flex",
              justifyContent: "space-between",
              fontSize: "11.5px",
              fontWeight: 700,
            }}
          >
            <span>전체 로드맵 진척도</span>
            <span style={{ color: "var(--px-oak)" }}>38% 진행 중 (D-21)</span>
          </div>

          {/* Timeline Track */}
          <div className="timeline-track-box">
            {plan.phases.map((phase, idx) => {
              const isPast = phase.index < currentPhaseIndex;
              const isCurrent = phase.index === currentPhaseIndex;
              const isFuture = phase.index > currentPhaseIndex;
              const isLast = idx === plan.phases.length - 1;

              return (
                <div key={phase.index} className="timeline-stage-row">
                  {/* Node Col */}
                  <div className="timeline-node-col">
                    <div
                      className={`timeline-badge ${
                        isPast ? "done" : isCurrent ? "current" : "locked"
                      }`}
                    >
                      {isPast ? "✓" : phase.index}
                    </div>
                    {!isLast && <div className="timeline-line" />}
                  </div>

                  {/* Card Col */}
                  <div
                    className={`timeline-card ${isCurrent ? "current" : ""}`}
                    style={{ opacity: isFuture ? 0.8 : 1 }}
                  >
                    <div
                      style={{
                        fontSize: "12.5px",
                        fontWeight: 800,
                        color: isPast
                          ? "var(--px-green-dark)"
                          : isCurrent
                          ? "var(--px-oak)"
                          : "var(--px-dark-grey)",
                      }}
                    >
                      {phase.title}
                    </div>
                    <div
                      style={{
                        fontSize: "10.5px",
                        color: "var(--px-dark-grey)",
                        marginTop: "2px",
                      }}
                    >
                      {isPast
                        ? "100% 달성 완료 · +150P 획득"
                        : isCurrent
                        ? "진행 67% (2/3 과제 완료) · 일일 목표 진행 중"
                        : `잠김 · ${phase.index - 1}주차 완료 시 자동 해금`}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
