"use client";

import React, { useState } from "react";
import { RoomGrid } from "./RoomGrid";
import { PlacedRoomItem, GuestbookEntry } from "./types";

interface FriendsTabProps {
  myNickname: string;
  selectedFriend: string;
  onSelectFriend: (friendNickname: string) => void;
  placedItems: PlacedRoomItem[];
  guestbook: GuestbookEntry[];
  onAddGuestbook: (message: string) => Promise<{ success: boolean; message?: string }>;
}

export function FriendsTab({
  myNickname,
  selectedFriend,
  onSelectFriend,
  placedItems,
  guestbook,
  onAddGuestbook,
}: FriendsTabProps) {
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const friends = [
    { nickname: "jisu", name: "지수", desc: "공부방 인테리어 장인" },
    { nickname: "hyunwoo", name: "현우", desc: "고양이 쿠션 매니아" },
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
      } else {
        alert(res.message || "방명록 작성에 실패했습니다.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      style={{
        padding: "12px 14px 24px",
        overflowY: "auto",
        flex: 1,
        backgroundColor: "#f8fafc",
      }}
    >
      {/* Friends Selector Buttons */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: "#475569", marginBottom: 8 }}>
          👥 친구 방 파도타기
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {friends.map((f) => {
            const isSelected = selectedFriend === f.nickname;
            return (
              <button
                key={f.nickname}
                onClick={() => onSelectFriend(f.nickname)}
                style={{
                  flex: 1,
                  padding: "10px 8px",
                  borderRadius: 12,
                  backgroundColor: isSelected ? "#4f46e5" : "#ffffff",
                  color: isSelected ? "#ffffff" : "#1e293b",
                  border: isSelected ? "1px solid #4f46e5" : "1px solid #cbd5e1",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 3,
                  boxShadow: isSelected
                    ? "0 4px 10px rgba(79, 70, 229, 0.25)"
                    : "0 1px 3px rgba(0,0,0,0.05)",
                  transition: "all 0.15s ease",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <span style={{ fontSize: 14 }}>{isSelected ? "✨" : "🏠"}</span>
                  <span style={{ fontWeight: 800, fontSize: 14 }}>{f.nickname}</span>
                </div>
                <span
                  style={{
                    fontSize: 10,
                    opacity: isSelected ? 0.9 : 0.6,
                  }}
                >
                  {f.desc}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Friend's 8x8 Room (Read-only) */}
      <div
        style={{
          backgroundColor: "#ffffff",
          borderRadius: 16,
          border: "1px solid #e2e8f0",
          padding: "8px 4px 12px",
          marginBottom: 16,
          boxShadow: "0 2px 6px rgba(0,0,0,0.03)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "4px 12px 8px",
            borderBottom: "1px solid #f1f5f9",
            marginBottom: 6,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 15 }}>🛋️</span>
            <span style={{ fontWeight: 800, fontSize: 14, color: "#1e293b" }}>
              {selectedFriend}님의 마이룸
            </span>
          </div>
          <span
            style={{
              fontSize: 11,
              backgroundColor: "#f1f5f9",
              color: "#64748b",
              padding: "2px 8px",
              borderRadius: 12,
              fontWeight: 600,
            }}
          >
            읽기 전용
          </span>
        </div>

        <RoomGrid placedItems={placedItems} readOnly={true} />
      </div>

      {/* Guestbook Section */}
      <div
        style={{
          backgroundColor: "#ffffff",
          borderRadius: 16,
          border: "1px solid #e2e8f0",
          padding: "14px",
          boxShadow: "0 2px 6px rgba(0,0,0,0.03)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 16 }}>📝</span>
            <span style={{ fontWeight: 800, fontSize: 14, color: "#1e293b" }}>
              방명록 ({guestbook.length})
            </span>
          </div>
          <span style={{ fontSize: 11, color: "#94a3b8" }}>최신순</span>
        </div>

        {/* Input Form */}
        <form
          onSubmit={handleSubmit}
          style={{
            display: "flex",
            gap: 8,
            marginBottom: 14,
          }}
        >
          <input
            type="text"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={`${selectedFriend}님에게 응원의 한마디 남기기...`}
            maxLength={100}
            disabled={isSubmitting}
            style={{
              flex: 1,
              padding: "10px 12px",
              borderRadius: 10,
              border: "1px solid #cbd5e1",
              fontSize: 13,
              outline: "none",
              backgroundColor: "#f8fafc",
            }}
          />
          <button
            type="submit"
            disabled={isSubmitting || !message.trim()}
            style={{
              padding: "10px 16px",
              borderRadius: 10,
              backgroundColor: message.trim() ? "#4f46e5" : "#cbd5e1",
              color: "#ffffff",
              fontSize: 13,
              fontWeight: 700,
              whiteSpace: "nowrap",
              cursor: message.trim() ? "pointer" : "not-allowed",
              boxShadow: message.trim() ? "0 2px 6px rgba(79, 70, 229, 0.25)" : "none",
            }}
          >
            {isSubmitting ? "등록..." : "남기기"}
          </button>
        </form>

        {/* Guestbook List */}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {guestbook.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: "24px 12px",
                color: "#94a3b8",
                fontSize: 13,
                backgroundColor: "#f8fafc",
                borderRadius: 10,
              }}
            >
              아직 남겨진 방명록이 없습니다. 첫 방명록을 남겨보세요! ✨
            </div>
          ) : (
            guestbook.map((entry) => {
              const isMine = entry.authorName === myNickname;
              return (
                <div
                  key={entry.id}
                  style={{
                    backgroundColor: isMine ? "#eef2ff" : "#f8fafc",
                    border: isMine ? "1px solid #c7d2fe" : "1px solid #f1f5f9",
                    padding: "10px 12px",
                    borderRadius: 12,
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <span style={{ fontSize: 12 }}>✍️</span>
                      <span
                        style={{
                          fontWeight: 700,
                          fontSize: 12,
                          color: isMine ? "#4338ca" : "#334155",
                        }}
                      >
                        {entry.authorName}
                        {isMine && " (나)"}
                      </span>
                    </div>
                    {entry.createdAt && (
                      <span style={{ fontSize: 10, color: "#94a3b8" }}>
                        {formatTime(entry.createdAt)}
                      </span>
                    )}
                  </div>
                  <p
                    style={{
                      fontSize: 13,
                      color: "#1e293b",
                      wordBreak: "break-all",
                      lineHeight: 1.4,
                    }}
                  >
                    {entry.message}
                  </p>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

function formatTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return "";
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(
      d.getMinutes()
    ).padStart(2, "0")}`;
  } catch {
    return "";
  }
}
