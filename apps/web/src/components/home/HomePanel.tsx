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
import { PixelIcon } from "@/components/shell/PixelIcon";
import { relativeTimeKo, sortThreads } from "@/components/inbox/inboxModel";
import { useLifeState } from "@/hooks/useLifeState";
import type { PetSummary } from "@/lib/pets";
import { formatKstClock } from "./HomeHeader";
import { nextPlanLine, statusLine } from "./homeModel";
import { activityLine } from "./lifeModel";
import { categoryColor, categoryLabel } from "./petColors";

const DOW = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"];

/** One word for how the pet is, from its lowest need (games show one mood, not four meters). */
function moodWord(needs: { hunger: number; energy: number; fun: number; social: number } | null | undefined): string | null {
  if (!needs) return null;
  const low = (
    [
      ["hunger", needs.hunger, "배고파요"],
      ["energy", needs.energy, "졸려요"],
      ["fun", needs.fun, "심심해요"],
      ["social", needs.social, "보고 싶어요"],
    ] as const
  ).reduce((a, b) => (b[1] < a[1] ? b : a));
  return low[1] < 35 ? low[2] : "기분 좋아요";
}

const NEED_GAUGES = [
  { key: "hunger", label: "배부름", icon: "bowl" },
  { key: "energy", label: "기운", icon: "zap" },
  { key: "fun", label: "재미", icon: "star" },
  { key: "social", label: "어울림", icon: "heart" },
] as const;

/** Four needs as 5-pip pixel gauges on one line (game status bar, not four long meters). */
function NeedPips({ needs }: { needs: { hunger: number; energy: number; fun: number; social: number } }) {
  return (
    <ul className="rs-pips" aria-label="펫의 상태">
      {NEED_GAUGES.map((g) => {
        const v = Math.max(0, Math.min(100, Math.round(Number(needs[g.key]) || 0)));
        const filled = v === 0 ? 0 : Math.max(1, Math.ceil(v / 20));
        return (
          <li key={g.key} className={`rs-pips__item ${v < 30 ? "is-low" : ""}`} aria-label={`${g.label} ${v}`} title={`${g.label} ${v}`}>
            <PixelIcon name={g.icon} size={16} />
            <span className="rs-pips__bar" aria-hidden>
              {[0, 1, 2, 3, 4].map((i) => (
                <i key={i} className={i < filled ? "is-on" : ""} />
              ))}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function PetTile({ pet }: { pet: PetSummary }) {
  const { now } = useSession();
  const sheets = useSheets();
  const life = useLifeState(pet.id);
  const doing = activityLine(life?.activity, now);
  const next = nextPlanLine(life, now);
  const mood = moodWord(life?.needs);
  const thought = life?.activity?.thought;
  return (
    <article className="rs-bento__pet" style={{ "--pet-color": categoryColor(pet.category) } as React.CSSProperties}>
      <div className="rs-bento__pet-top">
        <button type="button" className="rs-bento__pet-main" onClick={() => sheets.openPet(pet.id)} aria-label={`${pet.name} 빠른 보기`}>
          <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={56} animate />
          <span className="rs-bento__pet-text">
            <span className="rs-bento__pet-name">
              <strong className="rs-pixel">{pet.name}</strong>
              <small>{categoryLabel(pet.category)}</small>
              {mood ? <small className="rs-bento__mood">{mood}</small> : null}
            </span>
            <span className="rs-bento__pet-doing">
              {doing ? (
                <>
                  <i className="rs-activity__pulse" aria-hidden />
                  {doing.label}
                  {doing.left ? <em className="rs-bento__left">{doing.left}</em> : null}
                </>
              ) : (
                statusLine(pet.name, life, now)
              )}
            </span>
            {thought ? <span className="rs-bento__thought rs-pixel">“{thought}”</span> : null}
          </span>
        </button>
        <button type="button" className="rs-bento__talk" onClick={() => sheets.openChat(pet.id)} aria-label={`${pet.name}와 대화`}>
          대화
        </button>
      </div>
      {life?.needs ? <NeedPips needs={life.needs} /> : null}
      {next ? (
        <span className="rs-bento__next">
          <Icon name="clock" size={14} stroke={2} /> {next}
        </span>
      ) : null}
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
            {devClock.overridden && Math.abs(now.getTime() - Date.now()) > 10 * 60_000 ? <em className="rs-dev-pill">개발 시각</em> : null}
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
