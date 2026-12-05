"use client";

import React from "react";
import Link from "next/link";
import { Icon } from "@/components/shell/Icon";
import { kstHour } from "./homeModel";

const DOW = ["일", "월", "화", "수", "목", "금", "토"];

export function formatKstDate(now: Date): string {
  const k = new Date(now.getTime() + 9 * 3600_000);
  return `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일 ${DOW[k.getUTCDay()]}요일`;
}

export function formatKstClock(now: Date): string {
  const h = kstHour(now);
  const m = now.getUTCMinutes();
  return `${h < 12 ? "오전" : "오후"} ${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")}`;
}

export function HomeHeader({ now, unread, devClock }: { now: Date; unread: number; devClock: boolean }) {
  const h = kstHour(now);
  const night = h >= 19 || h < 6;
  return (
    <header className="rs-home-head" data-interactive>
      <div className="rs-home-head__when">
        <span className="rs-home-head__date">{formatKstDate(now)}</span>
        <span className="rs-home-head__weather">
          <Icon name={night ? "moon" : "sun"} size={15} stroke={2} />
          {night ? "맑은 밤" : "맑음"} · {formatKstClock(now)}
          {devClock ? <em className="rs-dev-pill">시간 이동 중</em> : null}
        </span>
      </div>
      <Link href="/inbox" className="rs-icon-btn rs-icon-btn--glass" aria-label={`소식 ${unread}개`}>
        <Icon name="bell" size={22} />
        {unread > 0 ? <span className="rs-icon-btn__badge">{unread > 9 ? "9+" : unread}</span> : null}
      </Link>
    </header>
  );
}
