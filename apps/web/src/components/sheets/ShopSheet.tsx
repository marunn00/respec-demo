"use client";

import React, { useState } from "react";
import { CATALOG } from "@/components/mockData";
import { ItemImage } from "@/components/ItemImage";

export interface ShopSheetProps {
  visible?: boolean;
  userPoints: number;
  onClose: () => void;
  onBuy: (itemCode: string) => Promise<{ success: boolean; message?: string }>;
}

export function ShopSheet({
  visible = true,
  userPoints,
  onClose,
  onBuy,
}: ShopSheetProps) {
  const [buyingCode, setBuyingCode] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  if (!visible) return null;

  const handleBuy = async (code: string, price: number, name: string) => {
    if (userPoints < price) {
      setToastMsg(`⚠️ 포인트가 부족합니다! (필요: ${price}P, 보유: ${userPoints}P)`);
      setTimeout(() => setToastMsg(null), 3000);
      return;
    }

    try {
      setBuyingCode(code);
      const res = await onBuy(code);
      if (res.success) {
        setToastMsg(`🎉 ${name} 구매 완료! 인벤토리에 추가되었습니다.`);
        setTimeout(() => setToastMsg(null), 3000);
      } else {
        setToastMsg(`⚠️ ${res.message || "구매에 실패했습니다."}`);
        setTimeout(() => setToastMsg(null), 3000);
      }
    } finally {
      setBuyingCode(null);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet" style={{ maxHeight: "85vh" }}>
        {/* Header */}
        <div className="sheet-header">
          <div className="sheet-title">
            <img
              src="/assets/icon_decorate.png"
              alt=""
              className="icon-pixel-md"
              style={{ marginRight: 6 }}
            />
            <span>가구 상점</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              style={{
                fontSize: "12px",
                fontWeight: 800,
                color: "var(--px-ink)",
                background: "var(--px-lamp)",
                padding: "2px 8px",
                border: "1px solid var(--px-ink)",
              }}
            >
              보유: {userPoints.toLocaleString()}P
            </span>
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

        {/* Toast */}
        {toastMsg && (
          <div
            style={{
              background: toastMsg.startsWith("🎉") ? "var(--px-lamp)" : "var(--px-peach)",
              borderBottom: "1px solid var(--px-ink)",
              padding: "8px 12px",
              fontSize: "12px",
              fontWeight: 700,
              color: "var(--px-ink)",
              textAlign: "center",
            }}
          >
            {toastMsg}
          </div>
        )}

        {/* Catalog Grid */}
        <div className="sheet-scroll-body" style={{ padding: "12px" }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, 1fr)",
              gap: 10,
            }}
          >
            {CATALOG.map((item) => {
              const canAfford = userPoints >= item.price;
              const isBuying = buyingCode === item.code;

              return (
                <div
                  key={item.code}
                  style={{
                    background: "var(--px-cream)",
                    border: "2px solid var(--px-ink)",
                    padding: "10px",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 6,
                    textAlign: "center",
                  }}
                >
                  <div
                    style={{
                      width: 64,
                      height: 64,
                      background: "var(--px-white)",
                      border: "1px solid var(--px-ink)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <ItemImage
                      itemCode={item.code}
                      size={54}
                    />
                  </div>

                  <div style={{ fontWeight: 800, fontSize: "12.5px", color: "var(--px-ink)" }}>
                    {item.name}
                  </div>

                  <div
                    style={{
                      fontSize: "11px",
                      fontWeight: 700,
                      color: "var(--px-wood-mid)",
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <img src="/assets/icon_points.png" alt="" className="icon-pixel-sm" />
                    <span>{item.price}P</span>
                  </div>

                  <button
                    type="button"
                    disabled={isBuying}
                    onClick={() => handleBuy(item.code, item.price, item.name)}
                    style={{
                      width: "100%",
                      padding: "6px 0",
                      background: canAfford ? "var(--px-honey)" : "var(--px-grey)",
                      color: "var(--px-ink)",
                      border: "1px solid var(--px-ink)",
                      boxShadow: "1px 1px 0 var(--px-ink)",
                      fontSize: "11px",
                      fontWeight: 800,
                      cursor: isBuying ? "wait" : canAfford ? "pointer" : "default",
                    }}
                  >
                    {isBuying ? "구매 중..." : canAfford ? "구매하기" : "포인트 부족"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
