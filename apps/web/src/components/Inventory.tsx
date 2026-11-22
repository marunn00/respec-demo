"use client";

import React from "react";
import { InventoryRoomItem } from "./types";
import { ItemImage } from "./ItemImage";
import { CATALOG } from "./mockData";

interface InventoryProps {
  inventory: InventoryRoomItem[];
  selectedItem: InventoryRoomItem | null;
  onSelectItem: (item: InventoryRoomItem | null) => void;
  onGoToShop?: () => void;
}

export function Inventory({
  inventory,
  selectedItem,
  onSelectItem,
  onGoToShop,
}: InventoryProps) {
  const getCatalogInfo = (code: string) => {
    return CATALOG.find((c) => c.code === code);
  };

  return (
    <div
      style={{
        padding: "12px 16px",
        backgroundColor: "#f8fafc",
        borderTop: "1px solid #e2e8f0",
        marginTop: "auto",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontSize: 16 }}>📦</span>
          <span style={{ fontSize: 13, fontWeight: 700, color: "#334155" }}>
            보유 가구 인벤토리
          </span>
          <span
            style={{
              fontSize: 11,
              backgroundColor: "#e2e8f0",
              color: "#475569",
              padding: "1px 6px",
              borderRadius: 10,
              fontWeight: 600,
            }}
          >
            {inventory.length}개
          </span>
        </div>

        {selectedItem && (
          <button
            onClick={() => onSelectItem(null)}
            style={{
              fontSize: 11,
              color: "#64748b",
              textDecoration: "underline",
            }}
          >
            선택 해제
          </button>
        )}
      </div>

      {inventory.length === 0 ? (
        <div
          style={{
            padding: "20px 12px",
            textAlign: "center",
            backgroundColor: "#ffffff",
            borderRadius: 12,
            border: "1px dashed #cbd5e1",
          }}
        >
          <p style={{ fontSize: 13, color: "#64748b", marginBottom: 8 }}>
            보유 중인 가구가 없습니다.
          </p>
          {onGoToShop && (
            <button
              onClick={onGoToShop}
              style={{
                fontSize: 12,
                padding: "6px 14px",
                backgroundColor: "#4f46e5",
                color: "#ffffff",
                borderRadius: 8,
                fontWeight: 600,
                boxShadow: "0 2px 4px rgba(79, 70, 229, 0.2)",
              }}
            >
              상점에서 가구 구경하기 →
            </button>
          )}
        </div>
      ) : (
        <div
          style={{
            display: "flex",
            gap: 10,
            overflowX: "auto",
            paddingBottom: 4,
            paddingTop: 2,
            WebkitOverflowScrolling: "touch",
          }}
        >
          {inventory.map((item) => {
            const isSelected = selectedItem?.id === item.id;
            const meta = getCatalogInfo(item.itemCode);

            return (
              <div
                key={item.id}
                onClick={() => {
                  if (isSelected) {
                    onSelectItem(null);
                  } else {
                    onSelectItem(item);
                  }
                }}
                style={{
                  flexShrink: 0,
                  width: 76,
                  padding: "8px 6px",
                  borderRadius: 12,
                  backgroundColor: isSelected ? "#eef2ff" : "#ffffff",
                  border: isSelected ? "2px solid #4f46e5" : "1px solid #e2e8f0",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 4,
                  cursor: "pointer",
                  transform: isSelected ? "translateY(-2px)" : "none",
                  boxShadow: isSelected
                    ? "0 4px 10px rgba(79, 70, 229, 0.2)"
                    : "0 1px 3px rgba(0,0,0,0.04)",
                  transition: "all 0.15s ease",
                  position: "relative",
                }}
              >
                {isSelected && (
                  <span
                    style={{
                      position: "absolute",
                      top: 4,
                      right: 4,
                      fontSize: 8,
                      backgroundColor: "#4f46e5",
                      color: "#ffffff",
                      padding: "1px 4px",
                      borderRadius: 4,
                      fontWeight: 700,
                    }}
                  >
                    배치중
                  </span>
                )}

                <ItemImage itemCode={item.itemCode} size={42} />

                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: isSelected ? "#4f46e5" : "#334155",
                    textAlign: "center",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    maxWidth: 68,
                  }}
                >
                  {meta?.name || item.itemCode}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
