"use client";

import type { FortuneScoreResult } from "@/lib/saju/luck";
import s from "./saju.module.css";

const AREAS: Array<{ key: keyof FortuneScoreResult["scores"]; label: string }> = [
  { key: "wealth", label: "재물" },
  { key: "love", label: "연애" },
  { key: "study", label: "학업" },
  { key: "health", label: "건강" },
  { key: "social", label: "대인" },
];

function grade(n: number): string {
  if (n >= 80) return "좋음";
  if (n >= 65) return "무난+";
  if (n >= 50) return "무난";
  return "살살";
}

export function TodayFortuneCard({
  today,
  petName,
  petLine,
}: {
  today: FortuneScoreResult;
  petName?: string;
  petLine?: string;
}) {
  const factors = [...today.factors].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 4);
  return (
    <section className={s.card} aria-labelledby="saju-today-title">
      <div className={s.scoreHero}>
        <div
          className={s.ring}
          style={{ ["--v" as string]: today.overall }}
          role="meter"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={today.overall}
          aria-label={`총운 ${today.overall}점`}
        >
          <span>{today.overall}</span>
        </div>
        <div style={{ display: "grid", gap: 4, minWidth: 0 }}>
          <p className={s.eyebrow}>
            {today.date} · {today.day.pillar}({today.day.hanja}) 일진
          </p>
          <h3 id="saju-today-title" className={s.title}>
            오늘의 총운 · {grade(today.overall)}
          </h3>
          <p className={s.muted}>
            천간 {today.day.stemTenGod} · 지지 {today.day.branchTenGod} · 12운성 {today.day.twelveStage}
          </p>
        </div>
      </div>

      <ul className={s.bars} aria-label="분야별 운세">
        {AREAS.map((a) => (
          <li key={a.key} className={s.barRow}>
            <span>{a.label}</span>
            <span
              className={s.barTrack}
              role="meter"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={today.scores[a.key]}
              aria-label={`${a.label} ${today.scores[a.key]}점`}
            >
              <span
                className={s.barFill}
                style={{ width: `${today.scores[a.key]}%`, background: "var(--sj-accent)", display: "block" }}
              />
            </span>
            <span className={s.barValue}>{today.scores[a.key]}</span>
          </li>
        ))}
      </ul>

      <div className={s.lucky}>
        <div className={s.luckyItem}>
          <span className={s.eyebrow}>행운 색</span>
          <strong>
            <span className={s.swatch} style={{ background: today.lucky.colorHex }} aria-hidden />
            {today.lucky.color}
          </strong>
        </div>
        <div className={s.luckyItem}>
          <span className={s.eyebrow}>행운 숫자</span>
          <strong>{today.lucky.number}</strong>
        </div>
        <div className={s.luckyItem}>
          <span className={s.eyebrow}>행운 방향</span>
          <strong>{today.lucky.direction}</strong>
        </div>
      </div>

      <p className={s.petSay}>
        <b>{petName ?? "사주 펫"}의 한 마디</b>
        {petLine ?? today.advice}
      </p>

      <details>
        <summary className={s.muted}>점수는 이렇게 나왔어요</summary>
        <ul className={s.factors}>
          {factors.map((f) => (
            <li key={f.key}>
              {f.label} {f.delta > 0 ? `+${f.delta}` : f.delta}
            </li>
          ))}
          <li>용신 {today.yongsin.method} 기준 · 재미와 자기이해용이에요.</li>
        </ul>
      </details>
    </section>
  );
}
