"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";

export default function HomePage() {
  const [nickname, setNickname] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const router = useRouter();

  const handleEnter = async (targetNick: string) => {
    const trimmed = targetNick.trim();
    if (!trimmed) return;

    setIsSubmitting(true);
    try {
      // Optional call to enter API if backend is ready
      await fetch("/api/users/enter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname: trimmed }),
      }).catch(() => null);
    } catch {
      // Ignore API errors, route anyway
    }

    router.push(`/room/${encodeURIComponent(trimmed)}`);
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleEnter(nickname);
  };

  return (
    <div className="mobile-container" style={{ justifyContent: "center" }}>
      <div
        style={{
          padding: "36px 24px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
        }}
      >
        {/* Logo and Brand */}
        <div style={{ marginBottom: 28 }}>
          <div
            style={{
              fontSize: 56,
              marginBottom: 12,
              filter: "drop-shadow(0 4px 8px rgba(0,0,0,0.1))",
            }}
          >
            🐾
          </div>
          <h1
            style={{
              fontSize: 28,
              fontWeight: 900,
              color: "#1e293b",
              letterSpacing: "-0.5px",
              marginBottom: 6,
            }}
          >
            re:spec <span style={{ color: "#4f46e5" }}>리스펙</span>
          </h1>
          <p style={{ fontSize: 13, color: "#64748b", lineHeight: 1.5 }}>
            MacBook 공부펫과 연결되는
            <br />
            나만의 스마트폰 8x8 마이룸
          </p>
        </div>

        {/* Pet Greeting Speech Bubble */}
        <div
          style={{
            backgroundColor: "#eef2ff",
            border: "1px solid #c7d2fe",
            borderRadius: 16,
            padding: "14px 18px",
            marginBottom: 28,
            width: "100%",
            boxShadow: "0 2px 8px rgba(79, 70, 229, 0.08)",
            position: "relative",
          }}
        >
          <p
            style={{
              fontSize: 13,
              color: "#4338ca",
              fontWeight: 600,
              lineHeight: 1.4,
            }}
          >
            &quot;안녕! 공부 목표를 달성하고 모은 포인트로 방을 멋지게 꾸며봐!&quot;
          </p>
        </div>

        {/* Nickname Input Form */}
        <form onSubmit={onSubmit} style={{ width: "100%", marginBottom: 20 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <input
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="닉네임을 입력하세요 (예: demo)"
              maxLength={20}
              disabled={isSubmitting}
              style={{
                width: "100%",
                padding: "14px 16px",
                borderRadius: 12,
                border: "2px solid #cbd5e1",
                fontSize: 15,
                outline: "none",
                textAlign: "center",
                fontWeight: 600,
                color: "#1e293b",
                backgroundColor: "#f8fafc",
              }}
            />

            <button
              type="submit"
              disabled={isSubmitting || !nickname.trim()}
              style={{
                width: "100%",
                padding: "14px",
                borderRadius: 12,
                backgroundColor: nickname.trim() ? "#4f46e5" : "#94a3b8",
                color: "#ffffff",
                fontSize: 15,
                fontWeight: 700,
                boxShadow: nickname.trim()
                  ? "0 4px 12px rgba(79, 70, 229, 0.3)"
                  : "none",
                cursor: nickname.trim() ? "pointer" : "not-allowed",
                transition: "all 0.15s ease",
              }}
            >
              {isSubmitting ? "입장 중..." : "마이룸 입장하기 🚀"}
            </button>
          </div>
        </form>

        {/* Quick Demo Button */}
        <div style={{ width: "100%" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              margin: "12px 0",
              color: "#cbd5e1",
            }}
          >
            <div style={{ flex: 1, height: 1, backgroundColor: "#e2e8f0" }} />
            <span style={{ fontSize: 11, color: "#94a3b8" }}>또는</span>
            <div style={{ flex: 1, height: 1, backgroundColor: "#e2e8f0" }} />
          </div>

          <button
            onClick={() => handleEnter("demo")}
            disabled={isSubmitting}
            style={{
              width: "100%",
              padding: "12px",
              borderRadius: 12,
              border: "1px solid #cbd5e1",
              backgroundColor: "#ffffff",
              color: "#334155",
              fontSize: 13,
              fontWeight: 600,
              boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
            }}
          >
            📱 시연용 계정(demo)으로 바로 입장
          </button>
        </div>

        {/* Quick links to sample rooms */}
        <div style={{ marginTop: 24, display: "flex", gap: 12 }}>
          <button
            onClick={() => handleEnter("jisu")}
            style={{ fontSize: 12, color: "#64748b", textDecoration: "underline" }}
          >
            지수(jisu) 방 보기
          </button>
          <span style={{ color: "#cbd5e1" }}>·</span>
          <button
            onClick={() => handleEnter("hyunwoo")}
            style={{ fontSize: 12, color: "#64748b", textDecoration: "underline" }}
          >
            현우(hyunwoo) 방 보기
          </button>
        </div>
      </div>
    </div>
  );
}
