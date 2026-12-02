"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { PanelKey } from "@/hooks/useGameState";
import { getPetChat } from "@/lib/apiClient";
import {
  buildRecommendedQuestions,
  type ChatQuestionSuggestion,
} from "@/lib/chatSuggestions";
import type { PetSummary } from "@/lib/pets";
import { PixelIcon } from "./PixelIcon";

/** Computes whether the inline chat composer should be visible/active. */
export function resolveChatComposerOpen(
  chatOpen: boolean,
  hasActivePet: boolean
): boolean {
  return chatOpen && hasActivePet;
}

export interface ChatSendOptions {
  photo?: File | null;
  verifyCare?: boolean;
}

export interface BottomNavProps {
  nickname?: string | null;
  activePet: PetSummary | null;
  activePanel: PanelKey | null;
  todoCount: number;
  submittingChat: boolean;
  chatRefreshKey?: number;
  onChatOpenChange?: (open: boolean) => void;
  onOpenChatHistory?: () => void;
  onTogglePanel: (panel: PanelKey) => void;
  onSendChat: (message: string, opts?: ChatSendOptions) => Promise<boolean>;
}

export function BottomNav({
  nickname,
  activePet,
  activePanel,
  todoCount,
  submittingChat,
  chatRefreshKey = 0,
  onChatOpenChange,
  onOpenChatHistory,
  onTogglePanel,
  onSendChat,
}: BottomNavProps) {
  const [chatOpen, setChatOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [attachedPhoto, setAttachedPhoto] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [verifyCare, setVerifyCare] = useState(true);
  const [dragOver, setDragOver] = useState(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState(true);
  const [recentMessages, setRecentMessages] = useState<
    Array<{ role: string; content: string }>
  >([]);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const hasActivePet = Boolean(activePet);

  useEffect(() => {
    if (!hasActivePet && chatOpen) {
      setChatOpen(false);
    }
  }, [hasActivePet, chatOpen]);

  useEffect(() => {
    onChatOpenChange?.(resolveChatComposerOpen(chatOpen, hasActivePet));
  }, [chatOpen, hasActivePet, onChatOpenChange]);

  useEffect(() => {
    if (!chatOpen || !activePet || !nickname) return;
    let cancelled = false;
    void getPetChat(nickname, activePet.id)
      .then((res) => {
        if (!cancelled) {
          setRecentMessages(
            res.messages.map((m) => ({ role: m.role, content: m.content }))
          );
        }
      })
      .catch(() => {
        // Fallback silently to default domain suggestions
      });
    return () => {
      cancelled = true;
    };
  }, [chatOpen, activePet?.id, nickname, chatRefreshKey]);

  const recommendedQuestions = useMemo(() => {
    if (!activePet) return [];
    return buildRecommendedQuestions({
      category: activePet.category,
      track: activePet.track,
      messages: recentMessages,
      limit: 3,
    });
  }, [activePet, recentMessages]);

  const hasPersonalizedSuggestions = recommendedQuestions.some(
    (item) => item.reason !== "popular"
  );

  useEffect(() => {
    if (!attachedPhoto) {
      setPhotoPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(attachedPhoto);
    setPhotoPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [attachedPhoto]);

  const attachImageFile = (file: File | null | undefined) => {
    if (!file || !file.type.startsWith("image/")) return;
    setAttachedPhoto(file);
    setVerifyCare(true);
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imgItem = items.find((item) => item.type.startsWith("image/"));
    if (imgItem) {
      const file = imgItem.getAsFile();
      if (file) {
        e.preventDefault();
        attachImageFile(file);
      }
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = Array.from(e.dataTransfer.files).find((f) =>
      f.type.startsWith("image/")
    );
    if (file) attachImageFile(file);
  };

  const isLifeReadingPet =
    activePet?.track === "life" && activePet?.category !== "companion";
  const primaryTrackPanel: PanelKey = isLifeReadingPet ? "life" : "goal";
  const primaryTrackLabel =
    activePet?.category === "companion"
      ? "루틴"
      : isLifeReadingPet
        ? "라이프"
        : "오늘";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if ((!trimmed && !attachedPhoto) || submittingChat) return;
    const ok = await onSendChat(trimmed, {
      photo: attachedPhoto,
      verifyCare: Boolean(attachedPhoto && verifyCare),
    });
    if (ok) {
      if (trimmed) {
        setRecentMessages((prev) => [...prev, { role: "user", content: trimmed }]);
      }
      setDraft("");
      setAttachedPhoto(null);
      if (photoInputRef.current) photoInputRef.current.value = "";
    }
  };

  const handleSelectSuggestion = async (questionText: string) => {
    if (submittingChat) return;
    const ok = await onSendChat(questionText, {
      photo: attachedPhoto,
      verifyCare: Boolean(attachedPhoto && verifyCare),
    });
    if (ok) {
      setRecentMessages((prev) => [
        ...prev,
        { role: "user", content: questionText },
      ]);
      setAttachedPhoto(null);
      if (photoInputRef.current) photoInputRef.current.value = "";
    }
  };

  const photoPlaceholder =
    activePet?.category === "companion"
      ? "강아지·반려동물 사진 붙여넣기(Cmd+V) 또는 질문 입력..."
      : activePet?.category === "schedule"
        ? "시간표·공부 질문이나 인증 사진 붙여넣기(Cmd+V)..."
        : "오늘 계획, 인증 사진(Cmd+V), 고민을 말해 봐...";

  return (
    <div className="bottom-hud pointer-none">
      {chatOpen && activePet ? (
        <div
          className={`chat-composer-shell pointer-auto ${dragOver ? "is-drag-over" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
        >
          {recommendedQuestions.length > 0 ? (
            suggestionsOpen ? (
              <ChatSuggestionsBox
                suggestions={recommendedQuestions}
                personalized={hasPersonalizedSuggestions}
                disabled={submittingChat}
                onSelect={(q) => void handleSelectSuggestion(q)}
                onCollapse={() => setSuggestionsOpen(false)}
              />
            ) : (
              <button
                type="button"
                className="chat-suggestions-collapsed font-pixel"
                onClick={() => setSuggestionsOpen(true)}
              >
                + 추천 질문 보기 ({recommendedQuestions.length})
              </button>
            )
          ) : null}

          {attachedPhoto && photoPreviewUrl ? (
            <div className="chat-photo-tray">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photoPreviewUrl}
                alt="첨부 사진 미리보기"
                className="chat-photo-tray__thumb"
              />
              <div className="chat-photo-tray__meta">
                <span className="chat-photo-tray__name font-copy">
                  {attachedPhoto.name || "붙여넣은 사진"}
                </span>
                <button
                  type="button"
                  className={`chat-photo-toggle font-pixel ${verifyCare ? "is-active" : ""}`}
                  onClick={() => setVerifyCare((v) => !v)}
                >
                  {verifyCare ? "사진 인증 ON (+15P)" : "일반 사진 공유"}
                </button>
              </div>
              <button
                type="button"
                className="pixel-btn pixel-btn--ghost icon-only-btn"
                aria-label="사진 제거"
                onClick={() => {
                  setAttachedPhoto(null);
                  if (photoInputRef.current) photoInputRef.current.value = "";
                }}
              >
                <PixelIcon name="close" size={12} />
              </button>
            </div>
          ) : null}

          <form
            className="chat-composer"
            onSubmit={handleSubmit}
            onPaste={handlePaste}
            aria-label="펫 대화 입력"
          >
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              className="sr-only-input"
              onChange={(e) => attachImageFile(e.target.files?.[0])}
            />
            <span className="chat-composer__target font-pixel">
              {activePet.name}
            </span>
            <button
              type="button"
              className={`pixel-btn pixel-btn--ghost chat-composer__photo font-pixel ${attachedPhoto ? "is-active" : ""}`}
              onClick={() => photoInputRef.current?.click()}
              disabled={submittingChat}
              title="사진 첨부 또는 인증 (Cmd+V 붙여넣기 지원)"
              aria-label="사진 올리기"
            >
              <span>+ 사진</span>
            </button>
            <input
              type="text"
              className="chat-composer__input font-copy"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={photoPlaceholder}
              maxLength={300}
              autoFocus
              disabled={submittingChat}
            />
            <button
              type="submit"
              className="pixel-btn pixel-btn--mint chat-composer__send font-pixel"
              disabled={submittingChat || (!draft.trim() && !attachedPhoto)}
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
        </div>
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

export interface ChatSuggestionsBoxProps {
  suggestions: ChatQuestionSuggestion[];
  personalized: boolean;
  disabled: boolean;
  onSelect: (question: string) => void;
  onCollapse: () => void;
}

export function ChatSuggestionsBox({
  suggestions,
  personalized,
  disabled,
  onSelect,
  onCollapse,
}: ChatSuggestionsBoxProps) {
  return (
    <div className="chat-suggestions-box" aria-label="추천 질문 목록">
      <div className="chat-suggestions-box__header">
        <span className="chat-suggestions-box__title font-pixel">
          {personalized
            ? "추천 질문 · 빈도·이전 대화 기반"
            : "예시 질문 · 클릭하면 바로 질문해요"}
        </span>
        <button
          type="button"
          className="chat-suggestions-box__toggle font-pixel"
          onClick={onCollapse}
          aria-label="추천 질문 접기"
        >
          접기
        </button>
      </div>
      <div className="chat-suggestions-list">
        {suggestions.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            className="chat-suggestion-item"
            disabled={disabled}
            onClick={() => onSelect(item.text)}
          >
            <span className="chat-suggestion-item__num font-pixel">
              {idx + 1}
            </span>
            <span className="chat-suggestion-item__text font-copy">
              {item.text}
            </span>
            <span
              className={`chat-suggestion-item__badge font-pixel ${
                item.reason === "followup"
                  ? "is-followup"
                  : item.reason === "frequent"
                    ? "is-frequent"
                    : ""
              }`}
            >
              {item.badge}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
