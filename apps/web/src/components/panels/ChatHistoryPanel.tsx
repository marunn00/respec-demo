"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { PanelKey } from "@/hooks/useGameState";
import { formatApiError, getPetChatMessages } from "@/lib/apiClient";
import { extractChatPhotoContent } from "@/lib/chatPhotoFormat";
import type { ChatMessageSummary } from "@/lib/llm/agent";
import type { PetSummary } from "@/lib/pets";
import type { PetTrack } from "@/lib/types";
import type { ChatSendOptions } from "../hud/BottomNav";
import { PixelIcon } from "../hud/PixelIcon";
import { shouldApplyAsyncResult } from "./EvolutionPanel";

/** Maps a stored assistant factBadge to its corresponding detail report drawer. */
export function resolveChatBadgeTargetPanel(
  factBadge: string | null | undefined,
  track: PetTrack
): PanelKey | null {
  if (!factBadge) return null;
  if (track === "life" && /운세 풀이|사주|궁합/.test(factBadge)) {
    return "life";
  }
  if (
    track === "goal" &&
    /목표 계획|플랜|할 일|태스크|인증 보너스/.test(factBadge)
  ) {
    return "goal";
  }
  return null;
}

export interface ChatHistoryPanelProps {
  nickname: string;
  pet: PetSummary | null;
  pets: PetSummary[];
  refreshKey?: number;
  submittingChat: boolean;
  onSelectPet: (petId: number) => void;
  onOpenPanel: (panel: PanelKey) => void;
  onSendChat: (message: string, opts?: ChatSendOptions) => Promise<boolean>;
  onError: (msg: string) => void;
}

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ChatHistoryPanel({
  nickname,
  pet,
  pets,
  refreshKey = 0,
  submittingChat,
  onSelectPet,
  onOpenPanel,
  onSendChat,
  onError,
}: ChatHistoryPanelProps) {
  const [messages, setMessages] = useState<ChatMessageSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState("");
  const [attachedPhoto, setAttachedPhoto] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [verifyCare, setVerifyCare] = useState(true);
  const [dragOver, setDragOver] = useState(false);

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const activePetIdRef = useRef<number | null>(pet?.id ?? null);
  activePetIdRef.current = pet?.id ?? null;
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMessages([]);
    setDraft("");
    setAttachedPhoto(null);
  }, [pet?.id]);

  useEffect(() => {
    if (!attachedPhoto) {
      setPhotoPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(attachedPhoto);
    setPhotoPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [attachedPhoto]);

  const loadHistory = useCallback(
    async (isCancelled?: () => boolean) => {
      if (!pet) {
        setMessages([]);
        return;
      }
      const requestPetId = pet.id;
      setLoading(true);
      try {
        const res = await getPetChatMessages(nickname, requestPetId);
        if (
          isCancelled?.() ||
          !shouldApplyAsyncResult(requestPetId, activePetIdRef.current)
        ) {
          return;
        }
        setMessages(res.messages);
      } catch (err) {
        if (
          !isCancelled?.() &&
          shouldApplyAsyncResult(requestPetId, activePetIdRef.current)
        ) {
          onErrorRef.current(formatApiError(err));
        }
      } finally {
        if (
          !isCancelled?.() &&
          shouldApplyAsyncResult(requestPetId, activePetIdRef.current)
        ) {
          setLoading(false);
        }
      }
    },
    [nickname, pet]
  );

  useEffect(() => {
    let cancelled = false;
    void loadHistory(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [pet?.id, nickname, refreshKey, loadHistory]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  if (!pet) {
    return (
      <div className="panel-empty font-copy">
        <p>먼저 상단에서 AI 펫을 입양하거나 선택해 주세요.</p>
      </div>
    );
  }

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if ((!trimmed && !attachedPhoto) || submittingChat) return;
    const ok = await onSendChat(trimmed, {
      photo: attachedPhoto,
      verifyCare: Boolean(attachedPhoto && verifyCare),
    });
    if (ok) {
      setDraft("");
      setAttachedPhoto(null);
      if (photoInputRef.current) photoInputRef.current.value = "";
    }
  };

  return (
    <div className="panel-section chat-history-panel">
      {/* Quick Pet Switcher */}
      {pets.length > 1 ? (
        <div className="panel-tabs" role="tablist" aria-label="대화 기록 펫 선택">
          {pets.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={p.id === pet.id}
              className={`pixel-chip font-pixel ${
                p.id === pet.id ? "is-active" : ""
              }`}
              onClick={() => onSelectPet(p.id)}
            >
              {p.name}
            </button>
          ))}
        </div>
      ) : null}

      {/* Conversation Log */}
      <div className="chat-history-list">
        {loading && messages.length === 0 ? (
          <p className="panel-card__meta font-copy">대화 기록을 불러오는 중...</p>
        ) : messages.length === 0 ? (
          <div className="panel-empty font-copy">
            <p style={{ margin: 0 }}>
              아직 {pet.name}와 나눈 대화가 없어요. 아래에서 질문하거나 사진을 바로 붙여넣어(Cmd+V) 보세요!
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === "user";
            const parsedMsg = extractChatPhotoContent(msg.content);
            const targetPanel = isUser
              ? null
              : resolveChatBadgeTargetPanel(msg.factBadge, pet.track);

            return (
              <div
                key={msg.id}
                className={`chat-history-msg ${
                  isUser ? "chat-history-msg--user" : "chat-history-msg--assistant"
                }`}
              >
                <div className="chat-history-msg__meta font-pixel">
                  <span>
                    {isUser
                      ? nickname
                      : `${msg.isProactive ? "[선톡] " : ""}${pet.name}`}
                  </span>
                  {msg.factBadge ? (
                    <span className="status-tag status-tag--mint">
                      {msg.factBadge}
                    </span>
                  ) : null}
                  <span>{formatMessageTime(msg.createdAt)}</span>
                </div>

                {parsedMsg.imagePath ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={parsedMsg.imagePath}
                    alt="대화 첨부 사진"
                    className="chat-history-msg__photo"
                  />
                ) : null}

                {parsedMsg.text ? (
                  <p className="chat-history-msg__body font-copy">
                    {parsedMsg.text}
                  </p>
                ) : null}

                {targetPanel ? (
                  <div className="chat-history-msg__actions">
                    <button
                      type="button"
                      className="pixel-btn pixel-btn--amber font-pixel"
                      onClick={() => onOpenPanel(targetPanel)}
                    >
                      <span>리포트 열기</span>
                      <PixelIcon name="chevronRight" size={12} />
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })
        )}
        <div ref={listEndRef} />
      </div>

      {/* Inline Chat Composer inside Drawer */}
      <div
        className={`chat-history-composer-wrap ${dragOver ? "is-drag-over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
      >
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
          className="chat-history-composer"
          onSubmit={handleSubmit}
          onPaste={handlePaste}
          aria-label="대화 기록 내 빠른 전송"
        >
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            className="sr-only-input"
            onChange={(e) => attachImageFile(e.target.files?.[0])}
          />
          <button
            type="button"
            className={`pixel-btn pixel-btn--ghost chat-composer__photo font-pixel ${attachedPhoto ? "is-active" : ""}`}
            onClick={() => photoInputRef.current?.click()}
            disabled={submittingChat}
            title="사진 올리기·인증 (Cmd+V 붙여넣기 지원)"
            aria-label="사진 올리기"
          >
            <span>+ 사진</span>
          </button>
          <input
            type="text"
            className="pixel-input font-copy"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              pet.category === "companion"
                ? "강아지 사진 붙여넣기(Cmd+V) 또는 질문..."
                : `${pet.name}에게 말 걸기 또는 사진 붙여넣기(Cmd+V)...`
            }
            maxLength={300}
            disabled={submittingChat}
          />
          <button
            type="submit"
            className="pixel-btn pixel-btn--mint font-pixel"
            disabled={submittingChat || (!draft.trim() && !attachedPhoto)}
            aria-label="전송"
          >
            <PixelIcon name="send" size={14} />
            <span>{submittingChat ? "응답 중..." : "보내기"}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
