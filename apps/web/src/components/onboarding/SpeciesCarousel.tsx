"use client";

import React, { useEffect, useRef, useState } from "react";
import type { FacingDirection } from "@respec/pixel-engine";
import { SPECIES_CATALOG, speciesForCategory } from "@/lib/catalog";
import { RECOMMENDED_SPECIES } from "@/lib/contracts";
import type { SpeciesId } from "@/lib/types";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { Icon } from "@/components/shell/Icon";
import { haptic } from "@/components/shell/haptics";
import { StepFrame } from "./StepFrame";
import type { AdoptType } from "./onboardingMachine";

const TURN: FacingDirection[] = ["front", "right", "back", "left"];
const ITEM_W = 184;

export function SpeciesCarousel({
  type,
  onPick,
  onBack,
  progressIndex,
}: {
  type: AdoptType;
  onPick: (s: SpeciesId) => void;
  onBack: () => void;
  progressIndex?: number;
}) {
  const list = speciesForCategory(type);
  const recommended = new Set(RECOMMENDED_SPECIES[type] ?? []);
  const label = (id: string) => SPECIES_CATALOG.find((s) => s.id === id)?.label ?? id;
  const scroller = useRef<HTMLDivElement | null>(null);
  const [index, setIndex] = useState(0);
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setTurn((t) => (t + 1) % TURN.length), 760);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => setTurn(0), [index]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const i = Math.max(0, Math.min(list.length - 1, Math.round(el.scrollLeft / ITEM_W)));
    if (i !== index) {
      setIndex(i);
      haptic("tap");
    }
  };

  const go = (i: number) => {
    const el = scroller.current;
    if (!el) return;
    const next = Math.max(0, Math.min(list.length - 1, i));
    el.scrollTo({ left: next * ITEM_W, behavior: "smooth" });
  };

  const current = list[index];

  return (
    <StepFrame
      title={
        <>
          함께할 친구를
          <br />
          골라 줘
        </>
      }
      subtitle={type === "saju" ? "밤하늘을 좋아하는 친구들이 앞에 있어요." : "밥 먹는 걸 좋아하는 친구들이 앞에 있어요."}
      onBack={onBack}
      progress={progressIndex !== undefined ? { index: progressIndex, total: 4 } : undefined}
      wide
      cta={
        <button type="button" className="rs-btn rs-btn--primary rs-btn--block" onClick={() => onPick(current)}>
          {label(current)}(으)로 할래
        </button>
      }
    >
      <div className="rs-carousel">
        <button type="button" className="rs-carousel__nav is-prev" aria-label="이전 친구" onClick={() => go(index - 1)} disabled={index === 0}>
          <Icon name="back" size={20} />
        </button>
        <div
          ref={scroller}
          className="rs-carousel__track"
          onScroll={onScroll}
          role="listbox"
          aria-label="펫 종류"
          style={{ "--item-w": `${ITEM_W}px` } as React.CSSProperties}
        >
          {list.map((id, i) => (
            <button
              key={id}
              type="button"
              role="option"
              aria-selected={i === index}
              className={`rs-carousel__item ${i === index ? "is-current" : ""}`}
              onClick={() => (i === index ? onPick(id) : go(i))}
            >
              <span className="rs-carousel__stage">
                <PetAvatar
                  species={id}
                  category={type}
                  size={i === index ? 168 : 120}
                  facing={i === index ? TURN[turn] : "front"}
                  state={i === index ? "idle" : "idle"}
                  animate={i === index}
                  tile={false}
                />
                <span className="rs-carousel__shadow" aria-hidden />
              </span>
              <span className="rs-carousel__name rs-pixel">{label(id)}</span>
              {recommended.has(id) ? <span className="rs-carousel__tag">추천</span> : <span className="rs-carousel__tag is-empty" />}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="rs-carousel__nav is-next"
          aria-label="다음 친구"
          onClick={() => go(index + 1)}
          disabled={index === list.length - 1}
        >
          <Icon name="chevron" size={20} />
        </button>
      </div>
      <div className="rs-carousel__dots" aria-hidden>
        {list.map((id, i) => (
          <i key={id} className={i === index ? "is-on" : ""} />
        ))}
      </div>
    </StepFrame>
  );
}
