"use client";

import React, { useState } from "react";
import { formatApiError, togglePetDesktop } from "@/lib/apiClient";
import { MAX_DESKTOP_PETS } from "@/lib/contracts";
import type { PetSummary } from "@/lib/pets";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { useToast } from "@/components/shell/Toast";
import { Icon } from "@/components/shell/Icon";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { josa } from "@/components/shell/josa";
import { haptic } from "@/components/shell/haptics";
import { useLifeState } from "@/hooks/useLifeState";
import { AgendaList, Meter } from "./AgendaList";
import { categoryColor, categoryLabel } from "./petColors";
import { isMealCategory, isSajuCategory, statusLine } from "./homeModel";
import { useVillage } from "./VillageProvider";

export function recordPanelFor(pet: PetSummary): "meal" | "life" | "goal" {
  if (isMealCategory(pet.category)) return "meal";
  if (isSajuCategory(pet.category)) return "life";
  return "goal";
}

/** Toggle the pet onto the Mac desktop (max 2 at once, spec §10.2). */
export function useDesktopToggle() {
  const { nickname, pets, refresh } = useSession();
  const toast = useToast();
  const [busyId, setBusyId] = useState<number | null>(null);
  const toggle = async (pet: PetSummary) => {
    if (!nickname || busyId) return;
    const next = !pet.isOnDesktop;
    if (next && pets.filter((p) => p.isOnDesktop).length >= MAX_DESKTOP_PETS) {
      toast.show(`바탕화면에는 ${MAX_DESKTOP_PETS}마리까지 꺼낼 수 있어요. 한 마리를 먼저 들여보내 주세요.`, "error");
      return;
    }
    setBusyId(pet.id);
    try {
      await togglePetDesktop(nickname, pet.id, next);
      haptic("success");
      toast.show(
        next ? `${josa(pet.name, "이/가")} PC로 나갔어요. PC 앱이 꺼져 있다면 켜 주세요.` : `${josa(pet.name, "이/가")} 마을로 돌아왔어요.`,
        "success"
      );
      await refresh();
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusyId(null);
    }
  };
  return { toggle, busyId };
}

export function PetQuickActions({ pet, onDone }: { pet: PetSummary; onDone: () => void }) {
  const sheets = useSheets();
  const village = useVillage();
  const { now } = useSession();
  const life = useLifeState(pet.id);
  const { toggle, busyId } = useDesktopToggle();

  const actions = [
    {
      key: "chat",
      label: "대화",
      icon: "chat",
      onClick: () => {
        onDone();
        sheets.openChat(pet.id);
      },
    },
    {
      key: "record",
      label: isMealCategory(pet.category) ? "식단 기록" : isSajuCategory(pet.category) ? "사주 보기" : "할 일",
      icon: isMealCategory(pet.category) ? "camera" : isSajuCategory(pet.category) ? "sparkle" : "list",
      onClick: () => {
        onDone();
        if (isMealCategory(pet.category)) sheets.openChat(pet.id, { camera: true });
        else sheets.openPanel(recordPanelFor(pet), pet.id);
      },
    },
    {
      key: "room",
      label: "방",
      icon: "door",
      onClick: () => {
        onDone();
        void village.enterRoom(pet.id, categoryColor(pet.category));
      },
    },
    {
      key: "desktop",
      label: pet.isOnDesktop ? "들여보내기" : "PC로 꺼내기",
      icon: "desktop",
      onClick: () => void toggle(pet),
      active: pet.isOnDesktop,
      busy: busyId === pet.id,
    },
  ];

  return (
    <div className="rs-quick">
      <div className="rs-quick__hero">
        <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={72} animate state="happy" />
        <div className="rs-quick__id">
          <span className="rs-quick__cat" style={{ color: categoryColor(pet.category) }}>
            {categoryLabel(pet.category)} · Lv.{pet.level}
          </span>
          <h3 className="rs-pixel">{pet.name}</h3>
          <span className="rs-quick__status">{statusLine(pet.name, life)}</span>
        </div>
      </div>
      <div className="rs-quick__meters">
        <Meter label="기분" value={life?.mood ?? 60} tone="accent" />
        <Meter label="에너지" value={life?.energy ?? 60} tone="brand" />
      </div>
      <div className="rs-quick__actions">
        {actions.map((a) => (
          <button
            key={a.key}
            type="button"
            className={`rs-action ${a.active ? "is-active" : ""}`}
            onClick={a.onClick}
            disabled={a.busy}
          >
            <span className="rs-action__icon">
              <Icon name={a.icon} size={22} />
            </span>
            <span>{a.label}</span>
          </button>
        ))}
      </div>
      <AgendaList name={pet.name} state={life} now={now} />
    </div>
  );
}
