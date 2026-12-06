"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { PetPreferencesDto } from "@/lib/contracts";
import type { PetSummary } from "@/lib/pets";
import { formatApiError } from "@/lib/apiClient";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { Icon } from "@/components/shell/Icon";
import { useSheets } from "@/components/shell/sheetsContext";
import { kstHour, statusLine } from "@/components/home/homeModel";
import { useDesktopToggle } from "@/components/home/PetQuickActions";
import { useLifeState } from "@/hooks/useLifeState";
import { useSession } from "@/components/shell/AppSession";
import { useToast } from "@/components/shell/Toast";
import { josa } from "@/components/shell/josa";
import { fetchPetPreferences, mutePetIntent, unmutePetIntent } from "./v4AgentApi";
import { resolveRoomTheme } from "./surface/roomTheme";
import styles from "./agentUi.module.css";
import roomStyles from "./room.module.css";

/** DM header: back or close, avatar + name + live status, visible mute badge, ⋯ menu. */
export function ChatHeader({
  pet,
  onBack,
  onClose,
  onRoom,
  avatarTransitionName,
}: {
  pet: PetSummary;
  avatarTransitionName?: string;
  onBack?: () => void;
  onClose?: () => void;
  onRoom?: () => void;
}) {
  const life = useLifeState(pet.id);
  const { nickname, now, weather } = useSession();
  const h = kstHour(now);
  const isNight = weather?.now ? !weather.now.isDay : h >= 19 || h < 6;
  const themeMeta = resolveRoomTheme(pet.category, weather?.now?.condition, isNight);
  const sheets = useSheets();
  const toast = useToast();
  const { toggle } = useDesktopToggle();
  const [menu, setMenu] = useState(false);
  const [prefs, setPrefs] = useState<PetPreferencesDto | null>(null);
  const [busyMute, setBusyMute] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const loadPrefs = useCallback(async () => {
    if (!nickname) return;
    setPrefs(await fetchPetPreferences(nickname, pet.id));
  }, [nickname, pet.id]);

  useEffect(() => {
    void loadPrefs();
    const onChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ petId?: number }>).detail;
      if (!detail?.petId || detail.petId === pet.id) void loadPrefs();
    };
    window.addEventListener("respec:prefs-changed", onChanged);
    return () => window.removeEventListener("respec:prefs-changed", onChanged);
  }, [loadPrefs, pet.id]);

  useEffect(() => {
    if (!menu) return;
    const onDoc = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("pointerdown", onDoc);
    return () => document.removeEventListener("pointerdown", onDoc);
  }, [menu]);

  const mutedAll = prefs?.mutedIntents.some((m) => m.intent === "all") ?? false;
  const mutedCount = prefs?.mutedIntents.length ?? 0;

  const toggleMuteAll = async () => {
    if (!nickname || busyMute) return;
    setBusyMute(true);
    try {
      if (mutedAll) {
        await unmutePetIntent(nickname, pet.id, "all");
        toast.show(`${josa(pet.name, "이/가")} 다시 먼저 연락할 수 있어요`, "success");
      } else {
        const res = await mutePetIntent(nickname, pet.id, "all", 1, now);
        toast.show(
          res.ok ? `오늘은 ${josa(pet.name, "이/가")} 먼저 연락하지 않아요` : "잠시 뒤 다시 시도해 주세요",
          res.ok ? "success" : "error"
        );
      }
      await loadPrefs();
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusyMute(false);
    }
  };

  return (
    <div
      className={`${roomStyles.roomShell} ${roomStyles.headerThemed}`}
      data-room-theme={themeMeta.theme}
      data-weather-sky={themeMeta.weatherSky}
    >
      {themeMeta.motifKind === "stars" ? (
        <div className={roomStyles.motifLayer} aria-hidden>
          <span className={roomStyles.motifStar} />
          <span className={roomStyles.motifStar} />
          <span className={roomStyles.motifStar} />
        </div>
      ) : null}
      <div className="rs-chat-head">
      {onBack ? (
        <button type="button" className="rs-icon-btn" aria-label="뒤로" onClick={onBack}>
          <Icon name="back" />
        </button>
      ) : null}
      <span
        className="rs-chat-head__avatar"
        style={avatarTransitionName ? ({ viewTransitionName: avatarTransitionName } as React.CSSProperties) : undefined}
      >
        <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={36} />
      </span>
      <div className="rs-chat-head__text">
        <strong className="rs-pixel">{pet.name}</strong>
        <span className="rs-chat-head__status">
          <i className={`rs-live-dot ${life?.routineSlot === "sleep" ? "is-sleep" : ""}`} aria-hidden />
          {statusLine(pet.name, life)}
        </span>
      </div>

      {mutedAll ? (
        <button
          type="button"
          className={styles.mutePill}
          disabled={busyMute}
          onClick={() => void toggleMuteAll()}
          aria-label={`${pet.name} 먼저 연락 다시 켜기`}
          title="눌러서 다시 연락 받기"
        >
          <Icon name="moon" size={13} />
          <span>연락 끔 · 켜기</span>
        </button>
      ) : mutedCount > 0 ? (
        <span className={styles.mutePill} title="일부 연락 줄임 설정 중">
          <span>연락 {mutedCount}건 줄임</span>
        </span>
      ) : null}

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
                sheets.openPanel("evolution", pet.id);
              }}
            >
              <Icon name="sparkle" size={18} /> 성장 기록
            </button>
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
              disabled={busyMute}
              onClick={() => {
                setMenu(false);
                void toggleMuteAll();
              }}
            >
              <Icon name="bell" size={18} /> {mutedAll ? "먼저 연락 다시 켜기" : "오늘은 먼저 연락 끄기"}
            </button>
          </div>
        ) : null}
      </div>
      {onClose ? (
        <button
          type="button"
          className="rs-icon-btn"
          aria-label="닫기"
          onClick={onClose}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <Icon name="close" />
        </button>
      ) : null}
      </div>
    </div>
  );
}
