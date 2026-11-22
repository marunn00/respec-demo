"use client";

import React from "react";

interface ErrorBannerProps {
  message?: string;
}

export function ErrorBanner({
  message = "서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.",
}: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className="error-banner hud-interactive"
      style={{
        backgroundColor: "var(--px-peach)",
        border: "2px solid var(--px-ink)",
        boxShadow: "0 2px 0 var(--px-ink)",
        color: "var(--px-ink)",
        padding: "8px 12px",
        fontSize: "12px",
        fontWeight: 800,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "6px",
        textAlign: "center",
        width: "100%",
        zIndex: 200,
      }}
    >
      <span>⚠️</span>
      <span>{message}</span>
    </div>
  );
}
