"use client";

import React from "react";
import type { PetSummary } from "@/lib/pets";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { formatKstTime } from "@/components/home/homeModel";
import { categoryColor } from "@/components/home/petColors";
import type { ChatItem } from "./chatModel";
import { hasVisibleSurfaceContent } from "./surface/surfaceModel";
import surfaceStyles from "./surface/surface.module.css";

export function MessageBubble({
  item,
  pet,
  groupEnd,
  onRetry,
  onReason,
  children,
}: {
  item: ChatItem;
  pet: PetSummary | null;
  groupEnd: boolean;
  onRetry?: () => void;
  /** Opens the reason sheet (UX §4.3) for this proactive message. */
  onReason?: (item: ChatItem) => void;
  children?: React.ReactNode;
}) {
  if (item.role === "user") {
    return (
      <div className={`rs-msg rs-msg--me ${groupEnd ? "is-end" : ""} ${item.pending ? "is-pending" : ""}`}>
        <div className="rs-msg__col">
          {item.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="rs-bubble-photo" src={item.photoUrl} alt="보낸 사진" width={168} height={168} />
          ) : null}
          {item.text ? <div className="rs-bubble rs-bubble--me">{item.text}</div> : null}
          {item.failed ? (
            <button type="button" className="rs-msg__failed" onClick={onRetry}>
              ! 보내지 못했어요 · 다시 보내기
            </button>
          ) : groupEnd ? (
            <span className="rs-msg__time">{formatKstTime(item.createdAt)}</span>
          ) : null}
        </div>
      </div>
    );
  }
  const showWideSurface = hasVisibleSurfaceContent(item.surface);
  return (
    <div className={`rs-msg rs-msg--pet ${groupEnd ? "is-end" : ""}`}>
      <div className="rs-msg__avatar">
        {groupEnd && pet ? <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={32} /> : null}
      </div>
      <div className={`rs-msg__col ${showWideSurface ? surfaceStyles.msgColWide : ""}`}>
        {item.text ? (
          <div className={`rs-bubble rs-bubble--pet ${item.isProactive ? "is-proactive" : ""}`}>
            <span className="rs-pixel">{showWideSurface ? firstSentence(item.text) : item.text}</span>
          </div>
        ) : null}
        {/* The card already says what it is; the badge only labels plain replies. */}
        {item.factBadge && !showWideSurface ? <span className="rs-msg__fact">{item.factBadge}</span> : null}
        {children}
        {item.reason ? (
          <button
            type="button"
            className="rs-msg__why"
            onClick={() => onReason?.(item)}
            aria-label={`연락한 이유: ${item.reason}`}
          >
            <i
              className="rs-msg__why-dot"
              style={{ background: item.reasonSource === "agent" && pet ? categoryColor(pet.category) : undefined }}
              aria-hidden
            />
            <b className="rs-msg__why-q">왜?</b> {item.reason}
            <span aria-hidden className="rs-msg__why-chev">›</span>
          </button>
        ) : null}
        {groupEnd ? <span className="rs-msg__time">{formatKstTime(item.createdAt)}</span> : null}
      </div>
    </div>
  );
}

/** A card already carries the details, so the bubble keeps only the pet's opening line. */
function firstSentence(text: string): string {
  const m = text.match(/^[\s\S]*?[.!?~](?=\s|$)/);
  return (m ? m[0] : text).trim();
}

export function TypingBubble({ pet, slow }: { pet: PetSummary | null; slow?: boolean }) {
  return (
    <div className="rs-msg rs-msg--pet is-end" aria-label="입력 중">
      <div className="rs-msg__avatar">
        {pet ? <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={32} /> : null}
      </div>
      <div className="rs-msg__col">
        <div className="rs-bubble rs-bubble--pet rs-typing">
          <i />
          <i />
          <i />
        </div>
        {slow ? <span className="rs-msg__why">생각이 길어지네… 조금만</span> : null}
      </div>
    </div>
  );
}

export function TimeSeparator({ iso, now }: { iso: string; now: Date }) {
  const d = new Date(new Date(iso).getTime() + 9 * 3600_000);
  const n = new Date(now.getTime() + 9 * 3600_000);
  const sameDay = d.toISOString().slice(0, 10) === n.toISOString().slice(0, 10);
  const yest = new Date(n.getTime() - 86_400_000).toISOString().slice(0, 10) === d.toISOString().slice(0, 10);
  const h = d.getUTCHours();
  const time = `${h < 12 ? "오전" : "오후"} ${h % 12 === 0 ? 12 : h % 12}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  const day = sameDay ? "오늘" : yest ? "어제" : `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
  return (
    <div className="rs-time-sep" role="separator">
      {day} {time}
    </div>
  );
}
