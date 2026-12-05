"use client";

import { useEffect, useRef } from "react";
import type { DaewoonResult } from "@/lib/saju/daewoon";
import { ELEMENT_COLORS, ELEMENT_SHORT_KO } from "@/lib/sajuMeta";
import s from "./saju.module.css";

export function DaewoonTimeline({ daewoon, petLine }: { daewoon: DaewoonResult; petLine?: string }) {
  const currentRef = useRef<HTMLLIElement | null>(null);
  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [daewoon]);

  return (
    <section className={s.card} aria-labelledby="saju-dw-title">
      <div className={s.cardHead}>
        <div>
          <p className={s.eyebrow}>
            대운수 {daewoon.daewoonsu} · {daewoon.direction === "forward" ? "순행" : "역행"} · 기준 절기 {daewoon.jeol.name}
          </p>
          <h3 id="saju-dw-title" className={s.title}>
            10년마다 바뀌는 큰 흐름
          </h3>
        </div>
      </div>
      <ol className={s.timeline} aria-label="대운 타임라인">
        {daewoon.pillars.map((p) => (
          <li
            key={p.index}
            ref={p.isCurrent ? currentRef : undefined}
            className={`${s.dwItem} ${p.isCurrent ? s.dwCurrent : ""}`}
            aria-current={p.isCurrent ? "step" : undefined}
          >
            {p.isCurrent ? <span className={s.nowTag}>지금</span> : <span style={{ height: 17 }} aria-hidden />}
            <span>{p.startAge}세~</span>
            <b>{p.hanja}</b>
            <span>{p.pillar}</span>
            <span>
              <span className={s.dot} style={{ background: ELEMENT_COLORS[p.stemElement] }} aria-hidden />
              {ELEMENT_SHORT_KO[p.stemElement]}·{ELEMENT_SHORT_KO[p.branchElement]}
            </span>
            <span className={s.muted} style={{ fontSize: 11 }}>
              {p.stemTenGod}
              <br />
              {p.twelveStage}
            </span>
            <span className={s.muted} style={{ fontSize: 11 }}>
              {p.startYear}
            </span>
          </li>
        ))}
      </ol>
      <p className={s.muted}>
        정밀 시작: 만 {daewoon.preciseStart.years}년 {daewoon.preciseStart.months}개월 (절입까지 {daewoon.daysToJeol}일 ÷ 3)
        {daewoon.hourAssumed ? " · 태어난 시간을 몰라 정오 기준" : ""}
      </p>
      {petLine ? <p className={s.petSay}>{petLine}</p> : null}
    </section>
  );
}
