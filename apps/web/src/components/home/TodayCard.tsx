"use client";

import React from "react";
import type { PetSummary } from "@/lib/pets";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { Icon } from "@/components/shell/Icon";
import type { TodayCardModel } from "./homeModel";
import { categoryLabel } from "./petColors";

export function TodayCard({
  card,
  pet,
  onOpen,
  onAvatar,
}: {
  card: TodayCardModel;
  pet: PetSummary;
  onOpen: () => void;
  onAvatar: () => void;
}) {
  return (
    <article className={`rs-today ${card.unread ? "has-unread" : ""}`} data-interactive>
      <button type="button" className="rs-today__avatar" onClick={onAvatar} aria-label={`${pet.name} 빠른 보기`}>
        <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={48} animate />
        {card.unread ? <span className="rs-today__dot" aria-hidden /> : null}
      </button>
      <button type="button" className="rs-today__main" onClick={onOpen}>
        <span className="rs-today__top">
          <strong className="rs-pixel">{pet.name}</strong>
          <span className="rs-today__cat">{categoryLabel(pet.category)}</span>
          {card.unread ? <span className="rs-today__new">새 소식 {card.unread}</span> : null}
        </span>
        <span className={`rs-today__msg ${card.isProactive ? "is-proactive" : ""}`}>{card.headline}</span>
        <span className="rs-today__meta">
          <span>{card.status}</span>
          {card.nextPlan ? (
            <span className="rs-today__plan">
              <Icon name="clock" size={13} stroke={2} />
              {card.nextPlan} 예정
            </span>
          ) : null}
        </span>
      </button>
    </article>
  );
}
