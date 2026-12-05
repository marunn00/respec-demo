"use client";

import React, { useEffect, useState } from "react";
import type { SpeciesId } from "@/lib/types";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { josa } from "@/components/shell/josa";
import { haptic } from "@/components/shell/haptics";
import type { AdoptType } from "./onboardingMachine";

/** "마을에 집이 지어지는 연출" — blocks stack into the pet's house, then the pet moves in. */
export function HouseBuildIntro({
  type,
  species,
  petName,
  onDone,
}: {
  type: AdoptType;
  species: SpeciesId;
  petName: string;
  onDone: () => void;
}) {
  const [phase, setPhase] = useState<"build" | "ready">("build");
  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(
      () => {
        setPhase("ready");
        haptic("success");
      },
      reduce ? 200 : 2600
    );
    return () => window.clearTimeout(t);
  }, []);

  const house = type === "saju" ? "별 관측 오두막" : "텃밭 부엌집";

  return (
    <section className={`rs-build rs-build--${type} is-${phase}`}>
      <div className="rs-build__scene" aria-hidden>
        <div className="rs-build__sky">
          <i />
          <i />
          <i />
        </div>
        <div className="rs-build__island" />
        <div className="rs-build__house">
          <span className="rs-build__block b1" />
          <span className="rs-build__block b2" />
          <span className="rs-build__block b3" />
          <span className="rs-build__roof" />
          <span className="rs-build__door" />
          <span className="rs-build__window" />
          {type === "saju" ? <span className="rs-build__flag" /> : <span className="rs-build__chimney" />}
        </div>
        <div className="rs-build__pet">
          <PetAvatar species={species} category={type} size={88} animate state={phase === "ready" ? "happy" : "walk"} tile={false} />
        </div>
        <div className="rs-build__sparkles">
          <i />
          <i />
          <i />
          <i />
        </div>
      </div>
      <div className="rs-build__copy">
        <h1>{phase === "build" ? `${house}을 짓고 있어요` : `${josa(petName, "이/가")} 이사 왔어요`}</h1>
        <p>
          {phase === "build"
            ? "별숲 섬 마을에 새 집터를 고르는 중..."
            : `이제 ${josa(petName, "이/가")} 먼저 말을 걸 거예요. 마을에서 만나요.`}
        </p>
        <div className="rs-build__bar">
          <i />
        </div>
        <button type="button" className="rs-btn rs-btn--primary rs-btn--block" disabled={phase !== "ready"} onClick={onDone}>
          마을로 가기
        </button>
      </div>
    </section>
  );
}
