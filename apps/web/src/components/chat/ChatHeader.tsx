"use client";

import React from "react";
import type { PetSummary } from "@/lib/pets";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { Icon } from "@/components/shell/Icon";
import { categoryLabel } from "@/components/home/petColors";
import { statusLine } from "@/components/home/homeModel";
import { useLifeState } from "@/hooks/useLifeState";

export function ChatHeader({
  pet,
  onBack,
  onRoom,
}: {
  pet: PetSummary;
  onBack?: () => void;
  onRoom?: () => void;
}) {
  const life = useLifeState(pet.id);
  return (
    <div className="rs-chat-head">
      {onBack ? (
        <button type="button" className="rs-icon-btn" aria-label="뒤로" onClick={onBack}>
          <Icon name="back" />
        </button>
      ) : null}
      <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={40} animate />
      <div className="rs-chat-head__text">
        <strong>
          <span className="rs-pixel">{pet.name}</span>
          <small>{categoryLabel(pet.category)}</small>
        </strong>
        <span className="rs-chat-head__status">
          <i className={`rs-live-dot ${life?.routineSlot === "sleep" ? "is-sleep" : ""}`} aria-hidden />
          {statusLine(pet.name, life)}
        </span>
      </div>
      {onRoom ? (
        <button type="button" className="rs-icon-btn" aria-label={`${pet.name}의 방으로`} onClick={onRoom}>
          <Icon name="door" />
        </button>
      ) : null}
    </div>
  );
}
