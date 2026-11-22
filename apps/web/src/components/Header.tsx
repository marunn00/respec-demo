"use client";

import React from "react";

interface HeaderProps {
  nickname: string;
  points: number;
  activeTab: "room" | "shop" | "friends";
  viewingFriend?: string | null;
  onBackToMyRoom?: () => void;
}

export function Header({
  nickname,
  points,
  activeTab,
  viewingFriend,
  onBackToMyRoom,
}: HeaderProps) {
  return (
    <header
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "14px 16px",
        backgroundColor: "#ffffff",
        borderBottom: "1px solid #e2e8f0",
        position: "sticky",
        top: 0,
        zIndex: 20,
        boxShadow: "0 2px 4px rgba(0,0,0,0.02)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 20 }}>🐾</span>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span
              style={{
                fontWeight: 800,
                fontSize: 16,
                letterSpacing: "-0.5px",
                color: "#1e293b",
              }}
            >
              re:spec
            </span>
            <span
              style={{
                fontSize: 11,
                padding: "2px 6px",
                backgroundColor: "#eef2ff",
                color: "#4f46e5",
                borderRadius: 4,
                fontWeight: 600,
              }}
            >
              모바일 마이룸
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 2 }}>
            <span style={{ fontSize: 13, color: "#64748b" }}>
              {viewingFriend && activeTab === "friends" ? (
                <>
                  <strong style={{ color: "#0f172a" }}>{viewingFriend}</strong>님의 방
                </>
              ) : (
                <>
                  닉네임: <strong style={{ color: "#0f172a" }}>{nickname}</strong>
                </>
              )}
            </span>

            {viewingFriend && activeTab === "friends" && onBackToMyRoom && (
              <button
                onClick={onBackToMyRoom}
                style={{
                  fontSize: 11,
                  padding: "1px 6px",
                  borderRadius: 4,
                  backgroundColor: "#f1f5f9",
                  color: "#475569",
                  fontWeight: 600,
                  marginLeft: 4,
                }}
              >
                내 방 가기
              </button>
            )}
          </div>
        </div>
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          backgroundColor: "#fef3c7",
          border: "1px solid #fde68a",
          padding: "6px 12px",
          borderRadius: 20,
        }}
      >
        <span style={{ fontSize: 16 }}>🪙</span>
        <span
          style={{
            fontWeight: 800,
            fontSize: 14,
            color: "#b45309",
            letterSpacing: "-0.3px",
          }}
        >
          {points.toLocaleString()} P
        </span>
      </div>
    </header>
  );
}
