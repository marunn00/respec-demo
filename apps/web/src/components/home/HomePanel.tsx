"use client";

import React from "react";
import Link from "next/link";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { Icon } from "@/components/shell/Icon";
import { WeatherChip } from "@/components/weather/WeatherChip";
import { isNightAt } from "@/components/weather/weatherModel";
import { SeasonBadge } from "@/components/game/SeasonBadge";
import { RitualCard } from "@/components/game/RitualCard";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { Skeleton } from "@/components/shell/Skeleton";
import { relativeTimeKo, sortThreads } from "@/components/inbox/inboxModel";
import { useLifeState } from "@/hooks/useLifeState";
import type { PetSummary } from "@/lib/pets";
import { formatKstClock } from "./HomeHeader";
import { nextPlanLine, statusLine } from "./homeModel";
import { NeedsBars } from "./LifeWidgets";
import { activityLine } from "./lifeModel";
import { categoryColor, categoryLabel } from "./petColors";

const DOW = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"];

function PetTile({ pet }: { pet: PetSummary }) {
  const { now } = useSession();
  const sheets = useSheets();
  const life = useLifeState(pet.id);
  const doing = activityLine(life?.activity, now);
  const next = nextPlanLine(life, now);
  return (
    <article className="rs-bento__pet" style={{ "--pet-color": categoryColor(pet.category) } as React.CSSProperties}>
      <button type="button" className="rs-bento__pet-main" onClick={() => sheets.openPet(pet.id)} aria-label={`${pet.name} 빠른 보기`}>
        <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={52} animate />
        <span className="rs-bento__pet-text">
          <span className="rs-bento__pet-name">
            <strong className="rs-pixel">{pet.name}</strong>
            <small>{categoryLabel(pet.category)}</small>
          </span>
          <span className="rs-bento__pet-doing">
            {doing ? (
              <>
                <i className="rs-activity__pulse" aria-hidden />
                {doing.label}
                {doing.left ? <em> · {doing.left}</em> : null}
              </>
            ) : (
              statusLine(pet.name, life, now)
            )}
          </span>
        </span>
      </button>
      {life?.needs ? <NeedsBars needs={life.needs} /> : null}
      <div className="rs-bento__pet-foot">
        {next ? (
          <span className="rs-bento__next">
            <Icon name="clock" size={14} stroke={2} /> {next}
          </span>
        ) : (
          <span />
        )}
        <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={() => sheets.openChat(pet.id)}>
          대화
        </button>
      </div>
    </article>
  );
}

/**
 * ≥1024px "오늘" bento in the persistent right panel (responsive spec §3):
 * date & time, one tile per pet (지금 하는 일, needs, next plan), latest news, adopt slot.
 */
export function HomePanel({ todayCard }: { todayCard: React.ReactNode }) {
  const { pets, threads, now, loading, devClock, weather } = useSession();
  const k = new Date(now.getTime() + 9 * 3600_000);
  const night = isNightAt(now, weather?.now);
  const news = sortThreads(threads).filter((t) => t.lastMessage).slice(0, 3);

  return (
    <div className="rs-bento">
      <header className="rs-bento__head">
        <div>
          <h1>
            {k.getUTCMonth() + 1}월 {k.getUTCDate()}일 {DOW[k.getUTCDay()]}
          </h1>
          <p>
            <Icon name={night ? "moon" : "sun"} size={15} stroke={2} /> {formatKstClock(now)}
            <WeatherChip />
            <SeasonBadge />
            {devClock.overridden ? <em className="rs-dev-pill">개발 시각</em> : null}
          </p>
        </div>
        {pets.length > 0 && pets.length < 4 ? (
          <Link href="/adopt" className="rs-icon-btn rs-icon-btn--soft" aria-label="새 펫 입양" title="새 펫 입양">
            <Icon name="plus" size={22} stroke={2.2} />
          </Link>
        ) : null}
      </header>

      <div className="rs-bento__today">{todayCard}</div>
      <RitualCard />

      {loading ? (
        <div className="rs-bento__pets">
          <Skeleton height={148} radius={22} />
          <Skeleton height={148} radius={22} />
        </div>
      ) : pets.length ? (
        <section className="rs-bento__pets" aria-label="내 펫">
          {pets.map((p) => (
            <PetTile key={p.id} pet={p} />
          ))}
        </section>
      ) : null}

      {news.length ? (
        <section className="rs-bento__news" aria-label="새 소식">
          <div className="rs-bento__section-head">
            <h2>새 소식</h2>
            <Link href="/inbox" className="rs-text-btn">
              모두 보기 <Icon name="chevron" size={14} />
            </Link>
          </div>
          <ul>
            {news.map((t) => {
              const pet = pets.find((p) => p.id === t.petId);
              return (
                <li key={t.petId}>
                  <Link href={`/inbox/${t.petId}`} className={`rs-bento__news-row ${t.unread ? "is-unread" : ""}`}>
                    {pet ? <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={36} /> : null}
                    <span className="rs-bento__news-text">
                      <strong className="rs-pixel">{t.petName}</strong>
                      <span>{t.lastMessage?.content}</span>
                    </span>
                    <span className="rs-bento__news-meta">
                      {t.lastMessage ? relativeTimeKo(t.lastMessage.createdAt, now) : ""}
                      {t.unread ? <i className="rs-badge rs-badge--amber">{t.unread > 9 ? "9+" : t.unread}</i> : null}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
