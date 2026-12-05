"use client";

import React, { useEffect, useRef, useState } from "react";
import type { PetSummary } from "@/lib/pets";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { Icon } from "@/components/shell/Icon";
import { statusLine } from "@/components/home/homeModel";
import { useDesktopToggle } from "@/components/home/PetQuickActions";
import { useLifeState } from "@/hooks/useLifeState";
import { formatApiError, quietPetIntent } from "@/lib/apiClient";
import { useSession } from "@/components/shell/AppSession";
import { useToast } from "@/components/shell/Toast";
import { josa } from "@/components/shell/josa";

/** DM header: back or close, avatar + name + live status, ⋯ menu (방 가기 · PC로 꺼내기). */
export function ChatHeader({
  pet,
  onBack,
  onClose,
  onRoom,
  avatarTransitionName,
}: {
  pet: PetSummary;
  /** view-transition-name for the shared avatar (inbox row → thread header). */
  avatarTransitionName?: string;
  onBack?: () => void;
  onClose?: () => void;
  onRoom?: () => void;
}) {
  const life = useLifeState(pet.id);
  const { nickname } = useSession();
  const toast = useToast();
  const { toggle } = useDesktopToggle();
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menu) return;
    const onDoc = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("pointerdown", onDoc);
    return () => document.removeEventListener("pointerdown", onDoc);
  }, [menu]);

  return (
    <div className="rs-chat-head">
      {onBack ? (
        <button type="button" className="rs-icon-btn" aria-label="뒤로" onClick={onBack}>
          <Icon name="back" />
        </button>
      ) : null}
      <span className="rs-chat-head__avatar" style={avatarTransitionName ? ({ viewTransitionName: avatarTransitionName } as React.CSSProperties) : undefined}>
        <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={36} />
      </span>
      <div className="rs-chat-head__text">
        <strong className="rs-pixel">{pet.name}</strong>
        <span className="rs-chat-head__status">
          <i className={`rs-live-dot ${life?.routineSlot === "sleep" ? "is-sleep" : ""}`} aria-hidden />
          {statusLine(pet.name, life)}
        </span>
      </div>
      <div className="rs-menu-wrap" ref={menuRef}>
        <button
          type="button"
          className="rs-icon-btn"
          aria-label="더 보기"
          aria-expanded={menu}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setMenu((m) => !m)}
        >
          <Icon name="more" />
        </button>
        {menu ? (
          <div className="rs-menu" role="menu" onPointerDown={(e) => e.stopPropagation()}>
            {onRoom ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(false);
                  onRoom();
                }}
              >
                <Icon name="door" size={18} /> 방 가기
              </button>
            ) : null}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(false);
                void toggle(pet);
              }}
            >
              <Icon name="desktop" size={18} /> {pet.isOnDesktop ? "PC에서 들여보내기" : "PC로 꺼내기"}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={async () => {
                setMenu(false);
                if (!nickname) return;
                try {
                  const ok = await quietPetIntent(nickname, pet.id, "all", 1);
                  toast.show(
                    ok ? `오늘은 ${josa(pet.name, "이/가")} 먼저 연락하지 않아요` : "지금은 알림을 끌 수 없어요. 잠시 뒤 다시 시도해 주세요",
                    ok ? "success" : "error"
                  );
                } catch (err) {
                  toast.show(formatApiError(err), "error");
                }
              }}
            >
              <Icon name="bell" size={18} /> 알림 끄기(이 펫)
            </button>
          </div>
        ) : null}
      </div>
      {onClose ? (
        <button type="button" className="rs-icon-btn" aria-label="닫기" onClick={onClose} onPointerDown={(e) => e.stopPropagation()}>
          <Icon name="close" />
        </button>
      ) : null}
    </div>
  );
}
