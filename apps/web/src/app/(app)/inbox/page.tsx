"use client";

import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { useSession } from "@/components/shell/AppSession";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { SkeletonRow } from "@/components/shell/Skeleton";
import { Icon } from "@/components/shell/Icon";
import { relativeTimeKo, sortThreads } from "@/components/inbox/inboxModel";
import { PushPromptCard } from "@/components/inbox/PushPromptCard";
import { isSajuCategory } from "@/components/home/homeModel";

let savedScroll = 0; // UX §5.2: keep the list position for the session

export default function InboxPage() {
  const { threads, pets, inboxLoaded, now, lifeStates } = useSession();
  const sorted = sortThreads(threads);
  const scroller = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = savedScroll;
    return () => {
      savedScroll = el?.scrollTop ?? 0;
    };
  }, []);

  return (
    <div className="rs-scroll" ref={scroller}>
      <header className="rs-page-head">
        <h1>소식</h1>
      </header>

      <PushPromptCard />

      {!inboxLoaded ? (
        <div className="rs-list">
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
        </div>
      ) : sorted.length === 0 || sorted.every((t) => !t.lastMessage) ? (
        <div className="rs-empty">
          <span className="rs-empty__icon">
            <Icon name="inbox" size={28} />
          </span>
          <h3>아직 소식이 없어요</h3>
          <p>펫들이 아침이나 점심때 먼저 연락해 올 거예요</p>
          {pets.length === 0 ? (
            <Link href="/adopt" className="rs-btn rs-btn--soft rs-btn--sm">
              입양하기
            </Link>
          ) : null}
        </div>
      ) : (
        <ul className="rs-list rs-dm-list">
          {sorted.map((t) => {
            const pet = pets.find((p) => p.id === t.petId);
            const last = t.lastMessage;
            const reason = last?.isProactive ? (last.reason ?? lifeStates[t.petId]?.lastAction?.reason ?? null) : null;
            return (
              <li key={t.petId}>
                <Link href={`/inbox/${t.petId}`} className={`rs-dm ${t.unread ? "is-unread" : ""}`}>
                  <span className="rs-dm__avatar">
                    {pet ? (
                      <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={48} />
                    ) : (
                      <PetAvatar species={t.species} formStage={t.formStage} category={t.category} size={48} />
                    )}
                    <i className={`rs-dm__ring ${isSajuCategory(t.category) ? "is-saju" : ""}`} />
                  </span>
                  <span className="rs-dm__body">
                    <span className="rs-dm__top">
                      <strong className="rs-pixel">{t.petName}</strong>
                      {last ? <span className="rs-dm__time">{relativeTimeKo(last.createdAt, now)}</span> : null}
                    </span>
                    <span className="rs-dm__preview">
                      <span className={`rs-dm__text ${last ? "" : "is-muted"}`}>{last ? last.content : "대화를 시작해 보세요"}</span>
                      {t.unread ? <span className="rs-badge rs-badge--amber">{t.unread > 9 ? "9+" : t.unread}</span> : null}
                    </span>
                    {reason ? <span className="rs-dm__why">{reason}</span> : null}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
