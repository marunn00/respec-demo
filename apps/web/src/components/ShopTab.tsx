"use client";

import React, { useState } from "react";
import { CATALOG } from "./mockData";
import { ItemImage } from "./ItemImage";

interface ShopTabProps {
  userPoints: number;
  onBuy: (itemCode: string) => Promise<{ success: boolean; message?: string }>;
}

export function ShopTab({ userPoints, onBuy }: ShopTabProps) {
  const [buyingCode, setBuyingCode] = useState<string | null>(null);
  const [insufficientModal, setInsufficientModal] = useState<boolean>(false);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  const handleBuyClick = async (code: string, price: number, name: string) => {
    if (userPoints < price) {
      setInsufficientModal(true);
      return;
    }

    try {
      setBuyingCode(code);
      const res = await onBuy(code);
      if (res.success) {
        setSuccessToast(`🎉 ${name} 구매 완료! 인벤토리에 추가되었습니다.`);
        setTimeout(() => setSuccessToast(null), 3000);
      } else {
        if (res.message?.includes("부족") || res.message?.includes("points")) {
          setInsufficientModal(true);
        } else {
          alert(res.message || "구매에 실패했습니다.");
        }
      }
    } finally {
      setBuyingCode(null);
    }
  };

  return (
    <div
      style={{
        padding: "16px",
        overflowY: "auto",
        flex: 1,
        backgroundColor: "#f8fafc",
      }}
    >
      {/* Toast Alert */}
      {successToast && (
        <div
          style={{
            position: "fixed",
            top: 70,
            left: "50%",
            transform: "translateX(-50%)",
            backgroundColor: "#10b981",
            color: "#ffffff",
            padding: "10px 18px",
            borderRadius: 24,
            fontSize: 13,
            fontWeight: 700,
            boxShadow: "0 6px 16px rgba(16, 185, 129, 0.3)",
            zIndex: 100,
            animation: "fadeIn 0.2s ease-out",
            whiteSpace: "nowrap",
          }}
        >
          {successToast}
        </div>
      )}

      {/* Insufficient Points Modal */}
      {insufficientModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0, 0, 0, 0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 150,
            padding: 20,
          }}
          onClick={() => setInsufficientModal(false)}
        >
          <div
            style={{
              backgroundColor: "#ffffff",
              borderRadius: 20,
              padding: "24px 20px",
              maxWidth: 320,
              width: "100%",
              textAlign: "center",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.2)",
              animation: "fadeIn 0.2s ease-out",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: 44, marginBottom: 10 }}>🐾</div>
            <h3 style={{ fontSize: 17, fontWeight: 800, color: "#1e293b", marginBottom: 8 }}>
              포인트가 부족해요!
            </h3>
            <p
              style={{
                fontSize: 14,
                color: "#475569",
                lineHeight: 1.5,
                backgroundColor: "#fffbeb",
                border: "1px solid #fef3c7",
                padding: "12px 14px",
                borderRadius: 12,
                marginBottom: 16,
              }}
            >
              공부펫: &quot;포인트가 부족해! 데스크톱 펫과 함께 오늘의 공부 목표를 달성해 보세요!&quot;
            </p>
            <button
              onClick={() => setInsufficientModal(false)}
              style={{
                width: "100%",
                padding: "12px",
                backgroundColor: "#4f46e5",
                color: "#ffffff",
                borderRadius: 12,
                fontWeight: 700,
                fontSize: 14,
              }}
            >
              확인
            </button>
          </div>
        </div>
      )}

      {/* Shop Title */}
      <div style={{ marginBottom: 14 }}>
        <h2 style={{ fontSize: 17, fontWeight: 800, color: "#0f172a" }}>
          가구 상점 🛍️
        </h2>
        <p style={{ fontSize: 12, color: "#64748b" }}>
          공부 목표를 달성해 모은 포인트로 방을 꾸며보세요!
        </p>
      </div>

      {/* 6 Cards Grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(2, 1fr)",
          gap: 12,
          paddingBottom: 20,
        }}
      >
        {CATALOG.map((item) => {
          const canAfford = userPoints >= item.price;
          const isBuying = buyingCode === item.code;

          return (
            <div
              key={item.code}
              style={{
                backgroundColor: "#ffffff",
                borderRadius: 16,
                border: "1px solid #e2e8f0",
                padding: "14px 12px",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                boxShadow: "0 2px 6px rgba(0,0,0,0.03)",
                transition: "transform 0.15s ease",
              }}
            >
              {/* Item Image */}
              <div
                style={{
                  width: 72,
                  height: 72,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: 10,
                  backgroundColor: "#f8fafc",
                  borderRadius: 12,
                  border: "1px solid #f1f5f9",
                }}
              >
                <ItemImage itemCode={item.code} size={54} />
              </div>

              {/* Name */}
              <div
                style={{
                  fontWeight: 700,
                  fontSize: 14,
                  color: "#1e293b",
                  marginBottom: 4,
                  textAlign: "center",
                }}
              >
                {item.name}
              </div>

              {/* Price badge */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  backgroundColor: "#fef3c7",
                  padding: "3px 8px",
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 800,
                  color: "#b45309",
                  marginBottom: 12,
                }}
              >
                <span>🪙</span>
                <span>{item.price} P</span>
              </div>

              {/* Buy Button */}
              <button
                disabled={isBuying}
                onClick={() => handleBuyClick(item.code, item.price, item.name)}
                style={{
                  width: "100%",
                  padding: "8px 0",
                  borderRadius: 10,
                  backgroundColor: canAfford ? "#4f46e5" : "#94a3b8",
                  color: "#ffffff",
                  fontSize: 12,
                  fontWeight: 700,
                  boxShadow: canAfford ? "0 2px 6px rgba(79, 70, 229, 0.3)" : "none",
                  cursor: isBuying ? "wait" : "pointer",
                  transition: "background-color 0.15s ease",
                }}
              >
                {isBuying ? "구매 중..." : "구매하기"}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
