"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { isPlainClick, navigate } from "./viewTransition";
import { Icon } from "./Icon";
import { haptic } from "./haptics";
import { useSession, useVillageName } from "./AppSession";
import { useSheets } from "./sheetsContext";
import { useGame } from "@/components/game/GameProvider";
import { useMedia } from "@/hooks/useMedia";

export const TABS = [
  { href: "/home", label: "마을", icon: "village" },
  { href: "/inbox", label: "소식", icon: "inbox" },
  { href: "/records", label: "기록", icon: "records" },
  { href: "/me", label: "나", icon: "me" },
] as const;

export function activeTab(pathname: string): string | null {
  const hit = TABS.find((t) => pathname === t.href || pathname.startsWith(`${t.href}/`));
  return hit?.href ?? null;
}

/** 마을's sub-bar: 도감, 상점 (and, with a side panel, "마을만 보기"). Opens beside the rail / above the tab bar. */
function VillageSubBar({ onClose }: { onClose: () => void }) {
  const game = useGame();
  const sheets = useSheets();
  const { pets } = useSession();
  const village = useVillageName();
  const wide = useMedia("(min-width: 600px)");
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (ref.current?.contains(t) || t?.closest('[data-tab="/home"]')) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
  const item = (icon: string, label: string, run: () => void) => (
    <button
      type="button"
      className="rs-subbar__item"
      role="menuitem"
      onClick={() => {
        haptic("tap");
        onClose();
        run();
      }}
    >
      <Icon name={icon} size={20} stroke={2} />
      <span>{label}</span>
    </button>
  );
  return (
    <div ref={ref} className={`rs-subbar ${wide ? "is-side" : "is-up"}`} role="menu" aria-label={`${village} 마을 메뉴`}>
      {item("star", game.clash?.alreadyPlayed ? "오늘의 한판 결과" : "오늘의 한판", () => game.openClash())}
      {item("book", `${village} 도감`, () => game.openCollection("all"))}
      {/* the shop opens as a sheet right here: close it with ×, Esc, or a tap on the village */}
      {item("bag", `${village} 상점`, () => sheets.openPanel("shop", pets[0]?.id ?? null))}
    </div>
  );
}

export function TabBar({ unread }: { unread: number }) {
  const pathname = usePathname() ?? "/home";
  const router = useRouter();
  const current = activeTab(pathname);
  const [sub, setSub] = useState(false);
  return (
    <nav className="rs-tabbar" aria-label="주요 메뉴">
      {sub ? <VillageSubBar onClose={() => setSub(false)} /> : null}
      {TABS.map((t) => {
        const active = current === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            className={`rs-tab ${active ? "is-active" : ""}`}
            data-tab={t.href}
            aria-haspopup={t.href === "/home" ? "menu" : undefined}
            aria-expanded={t.href === "/home" ? sub : undefined}
            aria-current={active ? "page" : undefined}
            title={`${t.label} (${TABS.indexOf(t) + 1})`}
            onClick={(e) => {
              haptic("tap");
              if (!isPlainClick(e)) return;
              e.preventDefault();
              // 마을 always means "show me the village" (out of rooms and sheets, camera home) and opens its sub-bar
              if (t.href === "/home") {
                window.dispatchEvent(new CustomEvent("respec:go-village"));
                setSub((v) => !v);
              } else setSub(false);
              if (pathname === t.href) {
                document.querySelector(".rs-scroll")?.scrollTo({ top: 0, behavior: "smooth" });
                window.dispatchEvent(new CustomEvent("respec:tab-reselect", { detail: { href: t.href } }));
                return;
              }
              navigate(() => router.push(t.href));
            }}
            prefetch
          >
            <span className="rs-tab__icon">
              <Icon name={active ? `${t.icon}Fill` : t.icon} size={25} stroke={active ? 2 : 1.8} />
              {t.href === "/inbox" && unread > 0 ? (
                <span className="rs-tab__badge" aria-label={`안 읽은 소식 ${unread}개`}>
                  {unread > 9 ? "9+" : unread}
                </span>
              ) : null}
            </span>
            <span className="rs-tab__label">{t.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
