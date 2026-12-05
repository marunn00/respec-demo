"use client";

import React from "react";
import Link from "next/link";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { Icon } from "@/components/shell/Icon";
import { Skeleton } from "@/components/shell/Skeleton";
import { Profile } from "@/components/me/Profile";
import { NotificationSettings } from "@/components/me/NotificationSettings";
import { DesktopSection } from "@/components/me/DesktopSection";
import { DevClockPanel } from "@/components/me/DevClockPanel";

export default function MePage() {
  const { user, nickname, pets, signOut } = useSession();
  const sheets = useSheets();
  const goalPet = pets.find((p) => p.track === "goal" && p.category !== "meal") ?? pets[0];

  return (
    <div className="rs-scroll">
      <header className="rs-page-head">
        <h1>나</h1>
      </header>
      {user ? (
        <Profile />
      ) : (
        <div className="rs-profile">
          <Skeleton width={64} height={64} radius={22} />
          <div style={{ flex: 1, display: "grid", gap: 8 }}>
            <Skeleton width="40%" height={18} />
            <Skeleton width="70%" height={13} />
          </div>
        </div>
      )}

      <NotificationSettings />
      <DesktopSection />
      <DevClockPanel />

      <div className="rs-group">
        <h3 className="rs-group__title">더 보기</h3>
        {goalPet ? (
          <button type="button" className="rs-row" onClick={() => sheets.openPanel("goal", goalPet.id)}>
            <span className="rs-row__icon">
              <Icon name="list" size={20} />
            </span>
            <span className="rs-row__text">
              <strong>할 일 · 인증</strong>
              <small>목표 플랜과 체크리스트</small>
            </span>
            <Icon name="chevron" size={16} className="rs-row__chev" />
          </button>
        ) : null}
        {nickname ? (
          <Link href={`/hub?nickname=${encodeURIComponent(nickname)}`} className="rs-row">
            <span className="rs-row__icon">
              <Icon name="people" size={20} />
            </span>
            <span className="rs-row__text">
              <strong>이전 화면 (허브)</strong>
              <small>친구 방문 · 방명록 · 방 배치 편집</small>
            </span>
            <Icon name="chevron" size={16} className="rs-row__chev" />
          </Link>
        ) : null}
        <button type="button" className="rs-row rs-row--danger" onClick={signOut}>
          <span className="rs-row__icon">
            <Icon name="logout" size={20} />
          </span>
          <span className="rs-row__text">
            <strong>다른 이름으로 들어가기</strong>
          </span>
        </button>
      </div>
      <p className="rs-foot">re:spec · 만 14세 이상 · 위기 상황엔 109(자살예방상담) · 1388(청소년)</p>
    </div>
  );
}
