"use client";

import React from "react";
import Link from "next/link";
import { useSession } from "@/components/shell/AppSession";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { SkeletonRow } from "@/components/shell/Skeleton";
import { Icon } from "@/components/shell/Icon";
import { relativeTimeKo, sortThreads } from "@/components/inbox/inboxModel";
import { PushPromptCard } from "@/components/inbox/PushPromptCard";
import { categoryLabel } from "@/components/home/petColors";
import { isSajuCategory } from "@/components/home/homeModel";

export default function InboxPage() {
  const { threads, pets, inboxLoaded, now, lifeStates } = useSession();
  const sorted = sortThreads(threads);

  return (
    <div className="rs-scroll">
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
      ) : sorted.length === 0 ? (
        <div className="rs-empty">
          <span className="rs-empty__icon">
            <Icon name="inbox" size={28} />
          </span>
          <h3>아직 받은 소식이 없어요</h3>
          <p>펫을 데려오면 아침 인사, 점심 안부 같은 소식이 여기로 와요.</p>
          <Link href="/adopt" className="rs-btn rs-btn--soft rs-btn--sm">
            펫 데려오기
          </Link>
        </div>
      ) : (
        <ul className="rs-list rs-dm-list">
          {sorted.map((t) => {
            const pet = pets.find((p) => p.id === t.petId);
            const reason = lifeStates[t.petId]?.lastAction?.reason;
            const last = t.lastMessage;
            return (
              <li key={t.petId}>
                <Link href={`/inbox/${t.petId}`} className={`rs-dm ${t.unread ? "is-unread" : ""}`}>
                  <span className="rs-dm__avatar">
                    {pet ? (
                      <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={56} />
                    ) : (
                      <PetAvatar species={t.species} formStage={t.formStage} category={t.category} size={56} />
                    )}
                    {isSajuCategory(t.category) ? <i className="rs-dm__ring is-saju" /> : <i className="rs-dm__ring" />}
                  </span>
                  <span className="rs-dm__body">
                    <span className="rs-dm__top">
                      <strong className="rs-pixel">{t.petName}</strong>
                      <small>{categoryLabel(t.category)}</small>
                    </span>
                    <span className="rs-dm__preview">
                      {last ? (
                        <>
                          {last.isProactive ? <em className="rs-dm__first">먼저</em> : null}
                          <span className="rs-dm__text">{last.content}</span>
                          <span className="rs-dm__time"> · {relativeTimeKo(last.createdAt, now)}</span>
                        </>
                      ) : (
                        <span className="rs-dm__text is-muted">대화를 시작해 보세요</span>
                      )}
                    </span>
                    {last?.isProactive && reason ? <span className="rs-dm__why">왜 연락했어? · {reason}</span> : null}
                  </span>
                  {t.unread ? <span className="rs-badge">{t.unread > 9 ? "9+" : t.unread}</span> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
