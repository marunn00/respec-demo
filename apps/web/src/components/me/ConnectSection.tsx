"use client";

import React from "react";
import Link from "next/link";
import { Icon } from "@/components/shell/Icon";

/**
 * 나 › 일정 연결: account-level way into /connect (marunn00's v5 data inflow —
 * LMS calendar, timetable, mail/KakaoTalk paste, contacts, calendar subscribe).
 * Before this, /connect was only reachable from a deadline card.
 */
export function ConnectSection() {
  return (
    <div className="rs-group" id="connect">
      <h3 className="rs-group__title">일정 연결</h3>
      <Link className="rs-row" href="/connect">
        <span className="rs-row__icon">
          <Icon name="clock" size={20} />
        </span>
        <span className="rs-row__text">
          <strong>마감·시간표 가져오기</strong>
          <small>LMS 캘린더, 시간표, 메일·카톡에서 마감을 찾아 펫이 챙겨요</small>
        </span>
        <Icon name="chevron" size={16} className="rs-row__chev" />
      </Link>
    </div>
  );
}
