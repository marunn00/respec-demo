"use client";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { VillageCanvas } from "@/components/home/VillageCanvas";
import { ActionRing } from "@/components/home/ActionRing";
import { categoryColor } from "@/components/home/petColors";
import { isMealCategory, isSajuCategory } from "@/components/home/homeModel";
import { useVillage } from "@/components/home/VillageProvider";
import { kstHour } from "@/components/home/homeModel";
import { PetAvatar } from "./PetAvatar";
import { TabBar } from "./TabBar";
import { useSession } from "./AppSession";
import { useSheets } from "./sheetsContext";
import { haptic } from "./haptics";
import { registerServiceWorker } from "@/lib/pwa/register";
import {
  bumpVisitCount,
  captureInstallPrompt,
  isInstallDismissed,
  readPwaEnv,
  shouldShowInstallGuide,
} from "@/lib/pwa/installPrompt";

function NoticeBanner() {
  const { notice, dismissNotice, pets } = useSession();
  const sheets = useSheets();
  const [visible, setVisible] = useState(false);

  // UX §9: slides in 240 ms, stays 4 s, leaves in 200 ms; [20,40,20] haptic.
  useEffect(() => {
    if (!notice) return;
    setVisible(true);
    haptic("warn");
    const t1 = window.setTimeout(() => setVisible(false), 4000);
    const t2 = window.setTimeout(() => dismissNotice(), 4300);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [notice, dismissNotice]);

  if (!notice) return null;
  const pet = pets.find((p) => p.id === notice.petId);
  return (
    <button
      type="button"
      className={`rs-notice ${visible ? "is-in" : ""}`}
      onClick={() => {
        dismissNotice();
        sheets.openChat(notice.petId);
      }}
      aria-live="assertive"
    >
      {pet ? <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={40} /> : null}
      <span className="rs-notice__text">
        <strong>
          <span className="rs-pixel">{notice.petName}</span>
          <small>지금</small>
        </strong>
        <span className="rs-notice__body">{notice.text}</span>
      </span>
    </button>
  );
}

function RouteFade({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const section = (pathname ?? "").split("/")[1] ?? "";
  return (
    <div className="rs-page" key={section}>
      {children}
    </div>
  );
}

/**
 * Layout:
 *  - < 1024px: one column. The village is the full-bleed stage behind /home; other tabs cover it.
 *    Between 560–1023px the column is centered (max 480px) with the village dimmed around it.
 *  - ≥ 1024px: two panes. The village fills the left stage permanently; the app column (440px) sits on the right.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/home";
  const { unread, now, ready, pets } = useSession();
  const village = useVillage();
  const { roomPetId, wipe } = village;
  const ringPet = pets.find((p) => p.id === village.selectedPetId) ?? null;
  const sheets = useSheets();
  const isHome = pathname === "/home";
  const isAdopt = pathname.startsWith("/adopt");
  const isThread = /^\/inbox\/\d+/.test(pathname);
  const h = kstHour(now);
  const night = h >= 19 || h < 6;

  useEffect(() => {
    captureInstallPrompt();
    void registerServiceWorker();
    const visits = bumpVisitCount();
    const env = readPwaEnv();
    if (shouldShowInstallGuide(env, visits, isInstallDismissed())) {
      const t = window.setTimeout(() => sheets.openInstall(), 1800);
      return () => window.clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", night ? "#11162a" : "#f6f3ea");
  }, [night]);

  return (
    <div
      className="rs-root rs-shell"
      data-time={night ? "night" : "day"}
      data-route={isHome ? "home" : "page"}
      data-room={roomPetId ? "1" : undefined}
      data-chrome={isAdopt || isThread ? "bare" : "tabs"}
    >
      <div className="rs-stage" aria-hidden={!isHome}>
        <VillageCanvas />
        <div className="rs-stage__vignette" />
        {ringPet && isHome && !village.decorOn ? (
          <ActionRing
            pet={ringPet}
            inRoom={Boolean(roomPetId)}
            onClose={() => village.selectPet(null)}
            onAction={(key) => {
              village.selectPet(null);
              if (key === "chat") sheets.openChat(ringPet.id);
              else if (key === "more") sheets.openPet(ringPet.id);
              else if (key === "room") void village.enterRoom(ringPet.id, categoryColor(ringPet.category));
              else if (key === "decor") village.setDecorOn(true);
              else if (key === "record") {
                if (isMealCategory(ringPet.category)) sheets.openChat(ringPet.id, { action: "camera" });
                else if (isSajuCategory(ringPet.category)) sheets.openChat(ringPet.id, { action: "saju" });
                else sheets.openPanel("goal", ringPet.id);
              }
            }}
          />
        ) : null}
      </div>

      <div className="rs-column">
        {ready ? <RouteFade>{children}</RouteFade> : null}
        {/* hidden on phones for full-screen chat / adoption / rooms; stays as the rail on desktop */}
        <TabBar unread={unread} />
        <div id="rs-overlay" className="rs-overlay" />
        <NoticeBanner />
      </div>

      {wipe.phase !== "idle" ? (
        <div
          key={wipe.seq}
          className={`rs-wipe rs-wipe--${wipe.phase}`}
          style={{ "--wipe-color": wipe.color } as React.CSSProperties}
          aria-hidden
        />
      ) : null}
    </div>
  );
}
