"use client";

import type { CompatibilityV2 } from "@/lib/saju/compat";
import s from "./saju.module.css";

export function CompatReport({
  compat,
  targetName,
  petLine,
}: {
  compat: CompatibilityV2;
  targetName?: string | null;
  petLine?: string;
}) {
  return (
    <section className={s.card} aria-labelledby="saju-compat-title">
      <div className={s.scoreHero}>
        <div
          className={s.ring}
          style={{ ["--v" as string]: compat.total }}
          role="meter"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={compat.total}
          aria-label={`궁합 ${compat.total}점`}
        >
          <span>{compat.total}</span>
        </div>
        <div style={{ display: "grid", gap: 4 }}>
          <p className={s.eyebrow}>{targetName ? `나 × ${targetName}` : "궁합 리포트"}</p>
          <h3 id="saju-compat-title" className={s.title}>
            {compat.grade} 궁합
          </h3>
          <p className={s.muted}>재미로 보는 궁합이에요. 관계는 둘이 만들어 가요.</p>
        </div>
      </div>

      <div style={{ display: "grid", gap: 10 }}>
        {compat.breakdown.map((a) => (
          <div key={a.axis} className={s.axis}>
            <div className={s.axisHead}>
              <span>{a.label}</span>
              <strong>
                {a.score} / {a.max}
              </strong>
            </div>
            <span
              className={s.barTrack}
              role="meter"
              aria-valuemin={0}
              aria-valuemax={a.max}
              aria-valuenow={a.score}
              aria-label={`${a.label} ${a.score}점 / ${a.max}점`}
              style={{ display: "block" }}
            >
              <span
                className={s.barFill}
                style={{ width: `${(a.score / a.max) * 100}%`, background: "var(--sj-accent)", display: "block" }}
              />
            </span>
          </div>
        ))}
      </div>

      <div className={s.grid2}>
        <div>
          <p className={s.eyebrow}>잘 맞는 점</p>
          <ul className={s.list}>
            {compat.strengths.map((k) => (
              <li key={k}>
                <span aria-hidden style={{ color: "var(--sj-good)", fontWeight: 800 }}>
                  +
                </span>
                <span>{compat.text[k]}</span>
              </li>
            ))}
          </ul>
        </div>
        {compat.cautions.length > 0 ? (
          <div>
            <p className={s.eyebrow}>함께 챙길 점</p>
            <ul className={s.list}>
              {compat.cautions.map((k) => (
                <li key={k}>
                  <span aria-hidden style={{ color: "var(--sj-care)", fontWeight: 800 }}>
                    !
                  </span>
                  <span>{compat.text[k]}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      {petLine ? <p className={s.petSay}>{petLine}</p> : null}
    </section>
  );
}
