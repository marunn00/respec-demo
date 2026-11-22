"use client";

import React, { useState } from "react";
import type { PlacedRoomItem, GuestbookEntry } from "@/components/types";
import { ItemImage } from "@/components/ItemImage";

export interface FriendsSheetProps {
  visible?: boolean;
  myNickname: string;
  selectedFriend: string;
  onSelectFriend: (friendNick: string) => void;
  placedItems: PlacedRoomItem[];
  guestbook: GuestbookEntry[];
  onAddGuestbook: (message: string) => Promise<{ success: boolean; message?: string }>;
  onClose: () => void;
}

export function FriendsSheet({
  visible = true,
  myNickname,
  selectedFriend,
  onSelectFriend,
  placedItems,
  guestbook,
  onAddGuestbook,
  onClose,
}: FriendsSheetProps) {
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  if (!visible) return null;

  const friends = [
    { nickname: "jisu", name: "지수", desc: "공부방 인테리어 장인", pet: "cat" },
    { nickname: "hyunwoo", name: "현우", desc: "고양이 쿠션 매니아", pet: "dog" },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed) return;

    try {
      setIsSubmitting(true);
      const res = await onAddGuestbook(trimmed);
      if (res.success) {
        setMessage("");
        setNotice("✨ 방명록을 남겼습니다!");
        setTimeout(() => setNotice(null), 2500);
      } else {
        setNotice(`⚠️ ${res.message || "작성에 실패했습니다."}`);
        setTimeout(() => setNotice(null), 2500);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet" style={{ maxHeight: "85vh" }}>
        {/* Header */}
        <div className="sheet-header">
          <div className="sheet-title">
            <img
              src="/assets/icon_friends.png"
              alt=""
              className="icon-pixel-md"
              style={{ marginRight: 6 }}
            />
            <span>친구의 방 구경하기</span>
          </div>
          <button
            type="button"
            className="btn-sheet-close"
            onClick={onClose}
            title="닫기"
          >
            <img src="/assets/icon_close.png" alt="닫기" className="icon-pixel-sm" />
          </button>
        </div>

        {/* Friend Selector Tabs */}
        <div
          style={{
            display: "flex",
            gap: 6,
            padding: "8px 12px",
            background: "var(--px-cream-dark)",
            borderBottom: "1px solid var(--px-ink)",
          }}
        >
          {friends.map((f) => {
            const isSelected = selectedFriend === f.nickname;
            return (
              <button
                key={f.nickname}
                type="button"
                onClick={() => onSelectFriend(f.nickname)}
                style={{
                  flex: 1,
                  padding: "6px 8px",
                  background: isSelected ? "var(--px-honey)" : "var(--px-cream)",
                  border: isSelected ? "2px solid var(--px-ink)" : "1px solid var(--px-ink)",
                  boxShadow: isSelected ? "2px 2px 0 var(--px-ink)" : "none",
                  fontWeight: 800,
                  fontSize: "11.5px",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                <img
                  src={`/assets/pet_${f.pet}_idle.png`}
                  alt=""
                  style={{
                    width: 18,
                    height: 18,
                    objectFit: "cover",
                    objectPosition: "0 0",
                    imageRendering: "pixelated",
                  }}
                />
                <span>{f.name} ({f.nickname})</span>
              </button>
            );
          })}
        </div>

        {/* Notice */}
        {notice && (
          <div
            style={{
              padding: "6px 12px",
              background: notice.startsWith("✨") ? "var(--px-lamp)" : "var(--px-peach)",
              fontSize: "11px",
              fontWeight: 700,
              textAlign: "center",
              borderBottom: "1px solid var(--px-ink)",
            }}
          >
            {notice}
          </div>
        )}

        {/* Scroll Body */}
        <div className="sheet-scroll-body" style={{ padding: "12px" }}>
          {/* Mini Room Preview */}
          <div
            style={{
              background: "var(--px-cream)",
              border: "2px solid var(--px-ink)",
              padding: "10px",
              marginBottom: "14px",
            }}
          >
            <div
              style={{
                fontSize: "11.5px",
                fontWeight: 800,
                color: "var(--px-ink)",
                marginBottom: "8px",
              }}
            >
              🏠 {selectedFriend}님의 마이룸 (배치된 가구 {placedItems.length}개)
            </div>

            {placedItems.length === 0 ? (
              <div style={{ fontSize: "11px", color: "var(--px-dark-grey)", textAlign: "center", padding: "14px 0" }}>
                아직 배치된 가구가 없습니다.
              </div>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 6,
                  background: "var(--px-white)",
                  border: "1px dashed var(--px-grey)",
                  padding: "8px",
                }}
              >
                {placedItems.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                      background: "var(--px-cream)",
                      border: "1px solid var(--px-ink)",
                      padding: "4px 6px",
                      fontSize: "10.5px",
                    }}
                  >
                    <ItemImage itemCode={item.itemCode} size={24} />
                    <span>좌표 ({item.x}, {item.y})</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Guestbook Section */}
          <div
            style={{
              background: "var(--px-cream)",
              border: "2px solid var(--px-ink)",
              padding: "10px",
            }}
          >
            <div
              style={{
                fontSize: "12px",
                fontWeight: 800,
                color: "var(--px-ink)",
                marginBottom: "8px",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <img src="/assets/icon_chat.png" alt="" className="icon-pixel-sm" />
              <span>방명록 ({guestbook.length})</span>
            </div>

            {/* Guestbook List */}
            <div
              style={{
                maxHeight: "150px",
                overflowY: "auto",
                display: "flex",
                flexDirection: "column",
                gap: 6,
                marginBottom: "10px",
              }}
            >
              {guestbook.length === 0 ? (
                <div style={{ fontSize: "11px", color: "var(--px-dark-grey)", textAlign: "center", padding: "10px 0" }}>
                  첫 번째 방명록을 남겨보세요!
                </div>
              ) : (
                guestbook.map((entry) => (
                  <div
                    key={entry.id}
                    style={{
                      background: "var(--px-white)",
                      border: "1px solid var(--px-ink)",
                      padding: "6px 8px",
                      fontSize: "11px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontWeight: 700,
                        color: "var(--px-oak)",
                        marginBottom: "2px",
                      }}
                    >
                      <span>{entry.authorName}</span>
                      <span style={{ fontSize: "9px", color: "var(--px-dark-grey)" }}>
                        {new Date(entry.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </div>
                    <div style={{ color: "var(--px-ink)" }}>{entry.message}</div>
                  </div>
                ))
              )}
            </div>

            {/* Add Message Form */}
            <form onSubmit={handleSubmit} style={{ display: "flex", gap: 6 }}>
              <input
                type="text"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="응원의 한마디를 남겨보세요!"
                maxLength={80}
                disabled={isSubmitting}
                style={{
                  flex: 1,
                  padding: "8px 10px",
                  fontSize: "11px",
                  border: "1px solid var(--px-ink)",
                  outline: "none",
                  fontFamily: "inherit",
                }}
              />
              <button
                type="submit"
                disabled={isSubmitting || !message.trim()}
                style={{
                  padding: "8px 14px",
                  background: message.trim() ? "var(--px-honey)" : "var(--px-grey)",
                  color: "var(--px-ink)",
                  border: "1px solid var(--px-ink)",
                  boxShadow: message.trim() ? "1px 1px 0 var(--px-ink)" : "none",
                  fontSize: "11px",
                  fontWeight: 800,
                  cursor: message.trim() ? "pointer" : "not-allowed",
                }}
              >
                {isSubmitting ? "등록..." : "남기기"}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
