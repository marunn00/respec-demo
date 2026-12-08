"use client";

import React from "react";
import type { SpeechBubbleState } from "@/hooks/useGameState";
import type { InventoryItemSummary } from "@/lib/inventory";
import type { PetSummary } from "@/lib/pets";
import { openDecorStudio } from "@/components/decor";

export interface WardrobePanelProps {
  nickname: string;
  pet: PetSummary | null;
  inventory: InventoryItemSummary[];
  onUpdated: () => Promise<void>;
  onShowBubble: (next: Omit<SpeechBubbleState, "seq">) => void;
  onError: (msg: string) => void;
}

/**
 * Legacy WardrobePanel retired in v4.1 in favor of DecorStudio (`펫` scope).
 */
export function WardrobePanel({ pet }: WardrobePanelProps) {
  return (
    <div className="panel-section">
      <div className="panel-card font-copy">
        <p style={{ margin: "0 0 8px" }}>펫 옷 갈아입히기는 꾸미기 스튜디오의 펫 탭으로 옮겨졌어요.</p>
        {pet ? (
          <button
            type="button"
            className="rs-btn rs-btn--soft rs-btn--sm"
            onClick={() => openDecorStudio({ petId: pet.id, scope: "pet" })}
          >
            펫 꾸미기 열기
          </button>
        ) : null}
      </div>
    </div>
  );
}
