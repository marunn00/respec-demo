"use client";

import React, { useState } from "react";
import { MAX_DESKTOP_PETS } from "@/lib/contracts";
import { useSession } from "@/components/shell/AppSession";
import { Icon } from "@/components/shell/Icon";

/** 나 › PC: account-level app connection only; each pet's "PC로 꺼내기" lives in its own sheet. */
export function DesktopSection() {
  const { pets } = useSession();
  const [guide, setGuide] = useState(false);
  if (!pets.length) return null;
  const onDesktop = pets.filter((p) => p.isOnDesktop).length;
  return (
    <div className="rs-group" id="desktop">
      <h3 className="rs-group__title">
        PC <small>바탕화면 {onDesktop}/{MAX_DESKTOP_PETS}</small>
      </h3>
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
          Mac에서 re:spec PC 앱을 켜고 같은 이름으로 연결하세요. 어떤 펫을 바탕화면에 꺼낼지는 각 펫을 눌러 ‘PC로 꺼내기’로 정해요.
        </p>
      ) : null}
    </div>
  );
}
