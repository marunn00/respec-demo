"use client";

import React from "react";
import type { PlanDraft } from "@/lib/contractTypes";

export interface PlanSheetProps {
  visible?: boolean;
  goalTitle: string;
  plan: PlanDraft;
  currentPhaseIndex?: number;
  onClose: () => void;
  onConfirmPlan?: () => void;
  isConfirming?: boolean;
  canConfirm?: boolean;
}

export function PlanSheet({
  visible = true,
  goalTitle,
  plan,
  currentPhaseIndex = 1,
  onClose,
  onConfirmPlan,
  isConfirming = false,
  canConfirm = false,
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
            <img
              src="/assets/icon_plan.png"
              alt=""
              className="icon-pixel-md"
              style={{ marginRight: 6 }}
            />
            <span>목표 계획: {goalTitle}</span>
          </div>
          <button
            type="button"
            className="btn-sheet-close"
            onClick={onClose}
            title="닫기"
          >
            <img src="/assets/icon_close.png" alt="닫기" className="icon-pixel-sm" />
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
            <span>전체 로드맵 개요</span>
            <span style={{ color: "var(--px-oak)" }}>{plan.summary || "설계 완료"}</span>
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
                      {isPast ? (
                        <img src="/assets/icon_check.png" alt="완료" className="icon-pixel-sm" />
                      ) : (
                        phase.index
                      )}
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
                        ? "100% 달성 완료"
                        : isCurrent
                        ? `진행 중 · ${phase.tasks.length}개 과제 실천`
                        : `${phase.weeks}주 구성 · 단계별 과제`}
                    </div>
                    {/* Phase task previews */}
                    <div style={{ marginTop: 4, display: "flex", flexDirection: "column", gap: 2 }}>
                      {phase.tasks.map((pt, pIdx) => (
                        <div
                          key={pIdx}
                          style={{
                            fontSize: "10px",
                            color: "var(--px-ink)",
                            background: "rgba(255,255,255,0.6)",
                            padding: "2px 6px",
                            border: "1px dashed var(--px-grey)",
                          }}
                        >
                          • {pt.title} (+{pt.difficulty * 10}P)
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {canConfirm && onConfirmPlan && (
            <div style={{ padding: "12px 10px 4px 10px" }}>
              <button
                type="button"
                className="btn-sheet-action"
                onClick={onConfirmPlan}
                disabled={isConfirming}
                style={{
                  width: "100%",
                  padding: "12px",
                  background: "var(--px-honey)",
                  border: "2px solid var(--px-ink)",
                  boxShadow: "2px 2px 0 var(--px-ink)",
                  fontWeight: 900,
                  fontSize: "13px",
                  cursor: isConfirming ? "not-allowed" : "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                }}
              >
                <img src="/assets/icon_points.png" alt="" className="icon-pixel-md" />
                {isConfirming ? "계획 확정 중..." : "이 계획으로 목표 시작하기 (+50P 보너스!)"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
