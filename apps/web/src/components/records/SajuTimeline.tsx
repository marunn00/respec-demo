"use client";

import React from "react";
import type { LifeReadingSummary } from "@/lib/life";
import { SajuCard } from "@/components/chat/SajuCard";
import { formatKstTime } from "@/components/home/homeModel";

const KIND_LABEL: Record<string, string> = { saju: "오늘의 기운", compat: "궁합", love: "연애운" };

function kstDate(iso: string) {
  const k = new Date(new Date(iso).getTime() + 9 * 3600_000);
  return `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일`;
}

export function SajuTimeline({ readings }: { readings: LifeReadingSummary[] }) {
  if (!readings.length) return null;
  const [latest, ...rest] = readings;
  return (
    <div className="rs-saju-timeline">
      <SajuCard
        headline={latest.sajuData.report?.headline ?? KIND_LABEL[latest.kind] ?? "오늘의 기운"}
        summary={latest.summaryText}
        fortune={latest.kind === "saju" ? latest.sajuData.dailyFortune ?? null : null}
      />
      {rest.length ? (
        <ol className="rs-timeline">
          {rest.slice(0, 6).map((r) => (
            <li key={r.id}>
              <span className="rs-timeline__dot" aria-hidden />
              <div>
                <span className="rs-timeline__meta">
                  {kstDate(r.createdAt)} {formatKstTime(r.createdAt)} · {KIND_LABEL[r.kind] ?? r.kind}
                  {r.targetName ? ` · ${r.targetName}` : ""}
                </span>
                <p>{r.sajuData.dailyFortune?.theme ?? r.sajuData.report?.headline ?? r.summaryText}</p>
              </div>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
