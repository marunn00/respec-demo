"use client";

import React from "react";
import type { DailyFortuneSummary } from "@/lib/sajuMeta";
import { Icon } from "@/components/shell/Icon";

/** 오늘의 기운 카드. Every value here comes from the deterministic saju engine on the server. */
export function SajuCard({
  headline,
  summary,
  fortune,
  rewardPoints,
  compact = false,
  onDetail,
}: {
  headline: string;
  summary: string;
  fortune: DailyFortuneSummary | null;
  rewardPoints?: number | null;
  compact?: boolean;
  /** "자세히 보기" → 사주 시트 (오늘 탭). */
  onDetail?: () => void;
}) {
  const date = fortune?.date ? new Date(`${fortune.date}T00:00:00+09:00`) : null;
  return (
    <article className={`rs-saju-card ${compact ? "is-compact" : ""}`}>
      <div className="rs-saju-card__sky" aria-hidden>
        <span />
        <span />
        <span />
        <span />
      </div>
      <header className="rs-saju-card__head">
        <span className="rs-saju-card__kicker">
          <Icon name="sparkle" size={14} stroke={2} /> 오늘의 기운
          {date ? ` · ${date.getMonth() + 1}월 ${date.getDate()}일` : ""}
        </span>
        {fortune ? (
          <span className="rs-saju-card__pillar" title={fortune.dayPillarHanja}>
            {fortune.dayPillar}일
          </span>
        ) : null}
      </header>
      <h3 className="rs-saju-card__title">{fortune?.theme || headline}</h3>
      <p className="rs-saju-card__body">{fortune?.advice || summary}</p>
      {fortune ? (
        <div className="rs-saju-card__tags">
          <span>{fortune.stemTenGod}</span>
          <span>{fortune.twelveStage}</span>
          {fortune.yongshinMatch ? <span className="is-good">용신 기운</span> : null}
          {fortune.dayBranchRelation ? <span>{fortune.dayBranchRelation}</span> : null}
        </div>
      ) : null}
      {rewardPoints ? <footer className="rs-saju-card__reward">+{rewardPoints} 포인트를 받았어요</footer> : null}
      {onDetail ? (
        <button type="button" className="rs-saju-card__more" onClick={onDetail}>
          자세히 보기 <Icon name="chevron" size={14} />
        </button>
      ) : null}
    </article>
  );
}
