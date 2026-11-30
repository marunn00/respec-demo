"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { PanelKey } from "@/hooks/useGameState";
import { formatApiError, getPetChatMessages } from "@/lib/apiClient";
import type { ChatMessageSummary } from "@/lib/llm/agent";
import type { PetSummary } from "@/lib/pets";
import type { PetTrack } from "@/lib/types";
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
  onSendChat: (message: string) => Promise<boolean>;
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

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const activePetIdRef = useRef<number | null>(pet?.id ?? null);
  activePetIdRef.current = pet?.id ?? null;
  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMessages([]);
    setDraft("");
  }, [pet?.id]);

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
              아직 {pet.name}와 나눈 대화가 없어요. 아래 입력창이나 말풍선으로 말을 걸어 보세요!
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === "user";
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

                <p className="chat-history-msg__body font-copy">{msg.content}</p>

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
      <form
        className="chat-history-composer"
        onSubmit={handleSubmit}
        aria-label="대화 기록 내 빠른 전송"
      >
        <input
          type="text"
          className="pixel-input font-copy"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={`${pet.name}에게 바로 말 걸기...`}
          maxLength={300}
          disabled={submittingChat}
        />
        <button
          type="submit"
          className="pixel-btn pixel-btn--mint font-pixel"
          disabled={submittingChat || !draft.trim()}
          aria-label="전송"
        >
          <PixelIcon name="send" size={14} />
          <span>{submittingChat ? "응답 중..." : "보내기"}</span>
        </button>
      </form>
    </div>
  );
}
