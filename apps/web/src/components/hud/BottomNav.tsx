"use client";

import React, { useEffect, useState } from "react";
import type { PanelKey } from "@/hooks/useGameState";
import type { PetSummary } from "@/lib/pets";
import { PixelIcon } from "./PixelIcon";

/** Computes whether the inline chat composer should be visible/active. */
export function resolveChatComposerOpen(
  chatOpen: boolean,
  hasActivePet: boolean
): boolean {
  return chatOpen && hasActivePet;
}

export interface BottomNavProps {
  activePet: PetSummary | null;
  activePanel: PanelKey | null;
  todoCount: number;
  submittingChat: boolean;
  onChatOpenChange?: (open: boolean) => void;
  onOpenChatHistory?: () => void;
  onTogglePanel: (panel: PanelKey) => void;
  onSendChat: (message: string) => Promise<boolean>;
}

export function BottomNav({
  activePet,
  activePanel,
  todoCount,
  submittingChat,
  onChatOpenChange,
  onOpenChatHistory,
  onTogglePanel,
  onSendChat,
}: BottomNavProps) {
  const [chatOpen, setChatOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const hasActivePet = Boolean(activePet);

  useEffect(() => {
    if (!hasActivePet && chatOpen) {
      setChatOpen(false);
    }
  }, [hasActivePet, chatOpen]);

  useEffect(() => {
    onChatOpenChange?.(resolveChatComposerOpen(chatOpen, hasActivePet));
  }, [chatOpen, hasActivePet, onChatOpenChange]);

  const isMealPet = activePet?.category === "meal";
  const primaryTrackPanel: PanelKey =
    activePet?.track === "life" ? "life" : isMealPet ? "meal" : "goal";
  const primaryTrackLabel =
    activePet?.track === "life" ? "라이프" : isMealPet ? "식단" : "오늘";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || submittingChat) return;
    const ok = await onSendChat(trimmed);
    if (ok) {
      setDraft("");
    }
  };

  return (
    <div className="bottom-hud pointer-none">
      {chatOpen && activePet ? (
        <form
          className="chat-composer pointer-auto"
          onSubmit={handleSubmit}
          aria-label="펫 대화 입력"
        >
          <span className="chat-composer__target font-pixel">
            {activePet.name}
          </span>
          <input
            type="text"
            className="chat-composer__input font-copy"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="오늘 계획, 인증, 고민을 말해 봐..."
            maxLength={300}
            autoFocus
            disabled={submittingChat}
          />
          <button
            type="submit"
            className="pixel-btn pixel-btn--mint chat-composer__send font-pixel"
            disabled={submittingChat || !draft.trim()}
            aria-label="전송"
          >
            <PixelIcon name="send" size={14} />
          </button>
          {onOpenChatHistory ? (
            <button
              type="button"
              className="pixel-btn pixel-btn--ghost chat-composer__history font-pixel"
              onClick={onOpenChatHistory}
              aria-label="대화 기록 보기"
            >
              기록
            </button>
          ) : null}
          <button
            type="button"
            className="pixel-btn pixel-btn--ghost chat-composer__close"
            onClick={() => setChatOpen(false)}
            aria-label="입력창 닫기"
          >
            <PixelIcon name="close" size={14} />
          </button>
        </form>
      ) : null}

      <nav className="bottom-nav pointer-auto" aria-label="하단 주 메뉴">
        <button
          type="button"
          className={`bottom-nav__btn font-pixel ${
            activePanel === primaryTrackPanel ? "is-active" : ""
          }`}
          onClick={() => onTogglePanel(primaryTrackPanel)}
        >
          <span className="bottom-nav__icon-wrap">
            <PixelIcon
              name={primaryTrackPanel === "life" ? "life" : "goal"}
              size={16}
            />
            {primaryTrackPanel === "goal" && todoCount > 0 ? (
              <span className="bottom-nav__badge font-pixel">
                {todoCount > 9 ? "9+" : todoCount}
              </span>
            ) : null}
          </span>
          <span>{primaryTrackLabel}</span>
        </button>

        <button
          type="button"
          className={`bottom-nav__btn font-pixel ${chatOpen ? "is-active" : ""}`}
          onClick={() => setChatOpen((prev) => !prev)}
          disabled={!activePet}
        >
          <PixelIcon name="chat" size={16} />
          <span>대화</span>
        </button>

        <button
          type="button"
          className={`bottom-nav__btn font-pixel ${
            activePanel === "evolution" ? "is-active" : ""
          }`}
          onClick={() => onTogglePanel("evolution")}
        >
          <PixelIcon name="evolve" size={16} />
          <span>진화도감</span>
        </button>

        <button
          type="button"
          className={`bottom-nav__btn font-pixel ${
            activePanel === "shop" ? "is-active" : ""
          }`}
          onClick={() => onTogglePanel("shop")}
        >
          <PixelIcon name="shop" size={16} />
          <span>꾸미기</span>
        </button>

        <button
          type="button"
          className={`bottom-nav__btn font-pixel ${
            activePanel === "friends" ? "is-active" : ""
          }`}
          onClick={() => onTogglePanel("friends")}
        >
          <PixelIcon name="friends" size={16} />
          <span>친구</span>
        </button>
      </nav>
    </div>
  );
}
