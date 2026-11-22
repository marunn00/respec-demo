"use client";

import React, { useState } from "react";
import type { InterviewOption } from "@/lib/contractTypes";

export interface ReplyChipsProps {
  mode: "choices" | "confirm" | "none";
  title?: string;
  stepInfo?: string;
  options?: InterviewOption[];
  onSelectChoice?: (choiceText: string) => void;
  onConfirmPlan?: () => void;
  onModifyPlan?: () => void;
  flyingText?: string | null;
}

export function ReplyChips({
  mode,
  title = "모디의 질문에 답하기",
  stepInfo = "인터뷰 1/3",
  options = [],
  onSelectChoice,
  onConfirmPlan,
  onModifyPlan,
  flyingText,
}: ReplyChipsProps) {
  const [isCustomInputOpen, setIsCustomInputOpen] = useState(false);
  const [customInputValue, setCustomInputValue] = useState("");

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (customInputValue.trim()) {
      onSelectChoice?.(`직접 입력: ${customInputValue.trim()}`);
      setCustomInputValue("");
      setIsCustomInputOpen(false);
    }
  };

  return (
    <>
      {/* Flying answer pill for thinking state */}
      {flyingText && (
        <div className="user-flying-answer">
          <svg width="12" height="12" viewBox="0 0 12 12" shapeRendering="crispEdges" style={{ marginRight: 4 }}>
            <rect x="2" y="1" width="8" height="7" fill="var(--px-lamp)" />
            <rect x="3" y="8" width="3" height="2" fill="var(--px-lamp)" />
            <rect x="4" y="3" width="4" height="2" fill="var(--px-ink)" />
          </svg>
          <span>&quot;{flyingText}&quot;</span>
        </div>
      )}

      {/* Choice Dock (Talk state) */}
      {mode === "choices" && (
        <div className="dialogue-choice-dock">
          <div className="choice-dock-header">
            <span>{title}</span>
            {stepInfo && <span>{stepInfo}</span>}
          </div>

          {options.map((opt, i) => {
            const isRec = opt.tag === "추천";
            const isHard = opt.tag === "스파르타";
            return (
              <button
                key={i}
                type="button"
                className={`choice-chip-btn ${isRec ? "recommended" : ""}`}
                onClick={() => onSelectChoice?.(opt.label)}
              >
                <span>{opt.label}</span>
                {opt.tag && (
                  <span className={`choice-tag ${isRec ? "tag-rec" : isHard ? "tag-hard" : ""}`}>
                    {opt.tag}
                  </span>
                )}
              </button>
            );
          })}

          {/* Custom Input Button / Form (No emoji! Dot pencil icon) */}
          {!isCustomInputOpen ? (
            <button
              type="button"
              className="choice-chip-btn"
              style={{ background: "#f4f1e4" }}
              onClick={() => setIsCustomInputOpen(true)}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--px-dark-grey)" }}>
                {/* Dot pencil icon */}
                <svg width="12" height="12" viewBox="0 0 12 12" shapeRendering="crispEdges">
                  <rect x="8" y="1" width="2" height="2" fill="var(--px-oak)" />
                  <rect x="6" y="3" width="2" height="2" fill="var(--px-honey)" />
                  <rect x="4" y="5" width="2" height="2" fill="var(--px-honey)" />
                  <rect x="2" y="7" width="2" height="2" fill="var(--px-honey)" />
                  <rect x="1" y="9" width="2" height="2" fill="var(--px-ink)" />
                  <rect x="9" y="2" width="2" height="2" fill="var(--px-oak)" />
                </svg>
                <span>직접 일정 입력하기...</span>
              </span>
              <span className="choice-tag">입력</span>
            </button>
          ) : (
            <form onSubmit={handleCustomSubmit} style={{ display: "flex", gap: 6, marginTop: 2 }}>
              <input
                type="text"
                autoFocus
                value={customInputValue}
                onChange={(e) => setCustomInputValue(e.target.value)}
                placeholder="예: 주말 4시간 집중"
                style={{
                  flex: 1,
                  padding: "8px 10px",
                  fontSize: 12,
                  fontFamily: "inherit",
                  border: "2px solid var(--px-ink)",
                  background: "var(--px-white)",
                  color: "var(--px-ink)",
                  outline: "none",
                }}
              />
              <button
                type="submit"
                className="choice-tag tag-rec"
                style={{ minHeight: 40, padding: "0 12px", cursor: "pointer" }}
              >
                전송
              </button>
              <button
                type="button"
                className="choice-tag"
                style={{ minHeight: 40, padding: "0 10px", cursor: "pointer" }}
                onClick={() => setIsCustomInputOpen(false)}
              >
                취소
              </button>
            </form>
          )}
        </div>
      )}

      {/* Plan Confirm/Modify Dock (Reply state) */}
      {mode === "confirm" && (
        <div className="reply-action-dock">
          <button type="button" className="btn-plan-confirm" onClick={onConfirmPlan}>
            <svg width="12" height="10" viewBox="0 0 12 10" shapeRendering="crispEdges">
              <rect x="1" y="4" width="2" height="3" fill="var(--px-white)" />
              <rect x="3" y="7" width="2" height="2" fill="var(--px-white)" />
              <rect x="5" y="5" width="2" height="2" fill="var(--px-white)" />
              <rect x="7" y="3" width="2" height="2" fill="var(--px-white)" />
              <rect x="9" y="1" width="2" height="2" fill="var(--px-white)" />
            </svg>
            <span>이대로 계획 확정 (+50P)</span>
          </button>
          <button type="button" className="btn-plan-modify" onClick={onModifyPlan}>
            <svg width="10" height="10" viewBox="0 0 10 10" shapeRendering="crispEdges">
              <rect x="7" y="1" width="2" height="2" fill="var(--px-ink)" />
              <rect x="5" y="3" width="2" height="2" fill="var(--px-ink)" />
              <rect x="3" y="5" width="2" height="2" fill="var(--px-ink)" />
              <rect x="1" y="7" width="2" height="2" fill="var(--px-ink)" />
            </svg>
            <span>세부 수정</span>
          </button>
        </div>
      )}
    </>
  );
}
