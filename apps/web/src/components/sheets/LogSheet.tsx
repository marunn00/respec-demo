"use client";

import React from "react";

export interface LogMessage {
  id?: number;
  role: "user" | "pet";
  speakerName: string;
  time: string;
  content: string;
}

export interface LogSheetProps {
  visible?: boolean;
  petName: string;
  messages: LogMessage[];
  onClose: () => void;
}

export function LogSheet({
  visible = true,
  petName,
  messages,
  onClose,
}: LogSheetProps) {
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
              <rect x="2" y="2" width="12" height="10" fill="var(--px-ink)" />
              <rect x="4" y="4" width="8" height="2" fill="var(--px-cream)" />
              <rect x="4" y="8" width="5" height="2" fill="var(--px-cream)" />
            </svg>
            <span>대화 기록: {petName}와의 목표 대화</span>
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
          <div className="log-transcript-box">
            {messages.map((msg, index) => {
              const isPet = msg.role === "pet";
              return (
                <div
                  key={msg.id || index}
                  className={`log-bubble-item ${isPet ? "pet" : "user"}`}
                >
                  <span
                    className="log-speaker-label"
                    style={{ textAlign: isPet ? "left" : "right" }}
                  >
                    {msg.speakerName} ({msg.time})
                  </span>
                  <div className="log-msg-box">&quot;{msg.content}&quot;</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
