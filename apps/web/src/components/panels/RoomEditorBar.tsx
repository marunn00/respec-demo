"use client";

import React from "react";
import type { InventoryItemSummary } from "@/lib/inventory";
import type { PetSummary, PlacedFurnitureItem } from "@/lib/pets";
import { PixelIcon } from "../hud/PixelIcon";

export function nextRoomRotation(rotation: number): 0 | 90 | 180 | 270 {
  const normalized = ((Math.round(rotation / 90) * 90) % 360 + 360) % 360;
  if (normalized === 0) return 90;
  if (normalized === 90) return 180;
  if (normalized === 180) return 270;
  return 0;
}

export interface RoomEditorBarProps {
  pet: PetSummary;
  inventory: InventoryItemSummary[];
  selectedItemId: string | null;
  rotation: 0 | 90 | 180 | 270;
  selectedPlaced: PlacedFurnitureItem | null;
  busy: boolean;
  onSelectItemId: (itemId: string | null) => void;
  onCycleRotation: () => void;
  onApplyTheme: (themeId: string) => void;
  onSelectPlaced: (placed: PlacedFurnitureItem | null) => void;
  onRotatePlaced: (placed: PlacedFurnitureItem) => void;
  onRemovePlaced: (placed: PlacedFurnitureItem) => void;
  onOpenShop: () => void;
  onExit: () => void;
}

export function RoomEditorBar({
  pet,
  inventory,
  selectedItemId,
  rotation,
  selectedPlaced,
  busy,
  onSelectItemId,
  onCycleRotation,
  onApplyTheme,
  onSelectPlaced,
  onRotatePlaced,
  onRemovePlaced,
  onOpenShop,
  onExit,
}: RoomEditorBarProps) {
  const ownedThemes = inventory.filter(
    (item) => item.type === "room_theme" && item.ownedQty > 0
  );
  const ownedFurniture = inventory.filter(
    (item) => item.type === "furniture" && item.ownedQty > 0
  );
  const nameMap = new Map(inventory.map((i) => [i.itemId, i.name]));
  const placedList = pet.room?.furniture ?? [];

  return (
    <section
      className="room-editor-bar pointer-auto"
      aria-label="8×8 방 꾸미기 편집 바"
    >
      <div className="room-editor-bar__top">
        <div className="room-editor-bar__title font-pixel">
          <PixelIcon name="edit" size={14} />
          <span>{pet.name}의 8×8 방 편집</span>
        </div>
        <div className="room-editor-bar__top-actions">
          <button
            type="button"
            className="pixel-btn font-pixel"
            style={{ minHeight: 44 }}
            onClick={onCycleRotation}
            title="배치 회전 각도 변경"
          >
            방향 {rotation}°
          </button>
          <button
            type="button"
            className="pixel-btn pixel-btn--ghost font-pixel"
            style={{ minHeight: 44 }}
            onClick={onOpenShop}
          >
            상점
          </button>
          <button
            type="button"
            className="pixel-btn pixel-btn--mint font-pixel"
            style={{ minHeight: 44 }}
            onClick={onExit}
          >
            완료
          </button>
        </div>
      </div>

      {/* Selected Placed Furniture Controls OR Hint */}
      {selectedPlaced ? (
        <div className="room-editor-bar__selected">
          <span className="font-copy">
            선택됨:{" "}
            <strong>
              {nameMap.get(selectedPlaced.itemId) ?? selectedPlaced.itemId}
            </strong>{" "}
            ({selectedPlaced.x}, {selectedPlaced.y}) · {selectedPlaced.rotation}°
          </span>
          <div className="room-editor-bar__selected-btns">
            <button
              type="button"
              className="pixel-btn pixel-btn--amber font-pixel"
              disabled={busy}
              onClick={() => onRotatePlaced(selectedPlaced)}
            >
              90° 회전
            </button>
            <button
              type="button"
              className="pixel-btn pixel-btn--ghost font-pixel"
              disabled={busy}
              onClick={() => onRemovePlaced(selectedPlaced)}
            >
              회수
            </button>
          </div>
        </div>
      ) : (
        <p className="room-editor-bar__hint font-copy">
          {selectedItemId
            ? `빈 8×8 바닥 타일을 탭하면 "${nameMap.get(selectedItemId) ?? selectedItemId}"이 배치돼요.`
            : "아래에서 가구를 고른 뒤 바닥 타일을 탭하거나, 이미 놓인 가구를 탭해 회전/회수하세요."}
        </p>
      )}

      {/* Owned Furniture Strip */}
      <div className="room-editor-bar__strip" role="listbox" aria-label="보유 가구">
        {ownedFurniture.length === 0 ? (
          <span className="font-copy" style={{ fontSize: 12, color: "var(--text-muted)" }}>
            보유 가구가 없어요. 상점에서 가구를 구매해 보세요!
          </span>
        ) : (
          ownedFurniture.map((item) => {
            const selected = selectedItemId === item.itemId;
            const otherRoom = item.usedIn.find((u) => u.locationType === "room");
            return (
              <button
                key={item.itemId}
                type="button"
                className={`room-editor-chip font-pixel ${
                  selected ? "is-active" : ""
                }`}
                onClick={() => {
                  onSelectPlaced(null);
                  onSelectItemId(selected ? null : item.itemId);
                }}
              >
                <span
                  className="color-swatch"
                  style={{ backgroundColor: item.paletteHex ?? "#9e6b43" }}
                />
                <span>{item.name}</span>
                <small>
                  {item.availableQty > 0
                    ? `${item.availableQty}/${item.ownedQty}`
                    : otherRoom
                      ? "이동"
                      : "사용중"}
                </small>
              </button>
            );
          })
        )}
      </div>

      {/* Placed Furniture Quick Chips + Owned Themes */}
      <div className="room-editor-bar__substrip">
        {placedList.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`pixel-chip font-pixel ${
              selectedPlaced?.id === p.id ? "is-active" : ""
            }`}
            onClick={() => {
              onSelectItemId(null);
              onSelectPlaced(selectedPlaced?.id === p.id ? null : p);
            }}
          >
            {nameMap.get(p.itemId) ?? p.itemId} ({p.x},{p.y})
          </button>
        ))}

        {ownedThemes.map((theme) => {
          const active = pet.room?.themeId === theme.itemId;
          return (
            <button
              key={theme.itemId}
              type="button"
              className={`pixel-chip font-pixel ${active ? "is-active" : ""}`}
              disabled={busy || active}
              onClick={() => onApplyTheme(theme.itemId)}
            >
              테마: {theme.name}
            </button>
          );
        })}
      </div>
    </section>
  );
}
