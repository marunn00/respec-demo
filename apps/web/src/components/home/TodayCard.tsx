"use client";

import React from "react";
import Link from "next/link";
import type { PetSummary } from "@/lib/pets";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { Icon } from "@/components/shell/Icon";
import { RitualBar } from "@/components/game/RitualBar";
import type { TodayCardState } from "./homeModel";

/** Single 64pt card above the tab bar (UX spec §6.2, §7.3). Content swaps with a slide-up. */
export function TodayCard({
  card,
  pet,
  onOpen,
  onInstall,
  onInstallLater,
  onStartDeadline,
  onSnoozeDeadline,
}: {
  card: TodayCardState;
  pet: PetSummary | null;
  onOpen: () => void;
  onInstall: () => void;
  onInstallLater: () => void;
  onStartDeadline?: (taskId: number) => void;
  onSnoozeDeadline?: (taskId: number) => void;
}) {
  let node: React.ReactNode;
  if (card.kind === "adopt") {
    node = (
      <div className="rs-todaycard is-adopt" data-interactive key="adopt">
        <span className="rs-todaycard__icon">
          <Icon name="village" size={22} />
        </span>
        <span className="rs-todaycard__text">{card.text}</span>
        <Link href="/adopt" className="rs-btn rs-btn--primary rs-btn--sm">
          입양하기
        </Link>
      </div>
    );
  } else if (card.kind === "deadline" && card.taskId !== undefined) {
    const taskId = card.taskId;
    node = (
      <div className="rs-todaycard is-deadline" data-interactive key={`deadline-${taskId}`}>
        {pet ? (
          <span className="rs-todaycard__avatar">
            <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={40} />
          </span>
        ) : (
          <span className="rs-todaycard__icon">
            <Icon name="clock" size={20} />
          </span>
        )}
        <span className="rs-todaycard__text is-strong">{card.text}</span>
        <div className="rs-todaycard__actions">
          <button type="button" className="rs-btn rs-btn--primary rs-btn--sm" onClick={() => onStartDeadline?.(taskId)}>
            시작
          </button>
          <button type="button" className="rs-text-btn" onClick={() => onSnoozeDeadline?.(taskId)}>
            30분 뒤
          </button>
        </div>
      </div>
    );
  } else if (card.kind === "install") {
    node = (
      <div className="rs-todaycard is-install" data-interactive key="install">
        <span className="rs-todaycard__icon">
          <Icon name="download" size={20} />
        </span>
        <span className="rs-todaycard__text">{card.text}</span>
        <div className="rs-todaycard__actions">
          <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={onInstall}>
            방법 보기
          </button>
          <button type="button" className="rs-text-btn" onClick={onInstallLater}>
            다음에
          </button>
        </div>
      </div>
    );
  } else {
    node = (
      <button
        type="button"
        className={`rs-todaycard is-${card.kind}`}
        data-interactive
        key={`${card.kind}-${card.text}`}
        onClick={onOpen}
      >
        {pet ? (
          <span className="rs-todaycard__avatar">
            <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={40} />
            {card.kind === "unread" ? <i className="rs-todaycard__dot" aria-hidden /> : null}
          </span>
        ) : (
          <span className="rs-todaycard__icon">
            <Icon name={card.kind === "reunion" ? "inbox" : "clock"} size={20} />
          </span>
        )}
        <span className={`rs-todaycard__text ${card.kind === "unread" ? "is-strong" : ""}`}>{card.text}</span>
        <span className="rs-todaycard__more">
          {card.kind === "reunion" ? "소식 보기" : card.kind === "unread" || card.kind === "diary" ? "" : "전체"}
          <Icon name="chevron" size={16} />
        </span>
      </button>
    );
  }

  return (
    <div className="rs-todaycard-wrap">
      <RitualBar className="rs-todaycard__ritual" />
      {node}
    </div>
  );
}
