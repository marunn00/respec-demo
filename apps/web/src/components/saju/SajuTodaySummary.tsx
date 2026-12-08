"use client";

import React, { useEffect, useState } from "react";
import type { SajuV2Payload } from "@/lib/saju/view";
import { Icon } from "@/components/shell/Icon";
import { fetchSajuView } from "./api";
import s from "./saju.module.css";
import { LoadingLine } from "@/components/shell/Skeleton";

const AREAS = [
  ["wealth", "재물"],
  ["love", "연애"],
  ["study", "학업"],
  ["health", "건강"],
  ["social", "대인"],
] as const;

/** 기록 탭: 오늘의 운세 요약 카드 (총운 + 5분야 + 행운) → "자세히" opens the 사주 sheet. */
export function SajuTodaySummary({
  nickname,
  petId,
  onDetail,
}: {
  nickname: string;
  petId: number;
  onDetail: () => void;
}) {
  const [view, setView] = useState<SajuV2Payload | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    fetchSajuView(nickname, petId, "today")
      .then((v) => alive && setView(v))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [nickname, petId]);

  if (failed) return null;
  const t = view?.today;
  if (!t)
    return (
      <div>
        <LoadingLine text="오늘의 기운을 읽는 중이에요" />
        <div className={s.skeleton} style={{ height: 150 }} aria-hidden />
      </div>
    );

  return (
    <section className={`${s.root} ${s.shell}`} aria-label="오늘의 운세">
      <div className={`${s.card} ${s.summary}`}>
        <div className={s.summaryRow}>
          <div
            className={`${s.ring} ${s.ringSm}`}
            style={{ ["--v" as string]: t.overall }}
            role="meter"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={t.overall}
            aria-label={`총운 ${t.overall}점`}
          >
            <span>{t.overall}</span>
          </div>
          <div style={{ display: "grid", gap: 2, minWidth: 0, flex: 1 }}>
            <p className={s.eyebrow}>
              오늘의 운세 {t.day.pillar}({t.day.hanja}) 일진
            </p>
            <p className={s.muted} style={{ color: "var(--sj-ink)" }}>
              {t.advice}
            </p>
          </div>
        </div>
        <ul className={s.miniAreas}>
          {AREAS.map(([k, label]) => (
            <li key={k}>
              <b>{t.scores[k]}</b>
              {label}
            </li>
          ))}
        </ul>
        <div className={s.cardHead}>
          <span className={s.chips}>
            <span className={s.chip}>
              <span className={s.swatch} style={{ background: t.lucky.colorHex }} aria-hidden />
              {t.lucky.color}
            </span>
            <span className={s.chip}>숫자 {t.lucky.number}</span>
            <span className={s.chip}>{t.lucky.direction}</span>
          </span>
          <button type="button" className={s.linkBtn} onClick={onDetail}>
            자세히 <Icon name="chevron" size={14} />
          </button>
        </div>
      </div>
    </section>
  );
}
