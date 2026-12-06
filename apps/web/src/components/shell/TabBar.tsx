"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { isPlainClick, navigate } from "./viewTransition";
import { Icon } from "./Icon";
import { haptic } from "./haptics";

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

export function TabBar({ unread }: { unread: number }) {
  const pathname = usePathname() ?? "/home";
  const router = useRouter();
  const current = activeTab(pathname);
  return (
    <nav className="rs-tabbar" aria-label="주요 메뉴">
      {TABS.map((t) => {
        const active = current === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            className={`rs-tab ${active ? "is-active" : ""}`}
            aria-current={active ? "page" : undefined}
            title={`${t.label} (${TABS.indexOf(t) + 1})`}
            onClick={(e) => {
              haptic("tap");
              if (!isPlainClick(e)) return;
              e.preventDefault();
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
