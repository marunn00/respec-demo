"use client";

import React from "react";
import type { BubblePlacement } from "./bubbleUtils";

export interface SpeechBubbleProps {
  speakerName: string;
  speakerColor?: string;
  stepBadge?: string;
  text?: string;
  isThinking?: boolean;
  thinkingCaption?: string;
  placement?: BubblePlacement;
  showNextButton?: boolean;
  onNextSentence?: () => void;
  children?: React.ReactNode;
  visible?: boolean;
  onClick?: () => void;
  style?: React.CSSProperties;
  bubbleRef?: React.Ref<HTMLDivElement>;
}

export function SpeechBubble({
  speakerName,
  speakerColor = "var(--px-wood-mid)",
  stepBadge = "대화",
  text,
  isThinking = false,
  thinkingCaption = "계획 설계 중...",
  placement,
  showNextButton = false,
  onNextSentence,
  children,
  visible = true,
  onClick,
  style,
  bubbleRef,
}: SpeechBubbleProps) {
  if (!visible) return null;

  const tailStyle = placement?.tailStyle || "tail-down";

  // Tail positioning styles
  const tailPositionStyle: React.CSSProperties = {};
  if (tailStyle === "tail-down") {
    tailPositionStyle.bottom = -8;
    if (placement?.tailOffset?.left !== undefined) {
      tailPositionStyle.left = placement.tailOffset.left;
      tailPositionStyle.transform = "translateX(-50%)";
    } else {
      tailPositionStyle.left = "50%";
      tailPositionStyle.transform = "translateX(-50%)";
    }
  } else if (tailStyle === "tail-up") {
    tailPositionStyle.top = -8;
    if (placement?.tailOffset?.left !== undefined) {
      tailPositionStyle.left = placement.tailOffset.left;
      tailPositionStyle.transform = "translateX(-50%)";
    } else {
      tailPositionStyle.left = "50%";
      tailPositionStyle.transform = "translateX(-50%)";
    }
  } else if (tailStyle === "tail-right") {
    tailPositionStyle.right = -8;
    tailPositionStyle.top = placement?.tailOffset?.top ?? 38;
    tailPositionStyle.transform = "translateY(-50%)";
  }

  return (
    <div
      ref={bubbleRef}
      className="speech-bubble-anchor"
      style={{
        top: placement?.top !== undefined ? `${placement.top}px` : undefined,
        left: placement?.left !== undefined ? `${placement.left}px` : undefined,
        ...style,
      }}
      onClick={onClick}
    >
      <div className="pixel-bubble-card">
        {/* Bubble Header */}
        <div className="bubble-header-tag">
          <span className="bubble-speaker-name" style={{ color: speakerColor }}>
            <svg width="10" height="10" viewBox="0 0 10 10" shapeRendering="crispEdges">
              <rect x="1" y="1" width="8" height="8" fill={speakerColor} />
              <rect x="3" y="3" width="2" height="2" fill="var(--px-ink)" />
              <rect x="6" y="3" width="2" height="2" fill="var(--px-ink)" />
            </svg>
            <span>{speakerName}</span>
          </span>
          {stepBadge && <span className="bubble-step-badge">{stepBadge}</span>}
        </div>

        {/* Bubble Body */}
        <div className="bubble-text-content">
          {isThinking ? (
            <div className="thinking-dots-box">
              <div className="dot-square" />
              <div className="dot-square" />
              <div className="dot-square" />
              <span className="thinking-caption">{thinkingCaption}</span>
            </div>
          ) : (
            <>
              <span>{text}</span>
              {showNextButton && (
                <button
                  type="button"
                  className="next-sentence-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onNextSentence?.();
                  }}
                >
                  <span>다음</span>
                  <svg width="8" height="6" viewBox="0 0 8 6" shapeRendering="crispEdges">
                    <rect x="0" y="0" width="8" height="2" fill="var(--px-oak)" />
                    <rect x="2" y="2" width="4" height="2" fill="var(--px-oak)" />
                    <rect x="3" y="4" width="2" height="2" fill="var(--px-oak)" />
                  </svg>
                </button>
              )}
            </>
          )}
        </div>

        {/* Embedded Children (e.g. quick actions) */}
        {children}
      </div>

      {/* Pixel Tail */}
      {tailStyle === "tail-down" && (
        <svg
          className="bubble-tail tail-down"
          width="18"
          height="10"
          viewBox="0 0 18 10"
          shapeRendering="crispEdges"
          style={tailPositionStyle}
        >
          <rect x="3" y="0" width="12" height="3" fill="var(--px-cream)" />
          <rect x="0" y="0" width="3" height="3" fill="var(--px-ink)" />
          <rect x="15" y="0" width="3" height="3" fill="var(--px-ink)" />
          <rect x="5" y="3" width="8" height="2" fill="var(--px-cream)" />
          <rect x="3" y="3" width="2" height="2" fill="var(--px-ink)" />
          <rect x="13" y="3" width="2" height="2" fill="var(--px-ink)" />
          <rect x="7" y="5" width="4" height="2" fill="var(--px-cream)" />
          <rect x="5" y="5" width="2" height="2" fill="var(--px-ink)" />
          <rect x="11" y="5" width="2" height="2" fill="var(--px-ink)" />
          <rect x="7" y="7" width="4" height="3" fill="var(--px-ink)" />
        </svg>
      )}

      {tailStyle === "tail-up" && (
        <svg
          className="bubble-tail tail-up"
          width="18"
          height="10"
          viewBox="0 0 18 10"
          shapeRendering="crispEdges"
          style={tailPositionStyle}
        >
          <rect x="7" y="0" width="4" height="3" fill="var(--px-ink)" />
          <rect x="5" y="3" width="2" height="2" fill="var(--px-ink)" />
          <rect x="11" y="3" width="2" height="2" fill="var(--px-ink)" />
          <rect x="7" y="3" width="4" height="2" fill="var(--px-cream)" />
          <rect x="3" y="5" width="2" height="2" fill="var(--px-ink)" />
          <rect x="13" y="5" width="2" height="2" fill="var(--px-ink)" />
          <rect x="5" y="5" width="8" height="2" fill="var(--px-cream)" />
          <rect x="0" y="7" width="3" height="3" fill="var(--px-ink)" />
          <rect x="15" y="7" width="3" height="3" fill="var(--px-ink)" />
          <rect x="3" y="7" width="12" height="3" fill="var(--px-cream)" />
        </svg>
      )}

      {tailStyle === "tail-right" && (
        <svg
          className="bubble-tail tail-right"
          width="10"
          height="18"
          viewBox="0 0 10 18"
          shapeRendering="crispEdges"
          style={tailPositionStyle}
        >
          <rect x="0" y="3" width="3" height="12" fill="var(--px-cream)" />
          <rect x="0" y="0" width="3" height="3" fill="var(--px-ink)" />
          <rect x="0" y="15" width="3" height="3" fill="var(--px-ink)" />
          <rect x="3" y="5" width="2" height="8" fill="var(--px-cream)" />
          <rect x="3" y="3" width="2" height="2" fill="var(--px-ink)" />
          <rect x="3" y="13" width="2" height="2" fill="var(--px-ink)" />
          <rect x="5" y="7" width="2" height="4" fill="var(--px-cream)" />
          <rect x="5" y="5" width="2" height="2" fill="var(--px-ink)" />
          <rect x="5" y="11" width="2" height="2" fill="var(--px-ink)" />
          <rect x="7" y="7" width="3" height="4" fill="var(--px-ink)" />
        </svg>
      )}
    </div>
  );
}
