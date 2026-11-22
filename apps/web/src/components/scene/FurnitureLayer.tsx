"use client";

import React from "react";
import type { PlacedRoomItem } from "@/components/types";

export interface FurnitureLayerProps {
  items: PlacedRoomItem[];
  hiddenCoords?: { x: number; y: number }[];
}

export function FurnitureLayer({ items, hiddenCoords = [] }: FurnitureLayerProps) {
  const isHidden = (x: number, y: number) =>
    hiddenCoords.some((coord) => coord.x === x && coord.y === y);

  return (
    <>
      {items.map((item) => {
        if (isHidden(item.x, item.y)) return null;

        const zIndex = item.y * 8 + item.x + 1;
        const size = item.itemCode === "item_cat" ? 34 : 45;
        const offset = item.itemCode === "item_cat" ? 6 : 0;
        const src = `/assets/${item.itemCode}.png`;

        return (
          <img
            key={item.id}
            src={src}
            alt={item.itemCode}
            className={`furniture-sprite ${item.itemCode}`}
            style={{
              width: `${size}px`,
              height: `${size}px`,
              left: `${item.x * 45 + offset}px`,
              top: `${item.y * 45 + offset}px`,
              zIndex,
            }}
          />
        );
      })}
    </>
  );
}
