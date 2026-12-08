"use client";

import React, { useMemo, useState } from "react";
import { createPetSpriteDataUrl, type FacingDirection } from "@respec/pixel-engine";
import { getCatalogItem } from "@/lib/catalog";
import type { DecorInventoryItemDto } from "@/lib/contracts";
import type { PetSummary } from "@/lib/pets";
import type { WearableSlot } from "@/lib/types";
import { Icon } from "@/components/shell/Icon";
import {
  FACING_LABEL_KO,
  nextPetFacing,
  PET_FACINGS,
  WEARABLE_SLOT_LABEL,
  WEARABLE_SLOTS,
  type PetStudioDraft,
} from "./studioModel";
import styles from "./decorStudio.module.css";

export function PetDressPreview({
  pet,
  draft,
  facing,
  onChangeFacing,
  onUnequipSlot,
  inventory,
}: {
  pet: PetSummary;
  draft: PetStudioDraft;
  facing: FacingDirection;
  onChangeFacing: (f: FacingDirection) => void;
  onUnequipSlot: (slot: WearableSlot) => void;
  inventory: DecorInventoryItemDto[];
}) {
  const [happyPose, setHappyPose] = useState(false);

  const spriteSrc = useMemo(() => {
    return createPetSpriteDataUrl(pet.genome, draft.wearables, happyPose ? "happy" : "idle", 0, 4, facing);
  }, [pet.genome, draft.wearables, happyPose, facing]);

  const invById = useMemo(() => new Map(inventory.map((it) => [it.itemId, it])), [inventory]);
  const swapNotices = Object.entries(draft.moveFromPet)
    .filter((entry): entry is [WearableSlot, { petId: number; petName: string }] => Boolean(entry[1]))
    .map(([slot, info]) => `${info.petName}의 ${WEARABLE_SLOT_LABEL[slot]} 소품 이동`);

  return (
    <div className={styles.petStageBackdrop} data-interactive>
      <div className={styles.petStageCard} role="region" aria-label={`${pet.name} 옷 입혀 보기`}>
        <div className={styles.petStageHead}>
          <div>
            <strong className="rs-pixel">{pet.name}</strong>
            <span className={styles.petFacingBadge}>{FACING_LABEL_KO[facing]}</span>
          </div>
          <button
            type="button"
            className={styles.posePillBtn}
            onClick={() => setHappyPose((v) => !v)}
          >
            {happyPose ? "기본 포즈" : "기쁜 포즈"}
          </button>
        </div>

        <div className={styles.petSpriteShowcase}>
          <button
            type="button"
            className="rs-icon-btn rs-icon-btn--glass"
            aria-label="왼쪽으로 돌리기"
            onClick={() => onChangeFacing(nextPetFacing(facing, -1))}
          >
            <Icon name="back" size={18} />
          </button>

          <div className={styles.petSpriteFrame}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={spriteSrc}
              alt={`${pet.name} ${FACING_LABEL_KO[facing]}`}
              width={144}
              height={144}
              className={styles.petLargeSprite}
            />
          </div>

          <button
            type="button"
            className="rs-icon-btn rs-icon-btn--glass"
            aria-label="오른쪽으로 돌리기"
            onClick={() => onChangeFacing(nextPetFacing(facing, 1))}
          >
            <Icon name="chevron" size={18} />
          </button>
        </div>

        <div className={styles.facingTabs} role="group" aria-label="바라보는 방향">
          {PET_FACINGS.map((dir) => (
            <button
              key={dir}
              type="button"
              className={`${styles.facingBtn} ${facing === dir ? styles.facingBtnActive : ""}`}
              onClick={() => onChangeFacing(dir)}
            >
              {FACING_LABEL_KO[dir]}
            </button>
          ))}
        </div>

        <div className={styles.slotGrid}>
          {WEARABLE_SLOTS.map((slot) => {
            const itemId = draft.wearables[slot];
            const itemName = itemId
              ? invById.get(itemId)?.name ?? getCatalogItem(itemId)?.name ?? itemId
              : "비어 있음";
            return (
              <div key={slot} className={styles.slotCard}>
                <span className={styles.slotLabel}>{WEARABLE_SLOT_LABEL[slot]}</span>
                <strong className={styles.slotItemName}>{itemName}</strong>
                {itemId ? (
                  <button
                    type="button"
                    className={styles.slotClearBtn}
                    onClick={() => onUnequipSlot(slot)}
                  >
                    벗기
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>

        {swapNotices.length > 0 ? (
          <p className={styles.petSwapNote}>
            저장하면 다른 펫이 착용 중이던 소품({swapNotices.join(", ")})을 옮겨 입어요.
          </p>
        ) : null}
      </div>
    </div>
  );
}
