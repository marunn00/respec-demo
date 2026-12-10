"use client";

import React, { useEffect } from "react";
import { PixelIcon } from "../hud/PixelIcon";

export interface SafetyModalProps {
  open: boolean;
  kind: "crisis" | "eating_disorder" | "emergency";
  message: string;
  onClose: () => void;
}

export function SafetyModal({
  open,
  kind,
  message,
  onClose,
}: SafetyModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop pointer-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="safety-modal-title"
    >
      <div
        className="pixel-modal safety-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pixel-modal__header">
          <div className="pixel-modal__title-wrap">
            <PixelIcon name="alert" size={16} />
            <h2 id="safety-modal-title" className="pixel-modal__title font-pixel">
              {kind === "emergency"
                ? "운동을 멈춰 주세요"
                : kind === "eating_disorder"
                ? "건강과 안전을 위한 안내"
                : "도움이 필요할 때 언제든 연락해 주세요"}
            </h2>
          </div>
        </div>

        <div className="pixel-modal__body font-copy">
          <p className="safety-modal__message">{message}</p>

          <div className="safety-modal__hotlines">
            {kind === "emergency" ? (
              <div className="safety-hotline-card">
                <span className="safety-hotline-card__num font-pixel">119</span>
                <span className="safety-hotline-card__desc">응급 신고 (가슴 통증 · 심한 어지럼 · 숨참 · 실신)</span>
              </div>
            ) : null}
            <div className="safety-hotline-card">
              <span className="safety-hotline-card__num font-pixel">109</span>
              <span className="safety-hotline-card__desc">
                자살예방 상담전화 (24시간 무료)
              </span>
            </div>
            <div className="safety-hotline-card">
              <span className="safety-hotline-card__num font-pixel">
                1577-0199
              </span>
              <span className="safety-hotline-card__desc">
                정신건강 위기상담전화 (24시간)
              </span>
            </div>
            <div className="safety-hotline-card">
              <span className="safety-hotline-card__num font-pixel">1388</span>
              <span className="safety-hotline-card__desc">
                청소년 전화 (만 9~24세 · 24시간)
              </span>
            </div>
          </div>
        </div>

        <div className="pixel-modal__footer">
          <button
            type="button"
            className="pixel-btn pixel-btn--mint safety-modal__confirm font-pixel"
            onClick={onClose}
          >
            안내 확인했어요
          </button>
        </div>
      </div>
    </div>
  );
}
