"use client";

import React, { useState } from "react";
import { MAX_DESKTOP_PETS } from "@/lib/contracts";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { Icon } from "@/components/shell/Icon";
import { useDesktopToggle } from "@/components/home/PetQuickActions";

/** 나 › PC (UX §7.9): one switch per pet, max 2 (3rd → swap confirm). */
export function DesktopSection() {
  const { pets } = useSession();
  const sheets = useSheets();
  const { toggle, busyId } = useDesktopToggle();
  const [guide, setGuide] = useState(false);
  if (!pets.length) return null;
  const onDesktop = pets.filter((p) => p.isOnDesktop).length;
  return (
    <div className="rs-group" id="desktop">
      <h3 className="rs-group__title">
        PC <small>바탕화면 {onDesktop}/{MAX_DESKTOP_PETS}</small>
      </h3>
      {pets.map((p) => (
        <div key={p.id} className="rs-row is-static">
          <button type="button" className="rs-row__lead" onClick={() => sheets.openPet(p.id)} aria-label={`${p.name} 빠른 보기`}>
            <PetAvatar genome={p.genome} wearables={p.wearables} category={p.category} size={38} />
          </button>
          <span className="rs-row__text">
            <strong className="rs-pixel">{p.name}</strong>
            <small>{p.isOnDesktop ? "PC에 나와 있어요" : "마을에 있어요"}</small>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={p.isOnDesktop}
            aria-label={`${p.name} PC로 꺼내기`}
            className={`rs-switch ${p.isOnDesktop ? "is-on" : ""}`}
            disabled={busyId === p.id}
            onClick={() => void toggle(p)}
          >
            <i />
          </button>
        </div>
      ))}
      <button type="button" className="rs-row" onClick={() => setGuide((g) => !g)} aria-expanded={guide}>
        <span className="rs-row__icon">
          <Icon name="desktop" size={20} />
        </span>
        <span className="rs-row__text">
          <strong>PC 앱 받기·연결 방법</strong>
        </span>
        <Icon name="chevron" size={16} className="rs-row__chev" />
      </button>
      {guide ? (
        <p className="rs-help rs-group__note">
          Mac에서 re:spec PC 앱을 켜고 같은 이름으로 연결하면, 스위치를 켠 펫이 바탕화면에 나타나요. PC 앱이 켜져 있으면 바로 나타나요.
        </p>
      ) : null}
    </div>
  );
}
