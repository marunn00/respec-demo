"use client";

import React, { useEffect } from "react";
import { PixelIcon, type PixelIconName } from "../hud/PixelIcon";

export function shouldHandleDrawerEscape(opts: {
  open: boolean;
  suppressed?: boolean;
}): boolean {
  return opts.open && !opts.suppressed;
}

export interface SideDrawerProps {
  open: boolean;
  suppressed?: boolean;
  title: string;
  icon: PixelIconName;
  subtitle?: string;
  hasSubView?: boolean;
  onBack?: () => void;
  onClose: () => void;
  children: React.ReactNode;
}

export function SideDrawer({
  open,
  suppressed = false,
  title,
  icon,
  subtitle,
  hasSubView = false,
  onBack,
  onClose,
  children,
}: SideDrawerProps) {
  useEffect(() => {
    if (!shouldHandleDrawerEscape({ open, suppressed })) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      if (hasSubView && onBack) {
        onBack();
        return;
      }
      onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, suppressed, hasSubView, onBack, onClose]);

  if (!open) return null;

  const handleBackdropClick = () => {
    if (hasSubView && onBack) {
      onBack();
      return;
    }
    onClose();
  };

  return (
    <div
      className="side-drawer-backdrop pointer-auto"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={handleBackdropClick}
    >
      <aside
        className="side-drawer-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="side-drawer-sheet__header">
          <div className="side-drawer-sheet__title-group">
            {hasSubView && onBack ? (
              <button
                type="button"
                className="pixel-btn pixel-btn--ghost icon-only-btn"
                aria-label="이전 화면으로"
                onClick={onBack}
              >
                <PixelIcon name="arrowLeft" size={14} />
              </button>
            ) : (
              <span className="side-drawer-sheet__icon" aria-hidden="true">
                <PixelIcon name={icon} size={16} />
              </span>
            )}
            <div className="side-drawer-sheet__titles">
              <h2 className="side-drawer-sheet__title font-pixel">{title}</h2>
              {subtitle ? (
                <p className="side-drawer-sheet__subtitle font-copy">
                  {subtitle}
                </p>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            className="pixel-btn pixel-btn--ghost icon-only-btn"
            aria-label="패널 닫기"
            onClick={onClose}
          >
            <PixelIcon name="close" size={14} />
          </button>
        </header>

        <div className="side-drawer-sheet__body">{children}</div>
      </aside>
    </div>
  );
}
