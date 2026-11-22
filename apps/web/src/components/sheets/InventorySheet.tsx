"use client";

import React from "react";
import type { InventoryRoomItem } from "@/components/types";
import { ItemImage } from "@/components/ItemImage";
import { CATALOG } from "@/components/mockData";

export interface InventorySheetProps {
  visible?: boolean;
  inventory: InventoryRoomItem[];
  selectedItem: InventoryRoomItem | null;
  onSelectItem: (item: InventoryRoomItem | null) => void;
  onOpenShop: () => void;
  onClose: () => void;
}

export function InventorySheet({
  visible = true,
  inventory,
  selectedItem,
  onSelectItem,
  onOpenShop,
  onClose,
}: InventorySheetProps) {
  if (!visible) return null;

  const getCatalogInfo = (code: string) => {
    return CATALOG.find((c) => c.code === code);
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet">
        {/* Header */}
        <div className="sheet-header">
          <div className="sheet-title">
            <img
              src="/assets/icon_decorate.png"
              alt=""
              className="icon-pixel-md"
              style={{ marginRight: 6 }}
            />
            <span>보유 가구 보관함 ({inventory.length}개)</span>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenShop();
              }}
              style={{
                fontSize: "11px",
                fontWeight: 700,
                background: "var(--px-lamp)",
                border: "1px solid var(--px-ink)",
                padding: "3px 8px",
                cursor: "pointer",
                boxShadow: "1px 1px 0 var(--px-ink)",
              }}
            >
              상점 가기
            </button>
            <button
              type="button"
              className="btn-sheet-close"
              onClick={onClose}
              title="닫기"
            >
              <img src="/assets/icon_close.png" alt="닫기" className="icon-pixel-sm" />
            </button>
          </div>
        </div>

        {/* Selected Banner */}
        {selectedItem && (
          <div
            style={{
              background: "var(--px-honey)",
              borderBottom: "1px solid var(--px-ink)",
              padding: "8px 12px",
              fontSize: "12px",
              fontWeight: 800,
              color: "var(--px-ink)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span>
              선택됨: {getCatalogInfo(selectedItem.itemCode)?.name || selectedItem.itemCode} (방의 빈 칸을 탭해 배치하세요!)
            </span>
            <button
              type="button"
              onClick={() => onSelectItem(null)}
              style={{
                fontSize: "10.5px",
                background: "var(--px-white)",
                border: "1px solid var(--px-ink)",
                padding: "2px 6px",
                cursor: "pointer",
              }}
            >
              선택 취소
            </button>
          </div>
        )}

        {/* Body */}
        <div className="sheet-scroll-body" style={{ padding: "12px" }}>
          {inventory.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: "30px 10px",
                color: "var(--px-dark-grey)",
              }}
            >
              <p style={{ fontWeight: 700, fontSize: "13px", marginBottom: "8px" }}>
                보관함이 비어있습니다.
              </p>
              <p style={{ fontSize: "11.5px", marginBottom: "16px" }}>
                할 일을 완료하고 모은 포인트로 상점에서 가구를 장만해보세요!
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenShop();
                }}
                style={{
                  padding: "8px 16px",
                  background: "var(--px-honey)",
                  border: "2px solid var(--px-ink)",
                  boxShadow: "2px 2px 0 var(--px-ink)",
                  fontWeight: 800,
                  fontSize: "12px",
                  cursor: "pointer",
                }}
              >
                가구 상점 구경하기
              </button>
            </div>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: 8,
              }}
            >
              {inventory.map((item) => {
                const info = getCatalogInfo(item.itemCode);
                const isSelected = selectedItem?.id === item.id;

                return (
                  <div
                    key={item.id}
                    onClick={() => onSelectItem(isSelected ? null : item)}
                    role="button"
                    tabIndex={0}
                    style={{
                      background: isSelected ? "var(--px-lamp)" : "var(--px-cream)",
                      border: isSelected ? "2px solid var(--px-oak)" : "1px solid var(--px-ink)",
                      boxShadow: isSelected ? "2px 2px 0 var(--px-oak)" : "1px 1px 0 var(--px-ink)",
                      padding: "8px",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 4,
                      cursor: "pointer",
                      textAlign: "center",
                    }}
                  >
                    <div
                      style={{
                        width: 52,
                        height: 52,
                        background: "var(--px-white)",
                        border: "1px solid var(--px-ink)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <ItemImage itemCode={item.itemCode} size={44} />
                    </div>
                    <span style={{ fontSize: "11px", fontWeight: 700, color: "var(--px-ink)" }}>
                      {info?.name || item.itemCode}
                    </span>
                    <span
                      style={{
                        fontSize: "9.5px",
                        color: isSelected ? "var(--px-oak)" : "var(--px-dark-grey)",
                        fontWeight: isSelected ? 800 : 500,
                      }}
                    >
                      {isSelected ? "배치 준비 완료" : "탭하여 배치"}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
