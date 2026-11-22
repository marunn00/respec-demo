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
            <img
              src="/assets/icon_log.png"
              alt=""
              className="icon-pixel-md"
              style={{ marginRight: 6 }}
            />
            <span>대화 기록: {petName}와의 목표 대화</span>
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
          <div className="log-transcript-box">
            {messages.length === 0 ? (
              <div style={{ textAlign: "center", padding: "20px 0", color: "var(--px-dark-grey)" }}>
                아직 나눈 대화가 없습니다.
              </div>
            ) : (
              messages.map((msg, index) => {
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
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
