"use client";

import React, { useEffect, useState } from "react";
import { getLifeReadings, getMealToday } from "@/lib/apiClient";
import type { PetSummary } from "@/lib/pets";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { Icon } from "@/components/shell/Icon";
import { fetchSajuView } from "@/components/saju/api";
import { DecorEditor } from "@/components/room/DecorEditor";
import { openDecorStudio } from "@/components/decor";
import { draftFromRoom } from "@/components/room/decorModel";
import {
  extractMealRoomContext,
  extractSajuRoomElement,
  type RoomContextBridge,
} from "@/components/room/roomContextModel";
import { useLifeState } from "@/hooks/useLifeState";
import { NeedsBars } from "./LifeWidgets";
import { categoryColor, roomName } from "./petColors";
import { isMealCategory, isSajuCategory, nextPlanLine } from "./homeModel";
import { recordPanelFor } from "./PetQuickActions";
import { useVillage } from "./VillageProvider";
import { useReadingStatus } from "@/components/reading/ReadingCard";
import { spineColor } from "@/lib/reading/model";
import { PetRecords } from "./PetRecords";

function moodDots(mood: number): { on: number; label: string } {
  const on = Math.max(1, Math.min(4, Math.round(mood / 25)));
  const label = on >= 4 ? "기분 아주 좋음" : on === 3 ? "기분 좋음" : on === 2 ? "느긋함" : "졸림";
  return { on, label };
}

/** Room HUD (UX spec §6.3 room header, §6.7, §7.5): header, collapsible plan card, dock. */
export function RoomView({ pet }: { pet: PetSummary }) {
  const { nickname, now, lastEvent } = useSession();
  const sheets = useSheets();
  const village = useVillage();
  const life = useLifeState(pet.id);
  const [planOpen, setPlanOpen] = useState(false);
  const [contextTick, setContextTick] = useState(0);
  const reading = useReadingStatus(pet.category === "book" ? pet.id : null);
  const next = nextPlanLine(life, now);
  const color = categoryColor(pet.category);
  const mood = moodDots(life?.mood ?? 60);

  useEffect(() => {
    if (lastEvent && (lastEvent.type === "meal_logged" || lastEvent.type === "water_logged")) {
      setContextTick((n) => n + 1);
    }
  }, [lastEvent]);

  // Feed live meal (foods + water gauge) and dominant saju element into the 3D room engine.
  useEffect(() => {
    const roomApi = village.api as unknown as RoomContextBridge | null;
    if (!roomApi || !nickname) return;
    let cancelled = false;

    if (isMealCategory(pet.category) && roomApi.setMealContext) {
      void getMealToday(nickname, pet.id)
        .then((res) => {
          if (!cancelled) roomApi.setMealContext?.(pet.id, extractMealRoomContext(res.today));
        })
        .catch(() => {});
    } else if (isSajuCategory(pet.category) && roomApi.setSajuElement) {
      void Promise.all([
        fetchSajuView(nickname, pet.id, "today", { narrate: 0 }).catch(() => null),
        getLifeReadings(nickname, pet.id).then((r) => r.readings).catch(() => []),
      ]).then(([view, readings]) => {
        if (!cancelled) roomApi.setSajuElement?.(pet.id, extractSajuRoomElement(view, readings));
      });
    }

    return () => {
      cancelled = true;
    };
  }, [village.api, nickname, pet.id, pet.category, contextTick]);

  // The engine renders the saved room; the decor editor overrides it with its draft.
  useEffect(() => {
    if (village.decorOn) return;
    const d = draftFromRoom(pet.room);
    const colors = pet.category === "book" ? (reading.today?.shelf ?? []).map(b => spineColor(b.title)) : undefined;
    village.api?.setDecorPreview({
      themeId: d.themeId,
      items: d.items.map(({ key, itemId, x, y, rotation }) => ({
        key, itemId, x, y, rotation,
        ...(colors && itemId === "bookshelf_tall" ? { bookColors: colors } : {}),
      })),
    });
  }, [village.api, village.decorOn, pet.room, pet.category, reading.today]);

  if (village.decorOn) {
    return <DecorEditor pet={pet} onExit={() => village.setDecorOn(false)} />;
  }

  const primary = pet.category === "weather"
    ? { label: "오늘 날씨", icon: "umbrella", run: () => sheets.openWeather() }
    : isMealCategory(pet.category)
    ? { label: "사진 기록", icon: "camera", run: () => sheets.openChat(pet.id, { action: "camera" }) }
    : pet.category === "book"
    ? { label: "독서 기록", icon: "book", run: () => sheets.openPanel("book", pet.id) }
    : pet.category === "exercise"
    ? { label: "인증하기", icon: "camera", run: () => sheets.openPanel("exercise", pet.id) }
    : isSajuCategory(pet.category)
      ? { label: "오늘 기운", icon: "sparkle", run: () => sheets.openSaju(pet.id, "today") }
      : { label: "할 일", icon: "list", run: () => sheets.openPanel(recordPanelFor(pet), pet.id) };

  return (
    <div className="rs-room" style={{ "--pet-color": color } as React.CSSProperties}>
      <header className="rs-room__bar" data-interactive>
        <button type="button" className="rs-pill-btn" onClick={() => void village.exitRoom(color)}>
          <Icon name="back" size={18} stroke={2.2} /> 마을
        </button>
        <h2 className="rs-room__title">{roomName(pet.name, pet.category)}</h2>
        <span className="rs-room__mood" role="img" aria-label={mood.label}>
          {[0, 1, 2, 3].map((i) => (
            <i key={i} className={i < mood.on ? "is-on" : ""} />
          ))}
        </span>
      </header>

      {village.speech && village.speech.petId === pet.id ? (
        <div className="rs-room__say" key={village.speech.seq} role="status" aria-live="polite">
          <span className="rs-pixel">{village.speech.text}</span>
        </div>
      ) : null}

      {/* side panel (tablet/PC): this pet's own records come first (2026-12-10) */}
      <div className="rs-room__records" data-interactive>
        <PetRecords pet={pet} reading={reading} />
      </div>
      <div className="rs-room__bottom" data-interactive>
        <div className={`rs-room__plan ${planOpen ? "is-open" : ""}`}>
          <button type="button" className="rs-room__plan-toggle" onClick={() => setPlanOpen((o) => !o)} aria-expanded={planOpen}>
            <span className="rs-room__plan-line">
              <Icon name="clock" size={15} stroke={2} />
              {next ? `다음은 ${next}` : `오늘 ${pet.name}의 기록`}
            </span>
            <Icon name="chevron" size={14} className={`rs-room__plan-chev ${planOpen ? "is-open" : ""}`} />
          </button>
          {planOpen ? (
            <div className="rs-room__plan-body">
              {life?.needs ? <NeedsBars needs={life.needs} /> : null}
              <PetRecords pet={pet} reading={reading} />
            </div>
          ) : null}
        </div>
        <div className="rs-room__dock">
          <button type="button" className="rs-btn rs-btn--soft" onClick={() => sheets.openChat(pet.id)}>
            <Icon name="chat" size={18} /> 대화
          </button>
          <button type="button" className="rs-btn rs-btn--primary" style={{ background: color }} onClick={primary.run}>
            <Icon name={primary.icon} size={18} /> {primary.label}
          </button>
          <button type="button" className="rs-btn rs-btn--soft" onClick={() => openDecorStudio({ petId: pet.id, scope: "room" })}>
            <Icon name="pencil" size={18} /> 꾸미기
          </button>
        </div>
      </div>
    </div>
  );
}
