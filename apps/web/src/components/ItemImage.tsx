"use client";

import React, { useState } from "react";
import Image from "next/image";
import { CATALOG } from "./mockData";

interface ItemImageProps {
  itemCode: string;
  size?: number;
  className?: string;
  showName?: boolean;
}

export function ItemImage({ itemCode, size = 48, className = "", showName = false }: ItemImageProps) {
  const [loadError, setLoadError] = useState(false);
  const itemMeta = CATALOG.find((c) => c.code === itemCode);

  const fallbackColor = itemMeta?.color || "#94a3b8";
  const fallbackEmoji = itemMeta?.emoji || "📦";
  const itemName = itemMeta?.name || itemCode;

  if (loadError || !itemMeta) {
    return (
      <div
        className={`item-placeholder ${className}`}
        style={{
          width: size,
          height: size,
          backgroundColor: fallbackColor,
          borderRadius: Math.max(4, Math.floor(size / 6)),
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          color: "#ffffff",
          fontWeight: "bold",
          fontSize: Math.max(12, Math.floor(size * 0.45)),
          boxShadow: "inset 0 0 0 2px rgba(255, 255, 255, 0.4), 0 2px 4px rgba(0,0,0,0.15)",
          textAlign: "center",
          padding: 2,
          lineHeight: 1,
        }}
        title={itemName}
      >
        <span>{fallbackEmoji}</span>
        {showName && size >= 56 && (
          <span style={{ fontSize: 9, marginTop: 2, textShadow: "0 1px 2px rgba(0,0,0,0.5)" }}>
            {itemName}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      className={`item-image-wrapper ${className}`}
      style={{
        width: size,
        height: size,
        position: "relative",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Image
        src={`/assets/item_${itemCode}.png`}
        alt={itemName}
        width={size}
        height={size}
        unoptimized
        style={{
          objectFit: "contain",
          width: "100%",
          height: "100%",
          imageRendering: "pixelated",
        }}
        onError={() => setLoadError(true)}
      />
    </div>
  );
}
