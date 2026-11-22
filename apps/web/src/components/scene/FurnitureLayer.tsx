"use client";

import React from "react";
import type { PlacedRoomItem } from "@/components/types";

export interface FurnitureLayerProps {
  items: PlacedRoomItem[];
  hiddenCoords?: { x: number; y: number }[];
  landingItemIds?: number[];
  onItemClick?: (item: PlacedRoomItem) => void;
}

export function FurnitureLayer({
  items,
  hiddenCoords = [],
  landingItemIds = [],
  onItemClick,
}: FurnitureLayerProps) {
  const isHidden = (x: number, y: number) =>
    hiddenCoords.some((coord) => coord.x === x && coord.y === y);

  return (
    <>
      {items.map((item) => {
        if (isHidden(item.x, item.y)) return null;

        const zIndex = item.y * 8 + item.x + 1;
        const isCat = item.itemCode === "cat" || item.itemCode === "item_cat";
        const size = isCat ? 34 : 45;
        const offset = isCat ? 6 : 0;
        const itemCode = item.itemCode.startsWith("item_") ? item.itemCode : `item_${item.itemCode}`;
        const src = `/assets/${itemCode}.png`;
        const isLanding = landingItemIds.includes(item.id);

        return (
          <img
            key={item.id}
            src={src}
            alt={item.itemCode}
            className={`furniture-sprite ${itemCode} ${isLanding ? "furniture-landing" : ""}`}
            style={{
              width: `${size}px`,
              height: `${size}px`,
              left: `${item.x * 45 + offset}px`,
              top: `${item.y * 45 + offset}px`,
              zIndex,
              cursor: onItemClick ? "pointer" : "default",
            }}
            onClick={(e) => {
              if (onItemClick) {
                e.stopPropagation();
                onItemClick(item);
              }
            }}
          />
        );
      })}
    </>
  );
}
