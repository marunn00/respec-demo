"use client";

import React from "react";
import type { PetSummary } from "@/lib/pets";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { formatKstTime } from "@/components/home/homeModel";
import type { ChatItem } from "./chatModel";

export function MessageBubble({
  item,
  pet,
  groupEnd,
  children,
}: {
  item: ChatItem;
  pet: PetSummary | null;
  groupEnd: boolean;
  children?: React.ReactNode;
}) {
  if (item.role === "user") {
    return (
      <div className={`rs-msg rs-msg--me ${groupEnd ? "is-end" : ""} ${item.pending ? "is-pending" : ""}`}>
        <div className="rs-msg__col">
          <div className="rs-bubble rs-bubble--me">{item.text}</div>
          {groupEnd ? <span className="rs-msg__time">{formatKstTime(item.createdAt)}</span> : null}
        </div>
      </div>
    );
  }
  return (
    <div className={`rs-msg rs-msg--pet ${groupEnd ? "is-end" : ""}`}>
      <div className="rs-msg__avatar">
        {groupEnd && pet ? (
          <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={32} />
        ) : null}
      </div>
      <div className="rs-msg__col">
        {item.isProactive ? <span className="rs-msg__kicker">먼저 보낸 소식</span> : null}
        <div className={`rs-bubble rs-bubble--pet ${item.isProactive ? "is-proactive" : ""}`}>
          <span className="rs-pixel">{item.text}</span>
        </div>
        {item.factBadge ? <span className="rs-msg__fact">{item.factBadge}</span> : null}
        {children}
        {item.reason ? (
          <span className="rs-msg__why">
            <span>왜 연락했어?</span> · {item.reason}
          </span>
        ) : null}
        {groupEnd ? <span className="rs-msg__time">{formatKstTime(item.createdAt)}</span> : null}
      </div>
    </div>
  );
}

export function TypingBubble({ pet }: { pet: PetSummary | null }) {
  return (
    <div className="rs-msg rs-msg--pet is-end" aria-label="입력 중">
      <div className="rs-msg__avatar">
        {pet ? <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={32} /> : null}
      </div>
      <div className="rs-bubble rs-bubble--pet rs-typing">
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}
