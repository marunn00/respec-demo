"use client";

import React, { useEffect } from "react";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { Icon } from "@/components/shell/Icon";
import { josa } from "@/components/shell/josa";
import { Skeleton } from "@/components/shell/Skeleton";
import { Profile } from "@/components/me/Profile";
import { NotificationSettings } from "@/components/me/NotificationSettings";
import { WeatherSettings } from "@/components/me/WeatherSettings";
import { DesktopSection } from "@/components/me/DesktopSection";
import { DevClockPanel } from "@/components/me/DevClockPanel";
import Link from "next/link";
import { openDecorStudio } from "@/components/decor";

export default function MePage() {
  const { user, nickname, pets, signOut } = useSession();
  const sheets = useSheets();
  const goalPet = pets.find((p) => p.track === "goal" && p.category !== "meal");

  // /me#notifications, /me#desktop deep links
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) return;
    const t = window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
    return () => window.clearTimeout(t);
  }, []);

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
      <WeatherSettings />
      <DesktopSection />
      <DevClockPanel />

      <div className="rs-group">
        <h3 className="rs-group__title">꾸미기</h3>
        <Link className="rs-row" href="/shop">
          <span className="rs-row__icon">
            <Icon name="gift" size={20} />
          </span>
          <span className="rs-row__text">
            <strong>별숲 상점</strong>
          </span>
          <Icon name="chevron" size={16} className="rs-row__chev" />
        </Link>
        {pets[0] ? (
          <button type="button" className="rs-row" onClick={() => openDecorStudio({ petId: pets[0].id, scope: "room" })}>
            <span className="rs-row__icon">
              <Icon name="pencil" size={20} />
            </span>
            <span className="rs-row__text">
              <strong>꾸미기 스튜디오</strong>
            </span>
            <Icon name="chevron" size={16} className="rs-row__chev" />
          </button>
        ) : null}
      </div>

      <div className="rs-group">
        <h3 className="rs-group__title">계정</h3>
        {goalPet ? (
          <button type="button" className="rs-row" onClick={() => sheets.openPanel("goal", goalPet.id)}>
            <span className="rs-row__icon">
              <Icon name="list" size={20} />
            </span>
            <span className="rs-row__text">
              <strong>할 일과 인증</strong>
            </span>
            <Icon name="chevron" size={16} className="rs-row__chev" />
          </button>
        ) : null}
        <button
          type="button"
          className="rs-row rs-row--danger"
          onClick={async () => {
            const a = await sheets.confirm({
              title: "다른 이름으로 시작할까요?",
              body: `지금 펫들은 '${josa(nickname ?? "", "으로/로")}' 다시 들어오면 그대로 있어요`,
              confirmLabel: "시작하기",
              cancelLabel: "취소",
            });
            if (a === "confirm") signOut();
          }}
        >
          <span className="rs-row__icon">
            <Icon name="logout" size={20} />
          </span>
          <span className="rs-row__text">
            <strong>다른 이름으로 시작하기</strong>
          </span>
        </button>
      </div>
      <p className="rs-foot">re:spec은 만 14세 이상이 써요. 힘들 땐 109(자살예방상담), 1388(청소년상담)</p>
    </div>
  );
}
