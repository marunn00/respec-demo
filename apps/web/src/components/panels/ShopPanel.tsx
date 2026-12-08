"use client";

import React from "react";
import type { SpeechBubbleState } from "@/hooks/useGameState";
import type { PetSummary } from "@/lib/pets";
import type { CatalogItemType } from "@/lib/types";
import type { VfxKind } from "@/scene/petBillboard";
import { openDecorStudio } from "@/components/decor";

export { buildPlanChecklistSummary } from "./GoalPanel";

export function classifyOwnershipLabel(item: {
  type: CatalogItemType;
  ownedQty: number;
  usedQty: number;
}): string {
  if (item.ownedQty <= 0) {
    return "미보유";
  }
  if (item.type === "room_theme") {
    return "보유 중 (전체 방 사용 가능)";
  }
  const available = item.ownedQty - item.usedQty;
  if (available > 0) {
    return `여유 ${available} / 보유 ${item.ownedQty}`;
  }
  return "모두 사용 중 (회수/이동 가능)";
}

export interface ShopPanelProps {
  nickname: string;
  points: number;
  pet: PetSummary | null;
  editMode: boolean;
  onEnterRoomEdit: () => void;
  onRefresh: () => Promise<void>;
  onTriggerVfx: (petId: number, kind: VfxKind) => void;
  onShowBubble: (next: Omit<SpeechBubbleState, "seq">) => void;
  onError: (msg: string) => void;
}

/**
 * Legacy ShopPanel retired in v4.1 in favor of `/shop`, `ShopSheet`, and `DecorStudio`.
 */
export function ShopPanel({ pet, points }: ShopPanelProps) {
  return (
    <div className="panel-section">
      <div className="panel-card font-copy">
        <p style={{ margin: "0 0 8px" }}>
          상점과 옷장 기능이 새로운 상점 화면(`/shop`)과 꾸미기 스튜디오로 통합되었어요. (보유 {points.toLocaleString()} P)
        </p>
        {pet ? (
          <button
            type="button"
            className="rs-btn rs-btn--soft rs-btn--sm"
            onClick={() => openDecorStudio({ petId: pet.id, scope: "pet" })}
          >
            꾸미기 스튜디오 열기
          </button>
        ) : null}
      </div>
    </div>
  );
}
