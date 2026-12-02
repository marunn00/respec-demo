"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { DialogueChip } from "@/lib/types";
import { PixelIcon } from "./PixelIcon";

export interface BubblePoint {
  x: number;
  y: number;
}

export interface BubbleSize {
  width: number;
  height: number;
}

export interface BubbleSafeInsets {
  top: number;
  bottom: number;
  right?: number;
}

export interface BubblePosition {
  left: number;
  top: number;
  placement: "top" | "bottom";
  tailOffsetX: number;
}

const BUBBLE_EDGE_MARGIN = 12;
const BUBBLE_ANCHOR_GAP = 10;
const TAIL_EDGE_PAD = 16;

function isEmojiOrVariation(ch: string): boolean {
  return /[\p{Extended_Pictographic}\uFE0F\u200D]/u.test(ch);
}

/**
 * Splits a pet speech reply into pages of at most 2 sentences,
 * preserving Korean punctuation, ellipses, decimals, and trailing emojis.
 */
export function splitBubblePages(text: string): string[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const sentences: string[] = [];
  const paragraphs = normalized
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  for (const para of paragraphs) {
    let buffer = "";
    const chars = Array.from(para);
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      buffer += ch;

      const isTerminal = ch === "!" || ch === "?" || ch === "…" || ch === ".";
      if (!isTerminal) continue;

      if (ch === "." && chars[i + 1] === ".") continue;

      const prev = i > 0 ? chars[i - 1] : "";
      const next = i + 1 < chars.length ? chars[i + 1] : "";
      if (ch === "." && /\d/.test(prev) && /\d/.test(next)) continue;
      if (ch === "." && /[A-Za-z]/.test(prev) && /\d/.test(next)) continue;

      let j = i + 1;
      while (j < chars.length && /[!?."'”’)\]\s]/.test(chars[j])) {
        buffer += chars[j];
        j++;
      }

      if (j < chars.length && isEmojiOrVariation(chars[j])) {
        let emojiEnd = j;
        while (emojiEnd < chars.length && isEmojiOrVariation(chars[emojiEnd])) {
          emojiEnd++;
        }
        const afterEmoji =
          emojiEnd >= chars.length ? "" : chars[emojiEnd];
        if (afterEmoji === "" || /\s/.test(afterEmoji)) {
          for (let k = j; k < emojiEnd; k++) {
            buffer += chars[k];
          }
          j = emojiEnd;
          while (j < chars.length && /\s/.test(chars[j])) {
            buffer += chars[j];
            j++;
          }
        }
      }

      i = j - 1;
      const trimmed = buffer.trim();
      if (trimmed) sentences.push(trimmed);
      buffer = "";
    }
    const leftover = buffer.trim();
    if (leftover) sentences.push(leftover);
  }

  const pages: string[] = [];
  for (let i = 0; i < sentences.length; i += 2) {
    pages.push(sentences.slice(i, i + 2).join(" "));
  }
  return pages;
}

/**
 * Clamps a speech bubble cleanly inside viewport & safe HUD bounds,
 * flipping above/below the pet screen anchor when near the top HUD.
 */
export function computeBubblePosition(
  anchor: BubblePoint,
  viewport: BubbleSize,
  bubbleSize: BubbleSize,
  safeInsets: BubbleSafeInsets
): BubblePosition {
  const rightMargin = Math.max(BUBBLE_EDGE_MARGIN, safeInsets.right ?? BUBBLE_EDGE_MARGIN);
  const maxLeft = Math.max(
    BUBBLE_EDGE_MARGIN,
    viewport.width - rightMargin - bubbleSize.width
  );
  const rawLeft = anchor.x - bubbleSize.width / 2;
  const left = Math.round(
    Math.max(BUBBLE_EDGE_MARGIN, Math.min(maxLeft, rawLeft))
  );

  const minTop = safeInsets.top;
  const maxTop = Math.max(
    minTop,
    viewport.height - safeInsets.bottom - bubbleSize.height
  );

  const aboveTop = anchor.y - bubbleSize.height - BUBBLE_ANCHOR_GAP;
  const belowTop = anchor.y + BUBBLE_ANCHOR_GAP;

  let placement: "top" | "bottom" = "top";
  let rawTop = aboveTop;
  if (aboveTop < minTop) {
    placement = "bottom";
    rawTop = belowTop;
  }

  const top = Math.round(Math.max(minTop, Math.min(maxTop, rawTop)));

  const minTail = Math.min(TAIL_EDGE_PAD, bubbleSize.width / 2);
  const maxTail = Math.max(minTail, bubbleSize.width - TAIL_EDGE_PAD);
  const tailOffsetX = Math.round(
    Math.max(minTail, Math.min(maxTail, anchor.x - left))
  );

  return { left, top, placement, tailOffsetX };
}

export interface HubSafeInsetsInput {
  viewportWidth: number;
  viewportHeight?: number;
  hasVisitingBanner: boolean;
  hasErrorBanner: boolean;
  chatOpen: boolean;
  editMode: boolean;
  hasDockedDrawer?: boolean;
}

/**
 * Computes dynamic HUD safe insets so speech bubbles stay clear of active banners,
 * chat composer, docked report drawers, and the 8x8 room editor bar across mobile and desktop viewports.
 */
export function computeHubSafeInsets(
  input: HubSafeInsetsInput
): BubbleSafeInsets {
  const isCompact = input.viewportWidth < 720;
  let top = isCompact ? 114 : 78;
  if (input.hasVisitingBanner) {
    top += isCompact ? 110 : 66;
  }
  if (input.hasErrorBanner) {
    top += 52;
  }

  let bottom = 84;
  if (input.chatOpen) {
    bottom += 68;
  }
  if (input.editMode) {
    bottom += isCompact ? 220 : 180;
  }

  const isLandscape =
    typeof input.viewportHeight === "number"
      ? input.viewportWidth > input.viewportHeight
      : input.viewportWidth >= 1024;
  const drawerDocked =
    Boolean(input.hasDockedDrawer) &&
    (input.viewportWidth >= 1024 || (input.viewportWidth >= 768 && isLandscape));
  const drawerWidth = input.viewportWidth >= 1280 ? 440 : 390;
  const right = drawerDocked ? drawerWidth + 26 : undefined;

  return right !== undefined ? { top, bottom, right } : { top, bottom };
}

export interface PetBubbleProps {
  petName: string;
  text: string;
  factBadge?: string | null;
  isThinking?: boolean;
  isProactive?: boolean;
  actionLabel?: string | null;
  onAction?: () => void;
  chips?: DialogueChip[];
  onChipSelect?: (chip: DialogueChip) => void;
  seq: number;
  anchor: BubblePoint | null;
  viewport: BubbleSize;
  safeInsets: BubbleSafeInsets;
  onDismiss: () => void;
}

export function PetBubble({
  petName,
  text,
  factBadge,
  isThinking = false,
  isProactive = false,
  actionLabel = null,
  onAction,
  chips,
  onChipSelect,
  seq,
  anchor,
  viewport,
  safeInsets,
  onDismiss,
}: PetBubbleProps) {
  const pages = useMemo(() => splitBubblePages(text), [text]);
  const [pageIndex, setPageIndex] = useState(0);
  const [typedCount, setTypedCount] = useState(0);
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const [measuredSize, setMeasuredSize] = useState<BubbleSize>({
    width: 248,
    height: 92,
  });

  const currentPageText = pages[pageIndex] ?? "";
  const charArray = useMemo(
    () => Array.from(currentPageText),
    [currentPageText]
  );

  useEffect(() => {
    setPageIndex(0);
    setTypedCount(0);
  }, [seq, text]);

  useEffect(() => {
    if (isThinking || charArray.length === 0) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      setTypedCount(charArray.length);
      return;
    }

    setTypedCount(0);
    const timer = window.setInterval(() => {
      setTypedCount((prev) => {
        if (prev >= charArray.length) {
          window.clearInterval(timer);
          return prev;
        }
        return prev + 1;
      });
    }, 22);

    return () => window.clearInterval(timer);
  }, [isThinking, pageIndex, seq, charArray]);

  useEffect(() => {
    const el = bubbleRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setMeasuredSize((prev) =>
        Math.abs(prev.width - rect.width) > 2 ||
        Math.abs(prev.height - rect.height) > 2
          ? { width: Math.round(rect.width), height: Math.round(rect.height) }
          : prev
      );
    }
  }, [pageIndex, typedCount, isThinking, factBadge, viewport.width]);

  if (!isThinking && pages.length === 0) return null;

  const effectiveAnchor: BubblePoint = anchor ?? {
    x: Math.round(viewport.width / 2),
    y: Math.round(viewport.height * 0.44),
  };

  const pos = computeBubblePosition(
    effectiveAnchor,
    viewport,
    measuredSize,
    safeInsets
  );

  const isTyping = !isThinking && typedCount < charArray.length;
  const visibleText = isTyping
    ? charArray.slice(0, typedCount).join("")
    : currentPageText;
  const hasNextPage = pageIndex < pages.length - 1;

  const handleTapBubble = () => {
    if (isThinking) return;
    if (isTyping) {
      setTypedCount(charArray.length);
      return;
    }
    if (hasNextPage) {
      setPageIndex((p) => p + 1);
      return;
    }
    onDismiss();
  };

  return (
    <div
      ref={bubbleRef}
      role="dialog"
      aria-label={`${petName} 말풍선`}
      className="pet-bubble pointer-auto"
      style={{
        left: `${pos.left}px`,
        top: `${pos.top}px`,
        maxWidth: `${Math.min(280, Math.max(200, viewport.width - 24))}px`,
      }}
      onClick={handleTapBubble}
    >
      <div className="pet-bubble__header">
        <span className="pet-bubble__speaker font-pixel">
          {isProactive ? "[선톡] " : ""}
          {petName}
        </span>
        {factBadge ? (
          <span className="pet-bubble__badge font-pixel">{factBadge}</span>
        ) : null}
        <button
          type="button"
          className="pet-bubble__close"
          aria-label="말풍선 닫기"
          onClick={(e) => {
            e.stopPropagation();
            onDismiss();
          }}
        >
          <span className="pet-bubble__close-box" aria-hidden="true">
            <PixelIcon name="close" size={12} />
          </span>
        </button>
      </div>

      <div className="pet-bubble__body font-pixel">
        {isThinking ? (
          <span className="pet-bubble__thinking" aria-label="생각 중">
            <span className="thinking-dot">.</span>
            <span className="thinking-dot">.</span>
            <span className="thinking-dot">.</span>
          </span>
        ) : (
          <span>{visibleText}</span>
        )}
      </div>

      {!isThinking && !isTyping && !hasNextPage && chips && chips.length > 0 && onChipSelect ? (
        <div className="pet-bubble__chips" role="group" aria-label="이어서 할 이야기">
          {chips.map((chip) => (
            <button
              key={`${chip.intentId}-${chip.label}`}
              type="button"
              className="pet-bubble__chip font-pixel"
              onClick={(e) => {
                e.stopPropagation();
                onChipSelect(chip);
              }}
            >
              {chip.label}
            </button>
          ))}
        </div>
      ) : null}

      {!isThinking && pages.length > 0 ? (
        <div className="pet-bubble__footer font-pixel">
          <span>
            {pages.length > 1 ? `${pageIndex + 1}/${pages.length}` : "터치 닫기"}
          </span>
          <div className="pet-bubble__footer-actions">
            {actionLabel && onAction ? (
              <button
                type="button"
                className="pet-bubble__action font-pixel"
                onClick={(e) => {
                  e.stopPropagation();
                  onAction();
                }}
              >
                <span>{actionLabel}</span>
                <PixelIcon name="chevronRight" size={10} />
              </button>
            ) : null}
            {hasNextPage ? (
              <span className="pet-bubble__next">
                다음 <PixelIcon name="chevronRight" size={10} />
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      <span
        className={`pet-bubble__tail pet-bubble__tail--${pos.placement}`}
        style={{ left: `${pos.tailOffsetX}px` }}
        aria-hidden="true"
      />
    </div>
  );
}
