"use client";

import React, { useEffect, useRef, useState } from "react";
import type { AnimState, FacingDirection } from "@respec/pixel-engine";
import { speciesForCategory } from "@/lib/catalog";
import { RECOMMENDED_SPECIES } from "@/lib/contracts";
import type { SpeciesId } from "@/lib/types";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { Icon } from "@/components/shell/Icon";
import { haptic } from "@/components/shell/haptics";
import { StepFrame } from "./StepFrame";
import { speciesCopy } from "./speciesCopy";
import { categoryForAdopt, type AdoptType } from "./onboardingMachine";

const TURN: FacingDirection[] = ["front", "right", "back", "left"];
const ITEM_W = 136;

/** UX §7.2: recommended 4 first, center pet turns front→right→back→left (600 ms each), tap = happy hop. */
export function SpeciesCarousel({
  type,
  onPick,
  onBack,
  progressIndex,
  progress,
}: {
  type: AdoptType;
  onPick: (s: SpeciesId, defaultName: string) => void;
  onBack: () => void;
  progressIndex?: number;
  progress?: { index: number; total: number };
}) {
  const category = categoryForAdopt(type);
  const list = speciesForCategory(category);
  const recommended = new Set(RECOMMENDED_SPECIES[category] ?? []);
  const scroller = useRef<HTMLDivElement | null>(null);
  const [index, setIndex] = useState(0);
  const [turn, setTurn] = useState(0);
  const [hop, setHop] = useState(0);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setTurn((t) => (t + 1) % TURN.length), 600);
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
    const next = Math.max(0, Math.min(list.length - 1, i));
    scroller.current?.scrollTo({ left: next * ITEM_W, behavior: "smooth" });
  };

  const current = list[index];
  const copy = speciesCopy(current);
  const anim: AnimState = hop ? "happy" : turn % 2 === 1 ? "talk" : "idle";

  return (
    <StepFrame
      title="어떤 친구랑 살까요?"
      onBack={onBack}
      progress={progress ?? (progressIndex !== undefined ? { index: progressIndex, total: 4 } : undefined)}
      wide
      cta={
        <button type="button" className="rs-btn rs-btn--primary rs-btn--block" onClick={() => onPick(current, copy.name)}>
          이 친구로 할게요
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
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") {
              e.preventDefault();
              go(index - 1);
            } else if (e.key === "ArrowRight") {
              e.preventDefault();
              go(index + 1);
            }
          }}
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
              aria-label={speciesCopy(id).label}
              className={`rs-carousel__item ${i === index ? "is-current" : ""}`}
              onClick={() => {
                if (i !== index) {
                  go(i);
                  return;
                }
                setHop((h) => h + 1);
                haptic("tap");
                window.setTimeout(() => setHop(0), 700);
              }}
            >
              <span className={`rs-carousel__stage ${i === index && hop ? "is-hop" : ""}`}>
                <PetAvatar
                  species={id}
                  category={type}
                  size={i === index ? 160 : 96}
                  facing={i === index ? TURN[turn] : "front"}
                  state={i === index ? anim : "idle"}
                  animate={i === index}
                  tile={false}
                />
                <span className="rs-carousel__shadow" aria-hidden />
              </span>
            </button>
          ))}
        </div>
        <button type="button" className="rs-carousel__nav is-next" aria-label="다음 친구" onClick={() => go(index + 1)} disabled={index === list.length - 1}>
          <Icon name="chevron" size={20} />
        </button>
      </div>
      <div className="rs-carousel__info" aria-live="polite">
        {recommended.has(current) ? (
          <span className="rs-carousel__tag">
            <Icon name="sparkle" size={12} stroke={2.4} /> 추천
          </span>
        ) : (
          <span className="rs-carousel__tag is-empty" />
        )}
        <strong className="rs-pixel">{copy.label}</strong>
        <span>“{copy.line}”</span>
      </div>
      {/* every kind at a glance: tap one to bring it to the stage above (2026-12-10 feedback) */}
      <div className="rs-species-grid" role="radiogroup" aria-label="모든 친구 한눈에 보기">
        {list.map((id, i) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={i === index}
            className={`rs-species-grid__item ${i === index ? "is-on" : ""}`}
            onClick={() => {
              haptic("tap");
              go(i);
            }}
          >
            <PetAvatar species={id} category={type} size={52} tile={false} />
            <span>{speciesCopy(id).label}</span>
            {recommended.has(id) ? <i className="rs-species-grid__rec" aria-label="추천" /> : null}
          </button>
        ))}
      </div>
    </StepFrame>
  );
}
