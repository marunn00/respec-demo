"use client";

import React from "react";
import { MAX_DESKTOP_PETS } from "@/lib/contracts";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { Icon } from "@/components/shell/Icon";
import { useDesktopToggle } from "@/components/home/PetQuickActions";
import { categoryLabel } from "@/components/home/petColors";

/** 내 펫: PC로 꺼내기 (max 2) + growth / wardrobe / tasks entry points. */
export function DesktopSection() {
  const { pets } = useSession();
  const sheets = useSheets();
  const { toggle, busyId } = useDesktopToggle();
  const onDesktop = pets.filter((p) => p.isOnDesktop).length;
  if (!pets.length) return null;
  return (
    <div className="rs-group">
      <h3 className="rs-group__title">
        내 펫 <small>PC 바탕화면 {onDesktop}/{MAX_DESKTOP_PETS}</small>
      </h3>
      {pets.map((p) => (
        <div key={p.id} className="rs-pet-row">
          <button type="button" className="rs-pet-row__main" onClick={() => sheets.openPet(p.id)}>
            <PetAvatar genome={p.genome} wearables={p.wearables} category={p.category} size={44} />
            <span className="rs-row__text">
              <strong className="rs-pixel">{p.name}</strong>
              <small>
                {categoryLabel(p.category)} · Lv.{p.level} · {["", "아기", "청소년", "어른"][p.formStage]}
              </small>
            </span>
          </button>
          <div className="rs-pet-row__actions">
            <button type="button" className="rs-icon-btn" aria-label={`${p.name} 성장`} onClick={() => sheets.openPanel("evolution", p.id)}>
              <Icon name="trophy" size={20} />
            </button>
            <button type="button" className="rs-icon-btn" aria-label={`${p.name} 꾸미기`} onClick={() => sheets.openPanel("shop", p.id)}>
              <Icon name="shirt" size={20} />
            </button>
            <button
              type="button"
              className={`rs-toggle ${p.isOnDesktop ? "is-on" : ""}`}
              role="switch"
              aria-checked={p.isOnDesktop}
              aria-label={`${p.name} PC로 꺼내기`}
              disabled={busyId === p.id}
              onClick={() => void toggle(p)}
            >
              <Icon name="desktop" size={14} />
              <i />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
