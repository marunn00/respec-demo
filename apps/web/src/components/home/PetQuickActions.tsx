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
import { ActivityNow, DiaryFeed, NeedsBars } from "./LifeWidgets";
import { categoryColor, categoryLabel } from "./petColors";
import { isMealCategory, isSajuCategory, statusLine } from "./homeModel";
import { useVillage } from "./VillageProvider";

export function recordPanelFor(pet: PetSummary): "meal" | "life" | "goal" {
  if (isMealCategory(pet.category)) return "meal";
  if (isSajuCategory(pet.category)) return "life";
  return "goal";
}

/** Pick which desktop pet to send back when a 3rd is summoned: the one updated longest ago (W5 rule). */
export function pickDesktopEviction(pets: PetSummary[]): PetSummary | null {
  const out = pets.filter((p) => p.isOnDesktop).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  return out[0] ?? null;
}

/** PC로 꺼내기 with the max-2 swap confirmation (UX spec §4.7). */
export function useDesktopToggle() {
  const { nickname, pets, refresh } = useSession();
  const toast = useToast();
  const sheets = useSheets();
  const [busyId, setBusyId] = useState<number | null>(null);

  const toggle = async (pet: PetSummary) => {
    if (!nickname || busyId) return;
    const next = !pet.isOnDesktop;
    let evict: PetSummary | null = null;
    if (next && pets.filter((p) => p.isOnDesktop).length >= MAX_DESKTOP_PETS) {
      evict = pickDesktopEviction(pets);
      if (!evict) return;
      const answer = await sheets.confirm({
        title: `PC에는 ${MAX_DESKTOP_PETS}마리까지 나올 수 있어요`,
        body: `${josa(evict.name, "을/를")} 들여보내고 ${josa(pet.name, "을/를")} 꺼낼까요?`,
        confirmLabel: "바꾸기",
        cancelLabel: "취소",
      });
      if (answer !== "confirm") return;
    }
    setBusyId(pet.id);
    try {
      if (evict) await togglePetDesktop(nickname, evict.id, false);
      await togglePetDesktop(nickname, pet.id, next);
      haptic("success");
      toast.show(
        next ? `${josa(pet.name, "이/가")} PC 바탕화면으로 갔어요` : `${josa(pet.name, "이/가")} 마을로 돌아왔어요`,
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

/** H2 빠른 보기 (UX spec §7.4). */
export function PetQuickActions({ pet, onDone }: { pet: PetSummary; onDone: () => void }) {
  const sheets = useSheets();
  const village = useVillage();
  const { now } = useSession();
  const life = useLifeState(pet.id);
  const { toggle, busyId } = useDesktopToggle();
  const meal = isMealCategory(pet.category);
  const saju = isSajuCategory(pet.category);

  return (
    <div className="rs-quick">
      <div className="rs-quick__hero">
        <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={64} animate />
        <div className="rs-quick__id">
          <h3>
            <span className="rs-pixel">{pet.name}</span>
            <small style={{ color: categoryColor(pet.category) }}>{categoryLabel(pet.category)}</small>
            <em>Lv.{pet.level}</em>
          </h3>
          <span className="rs-quick__status">{statusLine(pet.name, life)}</span>
        </div>
      </div>
      <ActivityNow activity={life?.activity} now={now} />
      {life?.needs ? (
        <NeedsBars needs={life.needs} />
      ) : (
        <div className="rs-quick__meters">
          <Meter label="기분" value={life?.mood ?? 60} tone="accent" />
          <Meter label="에너지" value={life?.energy ?? 60} tone="brand" />
        </div>
      )}
      <AgendaList name={pet.name} state={life} now={now} />
      <DiaryFeed petId={pet.id} petName={pet.name} now={now} />
      <div className="rs-quick__secondary">
        {village.roomPetId === pet.id ? null : (
        <button
          type="button"
          className="rs-btn rs-btn--outline"
          onClick={() => {
            onDone();
            void village.enterRoom(pet.id, categoryColor(pet.category));
          }}
        >
          <Icon name="door" size={18} /> 방 가기
        </button>
        )}
        <button
          type="button"
          className={`rs-btn rs-btn--outline ${pet.isOnDesktop ? "is-on" : ""}`}
          disabled={busyId === pet.id}
          onClick={() => void toggle(pet)}
        >
          <Icon name="desktop" size={18} /> {pet.isOnDesktop ? "PC에 나와 있어요" : "PC로 꺼내기"}
        </button>
      </div>
      <div className="rs-quick__links">
        <button type="button" className="rs-text-btn" onClick={() => sheets.openPanel("evolution", pet.id)}>
          성장 기록 <Icon name="chevron" size={14} />
        </button>
        <button
          type="button"
          className="rs-text-btn"
          onClick={() => (saju ? sheets.openSaju(pet.id, "today") : sheets.openPanel(recordPanelFor(pet), pet.id))}
        >
          {meal ? "식단 자세히" : saju ? "사주 자세히" : "할 일 자세히"} <Icon name="chevron" size={14} />
        </button>
      </div>
      <button
        type="button"
        className="rs-btn rs-btn--primary rs-btn--block"
        onClick={() => {
          // swaps the sheet in place (one history entry), so no onDone() here
          sheets.openChat(pet.id);
        }}
      >
        대화하기
      </button>
    </div>
  );
}
