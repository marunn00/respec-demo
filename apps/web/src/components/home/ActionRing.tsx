"use client";

import React, { useEffect, useRef, useState } from "react";
import type { PetSummary } from "@/lib/pets";
import { Icon } from "@/components/shell/Icon";
import { haptic } from "@/components/shell/haptics";
import { useLifeState } from "@/hooks/useLifeState";
import { useSession } from "@/components/shell/AppSession";
import { formatKstTime, isMealCategory, isSajuCategory, SLOT_LABEL, upcomingAgenda, type AgentLifeState } from "./homeModel";
import { categoryColor } from "./petColors";
import { useVillage } from "./VillageProvider";

export interface RingAction {
  key: "chat" | "record" | "more" | "room" | "decor";
  label: string;
  icon: string;
  primary?: boolean;
}

/** Clockwise from the top: 대화 → 주 기록 → 더보기 → 방 (꾸미기 inside a room). UX spec §6.5. */
export function ringActions(pet: Pick<PetSummary, "category">, inRoom: boolean): RingAction[] {
  const record: RingAction = isMealCategory(pet.category)
    ? { key: "record", label: "사진 기록", icon: "camera", primary: true }
    : isSajuCategory(pet.category)
      ? { key: "record", label: "오늘 기운", icon: "sparkle", primary: true }
      : { key: "record", label: "할 일", icon: "list", primary: true };
  return [
    { key: "chat", label: "대화", icon: "chat" },
    record,
    { key: "more", label: "더보기", icon: "more" },
    inRoom ? { key: "decor", label: "꾸미기", icon: "pencil" } : { key: "room", label: "방", icon: "door" },
  ];
}

/** "하늘 보는 중" style doing-line for the name tag. */
export function doingLine(state: AgentLifeState | null): string {
  if (!state) return "";
  const map: Record<string, string> = {
    sleep: "쿨쿨 자는 중",
    wake: "기지개 켜는 중",
    morning: "산책하는 중",
    meal: "밥 먹는 중",
    rest: "느긋하게 쉬는 중",
    evening: "하늘 보는 중",
  };
  return map[state.routineSlot] ?? "";
}

const RADIUS_MOBILE = 76;
const RADIUS_DESKTOP = 88;
// angle (deg, 0 = up, clockwise) per slot
const ANGLES = [0, 90, 180, 270];

/**
 * DOM action ring that follows the tapped pet (engine.getPetScreenAnchor polled per frame).
 * Lives in the stage layer so coordinates match the canvas.
 */
export function ActionRing({
  pet,
  inRoom,
  onAction,
  onClose,
}: {
  pet: PetSummary;
  inRoom: boolean;
  onAction: (key: RingAction["key"]) => void;
  onClose: () => void;
}) {
  const { api } = useVillage();
  const { now } = useSession();
  const life = useLifeState(pet.id);
  const ref = useRef<HTMLDivElement | null>(null);
  const [closing, setClosing] = useState(false);
  const [radius, setRadius] = useState(RADIUS_MOBILE);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const apply = () => setRadius(mq.matches ? RADIUS_DESKTOP : RADIUS_MOBILE);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  // Keep the ring glued to the pet.
  useEffect(() => {
    let raf = 0;
    let panned = false;
    const tick = () => {
      const el = ref.current;
      const a = api?.getPetScreenAnchor(pet.id);
      if (el && a) {
        const host = el.parentElement;
        const w = host?.clientWidth ?? window.innerWidth;
        const h = host?.clientHeight ?? window.innerHeight;
        const minX = radius + 30;
        const maxX = w - radius - 30;
        const minY = radius + 110;
        const maxY = h - radius - 170;
        const x = Math.max(minX, Math.min(maxX, a.x));
        const y = Math.max(minY, Math.min(maxY, a.y));
        el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        el.style.opacity = a.visible ? "1" : "0";
        // ring would leave the visible world → pan the camera to the pet (UX §6.2), then it re-centers
        if (!panned && (a.x < minX || a.x > maxX || a.y < minY || a.y > maxY)) {
          panned = true;
          void api?.panToPet(pet.id, 0.55);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [api, pet.id, radius]);

  const close = () => {
    setClosing(true);
    window.setTimeout(onClose, 120);
  };

  const actions = ringActions(pet, inRoom);
  const color = categoryColor(pet.category);
  const next = upcomingAgenda(life?.agenda, now);
  const nextLine = next
    ? `다음: ${formatKstTime(next.at)} ${next.intent}`
    : life?.nextEvent
      ? `다음: ${formatKstTime(life.nextEvent.at)} ${SLOT_LABEL[life.nextEvent.slot]}`
      : null;

  return (
    <>
      <button type="button" className="rs-ring-scrim" aria-label="닫기" onClick={close} />
      <div
        ref={ref}
        className={`rs-aring ${closing ? "is-closing" : ""}`}
        style={{ "--pet-color": color } as React.CSSProperties}
        role="menu"
        aria-label={`${pet.name} 행동`}
      >
        {actions.map((a, i) => {
          const rad = (ANGLES[i] * Math.PI) / 180;
          const dx = Math.sin(rad) * radius;
          const dy = -Math.cos(rad) * radius;
          return (
            <button
              key={a.key}
              type="button"
              role="menuitem"
              className={`rs-aring__btn ${a.primary ? "is-primary" : ""} ${i === 0 ? "is-top" : ""}`}
              style={{ "--dx": `${dx}px`, "--dy": `${dy}px`, animationDelay: `${i * 30}ms` } as React.CSSProperties}
              onClick={() => {
                haptic("tap");
                onAction(a.key);
              }}
            >
              <Icon name={a.icon} size={22} stroke={2} />
              <span>{a.label}</span>
            </button>
          );
        })}
        <div className="rs-aring__tag" style={{ "--dy": `${radius + 66}px` } as React.CSSProperties}>
          <strong className="rs-pixel">{pet.name}</strong>
          <span>{doingLine(life)}</span>
          {nextLine ? <em>{nextLine}</em> : null}
        </div>
      </div>
    </>
  );
}
