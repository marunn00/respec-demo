"use client";

import React, { useState } from "react";
import { PlacedRoomItem, InventoryRoomItem } from "./types";
import { ItemImage } from "./ItemImage";

interface RoomGridProps {
  placedItems: PlacedRoomItem[];
  selectedInventoryItem?: InventoryRoomItem | null;
  onPlace?: (item: InventoryRoomItem, x: number, y: number) => void;
  onUnplace?: (item: PlacedRoomItem) => void;
  readOnly?: boolean;
}

export function RoomGrid({
  placedItems,
  selectedInventoryItem,
  onPlace,
  onUnplace,
  readOnly = false,
}: RoomGridProps) {
  const [hoveredCell, setHoveredCell] = useState<{ x: number; y: number } | null>(null);

  // Build coordinate lookup map
  const itemMap = new Map<string, PlacedRoomItem>();
  for (const item of placedItems) {
    if (typeof item.x === "number" && typeof item.y === "number") {
      itemMap.set(`${item.x},${item.y}`, item);
    }
  }

  const handleCellClick = (x: number, y: number) => {
    if (readOnly) return;

    const existingItem = itemMap.get(`${x},${y}`);
    if (existingItem) {
      // Touch placed item to retrieve it
      if (onUnplace) {
        onUnplace(existingItem);
      }
    } else {
      // Touch empty cell with selected inventory item
      if (selectedInventoryItem && onPlace) {
        onPlace(selectedInventoryItem, x, y);
      }
    }
  };

  const rows = Array.from({ length: 8 }, (_, y) => y);
  const cols = Array.from({ length: 8 }, (_, x) => x);

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "8px 12px",
      }}
    >
      {/* 8x8 Grid Container */}
      <div
        style={{
          width: "100%",
          maxWidth: 360,
          aspectRatio: "1 / 1",
          display: "grid",
          gridTemplateColumns: "repeat(8, 1fr)",
          gridTemplateRows: "repeat(8, 1fr)",
          gap: 2,
          backgroundColor: "#d5c3aa",
          padding: 4,
          borderRadius: 16,
          boxShadow: "inset 0 2px 6px rgba(0,0,0,0.15), 0 4px 12px rgba(0,0,0,0.08)",
          boxSizing: "border-box",
        }}
      >
        {rows.map((y) =>
          cols.map((x) => {
            const item = itemMap.get(`${x},${y}`);
            const isHovered = hoveredCell?.x === x && hoveredCell?.y === y;
            const isTargetCandidate = !item && selectedInventoryItem && !readOnly;

            return (
              <div
                key={`${x}-${y}`}
                onClick={() => handleCellClick(x, y)}
                onMouseEnter={() => setHoveredCell({ x, y })}
                onMouseLeave={() => setHoveredCell(null)}
                style={{
                  width: "100%",
                  height: "100%",
                  backgroundImage: "url('/assets/tile_floor.png')",
                  backgroundSize: "cover",
                  backgroundRepeat: "no-repeat",
                  imageRendering: "pixelated",
                  backgroundColor:
                    (x + y) % 2 === 0 ? "#f7eedd" : "#ede1cd",
                  borderRadius: 6,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  position: "relative",
                  cursor: readOnly
                    ? "default"
                    : item
                    ? "pointer"
                    : selectedInventoryItem
                    ? "pointer"
                    : "default",
                  outline: isTargetCandidate && isHovered ? "2px dashed #4f46e5" : "none",
                  outlineOffset: -2,
                  transition: "background-color 0.1s ease, transform 0.1s ease",
                  overflow: "hidden",
                }}
              >
                {item ? (
                  <div
                    style={{
                      width: "88%",
                      height: "88%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      position: "relative",
                    }}
                    title={readOnly ? item.itemCode : "터치하여 보관함으로 회수"}
                  >
                    <ItemImage itemCode={item.itemCode} size={36} />
                    {!readOnly && (
                      <span
                        style={{
                          position: "absolute",
                          bottom: 1,
                          right: 1,
                          width: 8,
                          height: 8,
                          borderRadius: "50%",
                          backgroundColor: "#ef4444",
                          border: "1px solid #fff",
                          boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
                        }}
                        title="회수 가능"
                      />
                    )}
                  </div>
                ) : isTargetCandidate ? (
                  <div
                    style={{
                      width: "100%",
                      height: "100%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "#94a3b8",
                      fontSize: 10,
                      opacity: 0.6,
                    }}
                  >
                    +
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      {/* Guide text */}
      <div
        style={{
          marginTop: 8,
          fontSize: 12,
          color: "#64748b",
          textAlign: "center",
          height: 18,
        }}
      >
        {readOnly ? (
          <span>👀 친구의 방을 구경 중입니다 (읽기 전용)</span>
        ) : selectedInventoryItem ? (
          <span style={{ color: "#4f46e5", fontWeight: 600 }}>
            ✨ 배치할 빈 칸을 터치하세요
          </span>
        ) : (
          <span>💡 인벤토리 가구를 터치하여 배치 / 배치된 가구 터치로 회수</span>
        )}
      </div>
    </div>
  );
}
