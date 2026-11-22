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
      style={{
        backgroundColor: "#fee2e2",
        borderBottom: "1px solid #fca5a5",
        color: "#991b1b",
        padding: "10px 16px",
        fontSize: "13px",
        fontWeight: 600,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "6px",
        textAlign: "center",
        zIndex: 40,
      }}
    >
      <span>⚠️</span>
      <span>{message}</span>
    </div>
  );
}
