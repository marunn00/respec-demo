"use client";

import React, { useEffect, useState } from "react";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { useSession } from "@/components/shell/AppSession";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { Icon } from "@/components/shell/Icon";
import { useVillage } from "@/components/home/VillageProvider";
import { useGame } from "./GameProvider";
import { nextUnclaimedGift } from "./gameModel";
import s from "./game.module.css";

/** Shared thumbnail helper using VillageEngineApi.renderItemThumbnail with clean fallback icon. */
export function GameItemThumb({
  itemKey,
  alt,
  size = 64,
  thumbClassName,
  fallbackClassName,
  fallbackIcon = "gift",
}: {
  itemKey: string;
  alt: string;
  size?: number;
  thumbClassName: string;
  fallbackClassName: string;
  fallbackIcon?: string;
}) {
  const { api } = useVillage();
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSrc(null);
    if (!api?.renderItemThumbnail) return;
    api
      .renderItemThumbnail(itemKey, size)
      .then((url) => {
        if (!cancelled && url) setSrc(url);
      })
      .catch(() => {
        /* fallback icon */
      });
    return () => {
      cancelled = true;
    };
  }, [api, itemKey, size]);

  if (src) {
    return <img src={src} alt={alt} className={thumbClassName} width={size} height={size} />;
  }
  return (
    <span className={fallbackClassName} aria-hidden>
      <Icon name={fallbackIcon} size={Math.round(size * 0.45)} />
    </span>
  );
}

/** Bottom/side sheet displaying a gift a pet brought home after its outing. */
export function GiftClaimSheet() {
  const { activeSheet, gifts, busy, claimGiftById, closeSheet } = useGame();
  const { pets } = useSession();

  const open = activeSheet?.kind === "gift";
  const targetId = activeSheet?.kind === "gift" ? activeSheet.giftId : null;
  const gift =
    (targetId ? gifts.find((g) => g.id === targetId) : null) ??
    nextUnclaimedGift(gifts) ??
    gifts[0] ??
    null;
  const sender = gift ? pets.find((p) => p.id === gift.petId) ?? null : null;

  return (
    <BottomSheet open={open} onClose={closeSheet} snaps={[0.6, 0.92]} title="펫이 가져온 선물">
      {gift ? (
        <div className={s.giftSheet}>
          {sender ? (
            <div className={s.giftSender}>
              <PetAvatar genome={sender.genome} wearables={sender.wearables} category={sender.category} size={44} animate />
              <div>
                <strong className="rs-pixel" style={{ display: "block", fontSize: "var(--fs-15)" }}>
                  {sender.name}
                </strong>
                <span style={{ fontSize: "var(--fs-12)", color: "var(--muted)" }}>산책 중에 작은 선물을 찾아왔어요</span>
              </div>
            </div>
          ) : null}

          <div className={s.giftPreview}>
            <GameItemThumb
              itemKey={gift.itemKey}
              alt={gift.name}
              size={80}
              thumbClassName={s.giftThumb}
              fallbackClassName={s.giftFallbackTile}
              fallbackIcon="gift"
            />
            <h3 className={s.giftName}>{gift.name}</h3>
            <p className={s.giftNote}>“{gift.note}”</p>
          </div>

          <button
            type="button"
            className="rs-btn rs-btn--primary rs-btn--block"
            disabled={busy || gift.claimed}
            onClick={() => void claimGiftById(gift.id)}
          >
            {gift.claimed ? "이미 받은 선물이에요" : busy ? "담는 중…" : "선물 받기"}
          </button>
        </div>
      ) : (
        <p className="rs-help">지금 도착한 선물이 없어요. 펫들이 돌아오면 여기에 놓여요.</p>
      )}
    </BottomSheet>
  );
}
