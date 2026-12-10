"use client";

import React from "react";
import { Icon } from "@/components/shell/Icon";

/** Shared step chrome: back button + progress, title block, scrollable body, bottom CTA above the safe area. */
export function StepFrame({
  title,
  subtitle,
  onBack,
  progress,
  cta,
  children,
  wide = false,
  backIsClose = false,
  art,
}: {
  /** Illustration shown in the open space above the card (onboarding layout, 2026-12-10). */
  art?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  onBack?: () => void;
  progress?: { index: number; total: number };
  cta?: React.ReactNode;
  children?: React.ReactNode;
  wide?: boolean;
  /** First adoption step: the top-left button closes the flow (UX §4.9) instead of going back. */
  backIsClose?: boolean;
}) {
  return (
    <section className={`rs-step ${wide ? "is-wide" : ""}`}>
      <div className="rs-step__top">
        {onBack ? (
          <button type="button" className="rs-icon-btn" onClick={onBack} aria-label={backIsClose ? "닫기" : "이전"}>
            <Icon name={backIsClose ? "close" : "back"} />
          </button>
        ) : (
          <span className="rs-step__spacer" />
        )}
        {progress ? (
          <div className="rs-step__progress" aria-label={`${progress.total}단계 중 ${progress.index + 1}단계`}>
            {Array.from({ length: progress.total }, (_, i) => (
              <i key={i} className={i <= progress.index ? "is-on" : ""} />
            ))}
          </div>
        ) : null}
        <span className="rs-step__spacer" />
      </div>
      <div className={`rs-step__body ${art ? "has-art" : ""}`}>
        {art ? <div className="rs-step__art">{art}</div> : null}
        <div className="rs-step__card">
          <header className="rs-step__head">
            <h1>{title}</h1>
            {subtitle ? <p>{subtitle}</p> : null}
          </header>
          {children}
        </div>
      </div>
      {cta ? <div className="rs-step__cta">{cta}</div> : null}
    </section>
  );
}
