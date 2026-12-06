"use client";

import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import type { ChatActionDto } from "@/lib/contracts";
import { Icon } from "@/components/shell/Icon";
import { SurfaceRenderer, type SurfaceActionPayload } from "./surface/SurfaceRenderer";
import { isTallToolSurface, type RoomThemeId } from "./surface/roomTheme";
import type { RoomToolItem } from "./ToolTray";
import styles from "./room.module.css";

/**
 * Renders the currently open tool's A2UI surface inline directly above the composer —
 * or in a clean mobile bottom sheet on <= 640px viewports when the tool surface is tall.
 */
export function ToolSurfaceHost({
  tool,
  isNarrow,
  roomTheme = "neutral",
  pending,
  nickname,
  petId,
  previewMode,
  onClose,
  onOpenCustomFood,
  onAction,
}: {
  tool: RoomToolItem | null;
  isNarrow: boolean;
  roomTheme?: RoomThemeId;
  pending?: boolean;
  nickname?: string | null;
  petId?: number;
  previewMode?: boolean;
  onClose: () => void;
  onOpenCustomFood?: (query: string) => void;
  onAction: (action: ChatActionDto, payload: SurfaceActionPayload) => void;
}) {
  useEffect(() => {
    if (!tool?.surface) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tool, onClose]);

  if (!tool?.surface) return null;

  const useSheet = isNarrow && isTallToolSurface(tool.surface);
  const surfaceNode = (
    <SurfaceRenderer
      surface={tool.surface}
      pending={pending}
      nickname={nickname}
      petId={petId}
      previewMode={previewMode}
      variant="tool"
      onOpenCustomFood={onOpenCustomFood}
      onAction={onAction}
    />
  );

  if (useSheet) {
    const sheetEl = (
      <div
        className={styles.toolSheetScrim}
        data-room-theme={roomTheme}
        role="dialog"
        aria-modal="true"
        aria-label={tool.label}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className={styles.toolSheet}>
          <div className={styles.toolSheetHandle} aria-hidden />
          <div className={styles.inlineToolHead}>
            <span className={styles.inlineToolTitle}>{tool.label}</span>
            <button
              type="button"
              className={styles.inlineToolClose}
              aria-label="도구 닫기"
              onClick={onClose}
            >
              <Icon name="close" size={18} />
            </button>
          </div>
          <div className={styles.toolSheetBody}>{surfaceNode}</div>
        </div>
      </div>
    );
    if (typeof document !== "undefined") {
      return createPortal(sheetEl, document.querySelector(".rs-root") ?? document.body);
    }
    return sheetEl;
  }

  return (
    <div className={styles.inlineToolWrap} role="region" aria-label={tool.label}>
      <div className={styles.inlineToolHead}>
        <span className={styles.inlineToolTitle}>{tool.label}</span>
        <button
          type="button"
          className={styles.inlineToolClose}
          aria-label="도구 닫기"
          onClick={onClose}
        >
          <Icon name="close" size={16} />
        </button>
      </div>
      {surfaceNode}
    </div>
  );
}
