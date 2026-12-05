"use client";

import React from "react";
import type { PetSummary } from "@/lib/pets";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { Icon } from "@/components/shell/Icon";
import { useLifeState } from "@/hooks/useLifeState";
import { AgendaList, Meter } from "./AgendaList";
import { categoryColor, roomName } from "./petColors";
import { isMealCategory, nextPlanLine, statusLine } from "./homeModel";
import { recordPanelFor } from "./PetQuickActions";
import { useVillage } from "./VillageProvider";

/** Overlay UI while the camera is inside a pet's room (spec §6.3 "펫 방"). */
export function RoomView({ pet }: { pet: PetSummary }) {
  const { now } = useSession();
  const sheets = useSheets();
  const village = useVillage();
  const life = useLifeState(pet.id);
  const next = nextPlanLine(life, now);

  return (
    <div className="rs-room" style={{ "--pet-color": categoryColor(pet.category) } as React.CSSProperties}>
      <header className="rs-room__bar" data-interactive>
        <button type="button" className="rs-pill-btn" onClick={() => void village.exitRoom(categoryColor(pet.category))}>
          <Icon name="back" size={18} stroke={2.2} /> 마을
        </button>
        <h2 className="rs-room__title">{roomName(pet.name, pet.category)}</h2>
        <button type="button" className="rs-icon-btn rs-icon-btn--glass" aria-label="더 보기" onClick={() => sheets.openPet(pet.id)}>
          <Icon name="more" size={22} />
        </button>
      </header>

      <section className="rs-room__card" data-interactive>
        <div className="rs-room__now">
          <span className="rs-room__status">{statusLine(pet.name, life)}</span>
          {next ? (
            <span className="rs-room__next">
              <Icon name="clock" size={13} stroke={2} /> 다음: {next}
            </span>
          ) : null}
        </div>
        <div className="rs-room__meters">
          <Meter label="기분" value={life?.mood ?? 60} tone="accent" />
          <Meter label="에너지" value={life?.energy ?? 60} tone="brand" />
        </div>
        <AgendaList name={pet.name} state={life} now={now} />
        <div className="rs-room__actions">
          <button type="button" className="rs-btn rs-btn--primary rs-btn--sm" onClick={() => sheets.openChat(pet.id)}>
            <Icon name="chat" size={18} /> 대화
          </button>
          <button
            type="button"
            className="rs-btn rs-btn--soft rs-btn--sm"
            onClick={() => (isMealCategory(pet.category) ? sheets.openChat(pet.id, { action: "camera" }) : sheets.openPanel(recordPanelFor(pet), pet.id))}
          >
            <Icon name={isMealCategory(pet.category) ? "camera" : "sparkle"} size={18} /> 기록
          </button>
          <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={() => sheets.openPanel("shop", pet.id)}>
            <Icon name="shirt" size={18} /> 꾸미기
          </button>
        </div>
      </section>
    </div>
  );
}
