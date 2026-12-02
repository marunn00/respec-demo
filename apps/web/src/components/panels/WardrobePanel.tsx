"use client";

import React, { useMemo, useRef, useState } from "react";
import { createPetSpriteDataUrl } from "@respec/pixel-engine";
import { formatApiError, updatePetWearable } from "@/lib/apiClient";
import type { SpeechBubbleState } from "@/hooks/useGameState";
import type { InventoryItemSummary } from "@/lib/inventory";
import type { PetSummary } from "@/lib/pets";
import type { WearableSlot } from "@/lib/types";
import { PixelIcon } from "../hud/PixelIcon";

export interface WardrobePanelProps {
  nickname: string;
  pet: PetSummary | null;
  inventory: InventoryItemSummary[];
  onUpdated: () => Promise<void>;
  onShowBubble: (next: Omit<SpeechBubbleState, "seq">) => void;
  onError: (msg: string) => void;
}

const SLOT_LABELS: Record<WearableSlot, string> = {
  head: "머리 (Head)",
  face: "얼굴 (Face)",
  back: "등 (Back)",
};

export function WardrobePanel({
  nickname,
  pet,
  inventory,
  onUpdated,
  onShowBubble,
  onError,
}: WardrobePanelProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const previewSrc = useMemo(() => {
    if (!pet) return "";
    return createPetSpriteDataUrl(pet.genome, pet.wearables, "idle", 0, 2);
  }, [pet]);

  if (!pet) {
    return (
      <div className="panel-empty font-copy">
        <p>의상을 입힐 펫을 상단에서 먼저 선택해 주세요.</p>
      </div>
    );
  }

  const ownedWearables = inventory.filter(
    (item) => item.type === "wearable" && item.ownedQty > 0
  );
  const itemNameMap = new Map(inventory.map((i) => [i.itemId, i.name]));

  const handleEquip = async (
    slot: WearableSlot,
    itemId: string | null,
    moveFromPetId?: number,
    itemName?: string
  ) => {
    setBusyId(`${slot}-${itemId ?? "none"}`);
    try {
      await updatePetWearable(nickname, pet.id, {
        slot,
        itemId,
        moveFromPetId,
      });
      await onUpdated();
      onShowBubble({
        petId: pet.id,
        petName: pet.name,
        text: itemId
          ? `${itemName ?? "악세서리"} 착용 완료! 어때, 잘 어울리지?`
          : `${SLOT_LABELS[slot]} 슬롯 악세서리를 벗었어.`,
        factBadge: "옷장 업데이트",
        isThinking: false,
        isProactive: false,
      });
    } catch (err) {
      onErrorRef.current(formatApiError(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="panel-section">
      {/* Live Preview + 3 Equipped Slots */}
      <div className="panel-card wardrobe-hero">
        <div className="wardrobe-hero__sprite">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewSrc}
            alt={pet.name}
            width={72}
            height={72}
            className="pixelated"
            draggable={false}
          />
        </div>
        <div className="wardrobe-slots">
          {(["head", "face", "back"] as const).map((slot) => {
            const equippedId = pet.wearables[slot];
            const equippedName = equippedId
              ? itemNameMap.get(equippedId) ?? equippedId
              : "비어 있음";
            return (
              <div key={slot} className="wardrobe-slot-row">
                <div className="wardrobe-slot-row__info">
                  <span className="wardrobe-slot-row__label font-pixel">
                    {SLOT_LABELS[slot]}
                  </span>
                  <span className="wardrobe-slot-row__val font-copy">
                    {equippedName}
                  </span>
                </div>
                {equippedId ? (
                  <button
                    type="button"
                    className="pixel-btn pixel-btn--ghost font-pixel"
                    style={{ padding: "0 10px" }}
                    disabled={busyId !== null}
                    onClick={() => void handleEquip(slot, null)}
                  >
                    해제
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* Owned Wearables List */}
      <div className="panel-card">
        <div className="panel-card__eyebrow font-pixel">
          보유 악세서리 옷장 ({ownedWearables.length})
        </div>
        {ownedWearables.length === 0 ? (
          <p className="panel-card__meta font-copy">
            아직 보유한 악세서리가 없어요. 아래 상점에서 펫을 꾸밀 아이템을 구매해 보세요!
          </p>
        ) : (
          <div className="shop-list">
            {ownedWearables.map((item) => {
              const slot: WearableSlot = item.slot ?? "head";
              const isEquippedHere = pet.wearables[slot] === item.itemId;
              const otherUsage = item.usedIn.find(
                (u) => u.locationType === "wearable" && u.petId !== pet.id
              );

              return (
                <div key={item.itemId} className="shop-item-card">
                  <div className="shop-item-card__info">
                    <div className="shop-item-card__head">
                      <span
                        className="color-swatch"
                        style={{
                          backgroundColor: item.paletteHex ?? "#62d2c8",
                        }}
                      />
                      <strong className="font-copy">{item.name}</strong>
                      <span className="status-tag status-tag--sky font-pixel">
                        {SLOT_LABELS[slot]}
                      </span>
                    </div>
                    <div className="shop-item-card__meta font-pixel">
                      <span>
                        여유 {item.availableQty} / 보유 {item.ownedQty}
                      </span>
                      {!isEquippedHere &&
                      item.availableQty === 0 &&
                      otherUsage ? (
                        <span className="status-tag status-tag--amber">
                          다른 펫에서 사용 중 (이동): {otherUsage.petName}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="shop-item-card__actions">
                    {isEquippedHere ? (
                      <button
                        type="button"
                        className="pixel-btn pixel-btn--ghost font-pixel"
                        disabled={busyId !== null}
                        onClick={() => void handleEquip(slot, null)}
                      >
                        장착 해제
                      </button>
                    ) : item.availableQty > 0 ? (
                      <button
                        type="button"
                        className="pixel-btn pixel-btn--mint font-pixel"
                        disabled={busyId !== null}
                        onClick={() =>
                          void handleEquip(
                            slot,
                            item.itemId,
                            undefined,
                            item.name
                          )
                        }
                      >
                        <PixelIcon name="sparkle" size={14} />
                        <span>착용</span>
                      </button>
                    ) : otherUsage ? (
                      <button
                        type="button"
                        className="pixel-btn pixel-btn--amber font-pixel"
                        disabled={busyId !== null}
                        onClick={() =>
                          void handleEquip(
                            slot,
                            item.itemId,
                            otherUsage.petId,
                            item.name
                          )
                        }
                      >
                        이동해 착용
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
