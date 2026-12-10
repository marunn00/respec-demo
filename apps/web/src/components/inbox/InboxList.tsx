"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "@/components/shell/AppSession";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { SkeletonRow } from "@/components/shell/Skeleton";
import { Icon } from "@/components/shell/Icon";
import { isPlainClick, navigate } from "@/components/shell/viewTransition";
import { isSajuCategory } from "@/components/home/homeModel";
import { relativeTimeKo, sortThreads } from "./inboxModel";

/** DM list (UX §7.7). `activeId` highlights the open thread in the two-column layout. */
export function InboxList({ activeId = null }: { activeId?: number | null }) {
  const { threads, pets, inboxLoaded, now, lifeStates } = useSession();
  const router = useRouter();
  // Every pet gets a row, even before its first message, so a conversation can always be started here.
  const sorted = sortThreads([
    ...threads,
    ...pets
      .filter((p) => !threads.some((t) => t.petId === p.id))
      .map((p) => ({
        petId: p.id,
        petName: p.name,
        species: p.species,
        formStage: p.formStage,
        category: p.category,
        lastMessage: null,
        unread: 0,
      })),
  ]);

  if (!inboxLoaded) {
    return (
      <div className="rs-list" aria-busy="true">
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
      </div>
    );
  }

  if (sorted.length === 0) {
    return (
      <div className="rs-empty">
        <span className="rs-empty__icon">
          <Icon name="inbox" size={28} />
        </span>
        <h3>아직 소식이 없어요</h3>
        <p>펫을 입양하면 여기서 대화할 수 있어요</p>
        <Link href="/adopt" className="rs-btn rs-btn--soft rs-btn--sm">
          입양하기
        </Link>
      </div>
    );
  }

  return (
    <ul className="rs-list rs-dm-list">
      {sorted.map((t) => {
        const pet = pets.find((p) => p.id === t.petId);
        const last = t.lastMessage;
        const reason = last?.isProactive ? (last.reason ?? lifeStates[t.petId]?.lastAction?.reason ?? null) : null;
        const active = activeId === t.petId;
        const href = `/inbox/${t.petId}`;
        return (
          <li key={t.petId}>
            <Link
              href={href}
              className={`rs-dm ${t.unread ? "is-unread" : ""} ${active ? "is-active" : ""}`}
              aria-current={active ? "true" : undefined}
              onClick={(e) => {
                if (!isPlainClick(e)) return;
                e.preventDefault();
                navigate(() => router.push(href), "forward");
              }}
            >
              <span
                className="rs-dm__avatar"
                // shared element with the thread header (only when the header is not on screen at the same time)
                style={active ? undefined : ({ viewTransitionName: `pet-${t.petId}` } as React.CSSProperties)}
              >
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
                  <span className={`rs-dm__text ${last ? "" : "is-muted"}`}>{last ? last.content : `${t.petName}에게 먼저 말을 걸어 보세요`}</span>
                  {t.unread ? <span className="rs-badge rs-badge--amber">{t.unread > 9 ? "9+" : t.unread}</span> : null}
                </span>
                {reason ? <span className="rs-dm__why">{reason}</span> : null}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
