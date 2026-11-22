"use client";

import React from "react";

export type TabType = "room" | "shop" | "friends";

interface TabBarProps {
  activeTab: TabType;
  onChangeTab: (tab: TabType) => void;
  inventoryCount?: number;
}

export function TabBar({ activeTab, onChangeTab }: TabBarProps) {
  const tabs = [
    { id: "room" as const, label: "내 마이룸", icon: "🏠" },
    { id: "shop" as const, label: "가구 상점", icon: "🛍️" },
    { id: "friends" as const, label: "친구 방", icon: "👥" },
  ];

  return (
    <nav
      style={{
        position: "sticky",
        bottom: 0,
        zIndex: 25,
        backgroundColor: "#ffffff",
        borderTop: "1px solid #e2e8f0",
        display: "flex",
        justifyContent: "space-around",
        alignItems: "center",
        padding: "8px 12px 14px",
        boxShadow: "0 -2px 10px rgba(0, 0, 0, 0.04)",
      }}
    >
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            onClick={() => onChangeTab(tab.id)}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 3,
              padding: "6px 16px",
              borderRadius: 12,
              backgroundColor: isActive ? "#eef2ff" : "transparent",
              color: isActive ? "#4f46e5" : "#64748b",
              fontWeight: isActive ? 700 : 500,
              fontSize: 12,
              transition: "all 0.15s ease",
              minWidth: 80,
            }}
          >
            <span style={{ fontSize: 20 }}>{tab.icon}</span>
            <span>{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
