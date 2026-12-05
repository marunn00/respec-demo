"use client";

import React from "react";
import Link from "next/link";
import { Icon } from "@/components/shell/Icon";
import { WeatherChip } from "@/components/weather/WeatherChip";
import { kstHour } from "./homeModel";

const DOW = ["일", "월", "화", "수", "목", "금", "토"];

export function formatKstDate(now: Date): string {
  const k = new Date(now.getTime() + 9 * 3600_000);
  return `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일 (${DOW[k.getUTCDay()]})`;
}

export function formatKstClock(now: Date): string {
  const h = kstHour(now);
  const m = now.getUTCMinutes();
  return `${h < 12 ? "오전" : "오후"} ${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")}`;
}

function periodIcon(h: number): string {
  if (h >= 20 || h < 6) return "moon";
  if (h >= 17) return "cloud";
  return "sun";
}

/** Village header (UX spec §6.3): date · period icon · time, and `+` when an empty lot exists. Nothing else. */
export function HomeHeader({ now, devClock, canAdopt }: { now: Date; devClock: boolean; canAdopt: boolean }) {
  const h = kstHour(now);
  return (
    <header className="rs-home-head">
      <div className="rs-home-head__when">
        <span>{formatKstDate(now)}</span>
        <Icon name={periodIcon(h)} size={15} stroke={2.2} />
        <span>{formatKstClock(now)}</span>
        <WeatherChip />
        {devClock ? <em className="rs-dev-pill">개발 시각</em> : null}
      </div>
      {canAdopt ? (
        <Link href="/adopt" className="rs-icon-btn rs-icon-btn--glass" aria-label="새 펫 입양" data-interactive>
          <Icon name="plus" size={22} stroke={2.2} />
        </Link>
      ) : null}
    </header>
  );
}
